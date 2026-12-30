"""Argon2id password hashing, database-backed HttpOnly cookies, and RBAC helpers."""

import os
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


def require_auth() -> bool:
    return os.getenv("REQUIRE_AUTH", "true").lower() != "false" or os.getenv("APP_MODE") == "live"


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
        if require_auth() or token or permission == "admin":
            return 401, "unauthorized", "Authentication required."
        request.state.uid = "demo"
        return None
    request.state.uid = user["id"]
    if permission not in ROLE_PERMISSIONS.get(user["role"], set()):
        return 403, "forbidden", "Your current role does not allow this operation."
    return None
