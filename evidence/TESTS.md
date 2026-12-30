# ScopeWise verification record

30 December 2026 · [GitHub Actions run](https://github.com/ankan288/ScopeWise/actions/runs/52707756698) · [Build 71a7ed1](https://github.com/ankan288/ScopeWise/commit/71a7ed1b3ddb31b1bba3b8bfd81b52c9319bfb48)

| Check | Result |
|---|---|
| FastAPI and storage | 77 tests passed on Python 3.12 |
| React helpers | 11 tests passed on Node 24 |
| Production bundle | Type checking and Vite build passed |
| Chromium | Two automated journeys passed, covering registration, login, browser refresh, version history, mobile layout, portal review, PDF export and deletion |
| Data isolation | An anonymous visitor cannot list, open, save, share or delete projects. A second account cannot retrieve another account’s email through its project list, open its project or revoke its link. Rotating the session key invalidates the previous token. |
| Scope alerts | Each row below was checked in keyword mode and with a simulated Gemini response. The stub deliberately returned misleading partial quotes. |

| Client reply | Expected and observed |
|---|---|
| Can you add online payment? | Payment |
| We don't need checkout or a cart. | None |
| No need to rush, next week is not necessary. | None |
| Can you also make an Android app? | Scope |
| We don’t need a cart, but please add an Android app. | Scope only |
| No payment needed. Can you add checkout? | Payment on the second sentence |

## Reproduction

Follow [the README](../README.md) for installation. Run `python -m pytest -q` in api and `npm run test:ci && npm run build` in web. From the root run `python tests/browser.py` and `python tests/additional.py` with Playwright Chromium installed. Set RECORD_DEMO=1 for the shortened recorded journey. Fixture mode uses synthetic bakery messages and isolated databases.

## Limits

The browser journeys simulate two browser contexts and a phone viewport. They do not measure participant usability. No independent user feedback, hosted persistence, real email delivery, Windows launch or physical-device run is claimed.

[Download the 38-second MP4 recording](https://github.com/ankan288/ScopeWise/actions/runs/52707756698/artifacts/18222972860) from the fixture run. FFprobe reported 1440 × 940. GitHub requires sign-in. The first run skipped the live call because the repository key was unavailable to that job. The separate live step uses a synthetic change request and checks the response schema. Its status is recorded in the workflow log.
