import psycopg
from . import intake
import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from . import job_queue, reliability
import math
from . import ai_runtime
import os
import time
import sqlite3
from collections import defaultdict, deque
from . import telemetry as ops
from fastapi import FastAPI, Request, BackgroundTasks
from . import mail, files
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from .static_assets import FrontendAssets, IMMUTABLE
from .contracts import (
    ROOT,
    Analysis, Advice, Suggestion,
    Analyze,
    AuthResponse,
    ChangePasswordRequest,
    Check,
    ForgotPasswordRequest,
    LoginRequest,
    PortalCreate,
    PortalRespond,
    ProjectSave,
    Readiness,
    RegisterRequest,
    ResetPasswordRequest,
    RoleUpdate,
    ScopeCreepRequest,
    ScopeCreepResponse,
    readiness,
    readiness_score,
)
from .provider import ANALYSIS_SECONDS, ProviderError, fixture, analyze_live, detect_scope_creep
from . import security, storage



@asynccontextmanager
async def lifespan(app):
    if not reliability.distributed() and os.getenv("REQUIRE_POSTGRES") != "true":
        def initialize_local():
            storage._connect().close()
        await asyncio.to_thread(initialize_local)
    worker = asyncio.create_task(job_queue.worker_loop(execute_job)) if os.getenv("AI_JOB_WORKER", "embedded") != "external" else None
    try:
        yield
    finally:
        if worker:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)


app = FastAPI(title="ScopeWise", version="0.1.0", lifespan=lifespan)
app.include_router(files.router)


@app.exception_handler(files.BotoCoreError)
@app.exception_handler(files.ClientError)
async def object_store_error(_, exc):
    return error(503, "file_storage", "Attachment storage unavailable. Try again.")


BODY_LIMIT = 128 * 1024
recent = deque()
rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def mode():
    name = os.getenv("APP_MODE", "fixture")
    if name == "live" and not ops.enabled("LIVE_AI"):
        return "manual"
    return name if name in ("fixture", "live", "manual") else "manual"


def error(status, code, message, retry=False, headers=None):
    return JSONResponse(
        {"code": code, "message": message, "retryable": retry},
        status_code=status,
        headers={"Cache-Control":"no-store", **(headers or {})},
    )


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method == "POST":
        # Project saves carry multiple complete snapshots, each bounded by Check.
        limit = 4 * 1024 * 1024 if request.url.path == "/v1/projects" else BODY_LIMIT
        if request.url.path == "/v1/intake" or request.url.path.endswith("/files"):
            limit = 6 * 1024 * 1024
        size = 0
        chunks = []
        async for chunk in request.stream():
            size += len(chunk)
            if size > limit:
                return error(
                    413,
                    "too_large",
                    f"Request exceeds {limit // 1024} KiB. Copy your work before shortening it.",
                )
            chunks.append(chunk)
        # Reconstruct the bounded body for FastAPI after the streaming limit.
        request._body = b"".join(chunks)
        ip = request.client.host if request.client else "unknown"
        bucket, limit, code, message = None, 0, "rate_limited", ""
        if request.url.path.startswith("/v1/auth/"):
            fwd = request.headers.get("cf-connecting-ip") or request.headers.get(
                "x-forwarded-for", ""
            ).split(",")[0].strip()
            ip = fwd or ip
            acct = ""
            try:
                parsed = json.loads(request._body)
                if isinstance(parsed, dict) and isinstance(parsed.get("email"), str):
                    acct = parsed["email"].strip().lower()[:160]
            except Exception:
                pass
            bucket_key = f"auth:{ip}:{acct}" if acct else f"auth:{ip}"
            bucket, limit, message = reliability.digest(bucket_key), 10, "Too many authentication attempts. Wait a minute."
        elif request.url.path.startswith("/v1/portal/") and request.url.path.endswith("/respond"):
            bucket, limit, message = f"portal:{ip}", 20, "Too many portal submissions. Wait a minute."
        if bucket:
            try:
                if reliability.distributed():
                    allowed = await asyncio.to_thread(reliability.allow_rate, bucket, limit)
                else:
                    entries = rate_buckets[bucket]
                    now = time.monotonic()
                    while entries and entries[0] < now - 60:
                        entries.popleft()
                    allowed = len(entries) < limit
                    if allowed:
                        entries.append(now)
                if not allowed:
                    return error(429, code, message, True, {"Retry-After":"60"})
            except (sqlite3.Error, psycopg.Error, OSError):
                return error(503, "storage_unavailable", "Service storage unavailable. Try again.", True)
    response = await call_next(request)
    response.headers.update(
        {
            # Only successful, fingerprinted public static assets may be cached.
            # Auth, client approvals, projects and API errors remain no-store.
            "Cache-Control": (
                IMMUTABLE
                if request.url.path.startswith("/assets/")
                and response.status_code in (200, 206, 304)
                and response.headers.get("Cache-Control") == IMMUTABLE
                else "no-store"
            ),
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
        }
    )
    if (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "") == "https"
    ):
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
    return response


