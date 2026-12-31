import asyncio
from types import SimpleNamespace

import pytest

from app import provider
from app.contracts import Analyze


def brief():
    return Analyze(request_id="retry", base_version=0, current=[],
                   messages=[dict(id="m0", text="website")])


@pytest.mark.parametrize("failures,expected", [
    (1, ["a", "a", "b"]),
    (2, ["a", "a", "backup-a", "backup-b"]),
])
def test_fast_overload_before_fallback(failures, expected):
    calls = []

    async def primary(stage, data):
        calls.append(stage)
        if len(calls) <= failures:
            raise provider.ProviderError(retry=True, status=503)
        return result(stage)

    async def backup(stage, data):
        calls.append("backup-" + stage)
        return result(stage)

    def result(stage):
        if stage == "a":
            return '{"candidates":[{"field":"scope","claim":"website","evidence":[{"source":"m0","quote":"website"}]}]}'
        return '{"verdicts":[{"field":"scope","verdict":"supported","reason":"Explicit request"}]}'

    assert asyncio.run(provider.analyze_live(brief(), primary, backup)).changes
    assert calls == expected


@pytest.mark.parametrize("delay,limit", [(30, 10), (None, 2)])
def test_retry_hint_or_short_budget_skips_retry(delay, limit):
    calls = []

    async def busy(stage, data):
        calls.append(stage)
        raise provider.ProviderError(retry=True, status=503, delay=delay)

    with pytest.raises(provider.ProviderError):
        asyncio.run(provider.attempt("gemini", busy, "scope", {}, limit))
    assert calls == ["scope"]


def test_solo_overload_does_not_stack_retries():
    calls = []

    async def busy(stage, data):
        calls.append(stage)
        raise provider.ProviderError(retry=True, status=503)

    with pytest.raises(provider.ProviderError):
        asyncio.run(provider.analyze_live(brief(), busy))
    assert calls == ["a", "a"]


@pytest.mark.parametrize("model,level,budget", [
    ("gemini-3-flash-preview", "MINIMAL", None),
    ("models/gemini-2.5-flash", None, 0),
    ("gemini-3.1-pro-preview", None, None),
])
def test_flash_config(monkeypatch, model, level, budget):
    from google.genai.models import AsyncModels

    async def generate(self, **kw):
        assert kw["model"] == model
        config = kw["config"].thinking_config
        assert getattr(config, "thinking_level", None) == level
        assert getattr(config, "thinking_budget", None) == budget
        return SimpleNamespace(text="{}")

    monkeypatch.setenv("GEMINI_API_KEY", "offline-placeholder")
    monkeypatch.setenv("GEMINI_MODEL", model)
    monkeypatch.setattr(AsyncModels, "generate_content", generate)
    assert asyncio.run(provider.gemini("a", {})) == "{}"
