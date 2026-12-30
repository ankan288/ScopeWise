# Implementation notes for the first pull requests

## Working assumptions

Round 1 defines the website-only session, manual client conversation, two model passes, exact evidence, human review, failure policy and team roles. The eight field IDs, priority floors, separate check route, UI state names, body limits, version numbers after v3 and time split per person are proposed design choices. Review these together at kickoff. The local sign-off record is only an annotation.

## Recommended modules

| Location | Responsibility | First test |
|---|---|---|
| api/app/main.py | HTTP routes, allowed origins, safe errors, health and settings | Invalid messages cause zero provider calls |
| api/app/contracts.py | Strict Pydantic request, response and model types | Reject extra keys and coercion |
| api/app/provider.py | Live and fixture adapters, time budget, one shared retry counter | A pass A retry leaves no retry for B |
| api/app/evidence.py | Exact quote checks, candidate and verdict join | A quote in m1 cannot be attributed to m0 |
| api/app/readiness.py | Check field set, status, priority and blockers | Readiness fixtures v1 through v5 |
| web/src/session.ts | Reducer, request tokens, staged changes, snapshots, approval | Dropping a stale response after reset |
| web/src/api.ts | Typed fetch, abort, error and mode display | Offline handling preserves unsaved text |
| web/src/components/ | Intake, SourcePane, ReviewRow, ReplyDiff, BriefPreview | Keyboard access, inert text, mobile stacking |
| web/src/export.ts | Pure formatter for questions and briefs | Compare with the two text fixtures |

## Stateless server procedure

1. Reject invalid bodies before model use. Require unique message IDs in chronological order, starting at m0. The first analysis has one message, base version 0 and no decisions. On a reply require all eight previous decisions. Historical evidence may reference only earlier messages. A client must include the full history on every request.
2. In fixture mode match the exact sample history and expected previous rows. Echo the active request ID and base version. For other histories offer manual mode with a clear explanation. Never return bakery facts for unrelated input. In live mode call the provider with the two prompts. In manual mode skip analysis entirely.
3. Validate the entire extraction schema, enforce one candidate per field, and match every quote case-sensitively without changing punctuation, whitespace or Unicode. Require at least one quote from the newest message. For an absent source or no match, drop the affected candidate and issue quote_mismatch. If a repeated span makes the context uncertain, issue ambiguous_source and ask the reviewer to select a longer passage.
4. Send the remaining candidates together for pass B. If no candidates remain, return warnings and an empty changes array. Require exactly one verdict per submitted field. Never rely on array positions. Validate both outputs locally even when the provider enforces its own schema.
5. Map supported plus a complete claim to pending_review. A null claim cannot be supported. Map uncertainty to unclear with a null value. Return unsupported as a warning without an actionable claim. Map a challenge to disputed and combine old and new evidence in the review buffer. If the combined list exceeds four quotes, ask for shorter, representative evidence from both sides and retain all history.
6. Keep warnings visible until acknowledged. When a message may challenge a prior fact, require a dispute or an explicit review of why the prior value still applies. Treat clear resolutions of previously disputed fields as fresh proposals. Never resolve a dispute by accepting the latest text automatically.
7. At /v1/check, require one row per field, no priority below the catalog floor and valid named quotes. Missing means no evidence. Unclear may be a gap or partial evidence. Disputed needs the old and new passages. Confirmed requires a nonblank value and exact evidence. Every other state has a null value. Reject invalid snapshots with 422 before calculating readiness. The route cannot prove semantic correctness or that a human actually clicked.
8. The review user must inspect the complete source even when no changes were extracted. For a manual edit, discard the old verdict and require the user to select exact evidence and explicitly confirm the interpretation. A rejected or unsupported claim must never regain confirmation simply through a status toggle.

## Browser transition table

| Event | Guard | Result |
|---|---|---|
| Start request | Valid fictional message and no active operation | Stage text, create request ID, suspend active approval |
| Analysis received | Same session, request ID and base version | Merge proposals into buffer only. Initialize absent fields from catalog at intake |
| Reject or ask | Reviewer explicitly chooses an action | Retain unresolved questions. Preserve unaffected prior values |
| Save reviewed batch | All proposals addressed, warnings acknowledged and source checked | Call /v1/check with next version and a fresh request ID. Lock or invalidate the check on any edit |
| Check succeeded | Same request ID, version and unchanged buffer | Append one immutable snapshot. Blocked or ready, always unapproved |
| Check failed | Any transport or validation error | Do not commit. Keep local work as an unverified draft |
| Record approval | Current version ready, no staged work, explicit external approval reported | Create an event pointing to that version. Never send data to the client |
| Discard staged work | Explicit cancellation | Restore the exact prior snapshot. If a real conflict was reported, save it as disputed instead of discarding |
| Reset | User confirms loss of work | Abort operations, clear all data and change session token |

At ten messages or a size limit, preserve the visible draft. Offer copy before starting another session. Do not truncate history. Store no messages in URLs, browser persistence or analytics. A request ID correlates responses and has no authentication role.

## Proposed runtime configuration

| Setting | Location | Example or rule |
|---|---|---|
| APP_MODE | Server | fixture for setup, live for a real model run, manual for a no-model review |
| GEMINI_API_KEY | Server | Secret only in live mode. Never commit or expose via a browser prefix |
| GEMINI_MODEL | Server | gemini-3.8-flash, subject to account access |
| ALLOWED_ORIGIN | Server | Exact frontend origin, for example http://localhost:5173 |
| VITE_API_BASE_URL | Browser build | Public service URL, for example http://localhost:8000 |
| PORT | Server | Use the host-provided port in production |

Define the 40-second analysis deadline around both passes. Disable hidden SDK retries so the single retry budget is enforceable. If a transient failure occurs, retry only that pass once if time remains. For a long provider backoff or a non-transient failure, return a safe analysis_unavailable response. Use retryable=false for configuration and malformed output. For 422, override framework defaults that echo input. Use only the health route to report mode, never the secret.

## Proposed release commands

These commands describe the intended repository after implementation. They require the future api/ and web/ source, lockfiles and scripts. The documentation pack on its own runs only the example checker.

- **Backend** — From api/ in an activated environment, install the reviewed pins with `python -m pip install -r requirements.txt`. Run `python -m pytest -q`, then `python -m uvicorn app.main:app --port 8000`. For Render, bind to `0.0.0.0` using the service port.
- **Frontend** — From web/ run `npm ci`, `npm run test:ci`, `npm run build` and `npm run dev`. Define those scripts in package.json. Publish the tested dist/ directory from the same commit.
- **Release** — Check health, run an actual analysis and readiness request, compare the UI with the fixtures, verify no secrets are exposed and record the tag. A healthy status alone cannot prove provider access.
- **Rollback** — If the published build breaks, restore the previous tested frontend and API together with their matching configuration. If no earlier release exists, switch to labelled manual or fixture mode and disclose limitations in the demo.