app.add_middleware(ops.Observe)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("ALLOWED_ORIGIN", "http://localhost:5173")],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization", "Prefer", "Idempotency-Key"],
    expose_headers=["Retry-After", "X-Job-Complete", "X-Request-ID"],
)


@app.exception_handler(storage.Conflict)
async def conflict(_, exc):
    return error(409, "conflict", str(exc))


@app.exception_handler(sqlite3.Error)
@app.exception_handler(psycopg.Error)
async def storage_unavailable(_, exc):
    return error(
        503,
        "storage_unavailable",
        "Project storage is unavailable. Please retry.",
        True,
    )


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    if request.url.path.startswith("/v1/auth"):
        detail = exc.errors()[0].get("msg", "") if exc.errors() else ""
        msg = detail.replace("Value error, ", "") if detail else "Check your email and password."
        return error(422, "invalid_auth_input", msg)
    if request.url.path.startswith("/v1/projects"):
        return error(
            422,
            "invalid_project",
            "Check the project details, evidence and history (maximum 30 versions).",
        )
    return error(
        422,
        "invalid_input",
        "Check the input limits, priority, message order and exact source quotes.",
    )


SESSION_COOKIE = "scopewise_session"


def _auth_json_response(
    auth_data: dict, request: Request, status_code: int = 200
) -> JSONResponse:
    res = JSONResponse(auth_data, status_code=status_code)
    res.set_cookie(value=auth_data["token"], **security.cookie_options(request))
    return res


@app.post("/v1/auth/register", response_model=AuthResponse)
def auth_register(data: RegisterRequest, request: Request):
    auth_data = storage.register_user(data.full_name, data.email, data.password)
    return _auth_json_response(auth_data, request, status_code=201)


@app.post("/v1/auth/login", response_model=AuthResponse)
def auth_login(data: LoginRequest, request: Request):
    auth_data = storage.login_user(data.email, data.password)
    if not auth_data:
        return error(401, "invalid_credentials", "Invalid email or password.")
    return _auth_json_response(auth_data, request)


@app.get("/v1/auth/me")
def auth_me(request: Request, optional: bool = False):
    token = security.token_for(request)
    # The public page can request an anonymous session check. Protected
    # endpoints and the default /me contract still require authentication.
    user = storage.get_session_user(token) if token else None
    if not user and optional:
        return {"user": None}
    if not user:
        return error(401, "unauthorized", "Please log in to continue.")
    return {"user": user}


@app.post("/v1/auth/logout")
def auth_logout(request: Request):
    token = security.token_for(request)
    if token:
        storage.delete_session(token)
    res = JSONResponse({"ok": True})
    res.delete_cookie(key=SESSION_COOKIE, path="/")
    return res


@app.post("/v1/auth/forgot-password")
def auth_forgot_password(data: ForgotPasswordRequest, tasks: BackgroundTasks):
    if not mail.configured():
        return error(503, "mail_unavailable", "Email recovery is unavailable. Contact your workspace operator.")
    code = storage.create_password_reset(data.email)
    if code:
        tasks.add_task(mail.deliver, data.email, "Reset your ScopeWise password",
            f"Enter this single-use code in ScopeWise within one hour.\n\n{code}\n\nIgnore this message if you did not request it.")
    return {
        "ok": True,
        "message": "If an account exists for that email, password reset instructions have been prepared.",
    }


@app.post("/v1/auth/reset-password")
def auth_reset_password(data: ResetPasswordRequest):
    if not storage.reset_password_with_token(data.token, data.new_password):
        return error(400, "invalid_reset_token", "Invalid or expired reset code.")
    return {"ok": True, "message": "Password updated. You can now log in."}


@app.post("/v1/auth/change-password")
def auth_change_password(data: ChangePasswordRequest, request: Request):
    token = security.token_for(request)
    user = storage.get_session_user(token or "")
    if not user:
        return error(401, "unauthorized", "Please log in to continue.")
    if not storage.change_user_password(
        user["id"], data.current_password, data.new_password
    ):
        return error(400, "invalid_password", "Current password is incorrect.")
    return {"ok": True, "message": "Password updated."}


