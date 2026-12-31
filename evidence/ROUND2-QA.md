# ScopeWise · Round 2 verification and demo

Team Olympus · 31 December 2026 · Candidate branch `feat/security-ux-hardening`

## Three-minute walkthrough

Use fictional data. Show the mode badge. Keep the review link private.

| Time | Action | What the judge can verify |
|---|---|---|
| 0:00–0:25 | Open ScopeWise and sign in. Start the bakery example in fixture mode. | The workspace belongs to the signed-in user. The multilingual greeting plays once after login. |
| 0:25–0:55 | Select a proposed requirement. Show the client's exact words, then keep an unanswered question open. | A suggestion needs human review. Missing details stay open. |
| 0:55–1:30 | Review the first two sample replies. Show the blockers moving from 5 to 2 to 0. Save version 3. | Each reply updates the brief and preserves earlier decisions. |
| 1:30–2:00 | Export the PDF and open the review link in a private window. Approve, then refresh the freelancer view. | Approval belongs to one version. A typed reviewer name does not verify identity. |
| 2:00–2:35 | Use the next sample reply asking about deposits. Show the earlier exclusion and compare the versions. | The new payment request reopens a decision. A revised brief needs fresh approval. |
| 2:35–3:00 | Show the outage test and the benchmark below. Explain one limitation and the three Round 3 commitments. | Review can continue with basic rules. Live model quality still needs separate testing. |

Keep a saved example ready if time is short. The fixture reproduces a known conversation. For a separate live demonstration, try “Build a website for my gym. Members should see opening hours, fitness classes and trainer profiles.” Check that all three features are accounted for and no budget is invented.

## Evidence against the build plan

| Planned outcome | Implementation and evidence |
|---|---|
| Collect a request and show missing details | [Review questions](../web/src/review.ts) and [review tests](../web/tests/review.test.ts) |
| Ground suggested requirements in client quotes | [Server checks](../api/app/review.py) and [regressions](../api/tests/test_brief_regressions.py) |
| Handle revisions, contradictions and provider outages | [Browser journey](../tests/browser.py) and [fallback tests](../web/tests/limitedAnalysis.test.ts) |
| Save private versions and share the agreed brief | [Concurrent users](../api/tests/test_reliability.py) and [portal, PDF and file tests](../tests/additional.py) |

The three delivered improvements to demonstrate are private project history, document and screenshot intake with evidence review, and version-specific client review with PDF export and change estimates. See the [submission](submission.md) for future commitments.

## Reproducible benchmark

Run `cd web && npm ci && node --import tsx --test tests/benchmark.test.ts`. The [100 synthetic cases](../web/tests/benchmark.test.ts) run in the frontend suite. A case passes when the listed field, status, quote or risk expectations hold and all returned evidence is present in the source. Failure scenarios check the fallback decision for five error codes. The browser tests separately simulate a queued 429 response, a failed retry and recovery.

| Category | Before | Candidate |
|---|---:|---:|
| Simple | 15/15 | 15/15 |
| Complex | 20/20 | 20/20 |
| Conflicting | 10/15 | 15/15 |
| Vague | 9/10 | 10/10 |
| Multilingual | 10/15 | 15/15 |
| Feasibility | 7/10 | 10/10 |
| Revisions | 10/10 | 10/10 |
| Outage handling | 5/5 | 5/5 |
| Total | 86/100 | 100/100 |

These are regression checks used during development. They do not establish live AI accuracy, completeness on unseen requests or statistical reliability. Example fixes include rejecting 30 February, distinguishing a product price from a project budget and flagging opposing instructions about checkout. Feasibility warnings are prompts to discuss estimates.

## Engineering checks

- Local frontend suite passed 82 tests, including the benchmark counted as one test. The production bundle built successfully.
- Local Python suite passed 214 tests. Two PostgreSQL tests require the CI database. The workflow also checks a container restart and database restore.
- Six isolated test accounts saved projects concurrently and repeated submissions with the same key. Each saw its own project only. This is a functional concurrency check on SQLite. Production capacity remains unmeasured.
- Browser coverage includes registration, login, mobile layout, source review, version history, PDF, approvals, conflicts and outage recovery. Private object storage and email provider delivery use test doubles.

### Lighthouse snapshots

One anonymous Chrome Lighthouse run per environment and device. The public deployment and the locally served production bundle have different network conditions. Scores can vary. Repeat on deployment before claiming an improvement for users.

| Landing page | Performance | Accessibility | Best practices | SEO | LCP | Blocking time | Layout shift |
|---|---:|---:|---:|---:|---:|---:|---:|
| Public mobile | 83 | 100 | 96 | 100 | 2.2 s | 310 ms | 0 |
| Public desktop | 92 | 100 | 96 | 100 | 0.8 s | 30 ms | 0 |
| Candidate mobile | 96 | 100 | 100 | 100 | 2.7 s | 70 ms | 0 |
| Candidate desktop | 100 | 100 | 100 | 100 | 0.6 s | 0 ms | 0 |

Mobile candidate LCP remains above the 2.5 s goal. The public run logged an anonymous session check returning 401. The candidate allows an anonymous status probe and tests that private data still requires authentication.

## Remaining validation

- Use a staging account with configured providers and synthetic requests. Record which provider answered, fallbacks, missed details and invented details separately. For unseen cases, label expected requirements first. Report correctly extracted requirements divided by expected requirements and the share of returned requirements supported by the source.
- Send an invitation to a controlled test inbox, check receipt and revoke the link. Upload a fictional document to private storage, download it as the owner, verify denial from another account and delete it. Record results only after testing.
- For independent testing, use [the protocol](../docs/13-feedback.md) and [feedback sheet](feedback.csv). Ask participants to create, revise and share a brief without coaching. Record consent, time, assistance, completion, rating and the biggest obstacle. Keep names, private links and client messages out of the sheet.
