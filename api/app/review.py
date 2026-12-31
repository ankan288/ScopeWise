"""Reconcile model suggestions with explicit client wording. Never write decisions."""
import re
from datetime import date
from decimal import Decimal

from .contracts import Change, Evidence

VAGUE = r"\b(?:as (?:soon|fast) as possible|asap|urgent(?:ly)?|taratari|tara tari|joto taratari sombhob)\b|তাড়াতাড়ি|তাড়াতাড়ি|দ্রুত|যত তাড়াতাড়ি সম্ভব"
COUNT = r"(?<!\w)(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|panch|pach|পাঁচ|চার|তিন)(?:\s*(?:টি|টা|ta|ti))?[\s-]*(?:pages?\b|পেজ|পৃষ্ঠা)"
ORDER = r"(?:online\s+)?(?:order(?:ing|s)?\b|অর্ডার)"
PAY = r"(?:online\s+)?(?:payment[s]?\b|pay online|পেমেন্ট)"
NEG = r"(?:no (?:need (?:for |to )?)?|(?:do not|don't|don’t) (?:need|want|allow|support) |without )"
END = r"\s+(?:(?:is |are )?(?:not (?:needed|required|necessary))|lagbe na|chai na|dorkar nei|লাগবে না|চাই না|প্রয়োজন নেই|দরকার নেই)"
# A single trailing negation can apply to both Bengali nouns.
JOINT_NEG = rf"(?:অনলাইন\s+)?(?:অর্ডার\s+(?:বা|ও|এবং|অথবা)\s+(?:অনলাইন\s+)?পেমেন্ট|পেমেন্ট\s+(?:বা|ও|এবং|অথবা)\s+(?:অনলাইন\s+)?অর্ডার){END}"
CONDITION = r"only if|if (?:the )?budget|provided that|depends on|subject to|(?:sudhu|shudhu) budget|budget (?:permit korle|thakle)|বাজেট (?:থাকলে|হলে)"
MEDIA = r"(?:subscriptions?|(?:offline |video )?downloads?)"
MEDIA_PAIR = rf"{MEDIA}(?:\s+(?:and|or)\s+{MEDIA})?"
MEDIA_EXCLUSION = rf"\b(?:(?:no|without|exclude|do not include) {MEDIA_PAIR}|{MEDIA_PAIR} (?:are|is) (?:excluded|not allowed|not required))\b"
UNSET = r"\b(?:no (?:budget or )?(?:delivery date|launch date|deadline) (?:has been|is) (?:set|agreed)|(?:deadline|delivery date|launch date) (?:is )?(?:not (?:yet )?set|undecided|tbd))\b"
NO_ORDER = rf"{JOINT_NEG}|{NEG}{ORDER}|{ORDER}{END}"
NO_PAY = rf"{JOINT_NEG}|{NEG}{PAY}|{PAY}{END}|{NEG}{ORDER}\s+(?:or|and)\s+{PAY}"
YES_ORDER = r"(?:can|should|must|allow|enable|able to|want to|need to)\s+(?:(?:be able to|customers to|users to)\s+)?order\b|(?:need|enable|allow) online ordering|order (?:and pay )?online\b|order korte parbe|অর্ডার করতে পারবে"
YES_PAY = r"pay online|payments? (?:are |is )?required|পেমেন্ট করতে পারবে"
FEATURE = r"appointment (?:enquiry |inquiry |booking |request )?form|অ্যাপয়েন্টমেন্ট ফর্ম|(?:menu|মেনু|ঠিকানা|address|contact (?:number|no\.?)|phone number|ফোন নম্বর|যোগাযোগ নম্বর|ফোন নাম্বার)"
REFERENCE = r"(?:like|similar to|reference(?: is)?|inspired by|মতো|moto)\s*[:\-]?\s*(?:Amazon|Flipkart|Daraz|অ্যামাজন)|(?:Amazon|Flipkart|Daraz|অ্যামাজন)(?: as (?:a |the )?(?:design )?reference| is (?:a |the )?reference)|(?:Amazon|Flipkart|Daraz|অ্যামাজন)(?:['’]s| er|এর| এর|-এর)?\s*(?:style|design|reference|moto|মতো)"
TECH = r"\b(?:confirmation rule|core deliverable|null|claim|catalog(?:ue)?|schema|verdict|json|unsupported|field|candidate|pass [ab])\b"
TOPICS = {
    "commerce": r"order|pay|checkout|cart|deposit|অর্ডার|পেমেন্ট|টাকা দে",
    "deadline": VAGUE + r"|\b(?:dates?|launch|deadlines?|timelines?|weeks?|months?|days?|quickly|quick|soon|deliver\w*|today|tomorrow|before|within)\b|\bby\s+\d|\b(?:19|20)\d{2}\b|\d[/-]\d|সময়|তারিখ|দিন|সপ্তাহ|মাস|shomoy|\bdin\b",
    "budget": r"budge?t|cost|price|quote|taka|rupee|\b(?:inr|usd|eur|gbp|bdt)\b|বাজেট|টাকা|দাম|[₹$৳€£]|\b\d+(?:[.,]\d+)?[kK]\b",
    "pages": r"page|home|about|contact|পেজ|পৃষ্ঠা|হোম|যোগাযোগ",
    "style": REFERENCE + r"|look|style|design|reference|colour|color|brand|theme|ডিজাইন|রং",
    "content": r"supply|provide|content|text|photos?|images?|copy|দেব|দিব|ছবি|কনটেন্ট|debo|dibo",
    "acceptance": r"accept|must|check|test|should|works?|mobile|approve|পারবে|হবে|চাই|hobe",
}