app.add_api_route("/v1/ops/metrics", ops.metrics, methods=["GET"], include_in_schema=False)


@app.get("/live")
async def live():
    return {"alive": True}


@app.get("/ready")
def ready():
    if reliability.distributed() and not os.getenv("SESSION_SECRET"):
        return error(503, "configuration", "A shared SESSION_SECRET is required.")
    try:
        with storage._connect() as conn:
            conn.execute("SELECT id FROM projects LIMIT 1")
            conn.execute("SELECT id FROM users LIMIT 1")
    except (sqlite3.Error, psycopg.Error, OSError):
        return error(503, "storage", "Project storage unavailable.")
    return {"ready": True}


@app.get("/health")
def health():
    m = mode()
    has_gemini = bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"))
    has_fallback = bool(
        os.getenv("GROK_API_KEY")
        or os.getenv("XAI_API_KEY")
        or os.getenv("GROQ_API_KEY")
    )
    live_ready = m != "live" or has_gemini or has_fallback
    return {
        "status": "ok",
        "mode": m,
        "live_ready": live_ready,
        "fallback_configured": has_fallback,
        "invitations": bool(mail.invitation_origin()),
    }


@app.post("/v1/auth/role")
def auth_role(data: RoleUpdate, request: Request):
    denied = security.check_rbac(request, "admin")
    if denied:
        return error(*denied)
    updated = storage.update_user_role(data.email, data.role)
    if not updated:
        return error(404, "not_found", "User not found.")
    return {"user": updated}


@app.post("/v1/check", response_model=Readiness)
def check(data: Check):
    return readiness(data)


def ai_limit(uid):
    """Charge both quotas together, only after authenticating the caller."""
    personal = ("ai:" + uid, 8)
    if reliability.distributed():
        allowed = reliability.allow_rate("ai", 20, personal)
    else:
        now = time.monotonic()
        limits = ((recent, 20), (rate_buckets[personal[0]], personal[1]))
        for entries, _ in limits:
            while entries and entries[0] <= now - 60:
                entries.popleft()
        allowed = all(len(entries) < maximum for entries, maximum in limits)
        if allowed:
            for entries, _ in limits:
                entries.append(now)
    if not allowed:
        return error(429, "busy", "Analysis is busy. Wait a minute or review manually.", True,
                     {"Retry-After": "60"})


async def check_ai_limit(request):
    if mode() == "live":
        if reliability.distributed():
            return await asyncio.to_thread(ai_limit, request.state.uid)
        return ai_limit(request.state.uid)


@app.post("/v1/intake")
async def import_message(data: intake.Upload, request: Request):
    denied = security.check_rbac(request, "analyze")
    if denied:
        return error(*denied)
    limited = await check_ai_limit(request)
    if limited:
        return limited
    try:
        draft = (await asyncio.to_thread(intake.extract, data, mode() == "live")).strip()
        if not draft:
            raise ValueError()
    except Exception:
        return error(422, "import_failed", "Cannot extract this file. Check the format, readable text and server tools. Audio needs live Gemini.")
    return {"text": draft[:20000], "truncated": len(draft) > 20000}


IMPACT_PROVIDER_SECONDS = 9


@app.post("/v1/impact")
async def impact(data: Advice, request: Request):
    denied = security.check_rbac(request, "analyze")
    if denied:
        return error(*denied)
    limited = await check_ai_limit(request)
    if limited:
        return limited
    if prefers_async(request) and mode() == "live":
        return await submit_job(request, "impact", data)
    return await impact_response(data, request.state.uid, mode())


async def impact_response(data, uid, app_mode):
    from .provider import attempt, backup_name, gemini, grok

    async def generate_reply():
        payload = dict(data.model_dump(), extra=data.rate * data.hours,
                       total=data.base + data.rate * data.hours)
        for name, generate in (("gemini", gemini), (backup_name(), grok)):
            try:
                raw = await attempt(name, generate, "impact", payload, IMPACT_PROVIDER_SECONDS)
                return Suggestion.model_validate_json(raw)
            except (ValueError, ProviderError):
                continue
        raise ProviderError()

    if app_mode == "live":
        try:
            return await ai_runtime.shared(uid, "impact", data, generate_reply)
        except ProviderError:
            if wait := (await ai_runtime.coordinated(ai_runtime.remaining, backup_name()) or await ai_runtime.coordinated(ai_runtime.remaining, "gemini")):
                return provider_busy(wait)
    return error(503, "unavailable", "AI unavailable. Use the editable estimate and reply.")


