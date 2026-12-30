"""Never run tests against a configured production database or provider."""
from collections import OrderedDict
import pytest


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    from app import ai_runtime
    monkeypatch.setattr(ai_runtime, "cooldowns", {})
    monkeypatch.setattr(ai_runtime, "_circuits", {})
    monkeypatch.setattr(ai_runtime, "_cache", OrderedDict())
    for key in ("DATABASE_URL", "REQUIRE_POSTGRES", "RESEND_API_KEY", "RESEND_FROM",
                "SMTP_HOST", "SMTP_FROM", "R2_BUCKET", "R2_ACCOUNT_ID", "GEMINI_API_KEY",
                "GOOGLE_API_KEY", "GROQ_API_KEY", "GROK_API_KEY", "XAI_API_KEY"):
        monkeypatch.delenv(key, raising=False)
