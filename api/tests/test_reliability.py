"""Exercise queue recovery, atomic duplicate writes and provider failover offline."""
import asyncio
import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app import ai_runtime, job_queue, main, provider, reliability, storage
from app.contracts import Analysis, ROOT


@pytest.fixture(autouse=True)
def database(monkeypatch, tmp_path):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "reliability.db"))
    monkeypatch.setenv("APP_MODE", "fixture")
    monkeypatch.setenv("SESSION_SECRET", "test-only-session-secret")
    monkeypatch.delenv("AI_JOB_WORKER", raising=False)
    main.rate_buckets.clear()
    main.recent.clear()
    storage._connect().close()


def register(client, email):
    assert client.post("/v1/auth/register", json={
        "full_name": "Test User", "email": email, "password": "Example1234",
    }).status_code == 201


def fixture(filename):
    return json.loads((ROOT / "fixtures" / filename).read_text())


def test_queue_worker_and_owner_isolation(monkeypatch):
    calls = []

    async def analyze(data):
        calls.append(data.request_id)
        await asyncio.sleep(.03)
        return Analysis(request_id=data.request_id, base_version=data.base_version, changes=[], warnings=[])

    monkeypatch.setattr(main, "analyze_live", analyze)
    monkeypatch.setenv("APP_MODE", "live")
    with TestClient(main.app) as client:
        register(client, "one@example.test")
        second = TestClient(main.app)
        register(second, "two@example.test")
        headers = {"Prefer": "respond-async", "Idempotency-Key": "same-job"}
        body = fixture("v1-analyze.json")
        first = client.post("/v1/analyze", json=body, headers=headers)
        assert first.status_code == 202
        job_id = first.json()["job_id"]
        again = client.post("/v1/analyze", json=body, headers=headers)
        assert again.json()["job_id"] == job_id
        different = dict(body, request_id="different")
        assert client.post("/v1/analyze", json=different, headers=headers).status_code == 409
        url = "/v1/jobs/" + job_id
        assert second.get(url).status_code == 404
        for _ in range(80):
            result = client.get(url)
            if result.status_code != 202:
                break
            time.sleep(.05)
        assert result.status_code == 200, result.text
        assert result.json()["request_id"] == body["request_id"]
        assert calls == [body["request_id"]]
        assert result.headers["X-Job-Complete"] == "1"
        assert result.headers["cache-control"] == "no-store"


def test_queue_claim_and_recovery(monkeypatch):
    job_id = job_queue.enqueue("owner", "analyze", "key", {"data":"test"}, "live")
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: job_queue.claim(), range(2)))
    claimed = [r for r in results if r]
    assert len(claimed) == 1 and claimed[0]["id"] == job_id
    old = claimed[0]
    assert job_queue.read("other", job_id) is None
    with reliability.transaction() as conn:
        conn.execute("UPDATE ai_jobs SET lease_until=0 WHERE id=?", (job_id,))
    fresh = job_queue.claim()
    assert fresh["lease_token"] != old["lease_token"]
    job_queue.finish(old, (200, {"stale": True}, {}))
    assert job_queue.read("owner", job_id)["status"] == "running"
    job_queue.finish(fresh, (200, {"ok":True}, {}))
    assert json.loads(job_queue.read("owner", job_id)["result"])[1] == {"ok": True}
    with reliability.transaction() as conn:
        assert conn.execute("SELECT payload FROM ai_jobs WHERE id=?", (job_id,)).fetchone()["payload"] == ""


def test_queue_limits(monkeypatch):
    monkeypatch.setattr(job_queue, "MAX_PER_USER", 1)
    first = job_queue.enqueue("owner", "analyze", "one", {}, "live")
    assert first == job_queue.enqueue("owner", "analyze", "one", {}, "live")
    with pytest.raises(job_queue.Busy):
        job_queue.enqueue("owner", "analyze", "two", {}, "live")
    assert job_queue.enqueue("other", "analyze", "one", {}, "live") != first


def test_provider_breaker_and_half_open(monkeypatch):
    current = [100.0]
    from types import SimpleNamespace
    monkeypatch.setattr(ai_runtime, "time", SimpleNamespace(monotonic=lambda: current[0]))
    for _ in range(ai_runtime.FAILURE_THRESHOLD):
        ticket, wait = ai_runtime.admit("gemini")
        assert wait == 0
        ai_runtime.outcome("gemini", ticket, "failure")
    assert ai_runtime.admit("gemini")[1] > 0
    assert ai_runtime.admit("groq")[1] == 0
    current[0] += ai_runtime.OPEN_SECONDS + 1
    ticket, wait = ai_runtime.admit("gemini")
    assert wait == 0
    assert ai_runtime.admit("gemini")[1] > 0
    ai_runtime.outcome("gemini", ticket, "success")
    assert ai_runtime.admit("gemini")[1] == 0


def test_persistent_circuit_and_rate_state(monkeypatch):
    # Use the same SQL path with isolated SQLite to test persistent state and
    # atomic transactions; PostgreSQL integration requires a disposable server.
    monkeypatch.setattr(ai_runtime.reliability, "distributed", lambda: False)
    with reliability.circuit_state("gemini") as state:
        state["failures"] = 2
    with reliability.circuit_state("gemini") as state:
        assert state["failures"] == 2
    assert reliability.allow_rate("auth:example", 1)
    assert not reliability.allow_rate("auth:example", 1)
    assert reliability.allow_rate("auth:another", 1)