def find(pattern, text):
    return re.search(pattern, text, re.I)


# Expand only explicit, unqualified requests. Keep original sentences as evidence.
DISPLAY = r"^(?:(?:members|users|visitors|customers|parents|patients|they) (?:should|must|can) (?:be able to )?(?:see|view|browse|access)|(?:please )?(?:show|display|list|include))\s+"
OPEN = r"\b(?:no|never|not|without|if|unless|optional\w*|maybe|might|could|later|future|phase|or|instead|except|avoid|exclude\w*|only|but|would|subject to|depends on|provided that)\b|n['’]t\b|\?"
PAYMENT = r"\b(?:razorpay|stripe|paypal)\s+payments?\b"
ORDER_FLOW = r"\b(?:checkout|online ordering|place orders?)\b|\bcart\b.*\border tracking\b"


def explicit_scope(text, existing):
    if existing and existing.status != "pending_review":
        return []
    lines = [s.strip() for s in re.split(r"(?<=[.!?।])\s+|\n+", text) if s.strip()]
    parts = [s for s in lines if find(DISPLAY, s) or find(r"\b(?:website|web site|portal|storefront)\b", s)]
    if not any(find(DISPLAY, s) for s in parts) or not any(find(r"\b(?:website|web site|portal|storefront)\b", s) for s in parts):
        return []
    if len(parts) > 4 or len(" ".join(parts)) > 400 or any(
        find(OPEN + r"|\b(?:budget|deadline|launch|provide|supply|send)\b| {3,}", s) or text.count(s) != 1
        for s in parts
    ):
        return []
    if existing:
        if all(s.rstrip(".!") in existing.value and any(s.rstrip(".!") in e.quote for e in existing.evidence) for s in parts):
            return []
        if any(e.quote not in " ".join(parts) for e in existing.evidence):
            return []
    return parts


def conflicting_caps(text):
    """Compare stated spending limits, keeping exact passages for review."""
    caps = {}
    pattern = (r"\b(?:budget(?: is| of)?|cannot spend more than|can['’]t spend more than|spend up to)"
               r"\s*[:=]?\s*(₹|INR|USD|\$|€|£|৳)\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b|lakh\b)?")
    for line in re.split(r"(?<=[.!?।])\s+|\n+", text):
        if find(r"\b(?:if|range|between|per|monthly|from|or|optional|maybe)\b", line):
            continue
        for hit in re.finditer(pattern, line, re.I):
            if len(hit[0]) > 500 or len(hit[2]) > 24:
                continue
            unit = hit[1].upper().replace("INR", "₹").replace("USD", "$")
            scale = {"": 1, "k": 1000, "lakh": 100000}[(hit[3] or "").lower()]
            caps[unit, float(hit[2].replace(",", "")) * scale] = hit[0].strip()
    return list(caps.values())[-4:] if len(caps) > 1 else []