def provider_busy(wait):
    seconds = max(1, math.ceil(wait))
    return error(429, "busy", f"AI is busy. Retry in {seconds} seconds or review manually.",
                 True, {"Retry-After": str(seconds)})


@app.post("/v1/scope-creep", response_model=ScopeCreepResponse)
async def scope_creep(data: ScopeCreepRequest, request: Request, rules_only: bool = False):
    denied = security.check_rbac(request, "analyze")
    if denied:
        return error(*denied)
    if rules_only or mode() != "live":
        return await detect_scope_creep(data, live=False)
    limited = await check_ai_limit(request)
    if limited:
        return limited
    return await ai_runtime.shared(request.state.uid, "scope", data,
                                   lambda: detect_scope_creep(data, live=True))


@app.get("/v1/projects")
def projects_list(request: Request):
    denied = security.check_rbac(request, "read")
    if denied:
        return error(*denied)
    return storage.list_projects(request.state.uid)


@app.post("/v1/projects")
def projects_save(data: ProjectSave, request: Request):
    denied = security.check_rbac(request, "write")
    if denied:
        return error(*denied)
    key = request.headers.get("Idempotency-Key")
    if not reliability.valid_key(key):
        return error(400, "invalid_key", "Invalid request key.")
    latest = data.history[-1]
    score_info = readiness_score(latest.decisions)
    return storage.save_project(
        owner=request.state.uid,
        project_id=data.id,
        title=data.title,
        client_name=data.client_name,
        client_email=data.client_email,
        history=[s.model_dump(exclude_unset=True) for s in data.history],
        score=score_info["score"],
        ready=latest.ready,
        version=latest.version,
        idem_key=key, fingerprint=reliability.digest(data.model_dump(mode="json")),
    )


@app.get("/v1/projects/{project_id}")
def projects_get(project_id: str, request: Request):
    denied = security.check_rbac(request, "read")
    if denied:
        return error(*denied)
    proj = storage.get_project(project_id, request.state.uid)
    if not proj:
        return error(404, "not_found", "Project not found.")
    return proj


@app.delete("/v1/projects/{project_id}")
def projects_delete(project_id: str, request: Request):
    denied = security.check_rbac(request, "delete")
    if denied:
        return error(*denied)
    if not storage.delete_project(project_id, request.state.uid):
        return error(404, "not_found", "Project not found.")
    files.cleanup()
    return {"deleted": True}


@app.post("/v1/projects/{project_id}/portal")
def portal_create(project_id: str, data: PortalCreate, request: Request):
    denied = security.check_rbac(request, "portal")
    if denied:
        return error(*denied)
    portal = storage.create_portal(project_id, data.version, request.state.uid, data.days)
    if not portal:
        return error(404, "not_found", "Project or version not found.")
    return portal


@app.post("/v1/projects/{project_id}/invite/{token}")
def invite(project_id: str, token: str, request: Request):
    import hashlib
    denied = security.check_rbac(request, "portal")
    if denied:
        return error(*denied)
    project = storage.get_project(project_id, request.state.uid)
    if not project or not any(p["token"] == token and p["status"] == "pending"
                              and p["version"] == project["version"] for p in project["portals"]):
        return error(404, "missing", "Pending review not found.")
    origin = mail.invitation_origin()
    if not origin:
        return error(503, "unavailable", "Set up hosted email first.")
    recipient = project["client_email"]
    if not recipient:
        return error(422, "email", "Save a client email first.")
    now = time.monotonic()
    bucket = rate_buckets["invite:" + request.state.uid]
    while bucket and now - bucket[0] >= 3600:
        bucket.popleft()
    if len(bucket) >= 10:
        return error(429, "limited", "Invitation limit reached. Try again later.")
    bucket.append(now)
    key = hashlib.sha256((token + ":" + recipient).encode()).hexdigest()
    body = (f"Please review version {project['version']} of the brief on ScopeWise. "
            f"This link is private.\n\n{origin}/?portal={token}\n\n"
            "If you did not expect this invitation, ignore it.")
    if not mail.deliver(recipient, "ScopeWise review invitation", body, key=key):
        return error(502, "send_failed", "Email was not confirmed. Check the address or copy the link.")
    return {"accepted": True}


@app.post("/v1/portal/{token}/revoke")
def revoke_portal(token: str, request: Request):
    denied = security.check_rbac(request, "portal")
    if denied:
        return error(*denied)
    if not storage.revoke(token, request.state.uid):
        return error(404, "not_found", "No pending review found.")
    return {"revoked": True}


