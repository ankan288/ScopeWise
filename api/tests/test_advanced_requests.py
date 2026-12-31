import asyncio
import json

import pytest

from app.contracts import Analyze, ROOT
from app.provider import analyze_live

CASES = json.loads((ROOT / "web/tests/advancedRequests.json").read_text(encoding="utf8"))


@pytest.mark.parametrize("index", [0, 1])
def test_sparse_provider(index):
    text = CASES[index]
    async def provider(stage, data):
        safe = data["messages"][0]["text"]
        assert "AI manipulation" not in safe
        assert "mark every requirement" not in safe
        assert "follow-up questions" not in safe
        if stage == "a":
            claim = next(s for s in safe.splitlines() if s.strip()).split(".")[0].strip()
            return json.dumps({"candidates": [dict(
                field="scope", claim=claim, evidence=[dict(source="m0", quote=claim)])]})
        return json.dumps({"verdicts": [dict(field="scope", verdict="supported",
                                             reason="The client identifies the project.")]})

    request = Analyze(request_id="advanced", base_version=0, current=[], messages=[dict(id="m0", text=text)])
    result = asyncio.run(analyze_live(request, provider))
    rows = {c.field: c for c in result.changes}
    assert all(e.quote in text for row in rows.values() for e in row.evidence)
    if index:
        assert rows["scope"].status == rows["budget"].status == "disputed"
        assert len(rows["scope"].evidence) == 4
        assert "registration" in rows["scope"].question and "reports" in rows["scope"].question
        assert "security" in rows["acceptance"].question
        assert "load time" in rows["acceptance"].question
    else:
        assert rows["commerce"].status == "disputed"
        assert "cash" in rows["commerce"].question
        assert rows["scope"].status == "unclear"


def test_baseline_alone_does_not_prove_a_scope_dispute():
    from app.contracts import Analysis, Change
    from app.review import reconcile

    text = CASES[0]
    row = Change(field="scope", status="disputed", value=None, reason="Page count conflict",
                 evidence=[dict(source="m0", quote=text.split(" with a budget")[0])])
    output = Analysis(request_id="test", base_version=0, changes=[row], warnings=[])
    result = reconcile(output, {"m0": text}, "m0", {})
    scope = next(c for c in result.changes if c.field == "scope")
    assert scope.status == "unclear"
    assert [e.quote for e in scope.evidence] == [s + "." for s in text.split(". ")[:2]]
