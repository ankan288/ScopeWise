import os
import json
from concurrent.futures import ThreadPoolExecutor
import pytest
from fastapi.testclient import TestClient
from app import main, storage, reminders
from app.contracts import ROOT


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="needs disposable PostgreSQL")
def test_postgres_lifecycle(monkeypatch):
    import uuid
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("APP_MODE", "fixture")
    monkeypatch.setenv("SESSION_SECRET", "disposable-test-secret")
    main.rate_buckets.clear()
    client, second = TestClient(main.app), TestClient(main.app)
    name = uuid.uuid4().hex
    for c in (client, second):
        assert c.post("/v1/auth/register",json=dict(full_name="Test User",
            email=uuid.uuid4().hex+"@example.org", password="TestPass123")).is_success
    snap=json.loads((ROOT/"fixtures/v3-check.json").read_text())
    snap.pop("request_id")
    snap.update(ready=True, blockers=[])
    assert client.post("/v1/projects",json=dict(id=name,title="Test",history=[snap])).is_success
    path="/v1/projects/"+name
    assert second.get(path).status_code == 404
    assert second.delete(path).status_code == 404
    token=client.post(path+"/portal",json={"version":3,"days":1}).json()["token"]
    assert client.get("/v1/projects").json()["pending_approvals"]
    monkeypatch.setattr(reminders.mail, "deliver", lambda *a: True)
    assert reminders.run() >= 1
    def submit(action):
        return client.post("/v1/portal/"+token+"/respond",json=dict(action=action,client_name="Tester")).status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(submit, ["approve","request_changes"])) == [200,409]
    assert client.delete(path).is_success
    assert storage.get_portal(token) is None


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="needs disposable PostgreSQL")
def test_copy_and_refuse_overwrite(tmp_path, monkeypatch):
    import psycopg
    import uuid
    from migrate_sqlite import migrate
    from app.postgres import open_db
    url = os.environ["TEST_DATABASE_URL"]
    schema = "test_" + uuid.uuid4().hex
    with open_db(url) as db:
        db.execute("CREATE SCHEMA " + schema)
    target = psycopg.conninfo.make_conninfo(url, options="-c search_path="+schema)
    source = tmp_path/"local.db"
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(source))
    storage.register_user("Test", "demo@example.org", "TestPass123")
    migrate(source, target)
    with pytest.raises(ValueError):
        migrate(source, target)
    with open_db(target) as db:
        assert db.execute("SELECT email FROM users").fetchone()["email"] == "demo@example.org"
        assert not db.execute("SELECT * FROM sessions").fetchall()
