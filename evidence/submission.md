# ScopeWise · Team Olympus · Round 2

ScopeWise helps freelancers turn a website enquiry into a brief that a client can review. The freelancer checks source quotes, asks about missing decisions and saves a version. If a new request contradicts agreed terms, the next version needs a fresh review.

## Build and access

- [Public repository](https://github.com/ankan288/ScopeWise) · [review branch](https://github.com/ankan288/ScopeWise/tree/stack/5-ai) · 30 December 2026. GitHub reports public visibility. An independent signed-out access check remains outstanding.
- [38-second fixture recording](https://github.com/ankan288/ScopeWise/actions/runs/52707756698/artifacts/18222972860) · [source revision](https://github.com/ankan288/ScopeWise/commit/71a7ed1b3ddb31b1bba3b8bfd81b52c9319bfb48)
- [Build and recording](https://github.com/ankan288/ScopeWise/actions/workflows/verify.yml?query=branch%3Astack%2F5-ai). Select a successful run and download ScopeWise-walkthrough or ScopeWise-demo. GitHub artifact downloads require sign-in and expire. The video uses the fictional bakery example in fixture mode.
- **Judge ZIP** — Extract ScopeWise.zip, then double-click Start_BriefReady.bat on Windows or run `python3.12 start.py` elsewhere. Python 3.12 and internet access for first-run dependencies are required. The compiled web app is included. No Node installation or AI key is needed for the fixture walkthrough.
- For a source run, install Python 3.12 and Node.js 24, extract the review branch, then run `python start.py`. Use an isolated database and create a test workspace account. See [setup and deployment](../README.md).

## Judge walkthrough

1. Load the bakery example and analyse it. Confirm the website scope and keep the ambiguous items open. Acknowledge the evidence and save. Version 1 has five blockers.
2. Copy the questions, then add and review the next two sample replies. Version 3 reaches zero blockers. Export the brief or create a client review link.
3. Open the link in a private window on the same computer and approve with a fictional name. A reviewer can only use a valid link. Refresh the response in the workspace.
4. Add the deposit request, flag the dispute and save the revision. Version 4 must block approval until the conflict is resolved. The original approval belongs to version 3.

## Architecture and decisions

React and TypeScript handle editing, comparison and PDF export. FastAPI checks the session and ownership for workspace operations. Neon PostgreSQL in production and SQLite in the demo store projects, version histories, keyed session digests and time-limited review grants. Vercel forwards API routes to Render. Optional file retention uses a private R2 bucket. Resend handles review invitations and notifications. [Hosting and migration guide](../docs/hosting.md).

Fixture mode replays authored examples. Live analysis calls Gemini for extraction and verification, with optional Groq fallback. Pydantic checks source references and the server computes readiness. Keyword rules also run in live mode. The freelancer reviews suggestions before saving, including price and time adjustments.

See [external resources](resources.csv), [third-party notes](../THIRD_PARTY.md), [Python dependencies](../api/requirements.txt), [web lockfile](../web/package-lock.json) and [prompts](../prompts). No training dataset was collected. Codex assisted implementation, tests and documentation.

## Verification and feedback

[Automated checks](TESTS.md) include access isolation and scope changes. The project owner reported two false positives for declined requests and a missed Android request. The original four sentences and three shorter replies are regression cases. Newly registered freelancers can delete their own work. The first registration has no special privileges. This is developer feedback. No independent participant sessions have been documented. [Feedback protocol](../docs/13-feedback.md) and [consent-based response log](feedback.csv) are available.

[Contribution record](contributions.csv) separates recorded work from planned roles. Mehali Basu’s individual work still needs confirmation.

## Limitations

The recording uses a local fixture build. A hosted service, delivery of real mail and physical-device testing have not been verified. The password recovery link is hidden. Links must be treated as private because a recipient can read source messages for the shared version. A typed reviewer name does not verify identity.
