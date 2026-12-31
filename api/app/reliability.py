"""Durable coordination using the existing project database, not server memory."""
from contextlib import contextmanager
import hashlib
import json
import os
import re
import time

from . import storage

KEY_TTL = 86400


def distributed():
    return bool(os.getenv("DATABASE_URL"))


@contextmanager
def connection():
    # PostgreSQL connections are closed by their context; SQLite's context
    # commits or rolls back but does not close.
    shared = distributed()
    if shared:
        from .postgres import Postgres
        conn = Postgres(os.environ["DATABASE_URL"])
    else:
        conn = storage._connect()
    try:
        with conn:
            yield conn
    finally:
        if not shared:
            conn.close()


@contextmanager
def transaction():
    # Same locking convention as project writes; no network calls under lock.
    with connection() as conn:
        conn.execute("BEGIN IMMEDIATE")
        yield conn


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=False).encode()).hexdigest()


def valid_key(key):
    return key is None or bool(re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", key))


def replay(conn, actor, operation, key, fingerprint):
    if not key:
        return None
    conn.execute("DELETE FROM idempotency_records WHERE expires_at<=?", (time.time(),))
    row = conn.execute(
        "SELECT digest,response_json FROM idempotency_records WHERE actor=? AND operation=? AND idem_key=?",
        (actor, operation, key)).fetchone()
    if row:
        if row["digest"] != fingerprint:
            raise storage.Conflict("This request key was already used with different data.")
        return json.loads(row["response_json"])
    count = conn.execute("SELECT COUNT(*) AS n FROM idempotency_records WHERE actor=?", (actor,)).fetchone()["n"]
    if count >= 500:
        raise storage.Conflict("Too many recent saved requests. Wait before submitting again.")
    return None


def remember(conn, actor, operation, key, fingerprint, response, resource_id):
    if key:
        conn.execute(
            """INSERT INTO idempotency_records
               (actor,operation,idem_key,digest,response_json,resource_id,expires_at)
               VALUES (?,?,?,?,?,?,?)""",
            (actor, operation, key, fingerprint, json.dumps(response, ensure_ascii=False),
             resource_id, time.time()+KEY_TTL))


def allow_rate(bucket, limit, *additional):
    limits = ((bucket, limit), *additional)
    now = time.time()
    with transaction() as conn:
        conn.execute("DELETE FROM rate_events WHERE created_at<=?", (now-60,))
        for name, maximum in limits:
            count = conn.execute("SELECT COUNT(*) AS n FROM rate_events WHERE bucket=?", (name,)).fetchone()["n"]
            if count >= maximum:
                return False
        for name, _ in limits:
            conn.execute("INSERT INTO rate_events(bucket,created_at) VALUES (?,?)", (name, now))
        return True


@contextmanager
def circuit_state(name):
    with transaction() as conn:
        row = conn.execute("SELECT * FROM provider_circuits WHERE name=?", (name,)).fetchone()
        state = dict(row) if row else dict(failures=0,open_until=0,probe_until=0,generation=0)
        yield state
        conn.execute("""INSERT INTO provider_circuits(name,failures,open_until,probe_until,generation)
                        VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET failures=excluded.failures,
                        open_until=excluded.open_until,probe_until=excluded.probe_until,generation=excluded.generation""",
                     (name, state["failures"],state["open_until"],state["probe_until"],state["generation"]))


def circuit_wait(name):
    with connection() as conn:
        row = conn.execute("SELECT open_until,probe_until FROM provider_circuits WHERE name=?", (name,)).fetchone()
        return max(0, max(row["open_until"],row["probe_until"])-time.time()) if row else 0
