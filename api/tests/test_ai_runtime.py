import asyncio
import logging
import time
from email.utils import formatdate

import pytest

from app import ai_runtime as runtime, provider
from app.contracts import Analysis, Analyze


@pytest.fixture(autouse=True)
def reset(monkeypatch):
    monkeypatch.setattr(runtime, "cooldowns", {})
    monkeypatch.setattr(runtime, "_cache", {})


def request(rid):
    return Analyze(request_id=rid, current=[], base_version=0,
                   messages=[dict(id="m0", text="private client data")])


def answer():
    return Analysis(request_id="original", changes=[], warnings=[], base_version=0)


def test_retry_hints():
    assert runtime.retry_delay({"Retry-After": "10"}) == 10
    assert 7 < runtime.retry_delay({"retry-after": formatdate(time.time()+9, usegmt=True)}) <= 9
    details = {"error": {"details": [{"retryDelay": "2.5s"}]}}
    assert runtime.retry_delay({"Retry-After": "1"}, details) == 2.5
    for value in ("bad", "-1", "NaN", "inf"):
        assert runtime.retry_delay({"retry-after": value}) is None


def test_scoped_cache_and_inflight(monkeypatch):
    monkeypatch.setattr(runtime, "TTL", 0.05)

    async def check():
        calls = []

        async def compute():
            calls.append(1)
            await asyncio.sleep(0)
            return answer()

        async def get(uid, rid):
            return await runtime.shared(uid, "analyze", request(rid), compute)

        a, b = await asyncio.gather(get("u", "1"), get("u", "2"))
        assert (a.request_id, b.request_id) == ("1", "2")
        a.warnings.append("mutation")
        assert not (await get("u", "3")).warnings
        assert len(calls) == 1
        await get("other", "1")
        changed = request("1")
        changed.messages[0].text = "different"
        await runtime.shared("u", "analyze", changed, compute)
        await runtime.shared("u", "impact", request("1"), compute)
        assert len(calls) == 4
        await asyncio.sleep(.07)
        await get("u", "4")
        assert len(calls) == 5

    asyncio.run(check())


def test_shared_failure_is_not_cached():
    async def check():
        calls = []

        async def fail():
            calls.append(1)
            raise provider.ProviderError()

        def submit():
            return runtime.shared("u", "analyze", request("1"), fail)

        errors = await asyncio.gather(submit(), submit(), return_exceptions=True)
        assert all(isinstance(e, provider.ProviderError) for e in errors)
        assert len(calls) == 1
        with pytest.raises(provider.ProviderError):
            await submit()
        assert len(calls) == 2 and not runtime._pending

    asyncio.run(check())


def test_cooldown_skips_primary_and_redacts(caplog):
    caplog.set_level(logging.INFO, logger="uvicorn.error")
    calls = []

    async def limited(stage, payload):
        calls.append("primary")
        raise provider.ProviderError("secret-key", retry=True, status=429, delay=60)

    async def backup(stage, payload):
        calls.append("backup")
        return '{"candidates":[]}'

    for i in range(2):
        asyncio.run(provider.analyze_live(request(str(i)), limited, backup))
    assert calls == ["primary", "backup", "backup"]
    assert "provider=gemini stage=a status=429" in caplog.text
    assert "provider=groq stage=a status=200" in caplog.text
    assert "secret-key" not in caplog.text and "private client" not in caplog.text


def test_retry_waits_for_short_cooldown():
    calls = []

    async def send(stage, payload):
        calls.append(time.monotonic())
        if len(calls) == 1:
            raise provider.ProviderError(retry=True, status=429, delay=0.05)
        return '{"candidates":[]}'

    asyncio.run(provider.analyze_live(request("x"), send))
    assert calls[1] - calls[0] >= .05


def test_both_limited_retry_first_available():
    calls = []

    async def primary(stage, data):
        calls.append("primary")
        if len(calls) == 1:
            raise provider.ProviderError(retry=True, status=429, delay=.05)
        return '{"candidates":[]}'

    async def backup(stage, data):
        calls.append("backup")
        raise provider.ProviderError(retry=True, status=429, delay=40)

    asyncio.run(provider.analyze_live(request("x"), primary, backup))
    assert calls == ["primary", "backup", "primary"]


def test_groq_http_retry_hint(monkeypatch):
    import httpx

    async def limited(self, *args, **kwargs):
        return httpx.Response(429, headers={"Retry-After": "17"})

    monkeypatch.setenv("GROQ_API_KEY", "placeholder")
    monkeypatch.setattr(httpx.AsyncClient, "post", limited)
    with pytest.raises(provider.ProviderError) as error:
        asyncio.run(provider.grok("a", {}))
    assert error.value.status == 429 and error.value.delay == 17


def test_gemini_sdk_retry_hint(monkeypatch):
    from google.genai import _api_client, errors

    async def limited(*args, **kwargs):
        raise errors.ClientError(429, {"error": {"details": [{"retryDelay": "23s"}]}})

    monkeypatch.setenv("GEMINI_API_KEY", "placeholder")
    monkeypatch.setattr(_api_client.BaseApiClient, "_async_request", limited)
    with pytest.raises(provider.ProviderError) as error:
        asyncio.run(provider.gemini("a", {}))
    assert error.value.status == 429 and error.value.delay == 23


def test_repeated_verification_limits_preserve_extraction(monkeypatch):
    import json
    from types import SimpleNamespace

    clock = [100.0]
    fake_time = SimpleNamespace(monotonic=lambda: clock[0])
    monkeypatch.setattr(provider, "time", fake_time)
    monkeypatch.setattr(runtime, "time", fake_time)
    pauses, stages = [], []

    async def sleep(delay):
        pauses.append(delay)
        clock[0] += delay

    monkeypatch.setattr(asyncio, "sleep", sleep)

    async def send(stage, payload):
        stages.append(stage)
        if stage == "a":
            return json.dumps({"candidates": [dict(field="scope", claim="client",
                               evidence=[dict(source="m0", quote="client")])]})
        if len(stages) < 4:
            raise provider.ProviderError(retry=True, status=429,
                                         delay=10 if len(stages) == 2 else 1)
        return json.dumps({"verdicts": [dict(field="scope", verdict="supported",
                                              reason="Confirmed in source.")]})

    result = asyncio.run(provider.analyze_live(request("x"), send))
    assert result.changes and stages == ["a", "b", "b", "b"]
    assert 10 < pauses[0] < 11 and 1 < pauses[1] < 2
    assert sum(pauses) < provider.ANALYSIS_SECONDS
