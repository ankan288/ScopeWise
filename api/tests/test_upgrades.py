import json
import pytest
from fastapi.testclient import TestClient

from app import main
from app.contracts import ROOT, Decision, readiness_score


client = TestClient(main.app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    main.rate_buckets.clear()
    client.cookies.clear()
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "test.db"))
    register_fixture_user()
    monkeypatch.setenv("APP_MODE", "fixture")


def register_fixture_user():
    assert client.post("/v1/auth/register", json={
        "full_name": "Fixture User", "email": "fixture@example.com", "password": "FixturePass123"
    }).status_code == 201


def _check_fixture(i):
    return json.loads((ROOT / f"fixtures/v{i}-check.json").read_text(encoding="utf-8"))


def test_readiness_score_progression():
    scores = []
    for i in (1, 2, 3, 4, 5):
        data = _check_fixture(i)
        decisions = [Decision.model_validate(d) for d in data["decisions"]]
        scores.append(readiness_score(decisions)["score"])
    # v1 (5 open) < v2 (2 open) < v3 (100% ready) > v4 (disputed penalty) < v5 (100% ready)
    assert scores[0] < scores[1] < scores[2] == 100
    assert scores[3] < scores[2]
    assert scores[4] == 100


def test_scope_creep_heuristic_detects_deposit_and_ignores_exclusion():
    v3 = _check_fixture(3)
    v4 = _check_fixture(4)
    res = client.post(
        "/v1/scope-creep",
        json={
            "request_id": "sc1",
            "messages": v4["messages"],
            "current": v3["decisions"],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["request_id"] == "sc1"
    assert any(
        a["field"] == "commerce" and a["severity"] == "high" for a in body["alerts"]
    )

    v5 = _check_fixture(5)
    res5 = client.post(
        "/v1/scope-creep",
        json={
            "request_id": "sc2",
            "messages": v5["messages"],
            "current": v4["decisions"],
        },
    )
    assert res5.status_code == 200
    assert not any(a["field"] == "commerce" for a in res5.json()["alerts"])


def test_projects_and_client_portal_roundtrip():
    v3 = _check_fixture(3)
    snap = {
        "messages": v3["messages"],
        "decisions": v3["decisions"],
        "version": 3,
        "blockers": [],
        "ready": True,
    }
    save = client.post(
        "/v1/projects",
        json={
            "id": "proj-bakery",
            "title": "Bakery website",
            "client_name": "Asha Rao",
            "client_email": "asha@sweetcrumb.example",
            "history": [snap],
        },
    )
    assert save.status_code == 200
    assert save.json()["score"] == 100
    assert save.json()["ready"] is True
    assert save.json()["client_name"] == "Asha Rao"

    listing = client.get("/v1/projects")
    assert listing.status_code == 200
    assert len(listing.json()["projects"]) == 1

    portal = client.post("/v1/projects/proj-bakery/portal", json={"version": 3})
    assert portal.status_code == 200
    token = portal.json()["token"]

    listing_pending = client.get("/v1/projects").json()
    assert len(listing_pending["pending_approvals"]) == 1
    assert listing_pending["projects"][0]["pending_approvals"] == 1

    fetched = client.get(f"/v1/portal/{token}")
    assert fetched.status_code == 200
    assert fetched.json()["status"] == "pending"

    approved = client.post(
        f"/v1/portal/{token}/respond",
        json={
            "action": "approve",
            "client_name": "Asha Rao",
            "comment": "Looks great!",
        },
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert approved.json()["client_name"] == "Asha Rao"

    proj = client.get("/v1/projects/proj-bakery").json()
    assert proj["approved_version"] == 3
    assert proj["history"][0]["approvedBy"] == "Asha Rao"

    deleted = client.delete("/v1/projects/proj-bakery")
    assert deleted.status_code == 200
    assert client.get("/v1/projects/proj-bakery").status_code == 404


def snapshot(n):
    data = _check_fixture(n)
    data.pop("request_id")
    result = json.loads((ROOT / f"fixtures/v{n}-readiness.json").read_text())
    return {**data, "ready": result["ready"], "blockers": result["blockers"]}


def save(*history):
    return client.post(
        "/v1/projects",
        json={"id": "bakery", "title": "Bakery", "history": list(history)},
    )


def share(n=3):
    return client.post("/v1/projects/bakery/portal", json={"version": n})


def respond(token, action="approve"):
    return client.post(
        f"/v1/portal/{token}/respond",
        json={"action": action, "client_name": "Reviewer", "comment": "Test note"},
    )


def test_closed_and_superseded_portals():
    v3, v4 = snapshot(3), snapshot(4)
    assert save(v3).is_success
    token = share().json()["token"]
    assert share().json()["token"] == token
    assert save(v3, v4).is_success
    assert not client.get("/v1/projects").json()["pending_approvals"]
    assert share().status_code == 409
    assert respond(token).status_code == 409
    assert client.get(f"/v1/portal/{token}").json()["status"] == "superseded"


def test_approval_is_once_and_stays_on_original_version():
    v3 = snapshot(3)
    assert save(v3).is_success
    token = share().json()["token"]
    assert respond(token).is_success
    assert respond(token, "request_changes").status_code == 409
    # The owner may still have the pre-approval version in a browser tab.
    assert save(v3, snapshot(4)).is_success
    project = client.get("/v1/projects/bakery").json()
    assert project["approved_version"] is None
    assert project["history"][0]["approvedBy"] == "Reviewer"
    assert not project["ready"]
    assert "approved" not in project["history"][1]


def test_only_ready_current_version_can_be_shared():
    pending = snapshot(1)
    assert save(pending).is_success
    assert share(1).status_code == 409
    pending.update(ready=True, blockers=[])
    assert save(pending).status_code == 422


def test_history_integrity_and_conflicting_updates():
    v3 = snapshot(3)
    assert save(v3).is_success
    assert save(v3, v3).status_code == 422
    altered = snapshot(3)
    altered["decisions"][0]["value"] = "Something else"
    assert save(altered).status_code == 409
    assert save(v3, snapshot(4)).is_success
    assert save(v3).status_code == 409
    invalid = snapshot(4)
    invalid["decisions"][0]["evidence"][0]["quote"] = "Wrong passage"
    assert save(v3, invalid).status_code == 422
    assert client.get("/v1/projects/bakery").json()["version"] == 4


def test_change_request_is_preserved():
    save(snapshot(3))
    token = share().json()["token"]
    assert respond(token, "request_changes").is_success
    assert respond(token).status_code == 409
    assert share().status_code == 409
    p = client.get("/v1/projects/bakery").json()
    assert p["portals"][0]["comment"] == "Test note"
    assert client.get("/v1/projects").json()["projects"][0]["changes_requested"]
    assert not p["approved_version"]


def test_project_history_has_its_own_payload_limit():
    v3 = snapshot(3)
    history = []
    for v in range(3, 33):
        history.append(
            dict(
                v3,
                version=v,
                messages=[dict(m, text=m["text"].ljust(3000)) for m in v3["messages"]],
            )
        )
    assert save(*history).is_success
    assert client.options(
        "/v1/projects/bakery",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "DELETE",
        },
    ).is_success


def test_scope_creep_uses_historical_sources_only():
    previous = snapshot(3)
    reply = snapshot(4)
    previous["decisions"][0]["evidence"] = [{"source": "m3", "quote": "deposits"}]
    assert (
        client.post(
            "/v1/scope-creep",
            json={
                "request_id": "late",
                "messages": reply["messages"],
                "current": previous["decisions"],
            },
        ).status_code
        == 422
    )


def test_manual_signoff_retires_pending_portal():
    item = snapshot(3)
    assert save(item).is_success
    token = share().json()["token"]
    item["approved"] = "2026-12-30T12:00:00Z"
    assert save(item).is_success
    assert respond(token).status_code == 409
    assert save(item, snapshot(4)).json()["approved_version"] is None
    assert client.get("/v1/projects").json()["projects"][0]["approved_version"] is None


def test_readiness_rounds_halves_up_like_the_workspace():
    rows = snapshot(3)["decisions"]
    for row in rows:
        row["priority"] = "high"
    for row in rows[1:]:
        row.update(status="missing", evidence=[], value=None)
    # One of eight equally weighted decisions earns 12.5%.
    assert readiness_score([Decision.model_validate(d) for d in rows])["score"] == 13


def test_scope_change_quotes_handle_repeated_keywords_and_word_boundaries():
    previous = snapshot(3)
    reply = snapshot(4)
    reply["messages"][-1]["text"] = (
        "No deposit at the shop. Can we take deposits online? Add cartoon art."
    )
    result = client.post(
        "/v1/scope-creep",
        json={
            "request_id": "scope",
            "messages": reply["messages"],
            "current": previous["decisions"],
        },
    ).json()
    assert [a["evidence"]["quote"] for a in result["alerts"]] == [
        "Can we take deposits online?"
    ]


def test_unwritable_database_fails_visibly_without_losing_saved_project(
    monkeypatch, tmp_path
):
    assert save(snapshot(3)).is_success
    with monkeypatch.context() as patch:
        patch.setenv("SCOPEWISE_DB_PATH", str(tmp_path))
        failed = save(snapshot(3), snapshot(4))
        assert failed.status_code == 503
        assert failed.json()["code"] == "storage_unavailable"
    assert client.get("/v1/projects/bakery").json()["version"] == 3


def test_two_reviewers_cannot_both_respond():
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    assert save(snapshot(3)).is_success
    token = share().json()["token"]
    start = Barrier(2)

    def submit(action):
        start.wait(timeout=10)
        return respond(token, action)

    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(executor.map(submit, ["request_changes", "approve"]))
    assert sorted(r.status_code for r in responses) == [200, 409]
    winner = next(r.json() for r in responses if r.is_success)
    assert client.get(f"/v1/portal/{token}").json() == winner
    assert not client.get("/v1/projects").json()["pending_approvals"]


def test_pre_rename_link_survives_upgrade(tmp_path, monkeypatch):
    from app import storage

    monkeypatch.setattr(storage, "ROOT", tmp_path)
    monkeypatch.delenv("BRIEFREADY_DB_PATH", raising=False)
    old_path = tmp_path / "api" / "briefready.db"
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(old_path))
    register_fixture_user()
    assert save(snapshot(3)).is_success
    url = "/v1/portal/" + share().json()["token"]
    assert client.get(url).status_code == 200

    # Relaunch with the upgraded defaults and the original database in place.
    monkeypatch.delenv("SCOPEWISE_DB_PATH")
    assert client.get(url).status_code == 200
    assert client.get("/v1/projects").json()["projects"][0]["id"] == "bakery"
    assert not (tmp_path / "api" / "scopewise.db").exists()


def test_database_precedence_on_fresh_and_existing_installs(tmp_path, monkeypatch):
    from app import storage

    monkeypatch.setattr(storage, "ROOT", tmp_path)
    monkeypatch.delenv("SCOPEWISE_DB_PATH")
    monkeypatch.delenv("BRIEFREADY_DB_PATH", raising=False)
    current = tmp_path / "api" / "scopewise.db"
    assert storage.db_path() == current
    register_fixture_user()
    assert save(snapshot(3)).is_success
    old = current.with_name("briefready.db")
    old.touch()
    assert storage.db_path() == current
    monkeypatch.setenv("BRIEFREADY_DB_PATH", str(old))
    assert storage.db_path() == old
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(current))
    assert storage.db_path() == current


