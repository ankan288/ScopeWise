"""Per-worker, bounded telemetry. Never record paths, request data or exception messages."""
import asyncio
from collections import defaultdict, deque
import hmac
import json
import logging
import math
import os
from threading import Lock
import time
import uuid

from pathlib import Path
from dotenv import load_dotenv
from fastapi import Request
from fastapi.responses import JSONResponse
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
logger = logging.getLogger("uvicorn.error")
provider = TracerProvider(resource=Resource.create({"service.name": "scopewise-api"}))
if os.getenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT") or os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT"):
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(timeout=5)))
tracer = provider.get_tracer("scopewise")
AI = {"/v1/analyze", "/v1/impact", "/v1/scope-creep"}
WINDOW = 300
samples = defaultdict(lambda: deque(maxlen=2048))
errors = deque(maxlen=50)
lock = Lock()


def enabled(name):
    return os.getenv("FEATURE_" + name, "true").strip().lower() in {"1", "true", "yes", "on"}


def event(kind, **fields):
    tid = trace.get_current_span().get_span_context().trace_id
    if tid:
        fields.setdefault("trace_id", format(tid, "032x"))
    logger.info(json.dumps({"event": kind, **fields}, separators=(",", ":")))


def stats(rows, now):
    while rows and rows[0][0] <= now - WINDOW:
        rows.popleft()
    times = sorted(r[1] for r in rows)
    return {"count": len(times), "errors_5xx": sum(r[2] >= 500 for r in rows),
            "p95_ms": times[math.ceil(len(times) * .95) - 1] if times else None}


def metrics(request: Request):
    token = os.getenv("METRICS_TOKEN", "")
    headers = {"Cache-Control": "no-store"}
    auth = request.headers.get("authorization", "").encode()
    if not token or not hmac.compare_digest(auth, ("Bearer " + token).encode()):
        return JSONResponse({"detail": "Not found"}, status_code=404, headers=headers)
    with lock:
        now = time.monotonic()
        result = {k: stats(v, now) for k, v in samples.items()}
        recent = list(errors)
    return JSONResponse({"window_seconds": WINDOW, "routes": result, "recent_errors": recent},
                        headers=headers)


def timeout_seconds(path):
    if path in {"/ready", "/live", "/health"}:
        return 10
    try:
        value = float(os.getenv("API_TIMEOUT_SECONDS", "40"))
        if math.isfinite(value) and value > 0:
            return value
    except ValueError:
        pass
    return 40


def record_job(span, created_at, status):
    # Measure the wait plus provider work, separately from HTTP 202 timings.
    elapsed = round(max(0, time.time() - created_at) * 1000, 2)
    if status >= 500:
        span.set_status(trace.StatusCode.ERROR)
    with lock:
        now = time.monotonic()
        samples["ai_jobs"].append((now, elapsed, status))
        summary = stats(samples["ai_jobs"], now)
    event("ai_job", status=status, elapsed_ms=elapsed, p95_ms=summary["p95_ms"])


def record(route, status, duration, request_id, trace_id, reason):
    fields = dict(route=route, status=status, elapsed_ms=duration, request_id=request_id,
                  trace_id=trace_id)
    with lock:
        now = time.monotonic()
        groups = ["api", route]
        if route in AI:
            groups.append("ai")
        for group in groups:
            samples[group].append((now, duration, status))
        summary = stats(samples[route], now)
        if status >= 500:
            fields["error_type"] = reason or "http_" + str(status)
            errors.append({**fields, "timestamp": int(time.time())})
    event("http_request", **fields, p95_ms=summary["p95_ms"], sample_count=summary["count"])


class Observe:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if scope["type"] != "http" or not (path.startswith("/v1/") or path in {"/health", "/ready", "/live"}):
            return await self.app(scope, receive, send)
        start = time.monotonic()
        request_id = uuid.uuid4().hex
        method = scope["method"] if scope["method"] in {"GET", "POST", "DELETE", "OPTIONS", "HEAD"} else "OTHER"
        status, started, reason = 500, False, None
        with tracer.start_as_current_span("HTTP " + method, kind=trace.SpanKind.SERVER,
                                          record_exception=False, set_status_on_exception=False) as span:
            tid = format(span.get_span_context().trace_id, "032x")

            async def forward(message):
                nonlocal started, status
                if message["type"] == "http.response.start":
                    started, status = True, message["status"]
                    message.setdefault("headers", []).append((b"x-request-id", request_id.encode()))
                    # Do not interrupt the response body or a post-response notification.
                    deadline.reschedule(None)
                await send(message)

            try:
                if hasattr(asyncio, "timeout"):
                    async with asyncio.timeout(timeout_seconds(path)) as deadline:
                        await self.app(scope, receive, forward)
                else:
                    class _Deadline:
                        def __init__(self, task):
                            self._task = task
                            self._timer = asyncio.get_running_loop().call_later(
                                timeout_seconds(path), self._task.cancel
                            )
                        def reschedule(self, when):
                            if when is None:
                                self._timer.cancel()

                    app_task = asyncio.ensure_future(self.app(scope, receive, forward))
                    deadline = _Deadline(app_task)
                    try:
                        await app_task
                    except asyncio.CancelledError:
                        if not started:
                            raise TimeoutError()
                        raise
                    finally:
                        deadline.reschedule(None)
            except Exception as exc:
                reason = type(exc).__name__
                if started:
                    status = 500
                    raise
                status = 504 if isinstance(exc, TimeoutError) else 500
                body = {"code": "timeout" if status == 504 else "internal",
                        "message": "Request timed out. Check saved work before retrying." if status == 504
                        else "Request failed. Reference: " + request_id}
                await JSONResponse(body, status_code=status, headers={
                    "Cache-Control": "no-store", "X-Request-ID": request_id})(scope, receive, send)
            finally:
                route = getattr(scope.get("route"), "path", None) or "unmatched"
                span.update_name(method + " " + route)
                span.set_attributes({"http.route": route, "http.request.method": method,
                                     "http.response.status_code": status, "request.id": request_id})
                if status >= 500:
                    span.set_status(trace.StatusCode.ERROR)
                    span.set_attribute("error.type", reason or str(status))
                record(route, status, round((time.monotonic()-start)*1000, 2), request_id, tid, reason)
