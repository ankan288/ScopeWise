"""Wire models and cross-field invariants for stateless review."""

from datetime import datetime
from typing import Annotated, Literal
from pathlib import Path
import csv
import re
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_serializer, model_validator

ROOT = Path(__file__).resolve().parents[2]
with (ROOT / "planning/field-catalog.csv").open(encoding="utf-8-sig") as f:
    CATALOG = {r["field"]: r for r in csv.DictReader(f)}

Key = Literal[
    "scope", "commerce", "pages", "deadline", "budget", "acceptance", "content", "style"
]
Priority = Literal["low", "medium", "high"]
PRIORITIES = ["low", "medium", "high"]
MsgID = Annotated[str, StringConstraints(pattern=r"^m[0-9]$")]
Text = Annotated[str, StringConstraints(max_length=240, pattern=r"\S")]
Claim = Annotated[str, StringConstraints(max_length=400, pattern=r"\S")]


class Model(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class Source(Model):
    id: MsgID
    text: str = Field(max_length=4000, pattern=r"\S")


class Evidence(Model):
    source: MsgID
    quote: str = Field(max_length=500, pattern=r"\S")


# Keep these patterns in sync with web/src/review.ts. Only absent commerce
# on a clearly informational site can fall below the normal catalog floor.
INFO_SITE = r"\b(?:inventory management|warehouse (?:system|app(?:lication)?)|desktop app|software for|informational|brochure|portfolio|opening hours|business hours|fitness classes|class schedule|visiting hours|contact details|display information)\b|খোলার সময়"
TRANSACTION = r"\b(?:orders?|ordering|pay|payments?|paid|checkout|cart|deposits?|book(?![\s-]+clubs?\b)|booking|bookings|shop|store|e-?commerce|subscriptions?|purchase|sell|buy|fees?|donations?|reservations?)\b|অর্ডার|পেমেন্ট|বুকিং|কেনা|বিক্রি"


def informational(messages):
    text = " ".join(m.text for m in messages)
    return bool(re.search(INFO_SITE, text, re.I) and not re.search(TRANSACTION, text, re.I))


class Decision(Model):
    field: Key
    priority: Priority
    status: Literal["confirmed", "unclear", "missing", "disputed"]
    value: Claim | None
    question: Text
    evidence: list[Evidence] = Field(max_length=4)

    @model_validator(mode="after")
    def valid_state(self):
        floor = CATALOG[self.field]["minimum_priority"]
        if self.field == "commerce" and self.status == "missing":
            floor = "medium"  # validate against the full conversation below
        if PRIORITIES.index(self.priority) < PRIORITIES.index(floor):
            raise ValueError("priority floor")
        if (self.status == "confirmed") != (self.value is not None):
            raise ValueError("unreviewed value")
        if self.status == "confirmed" and not self.evidence:
            raise ValueError("confirmation needs evidence")
        if self.status == "missing" and self.evidence:
            raise ValueError("missing field cannot cite evidence")
        if (
            self.status == "disputed"
            and len({(e.source, e.quote) for e in self.evidence}) < 2
        ):
            raise ValueError("dispute requires two passages")
        return self


def validate_rows(rows, messages):
    if len(rows) != len(CATALOG) or {r.field for r in rows} != set(CATALOG):
        raise ValueError("expected eight distinct decisions")
    source = {m.id: m.text for m in messages}
    for d in rows:
        if d.field == "commerce" and d.priority != "high" and not informational(messages):
            raise ValueError("commerce priority requires an informational site")
        if any(e.quote not in source.get(e.source, "") for e in d.evidence):
            raise ValueError("quote mismatch")


class Context(Model):
    request_id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    messages: list[Source] = Field(min_length=1, max_length=10)

    @model_validator(mode="after")
    def history(self):
        if sum(len(m.text) for m in self.messages) > 16000:
            raise ValueError("conversation too long")
        if any(m.id != f"m{i}" for i, m in enumerate(self.messages)):
            raise ValueError("invalid chronology")
        return self


class Analyze(Context):
    base_version: int = Field(ge=0)
    current: list[Decision] = Field(max_length=8)

    @model_validator(mode="after")
    def valid_context(self):
        if self.base_version == 0:
            if self.current or len(self.messages) != 1:
                raise ValueError("invalid intake")
        else:
            if len(self.messages) < 2 or self.base_version < len(self.messages) - 1:
                raise ValueError("invalid reply")
            validate_rows(self.current, self.messages[:-1])
        return self


class Check(Context):
    version: int = Field(ge=1)
    decisions: list[Decision] = Field(min_length=8, max_length=8)

    @model_validator(mode="after")
    def valid_decisions(self):
        if self.version < len(self.messages):
            raise ValueError("invalid version")
        validate_rows(self.decisions, self.messages)
        return self


class Readiness(Model):
    version: int
    request_id: str
    ready: bool
    blockers: list[Key]


def readiness(data: Check):
    blockers = [
        d.field
        for d in data.decisions
        if d.status == "disputed" or (d.priority == "high" and d.status != "confirmed")
    ]
    return Readiness(
        request_id=data.request_id,
        version=data.version,
        ready=not blockers,
        blockers=blockers,
    )


class Change(Model):
    field: Key
    status: Literal["pending_review", "unclear", "disputed"]
    value: Claim | None
    evidence: list[Evidence] = Field(min_length=1, max_length=4)
    reason: Text
    question: Text | None = None

    @model_validator(mode="after")
    def pending_only(self):
        if (self.status == "pending_review") != (self.value is not None):
            raise ValueError("unexpected claim")
        return self

    @model_serializer(mode="wrap")
    def serialize(self, handler):
        data = handler(self)
        if data.get("question") is None:
            data.pop("question", None)
        return data


class WarningItem(Model):
    field: Key
    code: Literal["quote_mismatch", "unsupported", "ambiguous_source"]


class Analysis(Model):
    request_id: str
    base_version: int
    changes: list[Change] = Field(max_length=8)
    warnings: list[WarningItem] = Field(max_length=8)


class Candidate(Model):
    field: Key
    claim: Claim | None
    evidence: list[Evidence] = Field(min_length=1, max_length=4)


class Extraction(Model):
    candidates: list[Candidate] = Field(max_length=8)


class Verdict(Model):
    field: Key
    verdict: Literal["supported", "unclear", "unsupported", "disputed"]
    reason: Text
    question: Text | None = None


class Verification(Model):
    verdicts: list[Verdict] = Field(max_length=8)


WEIGHTS = {"high": 3, "medium": 2, "low": 1}


def readiness_score(decisions: list[Decision]) -> dict:
    total = sum(WEIGHTS[d.priority] for d in decisions)
    earned = 0.0
    disputes = 0
    for d in decisions:
        w = WEIGHTS[d.priority]
        if d.status == "confirmed":
            earned += w
        elif d.status == "unclear":
            earned += 0.25 * w
        elif d.status == "disputed":
            disputes += 1
    # Match JavaScript Math.round for half points in the workspace.
    raw = int((earned / total) * 100 + 0.5) if total else 0
    penalty = disputes * 15
    score = max(0, min(100, raw - penalty))
    return {
        "score": score,
        "confirmed": sum(1 for d in decisions if d.status == "confirmed"),
        "unclear": sum(1 for d in decisions if d.status == "unclear"),
        "missing": sum(1 for d in decisions if d.status == "missing"),
        "disputed": disputes,
    }


class ScopeCreepItem(Model):
    field: Key
    severity: Literal["low", "medium", "high"]
    summary: Text
    impact: Text
    evidence: Evidence


class ScopeCreepRequest(Context):
    current: list[Decision] = Field(min_length=8, max_length=8)

    @model_validator(mode="after")
    def previous_context(self):
        if len(self.messages) < 2:
            raise ValueError("a reply is required")
        validate_rows(self.current, self.messages[:-1])
        return self


class ScopeCreepResponse(Model):
    request_id: str
    alerts: list[ScopeCreepItem] = Field(max_length=8)
    mode: Literal["live", "heuristic"]


class Order(Model):
    change: str = Field(pattern=r"\S", max_length=600)
    currency: Literal["INR", "USD", "EUR", "GBP"]
    base: int = Field(ge=0, le=1000000000)
    rate: int = Field(ge=0, le=1000000)
    hours: int = Field(ge=0, le=10000)
    days: int = Field(ge=0, le=3650)


class Advice(Order):
    brief: str = Field(max_length=20000)
    tone: Literal["Friendly", "Professional", "Firm"]
    language: Literal["English", "Hindi", "Bengali"]


class Suggestion(Model):
    risks: list[str] = Field(max_length=10)
    reply: str = Field(min_length=1, max_length=3000)
    suggested_hours: int = Field(ge=0, le=10000)


class SourceNote(Model):
    source: MsgID
    quote: str = Field(pattern=r"\S", max_length=4000)
    label: str = Field(pattern=r"\S", max_length=4000)
    kind: Literal["Explicit", "Excluded", "Optional", "Conditional", "Future scope", "Unclear", "Disputed"]


class Snapshot(Check):
    notes: list[SourceNote] = Field(default_factory=list, max_length=100)
    orders: list[Order] = Field(default_factory=list, max_length=29)
    # Reuse the exact validation applied to /v1/check for every saved version.
    request_id: Literal["snapshot"] = Field(default="snapshot", exclude=True)
    blockers: list[Key]
    ready: bool
    approved: str | None = None
    approvedBy: str | None = Field(default=None, max_length=120)
    approvalComment: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def verify_state(self):
        sources = {m.id: m.text for m in self.messages}
        seen = set()
        for note in self.notes:
            key = (note.source, note.quote, note.label)
            if key in seen or note.quote not in sources.get(note.source, "") or note.label not in note.quote:
                raise ValueError("Invalid source note")
            seen.add(key)
        expected = readiness(self)
        if self.ready != expected.ready or self.blockers != expected.blockers:
            raise ValueError("inconsistent readiness")
        if self.approved is not None:
            iso = self.approved[:-1] + "+00:00" if self.approved.endswith("Z") else self.approved
            if not self.ready or datetime.fromisoformat(iso).tzinfo is None:
                raise ValueError("invalid approval")
        elif self.approvedBy or self.approvalComment:
            raise ValueError("missing approval")
        return self


class ProjectSave(Model):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    title: str = Field(pattern=r"\S", max_length=120)
    client_name: str = Field(default="", max_length=120)
    client_email: str = Field(default="", max_length=160)
    history: list[Snapshot] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def chronology(self):
        for old, new in zip(self.history, self.history[1:]):
            if (
                new.version != old.version + 1
                or new.orders[:len(old.orders)] != old.orders
                or len(new.orders) > len(old.orders) + 1
                or new.messages[: len(old.messages)] != old.messages
            ):
                raise ValueError("invalid version history")
        return self


class PortalCreate(Model):
    days: int = Field(default=7, ge=1, le=30)
    version: int = Field(ge=1)


class ReviewItem(Model):
    verdict: Literal["Accept", "Revise", "Comment"]
    note: str = Field(max_length=240)


class PortalRespond(Model):
    items: dict[Key, ReviewItem] = Field(default_factory=dict)
    action: Literal["approve", "request_changes"]
    client_name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    comment: str = Field(default="", max_length=2000)


EmailStr = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=3,
        max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    ),
]


def _validate_password_strength(password: str) -> str:
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        raise ValueError("Password must include at least one letter and one number.")
    return password


class RegisterRequest(Model):
    full_name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def check_password(self):
        _validate_password_strength(self.password)
        return self


class LoginRequest(Model):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(Model):
    email: EmailStr


class ResetPasswordRequest(Model):
    token: str = Field(min_length=1, max_length=128, pattern=r"\S")
    new_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def check_password(self):
        _validate_password_strength(self.new_password)
        return self


class UserPublic(Model):
    id: str
    full_name: str
    email: str
    role: Literal["owner", "editor", "viewer"] = "editor"


class AuthResponse(Model):
    token: str
    user: UserPublic


class RoleUpdate(Model):
    email: EmailStr
    role: Literal["owner", "editor", "viewer"]


class ChangePasswordRequest(Model):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def check_password(self):
        _validate_password_strength(self.new_password)
        return self
