> **Historical planning document.** For the working app use the [release README](README.md) and [observed results](evidence/TESTS.md). Descriptions below refer to the pre-build stage.

# BriefReady · Team Olympus

**CodePulse Round 2 | Planning draft | 29 December 2026**

This package contains implementation documentation and synthetic contract examples. It does not contain an implemented website or a deployed service. Start with [the build guide](BriefReady_Build_Guide.pdf) or the editable chapters below.

## First working milestone

1. Agree on the [field catalog](planning/field-catalog.csv) and [OpenAPI 3.1 draft](contracts/openapi.json). Assign [backlog](planning/backlog.csv) items A1–A4.
2. Ankan builds the fixture adapter and deterministic checks. Mehali builds the editor against the same v1 response. Review one source-backed claim together.
3. Submit the reviewed rows. The bakery request should show five open high-priority questions. Repeat with v2 and v3, then test a dispute and a resolution. The target counts are **5 → 2 → 0 → 1 → 0**.
4. Connect the two model passes only after this path works. Record fixture, manual and live results separately.

## Where to find each deliverable

| Need | Files |
|---|---|
| Product requirements and UI | [Requirements](docs/02-product.md), [journey](docs/03-workflow.md), [wireframe and screen states](docs/04-interface.md), [worked example](docs/05-bakery.md) |
| Technical implementation | [Architecture](docs/06-architecture.md), [AI pipeline](docs/07-pipeline.md), [API](docs/08-api.md), [state rules](docs/09-state.md), [failure handling](docs/10-recovery.md), [module and setup notes](docs/implementation-notes.md) |
| AI contract | [Extraction prompt](prompts/extract.md), [verification prompt](prompts/verify.md), [pass A schema](contracts/pass-a.schema.json), [pass B schema](contracts/pass-b.schema.json) |
| Project management | [24-person-hour plan](docs/11-build.md), [proposed tasks](planning/backlog.csv) |
| QA and validation | [Test strategy](docs/12-qa.md), [27 test cases](verification/test-matrix.csv), [session guide](docs/13-feedback.md), [later pilot](verification/pilot.md) |
| Judge handoff | [Demo and deployment](docs/14-release.md), [submission checklist](docs/15-submission.md), [technology register](docs/16-resources.md), [release record](evidence/submission.md) |
| Evidence templates | [Feedback](evidence/feedback.csv), [contributions](evidence/contributions.csv), [resources](evidence/resources.csv), [paired comparison](evidence/paired-pilot.csv) |

## Reading the fixtures

Each v1–v5 group follows the same order. Use the four linked v1 files to agree on the browser and server boundary.

1. [Analyze request](fixtures/v1-analyze.json) sends context and the latest message.
2. [Analysis response](fixtures/v1-analysis.json) proposes a change. A user still has to review it.
3. [Check request](fixtures/v1-check.json) represents a hypothetical human-reviewed snapshot.
4. [Readiness response](fixtures/v1-readiness.json) shows the expected blockers. A ready result is never client sign-off.

See the [question list](fixtures/questions-v1.txt), [client-facing draft](fixtures/brief-v3.txt), [outage example](fixtures/outage.json) and [service health example](fixtures/health.json). The PDF uses v1–v5 for versions and m0–m4 for the original message and replies. The sample resolution after the deposit request is a new test input.

## Validate the examples locally

Use Python 3.10 or later in a virtual environment. From this extracted directory, run these commands with normal Python assertions enabled.

```sh
python -m pip install jsonschema==4.26.0
python verification/check_examples.py
```

The script checks 22 sample API bodies against their component schemas, verifies named source spans and history, and recomputes expected blocker counts. It does not test a running app, client identity, model accuracy or the whole OpenAPI specification. The CSV test matrix starts with every application test marked **Not run**.

## Source and publication notes

The team’s supplied Round 1 proposal and Round 2 checklist are the product baseline. See [source notes](docs/16-resources.md) for attribution. Keep private feedback, secrets and sensitive data out of a public repository. Update the evidence forms only from observed results. Share redacted summaries. Replace this planning README with verified installation steps at release.
