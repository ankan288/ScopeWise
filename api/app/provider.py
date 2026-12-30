"""Analysis adapters. No provider output can write a snapshot."""

import asyncio
import json
import os

import httpx
import httpx2

from .contracts import (
    ROOT,
    CATALOG,
    Analysis,
    Analyze,
    Change,
    Evidence,
    Extraction,
    ScopeCreepItem,
    ScopeCreepRequest,
    ScopeCreepResponse,
    Verification,
    WarningItem,
)


class ProviderError(Exception):
    def __init__(
        self, message="Analysis unavailable. Review the source manually.", retry=False
    ):
        self.message = message
        self.retry = retry
        super().__init__(message)


def fixture(req: Analyze):
    prefix = ROOT / "fixtures" / f"v{len(req.messages)}-analyze.json"
    if prefix.exists():
        expected = Analyze.model_validate_json(prefix.read_text(encoding="utf8"))

        # Allow custom questions and promoted priorities, but never replay facts
        # against a different source history or an incompatible previous decision.
        def facts(rows):
            return {d.field: (d.status, d.value, d.evidence) for d in rows}

        if expected.messages == req.messages and facts(req.current) == facts(
            expected.current
        ):
            response = Analysis.model_validate_json(
                prefix.with_name(prefix.name.replace("analyze", "analysis")).read_text(
                    encoding="utf8"
                )
            )
            response.request_id = req.request_id
            response.base_version = req.base_version
            return response
    raise ProviderError(
        "Demo suggestions cover the bakery example only. Review this message manually."
    )


def schema_for_provider(schema):
    # Keep the provider projection small. Pydantic enforces lengths and patterns locally.
    if isinstance(schema, list):
        return [schema_for_provider(x) for x in schema]
    if isinstance(schema, dict):
        return {
            k: schema_for_provider(v)
            for k, v in schema.items()
            if k not in ("pattern", "minLength", "maxLength")
        }
    return schema


def instructions(name):
    body = (ROOT / f"prompts/{name}.md").read_text(encoding="utf8")
    return body.split("## System instruction")[1].split("## Example")[0].strip()


PROMPTS = {"a": instructions("extract"), "b": instructions("verify")}
SCHEMAS = {
    k: schema_for_provider(
        json.loads((ROOT / f"contracts/pass-{k}.schema.json").read_text())
    )
    for k in PROMPTS
}


async def gemini(stage, data):
    from google import genai
    from google.genai import errors, types

    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not key:
        raise ProviderError("No server key is configured. Use manual review.")
    opts = types.HttpOptions(
        timeout=12000, retry_options=types.HttpRetryOptions(attempts=1)
    )
    config = types.GenerateContentConfig(
        system_instruction=PROMPTS[stage],
        response_mime_type="application/json",
        response_json_schema=SCHEMAS[stage],
    )
    try:
        async with genai.Client(api_key=key, http_options=opts).aio as client:
            result = await client.models.generate_content(
                model=os.getenv("GEMINI_MODEL", "gemini-3.8-flash"),
                contents=json.dumps(data, ensure_ascii=False),
                config=config,
            )
            if not result.text:
                raise ProviderError()
            return result.text
    except errors.APIError as exc:
        retry = exc.code == 429 or 500 <= exc.code < 600
        raise ProviderError(retry=retry) from None


def unique(rows):
    if len({c.field for c in rows}) != len(rows):
        raise ProviderError()


async def analyze_live(req: Analyze, send=None):
    call = send or gemini
    budget = 1

    async def run(stage, payload):
        nonlocal budget
        while True:
            try:
                return await asyncio.wait_for(call(stage, payload), timeout=12)
            except (
                TimeoutError,
                asyncio.TimeoutError,
                httpx.TransportError,
                httpx2.TransportError,
                ProviderError,
            ) as exc:
                if isinstance(exc, ProviderError) and not exc.retry:
                    raise
                if not budget:
                    raise ProviderError(retry=True) from None
                budget -= 1
                await asyncio.sleep(0.2)

    source = {m.id: m.text for m in req.messages}
    latest = req.messages[-1].id
    previous = {d.field: d for d in req.current}
    data = {"catalog": CATALOG, **req.model_dump(include={"messages", "current"})}
    output = Analysis(
        request_id=req.request_id,
        base_version=req.base_version,
        changes=[],
        warnings=[],
    )
    extracted = Extraction.model_validate_json(await run("a", data)).candidates
    unique(extracted)
    valid = {}
    for c in extracted:
        if not any(e.source == latest for e in c.evidence) or any(
            e.quote not in source.get(e.source, "") for e in c.evidence
        ):
            output.warnings.append(WarningItem(field=c.field, code="quote_mismatch"))
        elif any(source[e.source].count(e.quote) > 1 for e in c.evidence):
            output.warnings.append(WarningItem(field=c.field, code="ambiguous_source"))
        else:
            valid[c.field] = c
    if not valid:
        return output

    second = {**data, "candidates": [x.model_dump() for x in valid.values()]}
    verdicts = Verification.model_validate_json(await run("b", second)).verdicts
    unique(verdicts)
    if set(valid) != {v.field for v in verdicts}:
        raise ProviderError()
    for v in verdicts:
        c = valid[v.field]
        old = previous.get(v.field)
        if v.verdict == "unsupported":
            output.warnings.append(WarningItem(field=c.field, code="unsupported"))
            continue
        state = "unclear"
        reason = v.reason
        if v.verdict == "disputed":
            state = "disputed"
        elif v.verdict == "supported" and c.claim is not None:
            state = "pending_review"
        if (
            old
            and old.status == "confirmed"
            and (c.claim != old.value or state != "pending_review")
        ):
            state = "disputed"
            reason = (
                "Check this against the earlier commitment before accepting a change."
            )
        if old and old.status == "disputed" and state != "pending_review":
            state = "disputed"
        output.changes.append(
            Change(
                field=c.field,
                status=state,
                evidence=c.evidence,
                value=c.claim if state == "pending_review" else None,
                reason=reason,
            )
        )
    return output


