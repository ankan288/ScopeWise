import os
from pathlib import Path
import subprocess
from unittest.mock import Mock

import pyrage
import psycopg
import pytest

import backup
import rollback


def guard(monkeypatch, results, newer=False):
    active = dict(status="live", id="dep-new", commit={"id": "new"})
    prior = dict(status="deactivated", id="dep-old", commit={"id": "old"})
    api = Mock()
    api.deployments.side_effect = [[active, prior],
        [dict(active, id="other") if newer else active], [dict(prior, status="live")]]
    monkeypatch.setattr(rollback, "probe", Mock(side_effect=results))
    return api


def test_rollback_and_verify(monkeypatch):
    api = guard(monkeypatch, [False, False, False, True])
    with pytest.raises(RuntimeError, match="Previous version verified"):
        rollback.watch(api, "new", "https://example.org", lambda _: None)
    api.rollback.assert_called_once_with("dep-old")


def test_never_revert_new_release(monkeypatch):
    api = guard(monkeypatch, [False]*3, True)
    with pytest.raises(RuntimeError, match="changed"):
        rollback.watch(api, "new", "https://example.org", lambda _: None)
    api.rollback.assert_not_called()


def test_unrelated_outage_or_transient_failure(monkeypatch):
    api = guard(monkeypatch, [None])
    with pytest.raises(RuntimeError, match="Inconclusive"):
        rollback.watch(api, "new", "https://example.org", lambda _: None)
    api.rollback.assert_not_called()
    api = guard(monkeypatch, [False, True])
    rollback.watch(api, "new", "https://example.org", lambda _: None)
    api.rollback.assert_not_called()


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="needs disposable PostgreSQL")
def test_encrypted_restore(tmp_path):
    url = os.environ["TEST_DATABASE_URL"]
    from psycopg.conninfo import conninfo_to_dict, make_conninfo
    assert conninfo_to_dict(url)["host"] in ("localhost", "127.0.0.1")
    identity = pyrage.x25519.Identity.generate()
    pub = str(identity.to_public())
    import uuid
    names = ["test_" + uuid.uuid4().hex for _ in range(2)]
    with psycopg.connect(url, autocommit=True) as admin:
        for name in names:
            admin.execute("CREATE DATABASE " + name)
    src, dst = [make_conninfo(url, dbname=n) for n in names]
    with psycopg.connect(src) as db:
        for table in ("projects", "users", "portals", "sessions", "password_resets"):
            db.execute(f"CREATE TABLE {table} (id integer)")
            db.execute(f"INSERT INTO {table} VALUES (1)")
    store = Mock()
    sealed = tmp_path / "encrypted"
    def upload(path, bucket, key):
        sealed.write_bytes(Path(path).read_bytes())
        store.head_object.return_value = {"ContentLength": sealed.stat().st_size}
    store.upload_file.side_effect = upload
    backup.export(src, pub, store, "test-bucket")
    plain = pyrage.decrypt(sealed.read_bytes(), [identity])
    subprocess.run(["pg_restore", "--exit-on-error", "--dbname", dst], input=plain, check=True)
    with psycopg.connect(dst) as db:
        for table in ("projects", "users", "portals", "sessions", "password_resets"):
            expected = 0 if table in ("sessions", "password_resets") else 1
            assert db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == expected


@pytest.mark.parametrize("ready,guest,expected", [(200, 401, True), (200, 200, False),
                                                  (503, 401, None), (200, 429, None)])
def test_probe(monkeypatch, ready, guest, expected):
    health = Mock(status_code=200)
    health.json.return_value = {"status": "ok"}
    responses = [health, Mock(status_code=ready), Mock(status_code=guest),
                 Mock(status_code=200, text='<div id="root"></div>')]
    monkeypatch.setattr(rollback.requests, "get", Mock(side_effect=responses))
    assert rollback.probe("https://example.org") is expected


def test_wrong_service(monkeypatch):
    response = Mock()
    response.json.return_value = {"serviceDetails": {"url": "https://different.example.org"}}
    monkeypatch.setattr(rollback.requests, "get", Mock(return_value=response))
    with pytest.raises(ValueError, match="does not match"):
        rollback.watch(rollback.Render("srv-test", "test"), "new", "https://example.org")
