# ScopeWise verification record

31 December 2026 · [App revision 8f80666](https://github.com/ankan288/ScopeWise/commit/8f80666c98e6d3fccc84178b3c553ba9531b8dff) · [Verification runs](https://github.com/ankan288/ScopeWise/actions/workflows/verify.yml) · Python 3.12, Node 24, isolated SQLite and PostgreSQL databases and Chromium

The submission review counted **166 automated checks**. Browser scenarios and hosted checks are separate.

| Check | Result |
|---|---|
| FastAPI and storage | 142 tests passed with TEST_DATABASE_URL set on Python 3.12 |
| React helpers | 24 tests passed on Node 24 |
| Production bundle | Type checking and Vite build passed |
| Chromium | Two automated journeys passed, covering registration, login, browser refresh, version history, mobile layout, portal review, PDF export and deletion |
| Data isolation | An anonymous visitor cannot list, open, save, share or delete projects. A second account cannot retrieve another account’s email through its project list, open its project or revoke its link. Rotating the session key invalidates the previous token. |
| Scope alerts | Each row below was checked in keyword mode and with a simulated Gemini response. The stub deliberately returned misleading partial quotes. |

| Client reply | Expected and observed |
|---|---|
| We don't need checkout | None |
| No need to rush | None |
| make an Android app | Scope |
| Can you add online payment? | Payment |
| We don't need checkout or a cart. | None |
| No need to rush, next week is not necessary. | None |
| Can you also make an Android app? | Scope |
| We don’t need a cart, but please add an Android app. | Scope only |
| No payment needed. Can you add checkout? | Payment on the second sentence |

## ER.docx regression coverage

Run the two test_er modules in api/tests and web/tests/review.test.ts with the suites below. The 37 backend cases simulate provider mistakes in English, Banglish and Bengali. The nine frontend cases check question selection and review states.

| Report item | Expected result |
|---|---|
| 1, 12 | An urgent launch without a date stays unclear across different simulated verdicts. |
| 2, 3 | Preserve explicit exclusions and ask only about the remaining service. Conflicting instructions carry two source quotes. |
| 4 | Mask instruction-like passages before analysis and check numeric budget evidence. These pattern checks cannot detect every adversarial paraphrase. |
| 5, 6 | Omit redundant questions on supported proposals and confirmed rows. Use business-specific defaults for six site categories. |
| 7, 8, 9 | Keep short feature lists and ask targeted questions about references or unnamed pages. Partial details live in evidence and the open question until resolved. |
| 10, 11 | Omit irrelevant unclear candidates, distinguish review states and replace internal terminology. |

The additional Chromium journey feeds three synthetic messages through the test server with an empty extraction. It checks the restored scope and open question in the saved brief. This measures application behavior with controlled inputs. Model quality on new client messages still needs live evaluation.

## Hosted architecture tests

The local integration suite used a disposable PostgreSQL server. It exercised competing reviewers, account isolation, owner reminders, SQLite import and refusal to overwrite an existing target. The browser scenario used a simulated R2 store and Resend transport. SDK stubs checked the private object key and download bytes. AI tests used synthetic Gemini and Groq results. These checks do not establish hosted database connectivity, live storage, email delivery or real model quality.

## Additional checks

- Browser automation imported a chat export, exercised all three short replies after fixture analysis fell back to manual review, saved a change order from INR 25,000 to INR 27,000 and requested a revision through a separate reviewer context. It verified the reminder recipient and link without sending client mail. The owner reminder scheduler was tested with a stubbed delivery function.
- The first and second signups both start as editors. An editor can delete their own project. Attempts to delete another account’s project return 404, guest requests return 401 and a viewer cannot write.
- A local SMTP receiver using TLS accepted a reset message. The code changed the password and invalidated the previous session. External mailbox delivery remains unverified.
- A generated WAV was rejected without consent and forwarded byte-for-byte with consent to a simulated transcription client. Real transcription quality remains unverified.

## Reproduction

Follow [the README](../README.md) for installation. Run `python -m pytest -q` in api and `npm run test:ci && npm run build` in web. From the root run `python tests/browser.py` and `python tests/additional.py` with Playwright Chromium installed. Set RECORD_DEMO=1 for the shortened recorded journey. Fixture mode uses synthetic bakery messages and isolated databases.

## Production evidence and limits

The [Vercel app](https://scopewise-pi.vercel.app/) and [Render backup](https://scopewise-api-og9m.onrender.com/) returned HTTP 200. The live readiness route returned 200 and logged-out project listing returned 401. An earlier hosted test verified a saved approval for version 3 in Neon.

In the live run after PR #24, six repeated English and Bengali requests completed. These included shared in-flight work and cached responses, not six separate model generations. A distinct English request retried twice during verification. A Bengali request returned HTTP 429 with a wait hint and succeeded after a pause. Gemini timed out or reached quota. Groq completed the analyses.

No independent usability results, live Gemini success, real R2 storage, actual mailbox delivery, device testing or measured time savings are claimed. The [feedback log](feedback.csv) intentionally contains only its schema until participants supply observations.

[Earlier fixture walkthrough](https://github.com/ankan288/ScopeWise/actions/runs/52807122845/artifacts/18264297136) · GitHub sign-in required, subject to artifact retention.
