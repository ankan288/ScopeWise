# Keep the draft safe during failure

The demo processes fictional material only. Explain that live analysis sends the conversation to the backend and model provider. Give users a manual path.

| Condition | Expected recovery |
|---|---|
| Empty or invalid input | Block empty text locally. For 413 or 422, show the size or field error. Keep the form editable and avoid echoing the body in server errors. |
| Gemini times out | Cap each provider call at 12 seconds. Retry one transient timeout, 429 or 5xx once across both passes combined. Use a 40-second server budget and 45-second browser timeout. |
| Invalid AI output | A schema failure or missing verdict stops the batch. Do not retry malformed content. Return a safe 503 and retain unsaved text. |
| Busy or offline API | For a client-facing 429, honour the delay before resubmission. If the API is down, let users prepare questions and a local draft. Defer final readiness until /v1/check succeeds. |
| Late response or reset | Cancel pending work, clear request IDs and ignore old responses. Only the active session can apply suggestions. Reset requires an explicit discard action. |
| Manual review | Show the untouched source, field catalog and last snapshot. The reviewer selects an exact passage and enters the interpretation. Require a separate confirm action and the same readiness check. |

## Deployment controls

Keep GEMINI_API_KEY in backend secrets. Restrict browser origins to the deployed frontend and local development origin when needed. Add request throttling and a provider spending limit. Disable body logging, prompt traces, analytics capture and persistent browser storage.

Render client and model strings as plain text. Avoid sending hidden notes or credentials to the model. Capture only request ID, duration, mode, error category and counts for diagnostics.

> **What the demo cannot prove**  
> A browser user controls the submitted history. The app cannot verify client identity. Review consent, provider retention and storage requirements before accepting real client data.
