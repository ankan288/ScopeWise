"""Argon2id password hashing, signed HttpOnly cookies, and RBAC helpers."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Literal

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Request

Role = Literal["owner", "editor", "viewer"]

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "owner": {"read", "write", "analyze", "portal", "delete", "admin"},
    "editor": {"read", "write", "analyze", "portal"},
    "viewer": {"read"},
}

SESSION_COOKIE = "scopewise_session"
_PROCESS_SECRET = secrets.token_urlsafe(32)
_HASHER = PasswordHasher(
    type=Type.ID,
    time_cost=3,
    memory_cost=65536,
    parallelism=2,
)


def _secret() -> bytes:
    return (os.getenv("SESSION_SECRET") or _PROCESS_SECRET).encode("utf-8")


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _HASHER.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _HASHER.verify(stored_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def sign_session(user_id: str, email: str, role: Role, ttl: int = 86400) -> str:
    payload = json.dumps(
        {"uid": user_id, "email": email, "role": role, "exp": int(time.time()) + ttl},
        separators=(",", ":"),
    ).encode("utf-8")
    body = _b64e(payload)
    sig = _b64e(hmac.new(_secret(), body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{sig}"


def verify_session(token: str | None) -> dict | None:
    if not token or "." not in token:
        return None
    try:
        body, sig = token.split(".", 1)
        expected = _b64e(
            hmac.new(_secret(), body.encode("ascii"), hashlib.sha256).digest()
        )
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(_b64d(body))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        if data.get("role") not in ROLE_PERMISSIONS:
            return None
        return data
    except Exception:
        return None


def cookie_options(request: Request) -> dict:
    is_https = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "") == "https"
        or os.getenv("COOKIE_SECURE", "").lower() == "true"
    )
    return {
        "key": SESSION_COOKIE,
        "httponly": True,
        "samesite": "lax",
        "secure": is_https,
        "max_age": 86400,
        "path": "/",
    }


def require_auth() -> bool:
    return os.getenv("REQUIRE_AUTH", "false").lower() == "true"


def check_rbac(request: Request, permission: str) -> tuple[int, str, str] | None:
    """Return (status, code, message) if denied, or None if permitted."""
    token = request.cookies.get(SESSION_COOKIE)
    session = verify_session(token)
    if session is None:
        if require_auth():
            return (401, "unauthorized", "Authentication required.")
        return None
    role = session["role"]
    if permission not in ROLE_PERMISSIONS.get(role, set()):
        return (403, "forbidden", f"Role '{role}' lacks '{permission}' permission.")
    return None