def test_grok_fallback_triggers_on_gemini_limit():
    import asyncio
    from app import provider
    from app.contracts import Analyze

    req = Analyze(
        request_id="fb1",
        base_version=0,
        messages=[
            {
                "id": "m0",
                "text": "I need a modern website for my bakery with an online menu.",
            }
        ],
        current=[],
    )
    calls = []

    async def failing_gemini(stage, payload):
        calls.append(("gemini", stage))
        raise provider.ProviderError(retry=True)

    async def working_grok(stage, payload):
        calls.append(("grok", stage))
        if stage == "a":
            return json.dumps(
                {
                    "candidates": [
                        {
                            "field": "scope",
                            "claim": "Modern bakery website",
                            "evidence": [
                                {
                                    "source": "m0",
                                    "quote": "modern website for my bakery",
                                }
                            ],
                        }
                    ]
                }
            )
        return json.dumps(
            {
                "verdicts": [
                    {
                        "field": "scope",
                        "verdict": "supported",
                        "reason": "Clearly stated.",
                    }
                ]
            }
        )

    res = asyncio.run(
        provider.analyze_live(req, send=failing_gemini, fallback=working_grok)
    )
    assert calls == [("gemini", "a"), ("grok", "a"), ("grok", "b")]
    assert len(res.changes) == 1
    assert res.changes[0].field == "scope"
    assert res.changes[0].status == "pending_review"


