# Dependencies and source notes

This is the proposed stack for implementation. Record actual versions, provider settings and licences against the release commit in evidence/resources.csv.

| Resource | Intended use | Record before release |
|---|---|---|
| React, Tailwind CSS, TypeScript and Vite | Build the single-tab review workspace and browser state. TypeScript and Vite are proposed tooling choices. | Package lock and direct dependency versions. |
| Python, FastAPI, Pydantic and Uvicorn | Expose the HTTP routes, validate payloads and run the service. | Python version, lockfile and start command. |
| Google Gen AI SDK and Gemini 3.8 Flash | Use gemini-3.8-flash for candidate extraction and a second contextual check. Keep model selection configurable. | Actual model, SDK, prompt revision, mode and any fallback. |
| Vercel, Render and GitHub | Proposed frontend host, API host and source repository. | Accessible URLs, release tag and ownership. |
| Examples and templates | Round 1 bakery text plus a fictional resolution. No training or fine-tuning planned. No third-party UI template selected. | Credit borrowed assets or templates. Identify any extra datasets. |
| AI assistance | Round 1 disclosed Claude and ChatGPT for the proposal. ChatGPT assisted this build plan and sample contracts. | Record any further coding, design or testing assistance separately. |

## Design sources

Team Olympus, CodePulse Round 1 proposal, BriefReady. Pages 4–8 describe the workflow, bakery case and evidence problem. Pages 9–15 cover technical design, scope, effort, validation goals and roles. The Round 2 submission checklist comes from the team’s supplied brief.

## Provider references

[Gemini 3.8 Flash model identifier](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash)

[Structured outputs and Python schemas](https://ai.google.dev/gemini-api/docs/structured-output)

> **Before connecting a live key**  
> Verify access and quota with a fictional example. Compare the returned payload with the local validators. Record any model substitution and rerun the acceptance tests.
