# ScopeWise verification record

**30 December 2026** · Local Linux environment · Python 3.12.16 · Node 24.24 · Chromium 143 · Playwright 1.62.0

| Check | Observed result |
|---|---|
| Backend | 52 tests passed. Coverage includes source validation, 30-version payloads, failed writes, concurrent reviewers, stale histories, per-version approval, CORS and quote selection. |
| Upgrade | A fictional review link created on `03720cb` returned HTTP 200. After upgrading to `d995b4d` with default settings, the same link returned HTTP 404. Repeating the upgrade with the compatibility fix returned HTTP 200 and retained client approval across a new server process. The test used the original database alone. If both databases exist, see the [upgrade instructions](../README.md#upgrading-an-existing-installation). |
| Frontend | 10 tests passed. Coverage includes scoring, evidence, comparisons, link construction and local address detection. |
| Production bundle | TypeScript and Vite passed. The rebuilt output matched the checked-in bundle byte for byte. Vite warned about the main JavaScript chunk exceeding 500 kB. Verify the checked-in assets with `sha256sum -c evidence/BUILD.txt` from the root. |
| Browser workflow | The bakery journey produced 5, 2, 0, 1 and 0 blockers. Flag dispute and Mark disputed both allowed review of the deposit request. Discarding the draft kept version 3 approved. Simulated check and storage failures retained the draft. The 360 px layout, clipboard fallback, keyboard controls and reset passed. |
| Portal | A separate browser context opened the copied URL, submitted approval and reloaded the result. A later revision received a change request. The owner refreshed to see the note. Failed deletion kept the project visible. Successful deletion retired its link. |
| PDF | The downloaded two-page approval PDF contained INR 25,000, the reviewer name and the final line of a long comment, checked using pdftotext. |

These are automated tests with fictional inputs and temporary databases. The Google SDK used a stubbed HTTP transport. No live model output, public deployment, separate physical devices, Docker runtime, Windows launch, GitHub invitation or human user study was verified. The screenshots below document the earlier build.

---

# BriefReady 0.1.0 • Verification record

**29 December 2026** · Local Linux environment · Python 3.12.16 · Node 24.24 · Chromium 143 · Playwright 1.62.0

## What ran

| Check | Observed result |
|---|---|
| TypeScript and Vite production build | Passed. Bundled UI is in web/dist. |
| FastAPI and provider tests | 35 passed. Includes strict validation, invalid historical references, quota response, maximum sizes, retry budget, unsupported statements, contradictory claims and both model passes. |
| Frontend domain tests | 6 passed. Includes priority ordering, de-duplication, frozen earlier decisions, quote binding and copy formatting. |
| Chromium against local FastAPI | Passed. Real DOM actions and HTTP calls used the prebuilt React UI. Demo mode replayed the fictional sample. |
| Mobile and recovery | Passed at 360 px. Manual confirmation required matching evidence. Interrupted analysis and failed readiness checks retained work. The copy dialog opened without clipboard permission. Refresh cleared the session and a late response was ignored after reset. |
| Gemini provider | The installed Google SDK was exercised with its HTTP transport stubbed. Tests also supplied controlled model verdicts and timeouts. No provider key was available. Account access, real responses, latency and live quality remain unverified. |

Additional browser checks covered whitespace and length limits, reading a changed suggestion, replacing clipboard content, copying the same brief twice, editing an approved version, and opening and closing the manual copy dialog by keyboard. All passed. The two browser scripts are in tests/. The [27-case traceability matrix](../verification/test-matrix.csv) distinguishes exact and partial scenario coverage.

A clean extraction of the ZIP served the bundled frontend and referenced assets, returned the correct health mode and matched all ten sample HTTP requests. Backend files and internal fixtures were inaccessible over the static route.

## Observed browser states

| Revision | Change | High-priority blockers | Approval state |
|---|---|---:|---|
| 1 | Reviewed bakery request | 5 | Approval disabled |
| 2 | Order exclusion, page list and deadline | 2 | Blocked |
| 3 | Budget, acceptance, content and style | 0 | Ready, then external approval explicitly simulated |
| 4 | Request to accept deposits | 1 | New version blocked |
| 5 | Explicit view-only clarification | 0 | Fresh approval required |
| 6 | Edited a question with no new message | 0 | New reviewed version |

The history check selected earlier versions and verified the recorded v3 approval and original v1 blocker count. The signed-off example is fictional. The operation records what the reviewer reports. No email or client signature is generated.

## Screens from the local browser

[Request](screens/01-intake.png) · [Evidence](screens/02-review.png) · [Questions](screens/03-questions.png) · [Approved example](screens/04-approved.png) · [Dispute](screens/05-dispute.png) · [Mobile](screens/06-phone.png)

## Boundaries

No live credentials, user study, judge-account access, Windows desktop, Docker runtime or public deployment were used. The original 27-case plan is tracked separately from the automated test totals. Partial coverage is identified in the matrix. The package includes the original proposal-stage templates and proposed allocation. Team members should record only their own verified contributions and the AI assistance used.