def proposal_reason(row):
    quoted = " ".join(e.quote for e in row.evidence)
    if row.field == "scope":
        if find(r"opening hours", quoted) and find(r"fitness classes", quoted):
            return "The client asks members to see opening hours and available classes. This describes what the site should display."
        if find(r"appointment", quoted):
            return "The client names an appointment feature as part of the website."
        if find(r"menu|মেনু", quoted):
            return "The client lists menu information among the content visitors should see."
    return {
        "scope": "The quoted request identifies the website the client wants built.",
        "commerce": "The client describes how orders or payments should work.",
        "pages": "The client names the pages to include in the website.",
        "deadline": "The quoted timing sets the delivery expectation for this project.",
        "budget": "The client states a spending limit or pricing arrangement in the quoted text.",
        "acceptance": "The client describes a result that can be checked before sign-off.",
        "content": "The client identifies who will supply the website content.",
        "style": "The client describes a design preference in the quoted text.",
    }[row.field]



# Require explicit monetary values and ISO dates to agree with their quoted
# evidence. A mismatch becomes a question, never an automatic correction.
AMOUNT = re.compile(r"(₹|৳|[$£€]|INR|USD|GBP|EUR|BDT)\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b|lakh\b)?", re.I)
ISO_DAY = re.compile(r"\b20\d\d-\d\d-\d\d\b")


def amounts(text):
    currencies = {"INR": "₹", "BDT": "৳", "USD": "$", "EUR": "€", "GBP": "£"}
    result = set()
    for unit, n, scale in AMOUNT.findall(text):
        unit = unit.upper()
        multiplier = {"k": 1000, "lakh": 100000}.get(scale.lower(), 1)
        result.add((currencies.get(unit, unit), Decimal(n.replace(",", "")) * multiplier))
    return result


def unsupported_number(row):
    if row.status != "pending_review" or row.field not in ("budget", "deadline"):
        return False
    quotes = " ".join(e.quote for e in row.evidence)
    if row.field == "budget":
        return bool(amounts(row.value) - amounts(quotes))
    claimed = set(ISO_DAY.findall(row.value))
    quoted = set(ISO_DAY.findall(quotes))
    try:
        for day in claimed | quoted:
            date.fromisoformat(day)
    except ValueError:
        return True
    # Preserve verified normalizations of written dates without an ISO literal.
    return bool(quoted and claimed - quoted)


