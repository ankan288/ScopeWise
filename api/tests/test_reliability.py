import asyncio
from collections import deque
import json
import logging
import sqlite3

from fastapi import FastAPI
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app import main, provider, reliability as ops


def test_request_id_health_and_flags(monkeypatch, tmp_path):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "check.db"))
    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setenv("FEATURE_LIVE_AI", "false")
    monkeypatch.setenv("FEATURE_INVITATIONS", "false")
    monkeypatch.setenv("RESEND_API_KEY", "fake")
    monkeypatch.setenv("RESEND_FROM", "test@example.org")
    monkeypatch.setenv("PUBLIC_APP_URL", "https://example.org")
    c = TestClient(main.app)
    assert c.get("/live").json() == {"alive": True}
    assert c.get("/ready").json() == {"ready": True}
    assert c.get("/health").json()["mode"] == "manual"
    assert not c.get("/health").json()["invitations"]
    monkeypatch.setattr(main.storage, "_connect", lambda: (_ for _ in ()).throw(sqlite3.OperationalError()))
    assert c.get("/ready").status_code == 503
    assert c.get("/live").status_code == 200


def test_latency_percentile_and_expiry():
    rows = deque([(0, 5000, 500)] + [(10, i, 200) for i in range(1, 101)])
    assert ops.stats(rows, 300) == {"p95_ms": 95, "count": 100, "errors_5xx": 0}
    assert ops.stats(rows, 311)["p95_ms"] is None


def test_private_diagnostics(monkeypatch, caplog):
    caplog.set_level(logging.INFO, logger="uvicorn.error")
    c = TestClient(main.app)
    url = "/v1/ops/metrics"
    monkeypatch.delenv("METRICS_TOKEN", raising=False)
    assert c.get(url).status_code == 404
    monkeypatch.setenv("METRICS_TOKEN", "private-token")
    assert c.get(url, headers={"Authorization": "Bearer wrong"}).status_code == 404
    result = c.get("/v1/portal/secret-reference?private=customer")
    assert result.headers["x-request-id"]
    m = c.get(url, headers={"Authorization": "Bearer private-token"})
    assert m.status_code == 200
    assert "/v1/portal/{token}" in m.json()["routes"]
    for secret in ("secret-reference", "private-token", "customer"):
        assert secret not in m.text + caplog.text


def test_deadline_and_redacted_errors(monkeypatch, caplog):
    caplog.set_level(logging.INFO, logger="uvicorn.error")
    monkeypatch.setenv("API_TIMEOUT_SECONDS", "0.05")
    app = FastAPI()
    app.add_middleware(ops.Observe)

    @app.get("/v1/slow")
    async def slow():
        await asyncio.sleep(2)

    @app.get("/v1/broken")
    async def broken():
        raise ValueError("secret details")

    c = TestClient(app)
    assert c.get("/v1/slow").status_code == 504
    r = c.get("/v1/broken")
    assert r.status_code == 500 and r.headers["x-request-id"] in r.text
    assert "secret details" not in r.text + caplog.text + repr(ops.errors)
    assert ops.errors[-1]["error_type"] == "ValueError"
    assert any(json.loads(rec.message)["status"] == 504 for rec in caplog.records
               if rec.message.startswith("{"))


def test_scoped_open_telemetry_and_ai_metrics(monkeypatch, tmp_path):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setenv("METRICS_TOKEN", "key")
    main.recent.clear()
    exporter = InMemorySpanExporter()
    from opentelemetry.sdk.trace.sampling import ALWAYS_ON
    monkeypatch.setattr(ops, "provider", ops.TracerProvider(sampler=ALWAYS_ON))
    ops.provider.add_span_processor(SimpleSpanProcessor(exporter))
    monkeypatch.setattr(ops, "tracer", ops.provider.get_tracer("test"))
    monkeypatch.setattr(provider, "tracer", ops.tracer)

    async def fake(stage, data):
        return '{"candidates":[]}'

    monkeypatch.setattr(provider, "gemini", fake)
    c = TestClient(main.app)
    assert c.post("/v1/auth/register", json={"email":"sample@example.org","full_name":"Demo Tester",
                                             "password":"OnlyForTesting123"}).status_code == 201
    response = c.post("/v1/analyze", json={"request_id":"test", "base_version":0,
                      "messages":[{"id":"m0", "text":"Customer private site"}], "current":[]})
    assert response.status_code == 200
    spans = {s.name: s for s in exporter.get_finished_spans()}
    assert spans["ai.a"].parent.span_id == spans["POST /v1/analyze"].context.span_id
    assert "Customer private" not in str([s.attributes for s in spans.values()])
    data = c.get("/v1/ops/metrics", headers={"Authorization":"Bearer key"}).json()
    assert data["routes"]["ai"]["count"] >= 1
    assert data["routes"]["ai"]["p95_ms"] > 0
