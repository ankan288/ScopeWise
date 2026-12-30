"""Simulate omissions and incorrect verdicts independently of live AI quotas."""
import asyncio
import json

import pytest

from app.contracts import Analyze
from app.provider import analyze_live


def review(text, fields=(), verdict="unsupported"):
    async def fake(stage, payload):
        if stage == "a":
            return json.dumps({"candidates": [
                dict(field=f, claim=None, evidence=[dict(source="m0", quote=text)]) for f in fields
            ]})
        return json.dumps({"verdicts": [
            dict(field=f, verdict=verdict, reason="claim field is null under catalog rule") for f in fields
        ]})

    req = Analyze(request_id="review", messages=[dict(id="m0", text=text)], base_version=0, current=[])
    out = asyncio.run(analyze_live(req, fake))
    assert not out.warnings
    assert all(e.quote in text for c in out.changes for e in c.evidence)
    return {c.field: c for c in out.changes}


@pytest.mark.parametrize("phrase", ["as soon as possible", "ASAP", "Taratari", "দ্রুত", "তাড়াতাড়ি"])
@pytest.mark.parametrize("verdict", ["unsupported", "supported", "unclear"])
def test_deadlines(phrase, verdict):
    row = review(phrase, ["deadline"], verdict)["deadline"]
    assert row.status == "unclear" and "date" in row.question


@pytest.mark.parametrize("text", ["Online payments are not required.", "Online payment lagbe na", "অনলাইন পেমেন্ট দরকার নেই।"])
def test_exclusion(text):
    row = review(text, ["commerce"])["commerce"]
    assert row.status == "unclear" and row.question.startswith("No online payments.")
    assert "orders" in row.question


@pytest.mark.parametrize("text", [
    "Online ordering is not needed but customers should be able to order and pay online.",
    "Order lagbe na. Customer order korte parbe.",
    "অর্ডার লাগবে না। কিন্তু অর্ডার করতে পারবে।",
])
def test_same_message_dispute(text):
    row = review(text, ["commerce"])["commerce"]
    assert row.status == "disputed" and len(row.evidence) == 2


@pytest.mark.parametrize("text", ["Five pages", "5 ta page", "পাঁচটি পেজ"])
def test_count_only(text):
    row = review(text)["pages"]
    assert row.status == "unclear" and text in row.question and "names" in row.question


@pytest.mark.parametrize("text", [
    "Dental clinic website. Include an appointment enquiry form.",
    "Restaurant website chai. Menu, address ar contact number lagbe.",
    "রেস্তোরাঁর ওয়েবসাইট চাই। মেনু, ঠিকানা ও ফোন নম্বর লাগবে।",
])
def test_scope(text):
    row = review(text)["scope"]
    assert row.status == "pending_review"
    assert all(part.strip() in row.value for part in text.replace("।", ".").split("."))


def test_reference():
    row = review("A clothing store like Amazon.")["style"]
    assert "Amazon" in row.question and row.status == "unclear"


def test_omit_unmentioned_fields():
    fields = ["budget", "deadline", "commerce", "content", "style", "pages", "scope", "acceptance"]
    rows = review("Bakery website", fields, "unclear")
    assert list(rows) == ["scope"]
    assert "null" not in rows["scope"].reason


def test_banglish():
    rows = review("Taratari. Budget beshi nei.")
    assert set(rows) == {"deadline", "budget"}
    assert all(r.status == "unclear" and r.value is None for r in rows.values())


def test_order_and_payment_are_distinct():
    row = review("Customers can order online. No online payments.")["commerce"]
    assert row.value == "Allow orders without online payment."
    assert len(row.evidence) == 2


def test_clear_values_are_not_downgraded():
    assert not review("ASAP by 2 June 2027. Three pages: Home, About, Contact. Not like Amazon.")


def test_both_excluded():
    row = review("No online ordering or payment.")["commerce"]
    assert row.value == "No online orders or payments."
