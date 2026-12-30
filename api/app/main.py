import asyncio
import os
import time
from collections import deque
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from .contracts import (
    ROOT,
    Analysis,
    Analyze,
    Check,
    Decision,
    PortalCreate,
    PortalRespond,
    ProjectSave,
    Readiness,
    ScopeCreepRequest,
    ScopeCreepResponse,
    readiness,
    readiness_score,
)
from .provider import ProviderError, fixture, analyze_live, detect_scope_creep
from . import storage

load_dotenv(ROOT / "api/.env")
app = FastAPI(title="ScopeWise", version="0.1.0")
BODY_LIMIT = 128 * 1024
recent = deque()


def mode():
    name = os.getenv("APP_MODE", "fixture")
    return name if name in ("fixture", "live", "manual") else "manual"


def error(status, code, message, retry=False, headers=None):
    return JSONResponse(
        {"code": code, "message": message, "retryable": retry},
        status_code=status,
        headers=headers,
    )


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method == "POST":
        size = 0
        chunks = []
        async for chunk in request.stream():
            size += len(chunk)
            if size > BODY_LIMIT:
                return error(
                    413,
                    "too_large",
                    "Request exceeds 128 KiB. Copy your work before shortening it.",
                )
            chunks.append(chunk)
        # Reconstruct the bounded body for FastAPI after the streaming limit.
        request._body = b"".join(chunks)
        if request.url.path == "/v1/analyze" and mode() == "live":
            now = time.monotonic()
            while recent and recent[0] < now - 60:
                recent.popleft()
            if len(recent) >= 20:
                return error(
                    429,
                    "busy",
                    "Analysis is busy. Wait a minute or review manually.",
                    True,
                    {"Retry-After": "60"},
                )
            recent.append(now)
    response = await call_next(request)
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
        }
    )
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("ALLOWED_ORIGIN", "http://localhost:5173")],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=["Retry-After"],
)


@app.exception_handler(RequestValidationError)
async def invalid(_, exc):
    return error(
        422,
        "invalid_input",
        "Check the input limits, priority, message order and exact source quotes.",
    )


@app.get("/health")
def health():
    return {"status": "ok", "mode": mode()}


@app.post("/v1/check", response_model=Readiness)
def check(data: Check):
    return readiness(data)


@app.post("/v1/scope-creep", response_model=ScopeCreepResponse)
async def scope_creep(data: ScopeCreepRequest):
    return await detect_scope_creep(data, live=(mode() == "live"))


@app.get("/v1/projects")
def projects_list():
    return storage.list_projects()


@app.post("/v1/projects")
def projects_save(data: ProjectSave):
    latest = data.history[-1]
    decisions = [Decision.model_validate(d) for d in latest.get("decisions", [])]
    score_info = readiness_score(decisions)
    approved_versions = [
        s.get("version") for s in data.history if s.get("approved")
    ]
    return storage.save_project(
        project_id=data.id,
        title=data.title,
        client_name=data.client_name,
        client_email=data.client_email,
        history=data.history,
        score=score_info["score"],
        ready=bool(latest.get("ready", False)),
        version=int(latest.get("version", len(data.history))),
        approved_version=approved_versions[-1] if approved_versions else None,
    )


@app.get("/v1/projects/{project_id}")
def projects_get(project_id: str):
    proj = storage.get_project(project_id)
    if not proj:
        return error(404, "not_found", "Project not found.")
    return proj


@app.delete("/v1/projects/{project_id}")
def projects_delete(project_id: str):
    if not storage.delete_project(project_id):
        return error(404, "not_found", "Project not found.")
    return {"deleted": True}


@app.post("/v1/projects/{project_id}/portal")
def portal_create(project_id: str, data: PortalCreate):
    portal = storage.create_portal(project_id, data.version)
    if not portal:
        return error(404, "not_found", "Project or version not found.")
    return portal


@app.get("/v1/portal/{token}")
def portal_get(token: str):
    portal = storage.get_portal(token)
    if not portal:
        return error(404, "not_found", "Approval link not found.")
    return portal


@app.post("/v1/portal/{token}/respond")
def portal_respond(token: str, data: PortalRespond):
    portal = storage.respond_portal(
        token, data.action, data.client_name, data.comment
    )
    if not portal:
        return error(404, "not_found", "Approval link not found.")
    return portal


@app.post("/v1/analyze", response_model=Analysis)
async def analyze(data: Analyze):
    try:
        if mode() == "manual":
            raise ProviderError(
                "Manual mode is active. Review the source and enter decisions."
            )
        if mode() == "fixture":
            return fixture(data)
        return await asyncio.wait_for(analyze_live(data), timeout=40)
    except ProviderError as exc:
        return error(503, "analysis_unavailable", exc.message, exc.retry)
    except (TimeoutError, asyncio.TimeoutError):
        return error(
            503,
            "analysis_unavailable",
            "Analysis timed out. Your draft is unchanged.",
            True,
        )
    except Exception:
        # SDK errors and validation exceptions may contain confidential input.
        return error(
            503,
            "analysis_unavailable",
            "Analysis could not be verified. Review the source manually.",
        )


if (ROOT / "web/dist/index.html").is_file():
    app.mount("/", StaticFiles(directory=ROOT / "web/dist", html=True), name="web")
