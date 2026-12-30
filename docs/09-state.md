# When the brief is ready

Keep the message history append-only. Store the accepted interpretation and its evidence together so a later change can be explained.

| Record | Contents and rules |
|---|---|
| Message | An immutable ID and the exact original text. A correction becomes a new reply. Do not trim or normalize stored source text. |
| Decision | Field, priority, status, nullable value, up to four source and quote pairs, and an editable question. Only confirmed rows carry a committed value. |
| Review buffer | Newest message, proposals, warnings and user choices. Pending review exists here only. Unreviewed edits suspend sharing and approval. |
| Snapshot | Version, message history and eight distinct decisions. Keep the prior version read-only. A single save creates one new version, even after several changes. |
| Approval event | Approved version and local time, recorded after external sign-off. Keep it with history. An earlier approval never applies to a later version. |

## Readiness rule for a reviewed snapshot

```python
blockers = [d.field for d in decisions
            if d.status == "disputed"
            or (d.priority == "high" and d.status != "confirmed")]
ready = len(blockers) == 0
```

Run the rule only after validating every row. Enforce the high floor for scope, commerce, pages, deadline, budget and acceptance. Content starts at medium and style at low. Allow promotion and reversal down to the floor. Any dispute blocks the brief.

## How an edit affects approval

Changing a value or its evidence requires fresh review. Missing, unclear and disputed items have no committed value. Show unresolved optional items as open questions, never obligations. A new saved version starts unapproved. Copying the same brief creates no revision.

> **Proposed safeguard**  
> The review buffer and a failed check always take precedence over a previous ready result. Keep a human-readable draft available, with its pending status visible.
