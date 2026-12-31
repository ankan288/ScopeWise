import asyncio
import json
import pytest
from app.contracts import Analysis, Analyze, Change, Evidence
from app.provider import analyze_live
from app.review import reconcile


def check(text, **proposals):
    changes = [Change(field=k, value=v, reason="Proposed", status="pending_review",
                      evidence=[Evidence(source="m0", quote=text)]) for k, v in proposals.items()]
    out = reconcile(Analysis(request_id="review", base_version=0, changes=changes, warnings=[]),
                    {"m0": text}, "m0", {})
    assert all(e.quote in text for c in out.changes for e in c.evidence)
    return {c.field: c for c in out.changes}


def test_related_disputes_and_exclusions():
    rows = check("I want an e-commerce website with online payments, but customers should not be able to purchase anything online.",
                 commerce="Online payments")
    assert all(rows[k].status == "disputed" and len(rows[k].evidence)==2 for k in ("scope","commerce"))
    rows = check("I do not want online ordering, payments or customer registration.", scope="Add payments")
    assert "registration" in rows["commerce"].value
    assert rows["scope"].value is None


def test_partial_and_qualified_information():
    rows = check("Build a travel website. Add online booking only if the budget permits. Budget 30k.")
    assert rows["commerce"].status == "unclear"
    assert "30k" in rows["budget"].question
    assert check("A blog would be nice, but it is not necessary.", pages="Home, Blog")["pages"].value is None
    assert check("We might need a mobile application in the future.", scope="Mobile application")["scope"].value is None
    assert "100 products" in check("Build a store with 100 products.",scope="Store")["scope"].value
    assert "stock alerts" in check("Build an inventory management application with stock alerts.")["scope"].value


def test_stakeholders_and_fitness():
    school = check("Our principal wants a simple school website, but the administrator wants student login and attendance tracking.")
    assert "administrator" in school["scope"].evidence[0].quote
    rows = check("We do not want online payments at launch. Our manager wants completion within two weeks, but our owner says the deadline is flexible. We like Nike's design. The website must work properly on mobile devices.")
    assert rows["deadline"].status == "disputed"
    assert "at launch" in rows["commerce"].value
    assert "mobile" in rows["acceptance"].evidence[0].quote
    assert "Nike" in rows["style"].evidence[0].quote


@pytest.mark.parametrize("broken", ["a","b"])
def test_invalid_ai_response_switches_provider_and_recovers_exact_quote(broken):
    calls = []
    async def good(stage, data):
        if stage == "a":
            return json.dumps({"candidates":[{"field":"scope","claim":"School website",
                "evidence":[{"source":"m0","quote":"school website"}]}]})
        return json.dumps({"verdicts":[{"field":"scope","verdict":"supported","reason":"Source states it."}]})
    async def primary(stage,data):
        return "broken json" if stage==broken else await good(stage,data)
    async def backup(stage,data):
        calls.append(stage)
        return await good(stage,data)
    req = Analyze(request_id="test", base_version=0,current=[],messages=[{"id":"m0","text":"School  website urgently."}])
    out = asyncio.run(analyze_live(req,primary,backup))
    assert calls[0]==broken
    assert out.changes[0].evidence[0].quote=="School  website"


def test_plural_order_exclusions():
    rows = check("No online orders, payments or user registration.", scope="Add orders")
    assert "registration" in rows["commerce"].value
    assert rows["scope"].value is None


def test_source_notes_must_be_unique_and_verbatim():
    from pathlib import Path
    from app.contracts import Snapshot
    data = json.loads((Path(__file__).resolve().parents[2] / "fixtures/v3-check.json").read_text())
    data.pop("request_id")
    data.update(ready=True, blockers=[])
    note = dict(source="m0", label="menu", quote="an online menu", kind="Explicit")
    assert Snapshot(**data, notes=[note]).notes[0].label == "menu"
    for invalid in [[note, note], [dict(note, source="m9")], [dict(note, label="cart")],
                    [dict(note, quote="new menu")]]:
        with pytest.raises(ValueError, match="Invalid source note"):
            Snapshot(**data, notes=invalid)


def test_keep_qualified_features_out_of_unconditional_proposals():
    for text, proposal in [
        ("Add a blog in phase two.", "Add a blog"),
        ("A blog is optional.", "Include blog"),
        ("Add online booking if the budget allows.", "Add online booking"),
        ("No online payments at launch.", "Accept online payments"),
    ]:
        assert check(text, scope=proposal)["scope"].status == "unclear"


def test_complete_partial_scope_and_keep_exact_source():
    first = "Build a website for my gym."
    features = "Members should be able to see our opening hours, available fitness classes and trainer profiles."
    for line in [features, "Visitors can view room types and amenities."]:
        text = first + " " + line
        change = Change(field="scope", value=first, reason="Proposed", status="pending_review",
                        evidence=[Evidence(source="m0", quote=first)])
        out = reconcile(Analysis(request_id="review", base_version=0, changes=[change], warnings=[]),
                        {"m0": text}, "m0", {})
        scope = out.changes[0]
        assert scope.value == text and scope.status == "pending_review"
        assert [e.quote for e in scope.evidence] == [first, line]
    for line in ["Show a gallery only if affordable.", "Include trainer profiles later.", "Show class times?"]:
        assert check(first + " " + line, scope=first)["scope"].value == first


def test_named_payment_and_plain_explanation():
    text = "Build a responsive e-commerce website for my clothing store with 100 products, Razorpay payments, customer login, cart and order tracking."
    rows = check(text + " My budget is ₹80,000. Launch by February 15, 2027. I will provide product photos and descriptions.")
    assert rows["commerce"].value == text[:-1]
    assert rows["commerce"].status == "pending_review"
    assert "orders" in check("Include Razorpay payments.")["commerce"].question
    assert not check("Optional Stripe payments and checkout.")
    text = "Make me a good website."
    vague = Change(field="scope", value=None, status="unclear", reason="Missing under the confirmation rule.",
                   evidence=[Evidence(source="m0", quote=text)])
    out = reconcile(Analysis(request_id="review", base_version=0, changes=[vague], warnings=[]),
                    {"m0": text}, "m0", {})
    assert "rule" not in out.changes[0].reason and out.changes[0].status == "unclear"


def test_reconcile_conflicting_spending_caps_and_equivalent_amounts():
    text = "My maximum budget is ₹20,000. However, I cannot spend more than ₹10,000."
    row = check(text, budget="₹20,000")["budget"]
    assert row.status == "disputed" and row.value is None
    assert [q.quote for q in row.evidence] == ["budget is ₹20,000", "cannot spend more than ₹10,000"]
    assert "budget" not in check("Budget INR 20k. Budget ₹20,000. Products cost ₹100 each.")
    assert "budget" not in check("Budget ₹20,000 or budget ₹25,000 if approved.")
