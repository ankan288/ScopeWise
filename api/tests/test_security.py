import json
import pytest
from fastapi.testclient import TestClient

from app import main, security, storage
from app.contracts import ROOT


client = TestClient(main.app)


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "sec.db"))
    monkeypatch.setenv("APP_MODE", "fixture")
    monkeypatch.setenv("SESSION_SECRET", "test-session-secret-key-for-ci")
    monkeypatch.setenv("REQUIRE_AUTH", "false")
    main.recent.clear()
    main.rate_buckets.clear()
    client.cookies.clear()


def _snap3():
    v3 = json.loads((ROOT / "fixtures/v3-check.json").read_text(encoding="utf-8"))
    return {
        "messages": v3["messages"],
        "decisions": v3["decisions"],
        "version": 3,
        "blockers": [],
        "ready": True,
    }


def test_argon2id_hashing_and_verification():
    hashed = security.hash_password("CorrectHorseBatteryStaple!")
    assert hashed.startswith("$argon2id$")
    assert security.verify_password("CorrectHorseBatteryStaple!", hashed) is True
    assert security.verify_password("wrong-password", hashed) is False
    assert security.verify_password("anything", "not-a-valid-hash") is False


def test_secure_cookie_attributes_and_tamper_resistance():
    res = client.post(
        "/v1/auth/register",
        json={
            "email": "owner@scopewise.test",
            "password": "StrongPassword123!",
            "full_name": "Ankan Ghosh",
        },
    )
    assert res.status_code == 201
    assert res.json()["user"]["role"] == "editor"
    assert "password_hash" not in res.text

    set_cookie = res.headers.get("set-cookie", "")
    assert "scopewise_session=" in set_cookie
    assert "httponly" in set_cookie.lower()
    assert "samesite=lax" in set_cookie.lower()

    # Tampered cookie is rejected
    client.cookies.clear()
    client.cookies.set("scopewise_session", "tampered.signature")
    me = client.get("/v1/auth/me")
    assert me.status_code == 401


def test_rbac_enforcement_and_require_auth(monkeypatch):
    # Only the operator may bootstrap an owner.
    r1 = client.post(
        "/v1/auth/register",
        json={
            "email": "owner@scopewise.test",
            "password": "StrongPassword123!",
            "full_name": "Owner User",
        },
    )
    assert r1.status_code == 201

    assert r1.json()["user"]["role"] == "editor"
    assert client.post("/v1/auth/role", json={"email":"owner@scopewise.test","role":"owner"}).status_code == 403
    storage.update_user_role("owner@scopewise.test", "owner")

    # Second user becomes editor
    client.cookies.clear()
    r2 = client.post(
        "/v1/auth/register",
        json={
            "email": "editor@scopewise.test",
            "password": "StrongPassword123!",
            "full_name": "Editor User",
        },
    )
    assert r2.status_code == 201
    assert r2.json()["user"]["role"] == "editor"

    # Editors can delete their own work. Role administration remains restricted.
    save = client.post(
        "/v1/projects",
        json={"id": "p1", "title": "RBAC Test", "history": [_snap3()]},
    )
    assert save.status_code == 200
    assert client.delete("/v1/projects/p1").is_success
    assert client.get("/v1/projects/p1").status_code == 404
    assert (
        client.post(
            "/v1/auth/role",
            json={"email": "editor@scopewise.test", "role": "viewer"},
        ).status_code
        == 403
    )

    # Owner logs in and demotes editor to viewer
    client.cookies.clear()
    login_owner = client.post(
        "/v1/auth/login",
        json={"email": "owner@scopewise.test", "password": "StrongPassword123!"},
    )
    assert login_owner.status_code == 200
    demote = client.post(
        "/v1/auth/role",
        json={"email": "editor@scopewise.test", "role": "viewer"},
    )
    assert demote.status_code == 200
    assert demote.json()["user"]["role"] == "viewer"

    # Viewer can read, but cannot write or analyze
    client.cookies.clear()
    client.post(
        "/v1/auth/login",
        json={"email": "editor@scopewise.test", "password": "StrongPassword123!"},
    )
    assert client.get("/v1/projects").status_code == 200
    assert (
        client.post(
            "/v1/projects",
            json={"id": "p2", "title": "Blocked", "history": [_snap3()]},
        ).status_code
        == 403
    )

    # REQUIRE_AUTH=true blocks unauthenticated requests with 401
    monkeypatch.setenv("REQUIRE_AUTH", "true")
    client.cookies.clear()
    assert client.get("/v1/projects").status_code == 401


