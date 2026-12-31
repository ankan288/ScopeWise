import asyncio
import json

import pytest

from app import provider
from app.contracts import Analysis, Analyze, Change, Evidence
from app.review import reconcile


def request(text):
    return Analyze(request_id="qa", base_version=0, current=[], messages=[dict(id="m0", text=text)])


def response(stage, quote):
    if stage == "a":
        return json.dumps({"candidates": [{"field": "scope", "claim": quote,
            "evidence": [{"source": "m0", "quote": quote}]}]})
    return json.dumps({"verdicts": [{"field": "scope", "verdict": "supported", "reason": "Explicit request"}]})


@pytest.mark.parametrize("brief", [
    "Build a website for my gym. Members should be able to see our opening hours, available fitness classes and trainer profiles.",
    "আমার বইয়ের দোকানের জন্য ওয়েবসাইট চাই। বইয়ের তালিকা চাই।",
])
def test_repeat_keeps_original_and_verifies_once(brief):
    original = brief + " " + brief + "\n" + brief
    req = request(original)
    stages = []

    async def send(stage, data):
        stages.append(stage)
        assert data["messages"][0]["text"] == brief
        return response(stage, brief)

    result = asyncio.run(provider.analyze_live(req, send))
    assert stages == ["a", "b"]
    assert req.messages[0].text == original
    assert not result.warnings and len(result.changes) == 1
    assert result.changes[0].evidence[0].quote == brief


def test_contradiction_is_not_a_duplicate():
    text = "Allow booking. Do not allow booking."
    assert provider.single_brief(text) == text


@pytest.mark.parametrize("error", [TimeoutError(), provider.ProviderError(retry=True, status=429, delay=3600)])
def test_failover_during_verification_never_repeats_extraction(error):
    calls = []

    async def primary(stage, data):
        calls.append("primary-" + stage)
        if stage == "b":
            raise error
        return response(stage, "gym site")

    async def backup(stage, data):
        calls.append("backup-" + stage)
        return response(stage, "gym site")

    result = asyncio.run(provider.analyze_live(request("gym site"), primary, backup))
    assert calls == ["primary-a", "primary-b", "backup-b"]
    assert result.changes[0].status == "pending_review"


def review(text, changes=None):
    out = Analysis(request_id="qa", base_version=0, changes=changes or [], warnings=[])
    return {r.field:r for r in reconcile(out, {"m0":text}, "m0", {}).changes}


def test_short_deadline_and_reference_questions():
    rows = review("Build a website like Amazon with all its features within two days. My budget is ₹500.")
    assert all(word in rows["deadline"].question for word in ("deadline move", "launch first", "budget"))
    style = review("Make a website like Netflix for my educational videos.")["style"]
    assert style.status == "unclear" and "playback" in style.question and not style.value


@pytest.mark.parametrize("field", ["deadline", "budget"])
def test_unrelated_numbers_are_not_evidence(field):
    quote = "I ned a websit for my resturant with menue and tabel boking."
    row = Change(field=field, status="unclear", value=None, reason="No details.",
                 evidence=[Evidence(source="m0", quote=quote)])
    assert field not in review(quote + " We have 15 employees.", [row])


def test_typo_budget_does_not_fabricate_deadline():
    quote = "I ned a websit for my resturant with menue and tabel boking."
    row = Change(field="deadline", status="unclear", value=None, reason="No date.",
                 evidence=[Evidence(source="m0", quote=quote)])
    rows = review(quote + " Budgt 15000.", [row])
    assert "deadline" not in rows
    assert rows["budget"].status == "unclear" and "15000" in rows["budget"].question


@pytest.mark.parametrize("field,source,proposal,expected", [
    ("budget", "Budget ₹5,000.", "₹50,000", "unclear"),
    ("budget", "Budget ₹5,000.", "USD 5000", "unclear"),
    ("budget", "Budget ₹50k.", "INR 50,000", "pending_review"),
    ("budget", "Budget ₹1.5 lakh.", "₹1,50,000", "pending_review"),
    ("deadline", "Launch by 2027-02-29.", "2027-02-29", "unclear"),
    ("deadline", "Launch by 2028-02-29.", "2028-02-29", "pending_review"),
    ("deadline", "Launch by 2027-02-01.", "2027-03-01", "unclear"),
])
def test_numeric_claims_need_support(field, source, proposal, expected):
    change = Change(field=field, value=proposal, status="pending_review",
                    reason="Client request", evidence=[Evidence(source="m0", quote=source)])
    result = review(source, [change])[field]
    assert result.status == expected
    assert result.evidence[0].quote == source
    if expected == "unclear":
        assert result.value is None and result.question
