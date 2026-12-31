"""Regression cases from the multilingual scope and evidence audit."""
import pytest

from app.contracts import Analysis, Change, Evidence
from app.review import reconcile


def review(text, **values):
    proposals = [
        Change(field=k, status="pending_review", reason="The client wants a website.",
               value=v, evidence=[Evidence(source="m0", quote=text)])
        for k, v in values.items()
    ]
    output = Analysis(request_id="advanced", base_version=0, changes=proposals, warnings=[])
    result = reconcile(output, {"m0": text}, "m0", {})
    assert all(e.quote in text for c in result.changes for e in c.evidence)
    return {c.field: c for c in result.changes}


@pytest.mark.parametrize("text", [
    "অনলাইন অর্ডার বা পেমেন্ট চাই না।",
    "পেমেন্ট ও অর্ডার লাগবে না।",
    "অর্ডার এবং অনলাইন পেমেন্ট দরকার নেই।",
])
def test_shared_negation(text):
    rows = review(text, scope="Build a shop with online ordering")
    assert rows["commerce"].value == "No online orders or payments."
    assert len(rows["commerce"].evidence) == 1
    assert rows["scope"].status == "unclear"


def test_allow_orders_without_payment():
    row = review("গ্রাহক অর্ডার করতে পারবে। পেমেন্ট চাই না।")["commerce"]
    assert row.value == "Allow orders without online payment."


@pytest.mark.parametrize("condition", [
    "Table booking sudhu budget permit korle.",
    "Only if the budget permits, add table booking.",
    "বাজেট থাকলে টেবিল বুকিং চাই।",
])
def test_conditional_booking_preserves_payment_exclusion(condition):
    rows = review("Online payment lagbe na. " + condition, scope="Cafe with table booking")
    row = rows["commerce"]
    assert row.status == "unclear" and not row.value
    assert "No online payments" in row.question and "booking" in row.question
    assert len(row.evidence) == 2
    assert not rows["scope"].value


def test_media_exclusions_and_limited_design_reference():
    rows = review("We like Netflix's layout only. Subscriptions and offline downloads are excluded.",
                  scope="Lesson search and subscriptions", pages="Downloads")
    assert rows["style"].value == "like Netflix's layout only"
    assert rows["commerce"].value == "Subscriptions and offline downloads are excluded"
    assert not rows["scope"].value and not rows["pages"].value


def test_do_not_negate_positive_features():
    rows = review("Include subscriptions and offline downloads.", scope="Subscriptions and offline downloads")
    assert rows["scope"].value and "commerce" not in rows


def test_missing_date_differs_from_no_fixed_deadline():
    row = review("No budget or delivery date has been set.", deadline="No delivery date")["deadline"]
    assert row.status == "unclear" and not row.value
    assert review("No fixed deadline.", deadline="No fixed deadline")["deadline"].value


def test_warehouse_reasons_follow_the_actual_request():
    rows = review("A warehouse app must work offline. No online store is needed.",
                  scope="Offline warehouse app", commerce="No online store is needed.")
    assert "application" in rows["scope"].reason
    assert "excludes an online store" in rows["commerce"].reason
