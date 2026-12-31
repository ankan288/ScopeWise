"""SQLite persistence for projects and client approval portal tokens."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3

from .contracts import ROOT, Snapshot
from . import security


class Conflict(Exception):
    """A normal state transition that requires the workspace to refresh."""


def _current_approval(row):
    return row["version"] if row["approved_version"] == row["version"] else None


def _close_old_links(conn, project_id, version, approved):
    conn.execute(
        """UPDATE portals SET status='superseded'
           WHERE project_id=? AND status='pending' AND (version != ? OR ?)""",
        (project_id, version, bool(approved)),
    )


def db_path() -> Path:
    custom = os.getenv("SCOPEWISE_DB_PATH") or os.getenv("BRIEFREADY_DB_PATH")
    if custom:
        return Path(custom)
    current = ROOT / "api/scopewise.db"
    legacy = ROOT / "api/briefready.db"
    # Reuse the original database in place, including any SQLite sidecar files.
    # If both exist, keep the active ScopeWise data unless explicitly overridden.
    return legacy if not current.exists() and legacy.is_file() else current


def _connect():
    url = os.getenv("DATABASE_URL")
    if url:
        from .postgres import Postgres
        conn = Postgres(url)
        try:
            conn.execute("UPDATE portals SET status='expired' WHERE status='pending' AND expires_at<=?", (_now(),))
            conn.commit()
            return conn
        except Exception:
            conn.db.close()
            raise
    if os.getenv("REQUIRE_POSTGRES") == "true":
        raise sqlite3.OperationalError("DATABASE_URL is required")
    return _sqlite()


def _sqlite() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            client_name TEXT NOT NULL DEFAULT '',
            client_email TEXT NOT NULL DEFAULT '',
            data_json TEXT NOT NULL,
            score INTEGER NOT NULL,
            ready INTEGER NOT NULL,
            version INTEGER NOT NULL,
            approved_version INTEGER,
            updated_at TEXT NOT NULL
        )
        """
    )
    cols = {r[1] for r in conn.execute("PRAGMA table_info(projects)").fetchall()}
    if "owner_id" not in cols:
        conn.execute("ALTER TABLE projects ADD COLUMN owner_id TEXT")
        conn.execute("CREATE INDEX IF NOT EXISTS project_owners ON projects(owner_id)")
    if "client_name" not in cols:
        conn.execute(
            "ALTER TABLE projects ADD COLUMN client_name TEXT NOT NULL DEFAULT ''"
        )
    if "client_email" not in cols:
        conn.execute(
            "ALTER TABLE projects ADD COLUMN client_email TEXT NOT NULL DEFAULT ''"
        )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS portals (
            token TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            version INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            client_name TEXT,
            comment TEXT,
            responded_at TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'editor',
            created_at TEXT NOT NULL
        )
        """
    )
    ucols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "role" not in ucols:
        conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'editor'")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS password_resets (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            used INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    columns = {r[1] for r in conn.execute("PRAGMA table_info(portals)")}
    if "expires_at" not in columns:
        conn.execute("ALTER TABLE portals ADD COLUMN expires_at TEXT")
    conn.execute("""UPDATE portals SET expires_at=strftime('%Y-%m-%dT%H:%M:%f+00:00',created_at,'+7 days')
                    WHERE expires_at IS NULL""")
    conn.execute("CREATE INDEX IF NOT EXISTS review_deadlines ON portals(status, expires_at)")
    conn.execute("UPDATE portals SET status='expired' WHERE status='pending' AND expires_at<=?", (_now(),))
    conn.execute("""CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    size INTEGER NOT NULL,
    removed INTEGER NOT NULL DEFAULT 0
)""")
    conn.executescript(Path(__file__).with_name("reliability_schema.sql").read_text())
    conn.commit()
    return conn


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def project_email(project_id):
    with _connect() as conn:
        row = conn.execute("SELECT email FROM users JOIN projects ON projects.owner_id=users.id WHERE projects.id=?", (project_id,)).fetchone()
        return row["email"] if row else None


def list_projects(owner: str) -> dict:
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT p.id, p.title, p.client_name, p.client_email, p.score, p.ready,
                   p.version, p.approved_version, p.updated_at,
                   EXISTS(SELECT 1 FROM portals t WHERE t.project_id=p.id AND t.version=p.version AND t.status='changes_requested') AS changes_requested,
                   (SELECT COUNT(*) FROM portals pt WHERE pt.project_id = p.id AND pt.version = p.version AND pt.status = 'pending') AS pending_approvals
            FROM projects p WHERE p.owner_id=?
            ORDER BY p.updated_at DESC
            """, (owner,)
        ).fetchall()
        pending = conn.execute(
            """
            SELECT pt.token, pt.project_id, pt.version, pt.created_at, pt.expires_at,
                   p.title AS project_title, p.client_name, p.client_email
            FROM portals pt
            JOIN projects p ON p.id = pt.project_id
            WHERE pt.status = 'pending' AND pt.version = p.version AND p.owner_id=?
            ORDER BY pt.created_at DESC
            """, (owner,)
        ).fetchall()
    return {
        "projects": [
            {
                "id": r["id"],
                "title": r["title"],
                "client_name": r["client_name"] or "",
                "client_email": r["client_email"] or "",
                "score": r["score"],
                "ready": bool(r["ready"]),
                "version": r["version"],
                "approved_version": _current_approval(r),
                "changes_requested": bool(r["changes_requested"]),
                "pending_approvals": r["pending_approvals"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ],
        "pending_approvals": [dict(p) for p in pending],
    }


def get_project(project_id: str, owner: str) -> dict | None:
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ? AND owner_id = ?", (project_id, owner)
        ).fetchone()
        if not row:
            return None
        portals = conn.execute(
            """
            SELECT token, version, created_at, status, client_name, comment, responded_at
            FROM portals
            WHERE project_id = ?
            ORDER BY created_at DESC
            """,
            (project_id,),
        ).fetchall()
    data = json.loads(row["data_json"])
    return {
        "id": row["id"],
        "title": row["title"],
        "client_name": row["client_name"] or "",
        "client_email": row["client_email"] or "",
        "score": row["score"],
        "ready": bool(row["ready"]),
        "version": row["version"],
        "approved_version": _current_approval(row),
        "updated_at": row["updated_at"],
        "history": data.get("history", []),
        "portals": [dict(p) for p in portals],
    }


def save_project(
    owner: str,
    project_id: str,
    title: str,
    history: list[dict],
    score: int,
    ready: bool,
    version: int,
    client_name: str = "",
    client_email: str = "",
    idem_key=None, fingerprint=None,
) -> dict:
    from . import reliability
    with _connect() as conn:
        # Serialize with portal submissions, including a response from another browser.
        conn.execute("BEGIN IMMEDIATE")
        cached = reliability.replay(conn, owner, "project_save", idem_key, fingerprint)
        if cached is not None:
            return cached
        old = conn.execute(
            "SELECT data_json, owner_id FROM projects WHERE id=?", (project_id,)
        ).fetchone()
        if old and old["owner_id"] != owner:
            raise Conflict("Choose another project ID.")
        saved = json.loads(old["data_json"])["history"] if old else []
        stale = "A saved version has changed. Reopen the project before saving."
        if len(saved) > len(history):
            raise Conflict(stale)
        for i, snap in enumerate(history):
            before = saved[i] if i < len(saved) else None
            if before:
                if any(before.get(k, []) != snap.get(k, []) for k in ("orders", "notes")):
                    raise Conflict(stale)
                if any(
                    before.get(k) != snap.get(k)
                    for k in ("messages", "decisions", "version", "ready", "blockers")
                ):
                    raise Conflict(stale)
                if before.get("approved"):
                    # An owner's earlier browser state cannot erase portal sign-off.
                    history[i] = before
                    continue
            if snap.get("approvedBy") or snap.get("approvalComment"):
                raise Conflict("Only a client response can record client details.")
            if snap.get("approved"):
                if snap["version"] != version or not before:
                    raise Conflict("Record approval only on the current saved version.")
                if conn.execute(
                    "SELECT 1 FROM portals WHERE project_id=? AND version=? AND status='changes_requested'",
                    (project_id, version),
                ).fetchone():
                    raise Conflict(
                        "The client requested changes. Save a new version first."
                    )
        approved_version = version if history[-1].get("approved") else None
        _close_old_links(conn, project_id, version, approved_version)
        updated_at = _now()
        payload = json.dumps({"history": history}, ensure_ascii=False)
        conn.execute(
            """
            INSERT INTO projects (owner_id, id, title, client_name, client_email, data_json, score, ready, version, approved_version, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                client_name = excluded.client_name,
                client_email = excluded.client_email,
                data_json = excluded.data_json,
                score = excluded.score,
                ready = excluded.ready,
                version = excluded.version,
                approved_version = excluded.approved_version,
                updated_at = excluded.updated_at
            """,
            (
                owner, project_id,
                title,
                client_name.strip(),
                client_email.strip(),
                payload,
                score,
                int(ready),
                version,
                approved_version,
                updated_at,
            ),
        )
        result = {
            "id": project_id,
            "history": history,
            "title": title,
            "client_name": client_name.strip(),
            "client_email": client_email.strip(),
            "score": score,
            "ready": ready,
            "version": version,
            "approved_version": approved_version,
            "updated_at": updated_at,
        }
        reliability.remember(conn, owner, "project_save", idem_key, fingerprint, result, project_id)
        conn.commit()
        return result


def delete_project(project_id: str, owner: str) -> bool:
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if not conn.execute("SELECT 1 FROM projects WHERE id=? AND owner_id=?", (project_id, owner)).fetchone():
            return False
        conn.execute("UPDATE attachments SET removed=1 WHERE project_id=? AND owner_id=?", (project_id,owner))
        conn.execute("DELETE FROM idempotency_records WHERE resource_id=?", (project_id,))
        conn.execute("DELETE FROM portals WHERE project_id = ?", (project_id,))
        cur = conn.execute("DELETE FROM projects WHERE id = ? AND owner_id = ?", (project_id, owner))
        conn.commit()
        return cur.rowcount > 0


def create_portal(project_id: str, version: int, owner: str, days: int = 7) -> dict | None:
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        project = conn.execute(
            "SELECT * FROM projects WHERE id=?", (project_id,)
        ).fetchone()
        if project is None or project["owner_id"] != owner:
            return None
        latest = Snapshot.model_validate(
            json.loads(project["data_json"])["history"][-1]
        )
        if latest.version != version or not latest.ready or latest.approved:
            raise Conflict("Only the latest ready, unapproved version can be shared.")
        existing = conn.execute(
            """SELECT * FROM portals WHERE project_id=? AND version=?
               AND status IN ('pending','approved','changes_requested') ORDER BY created_at DESC LIMIT 1""",
            (project_id, version),
        ).fetchone()
        if existing:
            if existing["status"] != "pending":
                raise Conflict(
                    "The client already responded. Review the response and save a revision."
                )
            return dict(existing)
        token = secrets.token_urlsafe(24)
        created_at = _now()
        expires_at = (datetime.fromisoformat(created_at) + timedelta(days=days)).isoformat()
        conn.execute(
            """
            INSERT INTO portals (token, project_id, version, created_at, status, expires_at)
            VALUES (?, ?, ?, ?, 'pending', ?)
            """,
            (token, project_id, version, created_at, expires_at),
        )
        conn.commit()
    return {
        "token": token,
        "project_id": project_id,
        "version": version,
        "created_at": created_at,
        "expires_at": expires_at,
        "status": "pending",
    }


def revoke(token, owner):
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        return conn.execute(
            """UPDATE portals SET status='revoked' WHERE token=? AND status='pending'
               AND project_id IN (SELECT id FROM projects WHERE owner_id=?)""",
            (token, owner),
        ).rowcount


def get_portal(token: str) -> dict | None:
    with _connect() as conn:
        return _get_portal(conn, token)


def _get_portal(conn, token):
    # Public review reads are limited to the grant and its version.
    row = conn.execute(
        """SELECT t.*, p.title, p.version AS latest, p.data_json
           FROM portals t JOIN projects p ON p.id = t.project_id
           WHERE t.token=? AND t.status!='revoked' AND t.expires_at>?""",
        (token, _now()),
    ).fetchone()
    if not row:
        return None
    snapshot = next(
        (s for s in json.loads(row["data_json"])["history"] if s.get("version") == row["version"]), None
    )
    if not snapshot:
        return None
    status = row["status"]
    if status == "pending" and (
        row["latest"] != row["version"]
        or snapshot.get("approved")
        or not snapshot.get("ready")
    ):
        status = "superseded"
    return {
        "token": row["token"],
        "project_id": row["project_id"],
        "title": row["title"],
        "version": row["version"],
        "status": status,
        "client_name": row["client_name"],
        "comment": row["comment"],
        "created_at": row["created_at"],
        "expires_at": row["expires_at"],
        "responded_at": row["responded_at"],
        "snapshot": snapshot,
    }


def respond_portal(
    token: str, action: str, client_name: str, comment: str, idem_key=None, fingerprint=None
) -> dict | None:
    from . import reliability
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM portals WHERE token=?", (token,)).fetchone()
        if not row:
            return None
        project = conn.execute(
            "SELECT * FROM projects WHERE id=?", (row["project_id"],)
        ).fetchone()
        if project is None:
            return None
        if row["status"] == "revoked" or row["expires_at"] <= _now():
            raise Conflict("This link is no longer pending. Reload to see the current status.")
        actor = hashlib.sha256(token.encode()).hexdigest()
        cached = reliability.replay(conn, actor, "portal_response", idem_key, fingerprint)
        if cached is not None:
            return dict(cached, _idempotent_replay=True)
        data = json.loads(project["data_json"])
        snap = data["history"][-1]
        current = Snapshot.model_validate(snap)
        if (
            row["status"] != "pending"
            or row["expires_at"] <= _now()
            or row["version"] != current.version
            or not current.ready
            or current.approved
        ):
            raise Conflict(
                "This link is no longer pending. Reload to see the current status."
            )
        responded_at = _now()
        status = "approved" if action == "approve" else "changes_requested"
        conn.execute(
            """UPDATE portals SET status=?,client_name=?,comment=?,responded_at=?
                        WHERE token=?""",
            (status, client_name.strip(), comment.strip(), responded_at, token),
        )
        # Older installations may have issued multiple links for the same version.
        conn.execute(
            "UPDATE portals SET status='superseded' WHERE project_id=? AND status='pending'",
            (project["id"],),
        )
        approved_version = None
        if action == "approve":
            snap.update(approved=responded_at, approvedBy=client_name.strip())
            if comment.strip():
                snap["approvalComment"] = comment.strip()
            approved_version = current.version
        conn.execute(
            """UPDATE projects SET data_json=?, approved_version=?, updated_at=?
                        WHERE id=?""",
            (
                json.dumps(data, ensure_ascii=False),
                approved_version,
                responded_at,
                project["id"],
            ),
        )
        result = _get_portal(conn, token)
        reliability.remember(conn, actor, "portal_response", idem_key, fingerprint, result, project["id"])
        return result


def _hash_password(password: str) -> str:
    return security.hash_password(password)


def _verify_password(password: str, stored: str) -> bool:
    if stored.startswith("$argon2"):
        return security.verify_password(password, stored)
    try:
        scheme, salt_hex, hash_hex = stored.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except ValueError:
        return False
    actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return hmac.compare_digest(actual, expected)


def _create_session(conn: sqlite3.Connection, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = (now + timedelta(days=7)).isoformat()
    conn.execute(
        "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (security.session_key(token), user_id, now.isoformat(), expires),
    )
    return token


def register_user(full_name: str, email: str, password: str) -> dict:
    clean_email = email.strip().lower()
    clean_name = full_name.strip()
    user_id = f"usr-{secrets.token_urlsafe(12)}"
    pw_hash = _hash_password(password)
    created_at = _now()
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        existing = conn.execute(
            "SELECT 1 FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if existing:
            raise Conflict("An account with this email already exists.")
        # Public signup never grants role-management privileges.
        role = "editor"
        conn.execute(
            "INSERT INTO users (id, full_name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (user_id, clean_name, clean_email, pw_hash, role, created_at),
        )
        token = _create_session(conn, user_id)
        conn.commit()
    return {
        "token": token,
        "user": {"id": user_id, "full_name": clean_name, "email": clean_email, "role": role},
    }


def login_user(email: str, password: str) -> dict | None:
    clean_email = email.strip().lower()
    with _connect() as conn:
        row = conn.execute(
            "SELECT id, full_name, email, password_hash, role FROM users WHERE email = ?",
            (clean_email,),
        ).fetchone()
        if not row or not _verify_password(password, row["password_hash"]):
            return None
        token = _create_session(conn, row["id"])
        conn.commit()
    return {
        "token": token,
        "user": {
            "id": row["id"],
            "full_name": row["full_name"],
            "email": row["email"],
            "role": row["role"],
        },
    }


def get_session_user(token: str) -> dict | None:
    if not token:
        return None
    token = security.session_key(token)
    with _connect() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.full_name, u.email, u.role, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        if not row:
            return None
        if datetime.fromisoformat(row["expires_at"]) <= datetime.now(timezone.utc):
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            conn.commit()
            return None
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "role": row["role"],
    }


def update_user_role(email: str, role: str) -> dict | None:
    clean_email = email.strip().lower()
    with _connect() as conn:
        cur = conn.execute(
            "UPDATE users SET role = ? WHERE email = ?", (role, clean_email)
        )
        conn.commit()
        if cur.rowcount == 0:
            return None
        row = conn.execute(
            "SELECT id, full_name, email, role FROM users WHERE email = ?",
            (clean_email,),
        ).fetchone()
    return dict(row) if row else None


def delete_session(token: str) -> None:
    if not token:
        return
    token = security.session_key(token)
    with _connect() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        conn.commit()


def create_password_reset(email: str) -> str | None:
    clean_email = email.strip().lower()
    with _connect() as conn:
        row = conn.execute(
            "SELECT id FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if not row:
            return None
        token = secrets.token_urlsafe(16)
        now = datetime.now(timezone.utc)
        expires = (now + timedelta(hours=1)).isoformat()
        conn.execute(
            "INSERT INTO password_resets (token, user_id, created_at, expires_at, used) VALUES (?, ?, ?, ?, 0)",
            (token, row["id"], now.isoformat(), expires),
        )
        conn.commit()
        return token


def reset_password_with_token(token: str, new_password: str) -> bool:
    pw_hash = _hash_password(new_password)
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT user_id, expires_at, used FROM password_resets WHERE token = ?",
            (token.strip(),),
        ).fetchone()
        if not row or row["used"]:
            return False
        if datetime.fromisoformat(row["expires_at"]) <= datetime.now(timezone.utc):
            return False
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (pw_hash, row["user_id"]),
        )
        conn.execute(
            "UPDATE password_resets SET used = 1 WHERE user_id = ?", (row["user_id"],)
        )
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (row["user_id"],))
        conn.commit()
        return True


def change_user_password(
    user_id: str, current_password: str, new_password: str
) -> bool:
    with _connect() as conn:
        row = conn.execute(
            "SELECT password_hash FROM users WHERE id = ?", (user_id,)
        ).fetchone()
        if not row or not _verify_password(current_password, row["password_hash"]):
            return False
        pw_hash = _hash_password(new_password)
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?", (pw_hash, user_id)
        )
        conn.commit()
        return True
