"""Argon2id password hashing, database-backed HttpOnly cookies, and RBAC helpers."""

import os
import hmac
import secrets
import sqlite3
from typing import Literal

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Request

Role = Literal["owner", "editor", "viewer"]

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "owner": {"read", "write", "analyze", "portal", "delete", "admin"},
    "editor": {"read", "write", "analyze", "portal", "delete"},
    "viewer": {"read"},
}

SESSION_COOKIE = "scopewise_session"
_HASHER = PasswordHasher(
    type=Type.ID,
    time_cost=3,
    memory_cost=65536,
    parallelism=2,
)


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _HASHER.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _HASHER.verify(stored_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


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


# Local sessions expire on restart unless the operator supplies a persistent secret.
_PROCESS_SECRET = secrets.token_bytes(32)


def session_key(token: str) -> str:
    configured = os.getenv("SESSION_SECRET")
    if not configured and os.getenv("DATABASE_URL"):
        raise sqlite3.OperationalError("Shared SESSION_SECRET is required")
    secret = configured.encode() if configured else _PROCESS_SECRET
    return hmac.digest(secret, token.encode(), "sha256").hex()


def token_for(request: Request):
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.cookies.get(SESSION_COOKIE)


def check_rbac(request: Request, permission: str):
    from . import storage
    token = token_for(request)
    user = storage.get_session_user(token or "")
    if not user:
        return 401, "unauthorized", "Authentication required."
    request.state.uid = user["id"]
    if permission not in ROLE_PERMISSIONS.get(user["role"], set()):
        return 403, "forbidden", "Your current role does not allow this operation."
    return None
