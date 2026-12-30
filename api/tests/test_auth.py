import sqlite3
import pytest
from fastapi.testclient import TestClient

from app import main, storage

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    main.rate_buckets.clear()
    client.cookies.clear()
    monkeypatch.setenv("SMTP_HOST", "mail.invalid")
    monkeypatch.setenv("SMTP_FROM", "demo@example.com")
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "auth_test.db"))
    monkeypatch.setenv("APP_MODE", "fixture")


def test_register_login_me_and_logout():
    reg = client.post(
        "/v1/auth/register",
        json={
            "full_name": "Asha Rao",
            "email": "Asha@Example.com",
            "password": "Password123",
        },
    )
    assert reg.status_code == 201
    reg_data = reg.json()
    assert reg_data["user"]["full_name"] == "Asha Rao"
    assert reg_data["user"]["email"] == "asha@example.com"
    assert reg_data["token"]

    # Password must be stored hashed, never in plaintext.
    with sqlite3.connect(storage.db_path()) as conn:
        row = conn.execute(
            "SELECT password_hash FROM users WHERE email = ?", ("asha@example.com",)
        ).fetchone()
        assert row is not None
        assert row[0].startswith("$argon2id$")
        assert "Password123" not in row[0]

    # /v1/auth/me works with bearer token.
    me = client.get(
        "/v1/auth/me", headers={"Authorization": f"Bearer {reg_data['token']}"}
    )
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "asha@example.com"

    # Duplicate registration is rejected with 409.
    dup = client.post(
        "/v1/auth/register",
        json={
            "full_name": "Asha Two",
            "email": "asha@example.com",
            "password": "Password123",
        },
    )
    assert dup.status_code == 409

    # Wrong password returns 401.
    bad_login = client.post(
        "/v1/auth/login",
        json={"email": "asha@example.com", "password": "WrongPassword1"},
    )
    assert bad_login.status_code == 401

    # Valid login returns token and user.
    login = client.post(
        "/v1/auth/login",
        json={"email": "asha@example.com", "password": "Password123"},
    )
    assert login.status_code == 200
    login_token = login.json()["token"]

    # Logout invalidates the session.
    out = client.post(
        "/v1/auth/logout", headers={"Authorization": f"Bearer {login_token}"}
    )
    assert out.status_code == 200
    assert out.json() == {"ok": True}

    after_out = client.get(
        "/v1/auth/me", headers={"Authorization": f"Bearer {login_token}"}
    )
    assert after_out.status_code == 401


def test_weak_password_and_forgot_password():
    weak = client.post(
        "/v1/auth/register",
        json={
            "full_name": "Test User",
            "email": "test@example.com",
            "password": "short",
        },
    )
    assert weak.status_code == 422

    forgot = client.post(
        "/v1/auth/forgot-password", json={"email": "nonexistent@example.com"}
    )
    assert forgot.status_code == 200
    assert forgot.json()["ok"] is True


def test_reset_by_email(monkeypatch):
    from app import mail
    sent = []
    monkeypatch.setattr(mail, "deliver", lambda *args: sent.append(args))
    user = dict(full_name="Alice Test", email="alice@example.com", password="DemoPassword123")
    assert client.post('/v1/auth/register',json=user).is_success
    assert client.post('/v1/auth/forgot-password',json={"email":user['email']}).is_success
    assert sent[0][0]==user['email']
    payload=dict(token=sent[0][2].splitlines()[2],new_password='AnotherPassword2')
    assert client.post('/v1/auth/reset-password',json=payload).is_success
    assert client.get('/v1/auth/me').status_code==401
    assert client.post('/v1/auth/reset-password',json=payload).status_code==400
    assert client.post('/v1/auth/login',json=dict(email=user['email'],password=payload['new_password'])).is_success