@app.get("/v1/portal/{token}")
def portal_get(token: str):
    portal = storage.get_portal(token)
    if not portal:
        return error(404, "not_found", "Approval link not found.")
    return portal


@app.post("/v1/portal/{token}/respond")
def portal_respond(token: str, data: PortalRespond, tasks: BackgroundTasks, request: Request):
    key = request.headers.get("Idempotency-Key")
    if not reliability.valid_key(key):
        return error(400, "invalid_key", "Invalid request key.")
    notes = [data.comment.strip()]
    for field, item in data.items.items():
        if item.verdict == "Revise" and data.action == "approve":
            return error(422, "review", "Request changes to submit a revision.")
        notes.append(f"{field} · {item.verdict} — {item.note.strip()}")
    comment = "\n".join(notes).strip()
    if len(comment) > 2000:
        return error(422, "review", "Keep all notes together under 2,000 characters.")
    portal = storage.respond_portal(token, data.action, data.client_name, comment, key,
                                    reliability.digest(data.model_dump(mode="json")))
    if not portal:
        return error(404, "not_found", "Approval link not found.")
    if portal.pop("_idempotent_replay", False):
        return portal
    recipient = storage.project_email(portal["project_id"])
    if recipient:
        tasks.add_task(mail.deliver, recipient, "ScopeWise review update",
            f"Version {portal['version']} of {portal['title']} was reviewed. Status is {portal['status'].replace('_',' ')}. Open Projects to see the response.")
    return portal


@app.post("/v1/analyze", response_model=Analysis)
async def analyze(data: Analyze, request: Request):
    denied = security.check_rbac(request, "analyze")
    if denied:
        return error(*denied)
    limited = await check_ai_limit(request)
    if limited:
        return limited
    if prefers_async(request) and mode() == "live":
        return await submit_job(request, "analyze", data)
    return await analyze_response(data, request.state.uid, mode())


async def analyze_response(data, uid, app_mode):
    try:
        if app_mode == "manual":
            raise ProviderError(
                "Manual mode is active. Review the source and enter decisions."
            )
        if app_mode == "fixture":
            return fixture(data)
        return await asyncio.wait_for(
            ai_runtime.shared(uid, "analyze", data, lambda: analyze_live(data)),
            timeout=ANALYSIS_SECONDS,
        )
    except ProviderError as exc:
        if exc.status == 429 and exc.delay:
            return provider_busy(exc.delay)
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


def prefers_async(request):
    return "respond-async" in request.headers.get("Prefer", "").lower()


async def submit_job(request, operation, data):
    key = request.headers.get("Idempotency-Key")
    if not reliability.valid_key(key):
        return error(400, "invalid_key", "Invalid request key.")
    try:
        job_id = await asyncio.to_thread(job_queue.enqueue, request.state.uid, operation,
                                         key or uuid.uuid4().hex, data.model_dump(mode="json"), mode())
    except job_queue.Busy:
        return error(429,"busy","Analysis queue is busy. Please retry shortly.",True,{"Retry-After":"10"})
    return JSONResponse({"job_id":job_id,"status":"queued"}, status_code=202, headers={"Retry-After":"1"})


@app.get("/v1/jobs/{job_id}")
async def job_status(job_id: str, request: Request):
    denied = security.check_rbac(request, "analyze")
    if denied:
        return error(*denied)
    job = await asyncio.to_thread(job_queue.read, request.state.uid, job_id)
    if not job:
        return error(404,"not_found","Analysis expired or not found. Please retry.")
    if not job["result"]:
        return JSONResponse({"job_id":job_id,"status":job["status"]},status_code=202,headers={"Retry-After":"1"})
    status, data, headers = json.loads(job["result"])
    return JSONResponse(data,status_code=status,headers={**headers, "X-Job-Complete": "1"})


async def execute_job(job):
    if job["operation"] == "analyze":
        result = await analyze_response(Analyze.model_validate_json(job["payload"]),job["owner_id"],job["mode"])
    elif job["operation"] == "impact":
        result = await impact_response(Advice.model_validate_json(job["payload"]),job["owner_id"],job["mode"])
    else:
        raise ValueError("Unknown job operation")
    if isinstance(result, JSONResponse):
        headers = {"Retry-After":result.headers["Retry-After"]} if "Retry-After" in result.headers else {}
        return result.status_code,json.loads(result.body),headers
    return 200,result.model_dump(mode="json"),{}


if (ROOT / "web/dist/index.html").is_file():
    app.mount("/", FrontendAssets(directory=ROOT / "web/dist", html=True), name="web")