def test_idempotent_save_and_portal(monkeypatch):
    sent = []
    monkeypatch.setattr(main.mail, "deliver", lambda *args: sent.append(args))
    client = TestClient(main.app)
    register(client, "owner@example.test")
    snap = fixture("v3-check.json")
    snap.pop("request_id")
    snap.update(ready=True, blockers=[])
    payload = {"id":"project-dedup", "title":"Test website", "history":[snap]}
    headers = {"Idempotency-Key":"project-key"}
    # Two simultaneous HTTP requests must commit only one mutation.
    with ThreadPoolExecutor(2) as pool:
        a,b = list(pool.map(lambda _: client.post("/v1/projects", json=payload, headers=headers), range(2)))
    assert a.status_code == b.status_code == 200, (a.text,b.text)
    assert a.json() == b.json()
    assert len(client.get("/v1/projects").json()["projects"]) == 1
    assert client.post("/v1/projects", json=dict(payload,title="New"), headers=headers).status_code == 409
    token = client.post("/v1/projects/project-dedup/portal", json={"version":3}).json()["token"]
    path = "/v1/portal/" + token + "/respond"
    answer = {"action":"approve", "client_name":"Tester","comment":"Looks good"}
    key = {"Idempotency-Key":"response-key"}
    a = client.post(path, json=answer, headers=key)
    b = client.post(path, json=answer, headers=key)
    assert a.status_code == b.status_code == 200, (a.text,b.text)
    assert a.json() == b.json()
    assert len(sent) == 1
    assert client.post(path, json=dict(answer,comment="Different"), headers=key).status_code == 409
    assert client.delete("/v1/projects/project-dedup").status_code == 200
    with reliability.transaction() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM idempotency_records").fetchone()["n"] == 0


def test_queue_impact_response(monkeypatch):
    async def impact(data, uid, app_mode):
        from app.contracts import Suggestion
        assert app_mode == "live" and data.hours == 3
        return Suggestion(risks=[],reply="Review the change.",suggested_hours=3)
    monkeypatch.setattr(main, "impact_response", impact)
    monkeypatch.setenv("APP_MODE", "live")
    with TestClient(main.app) as client:
        register(client, "impact@example.test")
        body = dict(change="Extra page",currency="INR",base=1000,rate=100,
                    hours=3,days=1,brief="Website",tone="Professional",language="English")
        response = client.post("/v1/impact",json=body,headers={"Prefer":"respond-async"})
        assert response.status_code == 202
        path = "/v1/jobs/" + response.json()["job_id"]
        for _ in range(100):
            result=client.get(path)
            if result.status_code != 202:
                break
            time.sleep(.05)
        assert result.status_code == 200
        assert result.json()["suggested_hours"] == 3


def test_ai_limits_are_independent_and_atomic():
    for _ in range(8):
        assert main.ai_limit("first") is None
    assert main.ai_limit("first").status_code == 429
    assert len(main.recent) == 8
    assert main.ai_limit("second") is None
    assert reliability.allow_rate("global", 2, ("a", 1))
    assert not reliability.allow_rate("global", 2, ("a", 1))
    assert reliability.allow_rate("global", 2, ("b", 1))
    assert not reliability.allow_rate("global", 2, ("c", 1))


def test_book_club_is_not_booking():
    from types import SimpleNamespace
    from app.contracts import informational
    text = "Informational website for a book club."
    assert informational([SimpleNamespace(text=text)])
    assert not informational([SimpleNamespace(text=text + " Book tickets online.")])


def test_launcher_builds_after_edits_and_removals(tmp_path, monkeypatch):
    import runpy
    launcher = runpy.run_path(str(ROOT / "start.py"))
    calls = []
    def build(cmd, **kwargs):
        calls.append(cmd[1])
        (tmp_path / "dist").mkdir(exist_ok=True)
        (tmp_path / "dist/index.html").write_text("built")
    monkeypatch.setattr(launcher["subprocess"], "run", build)
    for name in ("src", "node_modules"):
        (tmp_path / name).mkdir()
    for name in ("package.json", "package-lock.json", "src/app.ts"):
        (tmp_path / name).write_text("initial")
    launch = launcher["build_frontend"]
    launch(tmp_path)
    launch(tmp_path)
    assert calls == ["ci", "run"]
    (tmp_path / "src/app.ts").write_text("updated")
    launch(tmp_path)
    (tmp_path / "src/app.ts").unlink()
    launch(tmp_path)
    assert calls == ["ci", "run", "run", "run"]


def test_guest_probe_does_not_grant_project_access():
    guest = TestClient(main.app)
    probe = guest.get("/v1/auth/me?optional=true")
    assert probe.status_code == 200 and probe.json() == {"user": None}
    assert probe.headers["cache-control"] == "no-store"
    assert guest.get("/v1/auth/me").status_code == 401
    assert guest.get("/v1/projects?optional=true").status_code == 401
    register(guest, "guest@example.test")
    assert guest.get("/v1/auth/me?optional=true").json() == guest.get("/v1/auth/me").json()


def test_parallel_workspaces_keep_their_own_projects():
    clients = [TestClient(main.app) for _ in range(6)]
    for i, client in enumerate(clients):
        register(client, f"editor{i}@example.test")
    snap = fixture("v3-check.json")
    snap.pop("request_id")
    snap.update(ready=True, blockers=[])

    def exercise(i):
        client = clients[i]
        project = f"project-workspace-{i}"
        payload = {"id": project, "title": f"Test site {i}", "history": [snap]}
        for _ in range(2):
            response = client.post("/v1/projects", json=payload, headers={"Idempotency-Key": "shared-key"})
            assert response.status_code == 200, response.text
        for _ in range(5):
            results = client.get("/v1/projects").json()["projects"]
            assert [item["id"] for item in results] == [project]

    with ThreadPoolExecutor(len(clients)) as pool:
        list(pool.map(exercise, range(len(clients))))
    for i, client in enumerate(clients):
        other = (i + 1) % len(clients)
        assert client.get(f"/v1/projects/project-workspace-{other}").status_code == 404