def test_sql_injection_payloads_are_parameterized():
    assert client.post("/v1/auth/register", json={
        "full_name": "Fixture User", "email": "fixture@example.com", "password": "FixturePass123"
    }).status_code == 201
    client.post(
        "/v1/projects",
        json={"id": "safe-proj", "title": "Safe Project", "history": [_snap3()]},
    )
    sqli_login = client.post(
        "/v1/auth/login",
        json={"email": "sqli'or'1'='1@example.com", "password": "' OR '1'='1"},
    )
    assert sqli_login.status_code == 401
    assert client.get("/v1/projects/safe-proj'; DROP TABLE projects;--").status_code == 404
    assert client.get("/v1/projects/safe-proj").status_code == 200


def test_auth_rate_limiting_returns_429():
    for _ in range(10):
        res = client.post(
            "/v1/auth/login",
            json={"email": "nobody@scopewise.test", "password": "wrongpassword"},
        )
        assert res.status_code == 401
    blocked = client.post(
        "/v1/auth/login",
        json={"email": "nobody@scopewise.test", "password": "wrongpassword"},
    )
    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "60"


def test_api_keys_never_leak_in_health(monkeypatch):
    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-super-secret-key")
    monkeypatch.setenv("GROK_API_KEY", "xai-super-secret-key")
    res = client.get("/health")
    assert res.status_code == 200
    assert "AIza-super-secret-key" not in res.text
    assert "xai-super-secret-key" not in res.text
    assert res.json()["live_ready"] is True
    assert res.json()["fallback_configured"] is True


def test_separate_workspaces_and_live_role_changes(monkeypatch):
    monkeypatch.delenv("REQUIRE_AUTH")
    a,b = TestClient(main.app),TestClient(main.app)
    assert a.get('/v1/projects').status_code==401
    for c,name in [(a,"alpha"),(b,"beta")]:
        assert c.post('/v1/auth/register',json=dict(full_name=name,email=name+'@example.com',password='TestUser123')).status_code==201
    project=dict(id='bakery',title='Bakery',history=[_snap3()])
    assert a.post('/v1/projects',json=project).is_success
    assert not b.get('/v1/projects').json()['projects']
    assert b.get('/v1/projects/bakery').status_code==404
    assert b.post('/v1/projects',json=project).status_code==409
    assert b.post('/v1/projects/bakery/portal',json={'version':3}).status_code==404
    storage.update_user_role("alpha@example.com", "owner")
    assert a.post('/v1/auth/role',json=dict(email='beta@example.com',role='viewer')).is_success
    assert b.get('/v1/auth/me').json()['user']['role']=='viewer'
    assert b.post('/v1/projects',json=dict(project,id='second')).status_code==403


def test_private_project_and_session_rotation(monkeypatch):
    # Even a stale demo configuration cannot open the workspace.
    monkeypatch.setenv("REQUIRE_AUTH", "false")
    guest, owner, other = (TestClient(main.app) for _ in range(3))
    for c, name in [(owner, "First"), (other, "Second")]:
        assert c.post("/v1/auth/register", json=dict(full_name=name,
                      email=name+"@example.com", password="FixturePass123")).is_success
    path = "/v1/projects/private"
    project = dict(id="private", title="Private", client_email="secret@example.org",
                   history=[_snap3()])
    assert owner.post("/v1/projects", json=project).is_success
    link = owner.post(path+"/portal", json={"version":3}).json()["token"]
    for result in (guest.get("/v1/projects"), guest.get(path), guest.delete(path),
                   guest.post("/v1/projects", json=project),
                   guest.post(path+"/portal", json={"version":3})):
        assert result.status_code == 401
    assert "secret@example.org" not in other.get("/v1/projects").text
    assert other.get(path).status_code == 404
    assert other.post("/v1/portal/"+link+"/revoke").status_code == 404
    assert other.delete(path).status_code == 404
    assert owner.get(path).json()["client_email"] == project["client_email"]
    monkeypatch.setenv("SESSION_SECRET", "rotated-test-secret")
    assert owner.get(path).status_code == 401
