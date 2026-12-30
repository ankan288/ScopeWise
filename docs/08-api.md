# What the browser sends and receives

The proposed OpenAPI 3.1 contract lives in contracts/openapi.json. Start with the paired examples in fixtures before connecting a live model.

| Route | Request | Success response |
|---|---|---|
| POST /v1/analyze | request_id, base_version, ordered messages including new text, current decisions | Echo both identifiers. Return changes and warnings. No mutation or confirmation. |
| POST /v1/check | request_id, candidate version, messages and eight reviewed decisions | Echo request_id and version. Return unique blocker fields and ready. No model call. |
| GET /health | No body or secret | Report ok and mode as live, fixture or manual. This is a service check only. |

## Example change inside the v2 response

```json
{
  "field": "commerce",
  "status": "pending_review",
  "value": "Exclude online ordering and payments.",
  "evidence": [
    {"source": "m1", "quote": "No online ordering or payment."}
  ],
  "reason": "The message explicitly states this detail."
}
```

## Invariants beyond the JSON shape

The first request uses base_version 0 and an empty current array. Later requests send the last eight rows plus one new message in the ordered history. IDs run from m0 to m9. Version and message count can differ after an edit-only revision.

Reject duplicate IDs, repeated fields, unknown sources or bad historical evidence. A change must cite the newest message at least once. Ignore responses when the active request ID, session or base version has changed. Never merge a response directly into a saved snapshot.

> **Proposed input limits**  
> Accept 1–10 messages, up to 4,000 characters each and 16,000 total. Cap request bodies at 128 KiB of UTF-8 JSON. Reject overflow with a clear message and keep the text for copying.
