import json
import pytest
from fastapi.testclient import TestClient

from app import main
from app.contracts import ROOT, Decision, readiness_score


client = TestClient(main.app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setenv("BRIEFREADY_DB_PATH", str(tmp_path / "test.db"))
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
    assert any(a["field"] == "commerce" and a["severity"] == "high" for a in body["alerts"])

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
        json={"action": "approve", "client_name": "Asha Rao", "comment": "Looks great!"},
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
