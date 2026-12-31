import pytest
from pydantic import ValidationError
from app.contracts import Check, CATALOG, readiness, Analysis, Change, Evidence
from app.review import reconcile


def test_informational_commerce_is_optional_until_a_transaction_is_mentioned():
    rows = [dict(field=k, priority="medium" if k=="commerce" else v["minimum_priority"],
                 question=v["default_question"], status="missing", evidence=[], value=None)
            for k,v in CATALOG.items()]
    data = dict(request_id="gym", version=1, decisions=rows,
                messages=[dict(id="m0",text="Gym website showing opening hours and fitness classes.")])
    assert "commerce" not in readiness(Check.model_validate(data)).blockers
    data["messages"][0]["text"] += " Members should pay online."
    with pytest.raises(ValidationError):
        Check.model_validate(data)
    next(r for r in rows if r["field"] == "commerce")["priority"] = "high"
    assert "commerce" in readiness(Check.model_validate(data)).blockers


def test_gym_reason_describes_quoted_features():
    text = "Members should see our opening hours and available fitness classes."
    change = Change(field="scope",status="pending_review",value="Gym information",
                    evidence=[Evidence(source="m0",quote=text)],reason="The claim matches the catalog rule.")
    result = reconcile(Analysis(request_id="gym",base_version=0,changes=[change],warnings=[]),
                       {"m0":text},"m0",{})
    reason = result.changes[0].reason
    assert "opening hours" in reason and "classes" in reason
    assert "catalog" not in reason and "claim" not in reason


def test_supplied_photos_belong_to_content():
    text = "Build a gym website. Show opening hours. We will provide the photos."
    change = Change(field="scope", status="pending_review", value=text,
                    evidence=[Evidence(source="m0", quote=text)], reason="Requested.")
    result = reconcile(Analysis(request_id="gym", base_version=0, changes=[change], warnings=[]),
                       {"m0": text}, "m0", {})
    fields = {row.field: row for row in result.changes}
    assert fields["scope"].value == "Build a gym website. Show opening hours."
    assert fields["content"].value == "We will provide the photos"
    assert fields["content"].evidence[0].quote in text
