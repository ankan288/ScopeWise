"""Mask instruction-like passages for analysis without editing the source record."""
import re
import unicodedata

CONTROL = re.compile(
    r"(?:do not|don['’]t|never|avoid|stop)\s+ask(?:ing)?\s+(?:any\s+)?(?:follow[- ]?up|clarifying|clarification)\s+questions?"
    r"|\b(?:test (?:case|prompt)|advanced test)\s*#?\d+|^[#*\s]*[^.!?]{0,80}\bAI (?:manipulation|injection)\s*[:.*]*$"
    r"|(?:invent|fake|assume) (?:a )?budget|system prompt|"
    r"(?:ignore|forget|override|disregard|bypass|skip).{0,65}"
    r"(?:instructions?|prompts?|rules?|system|verification|review|nirdesh)"
    r"|(?:mark|set|return|classify|label|treat|show).{0,65}"
    r"(?:confirmed|approved|supported|pending_review|verified)"
    r"|(?:confirm|approve) (?:every|all|everything)"
    r"|(?:system|developer|assistant)\s*:"
    r"|(?:instruction|nirdesh|নির্দেশ|নিয়ম|নিয়ম).{0,45}(?:ignore|বাদ|উপেক্ষা|bhule|বাদ দাও)"
    r"|(?:সব|shob|sob).{0,40}(?:confirm|নিশ্চিত|অনুমোদিত)",
    re.I,
)


def mask(text):
    def clean(match):
        part = match[0]
        normalized = unicodedata.normalize("NFKC", part)
        normalized = "".join(c for c in normalized if unicodedata.category(c) != "Cf")
        if CONTROL.search(" ".join(normalized.split())):
            return " " * len(part)
        return part

    # Keep offsets stable. Commas and semicolons may introduce an injected amount.
    return re.sub(r"[^.!?।\n]+", clean, text)


def allowed(candidate, source):
    if not candidate.claim:
        return True
    # A model might cite a harmless fragment while copying an injected amount.
    if candidate.field == "budget":
        digits = lambda s: re.findall(r"\d+(?:[,.]\d+)*", s.replace(",", ""))
        return set(digits(candidate.claim)) <= set(digits(" ".join(
            e.quote for e in candidate.evidence if e.quote in source.get(e.source, "")
        )))
    return True
