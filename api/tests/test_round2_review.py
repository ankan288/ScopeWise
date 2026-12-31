"""Replay the provider rejection paths seen in the review screenshots."""
import asyncio
import json

import pytest

from app import provider
from app.contracts import Analyze, ROOT

PROMPTS = json.loads((ROOT / "web/tests/review-prompts.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("number", [7, 12, 14])
def test_rejected_candidates(number):
    text = PROMPTS[number - 1]
    # Recreate the partial results rather than relying on provider availability.
    fields = ["scope", "commerce"] if number != 12 else [
        "scope", "commerce", "deadline", "pages", "content", "acceptance", "budget", "style"]
    first = text.split(". ")[0]

    async def send(stage, data):
        if stage == "a":
            return json.dumps({"candidates": [
                dict(field=key, claim=first, evidence=[dict(source="m0", quote=first)])
                for key in fields]})
        return json.dumps({"verdicts": [
            dict(field=c["field"], reason="Review the evidence.",
                 verdict="supported" if number == 12 and c["field"] == "scope" else "unsupported")
            for c in data["candidates"]]})

    req = Analyze(request_id="qa", base_version=0, current=[], messages=[dict(id="m0", text=text)])
    result = asyncio.run(provider.analyze_live(req, send))
    rows = {r.field:r for r in result.changes}
    assert all(e.quote in text for row in rows.values() for e in row.evidence)
    if number == 7:
        assert rows["scope"].status == "unclear" and "Amazon" in rows["scope"].evidence[0].quote
        assert "deadline move" in rows["deadline"].question
    elif number == 12:
        assert rows["scope"].value == first
        assert "mobile" not in rows["scope"].value
    else:
        assert rows["scope"].status == rows["commerce"].status == rows["budget"].status == "unclear"
        assert len(rows["scope"].evidence) == 2
        assert "chatbot" in rows["scope"].evidence[1].quote
        assert "payment system" in rows["commerce"].evidence[0].quote
        assert "₹25,000" in rows["budget"].evidence[0].quote
        assert not any(w.field in ("scope", "commerce") for w in result.warnings)