_CREEP_RULES = [
    (
        "commerce",
        "high",
        ("deposit", "checkout", "pay online", "payment", "stripe", "razorpay", "cart"),
        "New payment or ordering request",
        "Adds transactional checkout/payment work beyond a view-only site.",
    ),
    (
        "pages",
        "medium",
        ("blog", "booking", "admin", "dashboard", "login", "portal", "cms", "newsletter", "extra page", "also add"),
        "Additional pages or features requested",
        "Expands page count or custom functionality beyond the agreed page list.",
    ),
    (
        "deadline",
        "high",
        ("sooner", "earlier", "rush", "tomorrow", "asap", "urgent", "next week"),
        "Accelerated timeline request",
        "Compresses delivery schedule and may require rush capacity.",
    ),
    (
        "budget",
        "high",
        ("discount", "lower budget", "cheaper", "less than", "reduce the price"),
        "Budget reduction request",
        "Reduces available budget while scope expectations remain unchanged.",
    ),
]


def _find_sentence(text: str, keyword: str) -> str | None:
    lower = text.lower()
    idx = lower.find(keyword)
    if idx == -1:
        return None
    start = max(0, text.rfind(".", 0, idx) + 1)
    end = text.find(".", idx)
    sentence = text[start : (end + 1 if end != -1 else len(text))].strip()
    if not sentence or len(sentence) > 500:
        return text[max(0, idx - 20) : min(len(text), idx + 80)].strip()
    return sentence


def _heuristic_creep(req: ScopeCreepRequest) -> list[ScopeCreepItem]:
    latest = req.messages[-1]
    prev = {d.field: d for d in req.current}
    alerts: list[ScopeCreepItem] = []
    seen: set[str] = set()
    for field, severity, keywords, summary, impact in _CREEP_RULES:
        d = prev.get(field)
        if not d or d.status not in ("confirmed", "disputed"):
            continue
        for kw in keywords:
            quote = _find_sentence(latest.text, kw)
            if quote and field not in seen:
                # Avoid false positive when the message explicitly re-confirms an exclusion
                if field == "commerce" and any(
                    neg in quote.lower() for neg in ("no online", "no deposit", "no payment", "view-only")
                ):
                    continue
                seen.add(field)
                alerts.append(
                    ScopeCreepItem(
                        field=field,
                        severity=severity,
                        summary=summary[:240],
                        impact=impact[:240],
                        evidence=Evidence(source=latest.id, quote=quote[:500]),
                    )
                )
                break
    return alerts


async def detect_scope_creep(req: ScopeCreepRequest, live: bool) -> ScopeCreepResponse:
    alerts = _heuristic_creep(req)
    used_mode: str = "heuristic"
    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if live and key:
        try:
            from google import genai
            from google.genai import types

            latest = req.messages[-1]
            schema = {
                "type": "object",
                "properties": {
                    "alerts": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "field": {"type": "string"},
                                "severity": {"type": "string", "enum": ["low", "medium", "high"]},
                                "summary": {"type": "string"},
                                "impact": {"type": "string"},
                                "quote": {"type": "string"},
                            },
                            "required": ["field", "severity", "summary", "impact", "quote"],
                        },
                    }
                },
                "required": ["alerts"],
            }
            prompt = (
                "Compare the newest client message against the previously confirmed decisions. "
                "Identify any scope creep: new features, extra pages, payment/commerce additions, "
                "tighter deadlines, or budget reductions that contradict or expand confirmed scope. "
                "Only cite exact verbatim substrings from the newest message. Return empty list if none."
            )
            payload = {
                "confirmed": [
                    {"field": d.field, "value": d.value}
                    for d in req.current
                    if d.status == "confirmed"
                ],
                "newest_message": latest.text,
            }
            opts = types.HttpOptions(
                timeout=12000, retry_options=types.HttpRetryOptions(attempts=1)
            )
            config = types.GenerateContentConfig(
                system_instruction=prompt,
                response_mime_type="application/json",
                response_json_schema=schema,
            )
            async with genai.Client(api_key=key, http_options=opts).aio as client:
                res = await asyncio.wait_for(
                    client.models.generate_content(
                        model=os.getenv("GEMINI_MODEL", "gemini-3-flash-preview"),
                        contents=json.dumps(payload, ensure_ascii=False),
                        config=config,
                    ),
                    timeout=12,
                )
            if res.text:
                parsed = json.loads(res.text)
                existing_fields = {a.field for a in alerts}
                for item in parsed.get("alerts", []):
                    q = item.get("quote", "")
                    f = item.get("field", "")
                    if (
                        f in CATALOG
                        and f not in existing_fields
                        and q
                        and q in latest.text
                        and len(q) <= 500
                    ):
                        alerts.append(
                            ScopeCreepItem(
                                field=f,
                                severity=item.get("severity", "medium"),
                                summary=str(item.get("summary", "Scope change detected"))[:240],
                                impact=str(item.get("impact", "Review impact before quoting"))[:240],
                                evidence=Evidence(source=latest.id, quote=q),
                            )
                        )
                        existing_fields.add(f)
                used_mode = "live"
        except Exception:
            pass
    return ScopeCreepResponse(
        request_id=req.request_id, alerts=alerts[:8], mode=used_mode
    )