def test_grok_config_detects_xai_and_groq_keys(monkeypatch):
    from app import provider

    monkeypatch.delenv("GROK_API_KEY", raising=False)
    monkeypatch.delenv("XAI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    assert provider.grok_config() is None

    monkeypatch.setenv("GROK_API_KEY", "xai-test-key")
    assert "api.x.ai" in provider.grok_config()[1]

    monkeypatch.setenv("GROK_API_KEY", "gsk_test_key")
    assert "api.groq.com" in provider.grok_config()[1]


def test_estimate_limits():
    from app.contracts import Order
    with pytest.raises(ValueError):
        Order(change="Checkout", currency="INR", base=5000, rate=500, hours=-1, days=1)


def test_revocation_expiry_and_requirement_feedback(monkeypatch):
    from app import storage
    assert client.get("/ready").is_success
    assert save(snapshot(3)).is_success
    url = "/v1/portal/" + share().json()["token"]
    assert client.post(url + "/revoke").is_success
    assert client.get(url).status_code == 404
    review = share().json()
    with monkeypatch.context() as m:
        m.setattr(storage, "_now", lambda: review["expires_at"])
        assert client.get("/v1/portal/" + review["token"]).status_code == 404
        assert respond(review["token"]).status_code == 409
    token = share().json()["token"]
    assert token != review["token"]
    data = dict(client_name="A", action="approve", items={"scope": {"verdict":"Revise","note":"Add cart"}})
    path = "/v1/portal/" + token + "/respond"
    assert client.post(path, json=data).status_code == 422
    data["action"] = "request_changes"
    assert "Add cart" in client.post(path, json=data).json()["comment"]


def test_change_renewal():
    v = snapshot(3)
    assert save(v).is_success
    first = respond(share().json()["token"]).json()["snapshot"]
    order = dict(change="Add payments", currency="INR", base=1000, rate=200, hours=3, days=1)
    updated = dict(v, version=4, orders=[order])
    assert save(first, updated).json()["approved_version"] is None
    assert respond(share(4).json()["token"]).json()["snapshot"]["orders"] == [order]
    order["hours"] = 7
    assert save(first, updated).status_code == 409


def test_impact_uses_reviewed_figures(monkeypatch):
    from app import provider
    payload = dict(change="Add checkout", currency="INR", base=2000, rate=300,
                   hours=5, days=1, brief="Landing page", tone="Firm", language="Hindi")
    assert client.post("/v1/impact",json=payload).status_code == 503
    client.cookies.clear()
    monkeypatch.setenv("APP_MODE","live")
    assert client.post("/v1/impact",json=payload).status_code == 401
    user = dict(email="review@example.com",full_name="Test Owner",password="FixtureOwner123")
    assert client.post("/v1/auth/register",json=user).is_success

    async def fake(stage, data):
        assert stage == "impact"
        assert data["total"] == 3500 and data["extra"] == 1500
        return json.dumps(dict(risks=["Delivery"],suggested_hours=8,reply="Review terms"))

    monkeypatch.setattr(provider, "gemini", fake)
    assert client.post("/v1/impact",json=payload).json()["suggested_hours"] == 8


def test_owner_reminder_only_once(monkeypatch):
    from app import reminders
    monkeypatch.setenv("REQUIRE_AUTH", "true")
    main.rate_buckets.clear()
    with TestClient(main.app) as owner:
        user = dict(email="owner@example.com",full_name="Owner",password="FixtureOwner123")
        assert owner.post("/v1/auth/register",json=user).is_success
        assert owner.post("/v1/projects",json=dict(id="demo",title="A",history=[snapshot(3)])).is_success
        assert owner.post("/v1/projects/demo/portal",json=dict(version=3,days=1)).is_success
        calls = []
        monkeypatch.setattr(reminders.mail, "deliver", lambda *args: calls.append(args) or True)
        assert reminders.run() == 1
        assert reminders.run() == 0
        assert calls[0][0] == user["email"]


@pytest.mark.parametrize("reply, expected", [
    ("We don't need checkout", []),
    ("No need to rush", []),
    ("make an Android app", ["scope"]),
    ("Can you add online payment?", ["commerce"]),
    ("We don't need checkout or a cart.", []),
    ("No need to rush, next week is not necessary.", []),
    ("Can you also make an Android app?", ["scope"]),
    ("We don’t need a cart, but please add an Android app.", ["scope"]),
    ("No payment needed. Can you add checkout?", ["commerce"]),
])
def test_reply_alerts_in_both_modes(reply, expected, monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from google import genai
    from app import provider
    from app.contracts import ScopeCreepRequest

    messages = snapshot(4)["messages"]
    messages[-1]["text"] = reply
    req = ScopeCreepRequest(request_id="reply", messages=messages, current=snapshot(3)["decisions"])

    class Stub:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        @property
        def models(self):
            return self

        async def generate_content(self, **kwargs):
            # Include a misleading partial quote to test the model output filter.
            alerts = [dict(field=f, quote=q) for f, q in
                      [("commerce", "cart"), ("deadline", "next week")] if q in reply]
            return SimpleNamespace(text=json.dumps({"alerts": alerts}))

    monkeypatch.setenv("GEMINI_API_KEY", "mock-only")
    monkeypatch.setattr(genai, "Client", lambda **kw: SimpleNamespace(aio=Stub()))
    for live in (False, True):
        result = asyncio.run(provider.detect_scope_creep(req, live))
        assert result.mode == ("live" if live else "heuristic")
        assert [a.field for a in result.alerts] == expected
        assert all(a.evidence.quote in reply for a in result.alerts)


def test_groq_scope_fallback_and_key_selection(monkeypatch):
    import asyncio
    from app import provider
    from app.contracts import ScopeCreepRequest

    monkeypatch.setenv("GROK_API_KEY", "legacy")
    monkeypatch.setenv("GROK_MODEL", "legacy-model")
    monkeypatch.setenv("GROQ_API_KEY", "new-provider")
    monkeypatch.setenv("GROQ_MODEL", "test-model")
    calls = []

    class Fake:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def post(self, url, headers, json):
            import httpx
            assert url == "https://api.groq.com/openai/v1/chat/completions"
            assert headers["Authorization"] == "Bearer new-provider"
            assert json["model"] == "test-model"
            calls.append(url)
            result = '{"alerts":[{"field":"scope","quote":"integrate shipping"}]}'
            return httpx.Response(200, json={"choices":[{"message":{"content":result}}]})

    monkeypatch.setattr(provider.httpx, "AsyncClient", Fake)
    messages = snapshot(4)["messages"]
    messages[-1]["text"] = "Can we integrate shipping?"
    req = ScopeCreepRequest(request_id="fallback",messages=messages,current=snapshot(3)["decisions"])
    result = asyncio.run(provider.detect_scope_creep(req, live=True))
    assert len(calls) == 1 and result.mode == "live"
    assert result.alerts[0].evidence.quote == "integrate shipping"


def test_heuristic_scope_creep_covers_whatsapp_deadline_budget_and_hinglish():
    from app import provider
    from app.contracts import ScopeCreepRequest

    base_msgs = snapshot(3)["messages"]
    v3_decisions = snapshot(3)["decisions"]

    # 1. WhatsApp ordering, new deadline, new budget all trigger alerts
    msgs = base_msgs + [
        {
            "id": "m3",
            "text": "Please add WhatsApp ordering, move launch to March 15, and our new budget is ₹35,000.",
        }
    ]
    res = provider._heuristic_creep(
        ScopeCreepRequest(request_id="sc-new", messages=msgs, current=v3_decisions)
    )
    fields = {a.field for a in res}
    assert {"commerce", "deadline", "budget"} <= fields

    # 2. Hinglish negation "Payment nahi chahiye" does NOT trigger false alert
    msgs_neg = base_msgs + [{"id": "m3", "text": "Payment nahi chahiye."}]
    res_neg = provider._heuristic_creep(
        ScopeCreepRequest(request_id="sc-neg", messages=msgs_neg, current=v3_decisions)
    )
    assert not any(a.field == "commerce" for a in res_neg)


def test_login_rate_limit_does_not_share_across_users_behind_proxy():
    for _ in range(10):
        res = client.post(
            "/v1/auth/login",
            headers={"X-Forwarded-For": "203.0.113.10"},
            json={"email": "user1@example.com", "password": "wrongpassword"},
        )
        assert res.status_code == 401
    # Same user from same proxy IP is rate-limited
    assert (
        client.post(
            "/v1/auth/login",
            headers={"X-Forwarded-For": "203.0.113.10"},
            json={"email": "user1@example.com", "password": "wrongpassword"},
        ).status_code
        == 429
    )
    # Different user behind the same proxy IP is NOT locked out
    assert (
        client.post(
            "/v1/auth/login",
            headers={"X-Forwarded-For": "203.0.113.10"},
            json={"email": "user2@example.com", "password": "wrongpassword"},
        ).status_code
        == 401
    )
