# A 24-person-hour build plan

Keep the effort split from Round 1. The allocation below proposes 12 hours per member, with a working integration at the end of each stage.

| Stage | Ankan Ghosh | Mehali Basu | Exit check |
|---|---|---|---|
| A   /   6 h | 3 h · Set up FastAPI, health route and fixture responses. Validate the request format. | 3 h · Build intake, the source panel and the eight-row editor against v1. | A pasted sample reaches the API and displays reviewable evidence. |
| B   /   8 h | 4 h · Add both model passes, quote validation, field rules and the readiness route. | 4 h · Build quote highlights, manual review, question editing and copy actions. | Review v1 to reach five open items. Reject a misleading quote. |
| C   /   5 h | 2.5 h · Handle replies, verify evidence against history and test dispute rules. | 2.5 h · Add staged comparisons, history, conflict actions and approval reset. | Replay v2 to v5. Earlier snapshots remain unchanged. |
| D   /   5 h | 2.5 h · Run API and outage tests, deploy the service and document configuration. | 2.5 h · Test the interface, deploy the frontend, record feedback and assemble demo evidence. | Open the build in a clean browser. Check links and walk through recovery. |

## First integration milestone

Agree on the field catalog and wire format. Ankan should serve v1-analysis.json from the fixture adapter. Mehali should render the candidate next to m0, confirm scope and submit v1-check.json. Compare the live check output with v1-readiness.json before turning on Gemini.

## Suggested repository layout

Keep web/ for React, api/ for FastAPI and tests/ for end-to-end cases. Copy the included contracts, prompts, fixtures, planning, docs and verification directories into the repository. Keep unredacted feedback private.

> **If the budget is tight**  
> Preserve the manual dispute action, exact evidence checks, human review and outage path. Cut automatic dispute suggestions and visual polish first. The estimate excludes the later 20-case study.
