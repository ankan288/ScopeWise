# ScopeWise verification record

30 December 2026 · [Hosting integration checks](https://github.com/ankan288/ScopeWise/actions/workflows/verify.yml?query=branch%3Astack%2F5-ai) · Python 3.12, Node 24, isolated SQLite and PostgreSQL databases and Chromium

| Check | Result |
|---|---|
| FastAPI and storage | 86 tests passed with TEST_DATABASE_URL set on Python 3.12 |
| React helpers | 12 tests passed on Node 24 |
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

## Hosted architecture tests

The local integration suite used a disposable PostgreSQL server. It exercised competing reviewers, account isolation, owner reminders, SQLite import and refusal to overwrite an existing target. The browser scenario used a simulated R2 store and Resend transport. SDK stubs checked the private object key and download bytes. AI tests used synthetic Gemini and Groq results. These checks do not establish hosted database connectivity, live storage, email delivery or real model quality.

## Additional checks

- Browser automation imported a chat export, exercised all three short replies after fixture analysis fell back to manual review, saved a change order from INR 25,000 to INR 27,000 and requested a revision through a separate reviewer context. It verified the reminder recipient and link without sending client mail. The owner reminder scheduler was tested with a stubbed delivery function.
- The first and second signups both start as editors. An editor can delete their own project. Attempts to delete another account’s project return 404, guest requests return 401 and a viewer cannot write.
- A local SMTP receiver using TLS accepted a reset message. The code changed the password and invalidated the previous session. External mailbox delivery remains unverified.
- A generated WAV was rejected without consent and forwarded byte-for-byte with consent to a simulated transcription client. Real transcription quality remains unverified.

## Reproduction

Follow [the README](../README.md) for installation. Run `python -m pytest -q` in api and `npm run test:ci && npm run build` in web. From the root run `python tests/browser.py` and `python tests/additional.py` with Playwright Chromium installed. Set RECORD_DEMO=1 for the shortened recorded journey. Fixture mode uses synthetic bakery messages and isolated databases.

## Limits

The browser journeys simulate two browser contexts and a phone viewport. They do not measure participant usability. No independent user feedback, hosted persistence, real email delivery, Windows launch or physical-device run is claimed.

[Download the 38-second MP4 recording](https://github.com/ankan288/ScopeWise/actions/runs/52707756698/artifacts/18222972860) from the fixture run. FFprobe reported 1440 × 940. GitHub requires sign-in. This earlier recording predates the editor permission update. The first run skipped the live call because the repository key was unavailable to that job. The separate live step uses a synthetic change request and checks the response schema. Its status is recorded in the workflow log.
