import json
import pytest
from fastapi.testclient import TestClient

from app import main
from app.contracts import ROOT, Decision, readiness_score


client = TestClient(main.app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("APP_MODE", "fixture")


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