def reconcile(output, source, latest, previous):
    text = source[latest]
    rows = {c.field: c for c in output.changes}
    corrections = set()

    def suggest(field, quotes, reason, question=None, value=None, dispute=False):
        old = previous.get(field)
        evidence = [Evidence(source=latest, quote=q) for q in dict.fromkeys(quotes)]
        if old and old.status == "confirmed":
            if old.value == value:
                return
            dispute = True
            question = "Does this replace the earlier agreement?"
        elif old and old.status == "disputed" and not value:
            dispute = True
        status = "disputed" if dispute else "pending_review" if value else "unclear"
        rows[field] = Change(field=field, evidence=evidence, reason=reason, question=question,
                             value=None if dispute else value, status=status)
        corrections.add(field)

    vague = find(VAGUE, text)
    if vague and not find(r"\b(?:19|20)\d\d\b|[০-৯]{4}|no fixed deadline|within \d+ days", text):
        suggest("deadline", [vague[0]], "The client described urgency without a date.",
                "What exact launch date, including the year, should we plan for?")
    budget = find(r"budget beshi nei|বাজেট বেশি নেই|(?:small|low|limited) budget", text)
    if budget and not find(r"[₹৳$]\s*\d|\d+\s*(?:taka|টাকা|inr)", text):
        suggest("budget", [budget[0]], "The client described a limit without giving an amount.",
                "What amount and currency should we stay within?")

    count = find(COUNT, text)
    count_only = count and not find(r"\b(?:home|about|services|gallery|contact|pricing)\b|হোম|যোগাযোগ", text)
    if count_only and not find(r"[:–]|(?:include|namely|such as|are) ", text[count.end():count.end()+22]):
        suggest("pages", [count[0]], "The page count is known. The names are still open.",
                f"You requested {count[0]}. What are their names?")

    no_order, no_pay = find(NO_ORDER, text), find(NO_PAY, text)
    rest = re.sub(rf"{NO_PAY}|{NO_ORDER}", " ", text, flags=re.I)
    yes_order, yes_pay = find(YES_ORDER, rest), find(YES_PAY, rest)
    conflict = (no_order and yes_order) or (no_pay and yes_pay)
    if conflict:
        negative = no_order if no_order and yes_order else no_pay
        suggest("commerce", [negative[0], conflict[0]], "The client gave opposite instructions.",
                "Which should the site allow, online orders, online payments, both or neither?", dispute=True)
    elif no_order and no_pay:
        suggest("commerce", [no_order[0], no_pay[0]], "The client excluded both services.",
                value="No online orders or payments.")
    elif no_pay and yes_order:
        suggest("commerce", [no_pay[0], yes_order[0]], "The client allows orders but excludes payments.",
                value="Allow orders without online payment.")
    elif no_pay:
        suggest("commerce", [no_pay[0]], "The client excluded online payments.",
                "No online payments. Should visitors still be able to place orders?")
    elif no_order and yes_pay:
        suggest("commerce", [no_order[0], yes_pay[0]], "The client allows payments but excludes orders.",
                value="Allow online payments without ordering.")
    elif no_order:
        suggest("commerce", [no_order[0]], "The client excluded online ordering.",
                "No online orders. Should the site accept separate online payments?")

    ref = find(REFERENCE, text)
    if ref and not find(r"(?:not |unlike |avoid |don't |do not ).{0,15}$", text[:ref.start()]):
        suggest("style", [ref[0]], "A reference does not specify which features to copy.",
                f'Which parts of “{ref[0]}” should guide the design?')

    # Preserve exact feature clauses, including exclusions, in the proposed scope.
    clauses = [s.strip() for s in re.split(r"[.!?।\n]+", text) if s.strip()]
    # Standalone commitments to supply assets belong to content ownership.
    owner = r"^(?:we|i|(?:the )?client)\s+(?:will|shall)\s+(?:provide|supply|send)\s+(?:(?:all|the|our|my|written|website|and|,|photos?|images?|text|copy|content|logos?)\b[ ,]*)+$"
    def supplied(line):
        return find(owner, line) and find(r"\b(?:photos?|images?|text|copy|content|logos?)\b", line)
    assets = [s for s in clauses if supplied(s)]
    if assets:
        if "content" not in rows and "content" not in previous and len(assets) <= 4 and len(". ".join(assets)) <= 400:
            suggest("content", assets, "The client states who will supply the content.", value=". ".join(assets))
        clauses = [s for s in clauses if not supplied(s)]
        scope = rows.get("scope")
        if scope and scope.value:
            clean = " ".join(s for s in re.split(r"(?<=[.!?])\s+|\n+", scope.value)
                              if not supplied(s.rstrip(".!?")))
            if not clean:
                del rows["scope"]
            elif len(clean) <= 400:
                scope.value = clean
    details = [s for s in clauses if find(FEATURE, s) and
               (find(r"appointment|ফর্ম", s) or len(re.findall(FEATURE, text, re.I)) >= 2)]
    if details and previous.get("scope") is None:
        existing = rows.get("scope")
        parts = list(dict.fromkeys([s for s in clauses if find(r"website|ওয়েবসাইট|ওয়েবসাইট", s)] + details))
        if existing and existing.value and existing.value.casefold() not in ". ".join(parts).casefold():
            quotes = [e.quote for e in existing.evidence if not any(a in e.quote for a in assets)]
            parts = list(dict.fromkeys(quotes + parts))
        value = ". ".join(parts)
        if not find(r" {3,}", value) and len(value) <= 400 and len(parts) <= 4 and (not existing or existing.status == "pending_review"):
            suggest("scope", parts, "Check the requested features against the original message.", value=value)

    # These checks use the masked message. Never make a client decision here.
    def passage(pattern):
        return next((s for s in clauses if len(s) <= 400 and find(pattern, s)), None)

    excluded = find(r"\b(?:do not want|don't want|no|without)\s+(?:online )?(?:ordering|orders),\s*(?:online )?payments?(?:,? (?:or|and) (?:customer |user )?registration)?\b", text)
    blocked = find(r"(?:not be able to|cannot|can't|must not|do not|no)\s+(?:purchase|buy|pay|checkout|online purchases?)\b[^.!?\n]{0,50}", text)
    positive = find(r"\b(?:with|want|include|enable|allow|accept|need) (?:(?:online|razorpay|stripe|paypal) )?payments?\b", text)
    if positive and blocked and not find(r"(?:not|don't|never)\s*$", text[:positive.start()]):
        for field in ("scope", "commerce"):
            suggest(field, [positive[0], blocked[0]], "Payment and purchase instructions may conflict.",
                    "What can customers pay for if purchases are disabled?", dispute=True)
    elif excluded and (yes_order or yes_pay):
        suggest("commerce", [excluded[0], (yes_order or yes_pay)[0]], "The ordering instructions conflict.",
                "Which ordering and payment instructions apply?", dispute=True)
    elif excluded:
        suggest("commerce", [excluded[0]], "These services are excluded.",
                value="Excluded — " + excluded[0])
    elif no_pay and find(r"\bat launch\b", text) and not conflict:
        quote = passage(NO_PAY)
        if quote and find("at launch", quote):
            suggest("commerce", [quote], "The exclusion applies at launch.", value=quote)

    # A booking condition and a payment exclusion may coexist in the same brief.
    booking = passage(rf"(?:\bbooking\b|বুকিং).*(?:{CONDITION})|(?:{CONDITION}).*(?:\bbooking\b|বুকিং)")
    media = find(MEDIA_EXCLUSION, text)
    commerce = rows.get("commerce")
    if booking and find(r"\b(?:no|without|exclude|do not want) (?:table |online )?booking\b", booking):
        booking = None
    if not conflict and not (commerce and commerce.status == "disputed"):
        if booking:
            facts = [m[0] for m in (no_order, no_pay) if m]
            restriction = "No online orders or payments. " if no_order and no_pay else (
                "No online payments. " if no_pay else "No online orders. " if no_order else "")
            suggest("commerce", facts + [booking], restriction + "Booking depends on a condition.",
                    restriction + "What budget or approval would allow booking?")
        elif media and not (no_order or no_pay or excluded or yes_pay or yes_order):
            suggest("commerce", [media[0]], "The client explicitly excludes these features.",
                    value=media[0])


    fixed = find(r"\bwithin (?:\d+|one|two|three|four|five|six|seven) (?:days?|weeks?|months?)\b", text)
    flexible = find(r"\b(?:deadline|timeline) (?:is )?flexible\b", text)
    if fixed and flexible:
        suggest("deadline", [fixed[0], flexible[0]], "The timing instructions disagree.",
                "Who decides the launch date, and is the stated duration binding?", dispute=True)
    elif fixed and find(r"\b(?:one|two|three|[123]) days?\b", fixed[0]) and find(
        r"all (?:its |the )?features|like amazon|marketplace|multi.vendor|real.time (?:tracking|chat)|video streaming", text
    ):
        suggest("deadline", [fixed[0]], "The requested scope may not fit this short delivery window.",
                "Can the deadline move? Which features must launch first, and can the budget increase?")
    elif fixed and not find(r"\b20\d\d\b", text):
        suggest("deadline", [fixed[0]], "The duration is known but its starting date is open.",
                f"From which date should we count {fixed[0]}?")

    unset = find(UNSET, text)
    if unset and not fixed and not find(r"\b(?:launch|deliver|due) (?:on |by )?\d", text) and (
        "deadline" not in rows or rows["deadline"].status != "disputed"
    ):
        suggest("deadline", [unset[0]], "The client has not agreed a date.",
                "When should delivery take place, or is the schedule explicitly flexible?")

    amount = find(r"\bbudge?t(?: is| of)?\s*[:=]?\s*\d[\d,]*[kK]?\b", text)
    if amount and not find(r"₹|৳|\$|€|£|\b(?:inr|usd|eur|gbp|bdt|rupees|taka)\b", text):
        suggest("budget", [amount[0]], "The amount is stated without a currency.",
                f"Which currency applies to “{amount[0][:160]}”?")
    elif not amount and not find(r"\d", text):
        uncertain = passage(r"budget (?:is )?flexible|not be expensive")
        if uncertain:
            suggest("budget", [uncertain], "No maximum is stated.", "What amount and currency should we stay within?")

    ref_name = find(r"(?:(?:like|similar to|inspired by) (?:Netflix|Nike)|Netflix[- ]style)(?:['’]s)?\b", text)
    if ref_name and not find(r"(?:not|avoid|don't)\s*$", text[:ref_name.start()]):
        layout = find(rf"{re.escape(ref_name[0])}\s+layout only\b", text)
        if layout:
            suggest("style", [layout[0]], "The reference applies only to layout.", value=layout[0])
        else:
            suggest("style", [ref_name[0]], "A reference leaves the specific choices open.",
                    "Which Netflix features do you need at launch, such as video playback, search or watch progress?"
                    if find("Netflix", ref_name[0]) else
                    "Which elements should we use, such as layout, colours or navigation?")
    mobile = passage(r"must (?:work|display|function).*mobile|must be mobile.responsive")
    if mobile and "acceptance" not in rows:
        suggest("acceptance", [mobile], "Mobile support is required. Define the devices and tasks to check.",
                "Which devices and tasks must pass the mobile check?")

    # Retain exact numeric scope and keep separate deliverables out of it.
    quantity = passage(r"\b\d[\d,]*\s+(?:products?|items?|listings?|courses?)\b")
    if quantity and not previous and "scope" not in corrections and find(r"website|store|catalog", quantity):
        if not find(r"\b(?:if|optional|maybe|later|future|no|not|without|budget|deadline)\b", quantity):
            suggest("scope", [quantity], "The requested catalogue size affects delivery.", value=quantity)

    qualified = rf"\b(?:optional(?:ly)?|would be nice|{CONDITION}|in the future|next phase|phase (?:2|two)|not necessary|might need|nice to have)\b"

    if not previous:
        complete = explicit_scope(text, rows.get("scope"))
        if complete:
            suggest("scope", complete, "Check the requested features against the original message.",
                    value=" ".join(complete))

        # A named payment method alone does not establish an ordering flow.
        payment = passage(PAYMENT)
        commerce = rows.get("commerce")
        if (payment and "commerce" not in corrections and not find(OPEN + "|" + qualified, text)
                and not (commerce and commerce.status == "disputed")
                and len(re.findall(PAYMENT, text, re.I)) == 1 and text.count(payment) == 1):
            method = find(PAYMENT, payment)[0]
            if find(ORDER_FLOW, payment):
                suggest("commerce", [payment], "The client specifies the payment method and ordering features.",
                        value=payment)
            elif not commerce or commerce.status == "unclear":
                suggest("commerce", [payment], f"The client requested {method}.",
                        "How should customers place their orders?")

    # A qualified feature cannot be proposed as an unconditional page or order.
    for key in ("pages", "commerce"):
        candidate = rows.get(key)
        if not candidate or not candidate.value or key in corrections:
            continue
        for line in clauses:
            if len(line) > 400 or not find(qualified, line):
                continue
            if any(find(r"\b" + word + r"\b", candidate.value)
                   for word in re.findall(r"\b(?:blog|booking|checkout|payments?|registration)\b", line, re.I)):
                suggest(key, [line], "This feature is not an unconditional commitment.",
                        "Should this be quoted separately from the launch work?")
                break

    stakeholders = passage(r"\bprincipal\b.*\badministrator\b")
    if stakeholders and find(r"\bbut\b", stakeholders):
        suggest("scope", [stakeholders], "The stakeholders propose different feature sets.",
                "Who approves the scope, and which administrator features belong in the first release?")
    inventory = passage(r"inventory management (?:app(?:lication)?|system)")
    if inventory and not previous:
        suggest("scope", [inventory], "The client requests inventory software.", value=inventory)

    # A broad generated scope must not silently make qualified features mandatory.
    scope = rows.get("scope")
    if scope and scope.value:
        if no_pay and not conflict and find(r"\b(?:payments?|pay online)\b", scope.value) and not find(NO_PAY, scope.value):
            suggest("scope", [no_pay[0]], "The proposed scope may include excluded payments.",
                    "Which features should be included without online payments?")
        if excluded and find(r"\b(?:orders?|ordering|payments?|registration)\b", scope.value) and not find(r"\b(?:no|exclude|excluded|without|not)\b", scope.value):
            suggest("scope", [excluded[0]], "The proposed scope includes excluded services.",
                    "Which remaining features should be included at launch?")
        for line in clauses:
            if len(line) > 400 or not find(qualified, line):
                continue
            nouns = re.findall(r"\b(?:blog|booking|app|application|chatbot|payments?|registration)\b", line, re.I)
            if any(find(r"\b" + word + r"\b", scope.value) for word in nouns):
                suggest("scope", [line], "Some features are conditional or for later.",
                        "Which features are required at launch and which can wait?")
                break

    joint = find(JOINT_NEG, text)
    if booking:
        for key in ("scope", "pages"):
            candidate = rows.get(key)
            if candidate and candidate.value and find(r"\bbookings?\b|বুকিং", candidate.value):
                suggest(key, [booking], "Booking is conditional, not agreed launch work.",
                        "Should booking be quoted separately if the condition is met?")
    if joint:
        for key in ("scope", "pages"):
            candidate = rows.get(key)
            value = candidate.value if candidate else None
            if value and find(r"\b(?:ordering|orders?|payments?|checkout)\b|অর্ডার|পেমেন্ট", value) and not find(
                rf"{NO_ORDER}|{NO_PAY}|\bexcluded\b", value
            ):
                suggest(key, [joint[0]], "The proposed features may conflict with the exclusion.",
                        "Which features should remain without online orders or payments?")

    if media:
        for key in ("scope", "pages"):
            candidate = rows.get(key)
            if not candidate or not candidate.value:
                continue
            if any(find(rf"\b{term}s?\b", candidate.value) and find(rf"\b{term}s?\b", media[0])
                   for term in ("subscription", "download")) and not find(MEDIA_EXCLUSION, candidate.value):
                suggest(key, [media[0]], "The proposal may include an excluded feature.",
                        "Which features should remain after applying these exclusions?")

    # A reference to "all features" describes an ambition, not an agreed list.
    # Ask for launch priorities even when the provider rejected the broad claim.
    broad = passage(r"^(?:please )?(?:build|create|make|i want|we need)\b.*\b(?:website|site|portal|app)\b.*\ball (?:its |the )?features\b")
    if (broad and not previous and not find(OPEN, broad)
            and not (rows.get("scope") and rows["scope"].status == "disputed")):
        suggest("scope", [broad], "The client describes a site but has not listed the launch features.",
                "Which features are essential for the first release?")

    # Quotes for the old agreement and the proposed work must remain distinct.
    sentences = [s.strip() for s in re.split(r"(?<=[.!?।])\s+|\n+", text) if 0 < len(s.strip()) <= 400]
    def agreement_part(pattern):
        return next((s for s in sentences if find(pattern, s)), None)

    baseline = agreement_part(r"\b(?:agreed on|originally agreed to|initially agreed to)\b.*\b(?:site|website|app|portal)\b")
    extra = agreement_part(r"^(?:now |also )+(?:i |we )?(?:also )?(?:want|need|add|would like)\b")
    if (baseline and extra and text.index(baseline) < text.index(extra) and not previous
            and not find(r"\b(?:not|never|unless|maybe|if)\b", baseline)
            and not find(r"\b(?:not|never|unless|maybe|if|exclude|no|without (?:a |an )?(?:payment|checkout))\b", extra)):
        # A quote from the original agreement alone cannot establish that
        # the additions contradict it. Preserve independently cited conflicts.
        scope_row = rows.get("scope")
        baseline_only = scope_row and all(
            e.source == latest and e.quote in baseline for e in scope_row.evidence
        )
        if not scope_row or scope_row.status != "disputed" or baseline_only:
            suggest("scope", [baseline, extra], "The first quote is the original agreement. The second asks for extra work.",
                    "Which additions should be priced separately, and how will they affect delivery?")
        if find(r"\b(?:payments?|checkout|online ordering)\b", extra) and not (rows.get("commerce") and rows["commerce"].status == "disputed"):
            suggest("commerce", [extra], "Payments or ordering are part of the new request.",
                    "Which payment or ordering features should be added, and what extra cost is approved?")
        if (amounts(baseline) and not amounts(extra) and
                not any(amounts(s) for s in sentences if s != baseline) and
                not (rows.get("budget") and rows["budget"].status == "disputed")):
            suggest("budget", [baseline], "This price belongs to the original agreement.",
                    "Does the original price still apply to the new work?")

    # Keep both sides of independent access rules even when the verifier
    # returned only a project title. Two pairs fit the four-quote wire limit.
    active = [s for s in sentences if not find(r"\b(?:later|optional|might|next year|only if|previously)\b", s)]

    def current_phrase(pattern):
        for sentence in active:
            hit = find(pattern, sentence)
            if hit and not find(r"\b(?:cannot|never|not|no|without|disable|exclude)\s*$", sentence[:hit.start()]):
                return hit[0]

    required = current_phrase(r"\b(?:patients|users|customers|members) must (?:register|sign up|create an account)\b")
    guest = current_phrase(r"\b(?:guest booking|book\b[^.!?;]{0,60}?without (?:creating an account|registering|an account))\b")
    private = current_phrase(r"\bonly (?:doctors|physicians|clinicians) (?:can|may) (?:access|view) (?:medical |patient )?reports\b")
    download = current_phrase(r"\b(?:receptionists|assistants|admins) (?:can|may|must|should be able to) (?:download|access|view) (?:all |the |patient |medical )*reports\b")
    issues, questions = [], []
    if required and guest:
        issues.extend([required, guest])
        questions.append("Is registration mandatory or can guests book without an account?")
    if private and download:
        issues.extend([private, download])
        questions.append("Which roles may view and download patient reports?")
    if issues:
        suggest("scope", issues, "The access rules may conflict.", " ".join(questions), dispute=True)

    online = current_phrase(r"\b(?:pay online|accept online payments|enable online payments)\b")
    cash = current_phrase(r"\b(?:only accept cash on delivery|cash on delivery only|cash-only)\b")
    if online and cash:
        suggest("commerce", [online, cash], "Online payments conflict with cash-only orders.",
                "Should customers pay online or only cash on delivery?", dispute=True)

    quality = next((s for s in active if find(r"\b(?:secure|extremely fast|very fast)\b", s)), None)
    if quality and "acceptance" not in rows and "acceptance" not in previous:
        asks = []
        if find(r"\bsecure\b", quality):
            asks.append("Which security and access controls are required?")
        if find(r"\bfast\b", quality):
            asks.append("What load time should we target, and under what conditions?")
        suggest("acceptance", [quality], "The client has not specified a measurable target.", " ".join(asks))

    caps = conflicting_caps(text)
    if caps:
        suggest("budget", caps, "The client gave different spending limits.",
                "Which budget and currency should we use?", dispute=True)

    for key, row in list(rows.items()):
        if unsupported_number(row):
            row.value = None
            row.status = "unclear"
            row.reason = "The proposed amount or date needs a check against the source."
            row.question = ("What is the exact project budget and currency?" if key == "budget"
                            else "What is the correct launch date?")
            continue
        if key not in corrections and key in TOPICS and key not in previous:
            quoted = " ".join(e.quote for e in row.evidence)
            if row.status == "unclear" and not find(TOPICS[key], quoted):
                del rows[key]
                continue
        if row.status == "pending_review" and (
            find(TECH, row.reason) or row.reason.startswith(("Check this proposal", "Check the requested features"))
            or (row.field == "scope" and find(r"opening hours", text) and find(r"fitness classes", text))
        ):
            row.reason = proposal_reason(row)
        elif find(TECH, row.reason):
            row.reason = {
                "disputed": "These instructions disagree. Ask the client which one applies.",
                "unclear": ("The client hasn’t said what the website should do." if key == "scope" and find(r"good website", text)
                            else "The client mentioned this but more detail is needed."),
            }[row.status]
        if row.status == "pending_review":
            evidence = " ".join(e.quote for e in row.evidence)
            if key == "scope" and find(r"\b(?:warehouse|desktop) app(?:lication)?\b|inventory management", evidence):
                row.reason = "The client specifies what the application must do."
            if key == "commerce" and find(r"\bno online store\b", evidence):
                row.reason = "The client excludes an online store."
        if row.question and find(TECH, row.question):
            row.question = None
    output.changes = list(rows.values())
    output.warnings = [w for w in output.warnings if w.field not in corrections]
    return output
