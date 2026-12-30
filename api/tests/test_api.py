import json
import asyncio

import pytest
from fastapi.testclient import TestClient
from app import main, provider
from app.contracts import ROOT, Analyze

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def config(monkeypatch, tmp_path):
    main.rate_buckets.clear()
    client.cookies.clear()
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "owner.db"))
    assert client.post("/v1/auth/register", json=dict(full_name="Demo Tester", email="test@example.com", password="Testing123")).status_code == 201
    monkeypatch.setenv("REQUIRE_AUTH", "false")
    monkeypatch.setenv("APP_MODE", "fixture")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    main.recent.clear()


def fixture(i, kind):
    return json.loads((ROOT / f"fixtures/v{i}-{kind}.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("i,count", list(enumerate([5, 2, 0, 1, 0], 1)))
def test_journey(i, count):
    assert client.get("/health").json()["mode"] == "fixture"
    a = client.post("/v1/analyze", json=fixture(i, "analyze"))
    assert a.json() == fixture(i, "analysis")
    c = client.post("/v1/check", json=fixture(i, "check"))
    assert c.json() == fixture(i, "readiness")
    assert len(c.json()["blockers"]) == count


@pytest.mark.parametrize(
    "bad",
    [
        "empty",
        "long",
        "id",
        "duplicate",
        "floor",
        "mismatch",
        "noevidence",
        "unconfirmed",
        "extra",
        "fake",
        "repeated",
    ],
)
def test_bad_snapshot(bad):
    x = fixture(3, "check")
    row = x["decisions"][0]
    if bad == "empty":
        x["messages"][0]["text"] = " "
    if bad == "long":
        x["messages"][0]["text"] = "x" * 4001
    if bad == "id":
        x["messages"][1]["id"] = "m0"
    if bad == "duplicate":
        x["decisions"][1] = row
    if bad == "floor":
        row["priority"] = "medium"
    if bad == "mismatch":
        row["evidence"][0]["source"] = "m2"
    if bad == "noevidence":
        row["evidence"] = []
    if bad == "unconfirmed":
        row["status"] = "unclear"
    if bad == "extra":
        x["approved"] = True
    if bad == "fake":
        row["evidence"][0]["quote"] = "fictional private string"
    if bad == "repeated":
        row.update(status="disputed", value=None, evidence=row["evidence"] * 2)
    res = client.post("/v1/check", json=x)
    assert res.status_code == 422
    assert "fictional private string" not in res.text and "bakery" not in res.text


def test_size_limits():
    x = fixture(3, "check")
    x.update(version=4)
    for m in x["messages"]:
        m["text"] = m["text"].ljust(4000)
    x["messages"].append({"id": "m3", "text": "x" * 4000})
    assert client.post("/v1/check", json=x).status_code == 200
    x["messages"].append({"id": "m4", "text": "x"})
    x["version"] = 5
    assert client.post("/v1/check", json=x).status_code == 422
    assert (
        client.post("/v1/analyze", content=b"z" * (128 * 1024 + 1)).status_code == 413
    )


def test_optional_conflict():
    x = fixture(3, "check")
    x["decisions"][-1].update(
        value=None,
        status="disputed",
        evidence=[
            {"source": "m0", "quote": "modern"},
            {"source": "m2", "quote": "brand guide"},
        ],
    )
    assert client.post("/v1/check", json=x).json()["blockers"] == ["style"]


def test_no_fabricated_fixture_results(monkeypatch):
    x = fixture(1, "analyze")
    x["messages"][0]["text"] = "I need a museum website"
    assert client.post("/v1/analyze", json=x).status_code == 503
    for mode in ["manual", "live"]:
        monkeypatch.setenv("APP_MODE", mode)
        response = client.post("/v1/analyze", json=x)
        assert response.status_code == 503 and "museum" not in response.text
        assert client.post("/v1/check", json=fixture(1, "check")).status_code == 200


def test_earlier_data_cannot_cite_new_message():
    x = fixture(3, "analyze")
    x["current"][0]["evidence"] = [{"source": "m2", "quote": "Budget"}]
    assert client.post("/v1/analyze", json=x).status_code == 422


def test_throttle(monkeypatch):
    monkeypatch.setenv("APP_MODE", "live")
    main.recent.extend([main.time.monotonic()] * 20)
    res = client.post("/v1/analyze", json=fixture(1, "analyze"))
    assert res.status_code == 429 and res.headers["Retry-After"] == "60"


def test_cors():
    res = client.options(
        "/v1/analyze",
        headers={
            "Origin": "https://example.invalid",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in res.headers


def response_a(quote="online menu", source="m0"):
    return {
        "candidates": [
            {
                "field": "commerce",
                "claim": "Allow orders",
                "evidence": [{"source": source, "quote": quote}],
            }
        ]
    }


def response_b(verdict="supported"):
    return {
        "verdicts": [
            {"field": "commerce", "verdict": verdict, "reason": "Read this in context."}
        ]
    }


def simulate(monkeypatch, answers, v=1):
    sent = []

    async def fake(stage, data):
        sent.append(stage)
        if stage == "b":
            assert "candidates" in data
        item = answers.pop(0)
        if isinstance(item, Exception):
            raise item
        return json.dumps(item)

    monkeypatch.setattr(provider, "gemini", fake)
    monkeypatch.setenv("APP_MODE", "live")
    return client.post("/v1/analyze", json=fixture(v, "analyze")), sent


def test_two_pass(monkeypatch):
    r, sent = simulate(monkeypatch, [response_a(), response_b()])
    assert sent == ["a", "b"]
    assert r.json()["changes"][0]["status"] == "pending_review"


def test_overinterpretation(monkeypatch):
    r, _ = simulate(monkeypatch, [response_a(), response_b("unsupported")])
    assert not r.json()["changes"] and r.json()["warnings"][0]["code"] == "unsupported"


def test_wrong_source(monkeypatch):
    r, calls = simulate(monkeypatch, [response_a("online menu", "m1")])
    assert calls == ["a"] and r.json()["warnings"][0]["code"] == "quote_mismatch"


def test_ambiguous(monkeypatch):
    r, calls = simulate(monkeypatch, [response_a("a")])
    assert calls == ["a"] and r.json()["warnings"][0]["code"] == "ambiguous_source"


def test_conflicting_claim_cannot_silently_replace(monkeypatch):
    r, _ = simulate(monkeypatch, [response_a("deposits", "m3"), response_b()], 4)
    assert r.json()["changes"][0]["status"] == "disputed"


@pytest.mark.parametrize(
    "results",
    [
        [response_a(), {"verdicts": []}],
        [response_a(), {"verdicts": response_b()["verdicts"] * 2}],
        [{"candidates": response_a()["candidates"] * 2}],
        [{"candidates": [], "approved": True}],
        [
            response_a(),
            {
                "verdicts": [
                    {"field": "commerce", "verdict": "confirmed", "reason": "foo"}
                ]
            },
        ],
    ],
)
def test_incomplete_or_unsafe_batch(monkeypatch, results):
    r, _ = simulate(monkeypatch, results)
    assert r.status_code == 503 and "changes" not in r.json()


def test_shared_retry(monkeypatch):
    r, calls = simulate(monkeypatch, [TimeoutError(), response_a(), TimeoutError()])
    assert calls == ["a", "a", "b"] and r.status_code == 503


def test_retry_pass_b(monkeypatch):
    r, calls = simulate(
        monkeypatch, [response_a(), provider.ProviderError(retry=True), response_b()]
    )
    assert calls == ["a", "b", "b"] and r.status_code == 200


def test_sdk_transport(monkeypatch):
    """Exercise the installed SDK to the HTTP boundary without using a key."""
    from google.genai import _api_client
    from google.genai._api_client import HttpResponse

    sent = []

    async def stub(self, *args, **kwargs):
        sent.append((args, kwargs))
        obj = response_a() if len(sent) == 1 else response_b("unsupported")
        return HttpResponse(
            response_stream=[
                json.dumps(
                    {
                        "candidates": [
                            {
                                "content": {
                                    "role": "model",
                                    "parts": [{"text": json.dumps(obj)}],
                                },
                                "finishReason": "STOP",
                            }
                        ]
                    }
                )
            ],
            headers={},
        )

    monkeypatch.setenv("GEMINI_API_KEY", "test-key-placeholder")
    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setattr(_api_client.BaseApiClient, "_async_request", stub)
    result = asyncio.run(
        provider.analyze_live(Analyze.model_validate(fixture(1, "analyze")))
    )
    assert result.warnings[0].code == "unsupported"
    sent.clear()
    r = client.post("/v1/analyze", json=fixture(1, "analyze"))
    assert r.status_code == 200, (r.text, len(sent))
    assert len(sent) == 2 and r.json()["warnings"][0]["code"] == "unsupported"


@pytest.mark.parametrize("slow_stage", ["a", "b"])
def test_slow_primary_switches_to_backup(monkeypatch, slow_stage):
    calls = []

    async def primary(stage, data):
        calls.append(("primary", stage))
        if stage == slow_stage:
            await asyncio.Event().wait()
        return json.dumps(response_a())

    async def backup(stage, data):
        calls.append(("backup", stage))
        return json.dumps(response_a() if stage == "a" else response_b())

    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setattr(provider, "PRIMARY_SECONDS", 0.01)
    monkeypatch.setattr(provider, "grok_config", lambda: True)
    monkeypatch.setattr(provider, "gemini", primary)
    monkeypatch.setattr(provider, "grok", backup)
    result = client.post("/v1/analyze", json=fixture(1, "analyze"))
    assert result.status_code == 200 and result.json()["changes"]
    assert calls == [
        ("primary", "a"),
        ("backup", "a") if slow_stage == "a" else ("primary", "b"),
        ("backup", "b"),
    ]


def test_analysis_deadline_cancels_stalled_backup(monkeypatch):
    stopped = []

    async def stall(stage, data):
        try:
            await asyncio.Event().wait()
        finally:
            stopped.append(stage)

    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setattr(provider, "grok_config", lambda: True)
    monkeypatch.setattr(provider, "gemini", stall)
    monkeypatch.setattr(provider, "grok", stall)
    monkeypatch.setattr(provider, "PRIMARY_SECONDS", 0.01)
    monkeypatch.setattr(main, "ANALYSIS_SECONDS", 0.1)
    result = client.post("/v1/analyze", json=fixture(1, "analyze"))
    assert stopped == ["a", "a"]
    assert result.status_code == 503 and "changes" not in result.json()
    assert "draft is unchanged" in result.text


def test_slow_impact_uses_fallback(monkeypatch):
    async def stall(stage, data):
        await asyncio.Event().wait()

    async def backup(stage, data):
        assert stage == "impact" and data["total"] == 3500
        return json.dumps(dict(risks=["Delivery"], suggested_hours=8, reply="Review terms"))

    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setattr(provider, "gemini", stall)
    monkeypatch.setattr(provider, "grok", backup)
    monkeypatch.setattr(main, "IMPACT_PROVIDER_SECONDS", 0.01)
    result = client.post("/v1/impact", json=dict(
        change="Add checkout", currency="INR", base=2000, rate=300,
        hours=5, days=1, brief="Landing page", tone="Firm", language="Hindi",
    ))
    assert result.status_code == 200 and result.json()["suggested_hours"] == 8


def test_long_provider_wait_has_retry_after(monkeypatch):
    from app import ai_runtime
    monkeypatch.setattr(ai_runtime, "cooldowns", {})
    r, calls = simulate(monkeypatch, [provider.ProviderError(retry=True, status=429, delay=40)])
    assert r.status_code == 429 and calls == ["a"]
    assert 39 <= int(r.headers["Retry-After"]) <= 40
    assert r.json()["retryable"] and "changes" not in r.json()
