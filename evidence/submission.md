# ScopeWise · Team Olympus · CodePulse Round 2

[Open the app](https://scopewise-pi.vercel.app/) · [Public source](https://github.com/ankan288/ScopeWise) · [Render backup](https://scopewise-api-og9m.onrender.com/) · [Build reviewed](https://github.com/ankan288/ScopeWise/commit/9dfda81941fc3f1eb5546d204f4e79c1cf155009)

A freelancer quotes a view-only bakery site. After approval, the client asks for online deposits. ScopeWise brings the previous exclusion into the review, so the freelancer can clarify the change and preserve the original agreement.

[Round 2 candidate tests, benchmark and three-minute demo](ROUND2-QA.md)

## Try it

1. Register a workspace account. Use fictional data. Paste the [bakery enquiry](../fixtures/v1-analyze.json) and inspect each proposed decision against its quote. Confirm the supported scope and leave ambiguous details open.
2. Save, copy the open questions and enter the replies from the [five-message conversation](../fixtures/v5-analyze.json). Stop after the first two replies. Review the changes before saving and export the agreed brief.
3. Create a review link. Open it in a private window, approve the version and refresh the freelancer view. The recipient does not need an account. Keep the link private and revoke it afterward.
4. Add “Can we take deposits online?” Compare it with the earlier exclusion, mark payments disputed and save. The prior approval stays with the earlier version. Resolve the dispute and request fresh approval.

For a repeatable offline-model demo, follow the [README](../README.md) in fixture mode and load the bakery example. The five reviewed versions have **5, 2, 0, 1 and 0** blocking decisions. Live model wording and outputs may differ. Manual review remains available when providers are busy.

[Recorded fixture walkthrough](https://github.com/ankan288/ScopeWise/actions/runs/52807122845/artifacts/18264297136) from an earlier verification run. GitHub artifact downloads require sign-in and expire. The live app is the primary judging link.

## What changed since BriefReady

- The browser-only prototype became an authenticated workspace with private projects and version history. A later reply can be compared with the approved baseline.
- Pasted English text expanded to document and screenshot imports. The team also exercised Bengali examples. The freelancer checks evidence and can correct suggestions manually.
- A copyable draft became a PDF and a revocable client review link. A change order can show the extra hours, cost and proposed reply.
- The AI path now includes Groq fallback, provider cooldowns and same-account deduplication.

## Technical decisions

Open [the two editable diagrams](ScopeWise_Diagrams.drawio) in diagrams.net. React and TypeScript on Vercel share a browser origin with the API via rewrites. FastAPI on Render checks the session and project ownership. Neon PostgreSQL persists saved versions and review grants. SQLite supports local demos.

The model extracts candidate decisions, then reviews them against the source. Pydantic and the server check evidence and compute blockers. Code defaults are gemini-3-flash-preview and openai/gpt-oss-120b via Groq. A human confirms terms. Matching successful requests can be reused for 90 seconds within the same account and worker. No model was trained on client data.

See [integration notes](../docs/hosting.md), [external resources](resources.csv), [libraries](../THIRD_PARTY.md), [prompts](../prompts), [field catalog](../planning/field-catalog.csv) and [fixtures](../fixtures). Codex assisted implementation, testing and documentation.

## Evidence and limitations

The [earlier test record](TESTS.md) covers 176 backend and 59 frontend checks. See the [candidate report](ROUND2-QA.md) for the latest local results. The team turned developer feedback into regression cases for declined requests and Android additions. [Participant feedback](feedback.csv) contains no independent results yet. Use the [testing protocol](../docs/13-feedback.md) and record only consented, anonymized observations.

- Groq returned successful English and Bengali results during earlier hosted testing. Gemini hit timeout and quota limits. Live Gemini success and audio quality remain unverified.
- Import works separately from retaining originals. The browser tests simulated Cloudflare R2 storage and Resend delivery. Share a review link manually. A typed name does not verify identity.

## Team contributions

- **Ankan Ghosh** built the FastAPI service and model integration, validated evidence, handled revisions and tested failure recovery.
- **Mehali Basu** designed the review screens, built the editable brief and connected it to the API.

[Team-confirmed roles and supporting code](contributions.csv)

## Three Round 3 commitments

1. Let clients approve individual additions and recalculate cost and delivery dates from accepted items only.
2. Link decisions to exact pages or audio timestamps in private originals, with versioned corrections.
3. Verify reviewers by email and generate a version-specific approval receipt. Reject expired or reused codes.
