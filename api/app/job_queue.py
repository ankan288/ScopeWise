"""Bounded database queue with expiring leases and owner-scoped results."""
import asyncio
import json
from . import telemetry
import time
import uuid
from . import reliability, storage


LEASE = 90
MAX_ATTEMPTS = 2
TTL = 600
RESULT_TTL = 900
MAX_PENDING = 50
MAX_PER_USER = 4


class Busy(Exception):
    pass


def clean(conn, now):
    conn.execute("DELETE FROM ai_jobs WHERE expires_at<=?", (now,))
    conn.execute("DELETE FROM idempotency_records WHERE expires_at<=?", (now,))
    conn.execute("""UPDATE ai_jobs SET status='failed',payload='',lease_token='',lease_until=0,
                    result=?,expires_at=? WHERE status='running' AND lease_until<=? AND attempts>=?""",
                 (json.dumps([503, {"code":"analysis_unavailable", "message":"Analysis interrupted. Please retry.",
                                    "retryable":True}, {}]), now+RESULT_TTL, now, MAX_ATTEMPTS))


def enqueue(owner, operation, key, data, mode):
    now = time.time()
    fingerprint = reliability.digest(data)
    with reliability.transaction() as conn:
        clean(conn, now)
        row = conn.execute("SELECT * FROM ai_jobs WHERE owner_id=? AND operation=? AND idem_key=?",
                           (owner, operation, key)).fetchone()
        if row:
            if row["digest"] != fingerprint:
                raise storage.Conflict("This request key was already used with different data.")
            return row["id"]
        total = conn.execute("SELECT COUNT(*) AS n FROM ai_jobs WHERE status IN ('queued','running')").fetchone()["n"]
        own = conn.execute("SELECT COUNT(*) AS n FROM ai_jobs WHERE owner_id=? AND status IN ('queued','running')",
                           (owner,)).fetchone()["n"]
        if total >= MAX_PENDING or own >= MAX_PER_USER:
            raise Busy()
        job_id = uuid.uuid4().hex
        conn.execute("""INSERT INTO ai_jobs(id,owner_id,operation,idem_key,digest,payload,mode,status,created_at,expires_at)
                        VALUES (?,?,?,?,?,?,?,'queued',?,?)""",
                     (job_id, owner, operation, key, fingerprint, json.dumps(data, ensure_ascii=False), mode, now, now+TTL))
        return job_id


def read(owner, job_id):
    with reliability.connection() as conn:
        row = conn.execute("SELECT status,result FROM ai_jobs WHERE id=? AND owner_id=? AND expires_at>?", (job_id, owner, time.time())).fetchone()
        return dict(row) if row else None


def claim():
    now = time.time()
    with reliability.transaction() as conn:
        clean(conn, now)
        row = conn.execute("""SELECT * FROM ai_jobs WHERE status='queued'
                              OR (status='running' AND lease_until<=? AND attempts<?)
                              ORDER BY created_at LIMIT 1""", (now, MAX_ATTEMPTS)).fetchone()
        if not row:
            return None
        token = uuid.uuid4().hex
        conn.execute("""UPDATE ai_jobs SET status='running',attempts=attempts+1,lease_token=?,lease_until=?,expires_at=?
                        WHERE id=?""", (token, now+LEASE, max(row["expires_at"],now+LEASE+30), row["id"]))
        return dict(row, lease_token=token)


def finish(job, result):
    now = time.time()
    with reliability.transaction() as conn:
        conn.execute("""UPDATE ai_jobs SET status=?, result=?,payload='',lease_token='',lease_until=0,expires_at=?
                        WHERE id=? AND status='running' AND lease_token=? AND lease_until>?""",
                     ("succeeded" if result[0]==200 else "failed", json.dumps(result, ensure_ascii=False),
                      now+RESULT_TTL,job["id"],job["lease_token"],now))


async def worker_loop(execute):
    idle = .5
    while True:
        try:
            job = await asyncio.to_thread(claim)
            if job is None:
                await asyncio.sleep(idle)
                idle = min(idle * 1.5, 3)
                continue
            idle = .5
            with telemetry.tracer.start_as_current_span(
                "ai.job", record_exception=False, set_status_on_exception=False
            ) as span:
                try:
                    result = await asyncio.wait_for(execute(job), timeout=LEASE-10)
                except Exception:
                    result = (503, {"code":"analysis_unavailable","message":"Analysis interrupted. Please retry.",
                                    "retryable":True}, {})
                telemetry.record_job(span, job["created_at"], result[0])
            await asyncio.to_thread(finish, job, result)
        except asyncio.CancelledError:
            raise
        except Exception:
            telemetry.event("queue_storage_unavailable")
            await asyncio.sleep(3)
