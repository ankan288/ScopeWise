# ScopeWise

**Turn client messages into a project brief that both sides can review.** ScopeWise helps freelancers and small agencies decide what a quote covers, identify unanswered questions and track changes after approval.

[Open ScopeWise](https://scopewise-pi.vercel.app/) · [Source](https://github.com/ankan288/ScopeWise) · [Sample conversation](fixtures/v5-analyze.json) · [Hosting guide](docs/hosting.md) · [CI checks](https://github.com/ankan288/ScopeWise/actions/workflows/verify.yml)

[![ScopeWise landing page with Get Started, Try an example and a sample bakery brief](docs/images/get-started.webp)](https://scopewise-pi.vercel.app/)

[First project](#try-the-product) · [Workflow](#client-approval-workflow) · [Architecture](#system-architecture) · [Local setup](#quick-start-from-source) · [Project structure](#project-structure) · [Test results](#verification-record)

## Problems ScopeWise helps solve

A bakery approves a view-only website for up to INR 25,000. Later, the client asks, “Can we take deposits online?” ScopeWise brings the original payment exclusion back into review. The freelancer can clarify the request or price a change while keeping the approved version available.

| Problem | How ScopeWise helps |
| --- | --- |
| The brief is spread across chats, emails and screenshots. | Import the material, correct the preview and review each decision beside its source. |
| “Make it quickly” leaves the deadline open. | Copy a targeted question to the client and record the answer before promising a date. |
| A suggestion goes beyond what the client said. | Compare the exact quote, edit the interpretation or leave the decision open. |
| Messages contradict one another or describe future work. | Check the competing statements and separate today's scope from later requests. |
| An extra feature could become unpaid work. | Flag the addition, estimate its hours and cost, and review the effect on delivery before agreeing. |
| The two sides remember different agreements. | Compare saved versions, share a specific version for approval and export its terms as a PDF. |
| A review stalls or the AI service is unavailable. | Find pending approvals in Projects and draft a reminder. Continue with manual review if analysis fails. |

## Try the product

**Freelancers** can [open ScopeWise](https://scopewise-pi.vercel.app/) without installing anything. Select **Try an example** for a preview, **Get Started** to create an account or **Login** to return to your workspace.

<details>
<summary>See the Create your account screen</summary>

![ScopeWise registration form with full name, email, password, confirmation and Create Account](docs/images/create-account.webp)

</details>

**Clients** can open the private link a freelancer sends them without creating an account. Read the proposed terms, enter your name and choose **Approve** or **Request changes**. Keep the link private because it can reveal the project messages.

### Create your first brief

Select **Start a brief** in Projects or use the new brief screen. Try this fictional request.

> I need a website for my bakery with a menu and a contact page. No online payments. Please launch quickly.

Choose **Analyse request**. Check whether the brief keeps payments excluded and asks for a specific launch date. In fixture mode, use **Load bakery example** for the guided demo or review custom input manually.

| Step | Action | What to check |
| --- | --- | --- |
| 1. Capture | Paste the request or preview a supported file. | Check the extracted text before analysis. |
| 2. Review | Open a proposed decision and compare it with the highlighted words. | Confirm, edit, dispute or keep the item open. |
| 3. Clarify | Copy open questions and add the client's reply. | Watch the blocking decisions change as you save each version. |
| 4. Share | Export the PDF or copy a private client link. | The client can comment, request changes or approve the version. |
| 5. Revise | Add a new request, compare earlier terms and prepare an estimate. | Check the revised cost, delivery date and remaining exclusions before asking for approval again. |

**For a repeatable walkthrough**, use the local fixture mode described below. Hosted responses depend on the configured provider. In the bakery example the blocker counts are **5 → 2 → 0 → 1 → 0**. The deposit question reopens a decision after version 3. The final clarification keeps the site view-only. A separate change-order exercise adds payments, preserves the ordering exclusion and updates the total to INR 35,000 and delivery to 20 February 2027.

## Client approval workflow

Each approval belongs to one saved version. A new request brings the earlier terms back into review so the freelancer can explain any change in price or delivery date.

```mermaid
flowchart TD
    A["Paste a request or import a file"] --> B["Review requirements against client quotes"]
    B --> C{"Any blocking decisions?"}
    C -->|Yes| D["Ask the client and add the reply"]
    D --> B
    C -->|No| E["Save the ready version and share its private link"]
    E --> F{"Client decision"}
    F -->|Request changes| G["Compare terms and estimate any extra work"]
    G --> B
    F -->|Approve| H["Record approval for this version"]
    H -.->|Later request| G
```

For example, if the client asks for deposits after approving a view-only site, compare the request with the payment exclusion. Keep the original approval in history and share the revised version for a new decision.

## Workspace and client features

- **Projects and profile.** Search projects or clients, combine status, client and readiness filters, switch light or dark mode from Profile, and reopen a saved project after signing in.
- **Intake.** Preview text or chat exports, plain-text email, DOCX, PDFs and screenshots. OCR can misread text. Browser dictation and uploaded recordings have different requirements.
- **Evidence review.** Compare suggestions with original messages. Review ambiguous details, missing information, conflicting permissions and features deferred to a later phase. A readiness score tracks unresolved decisions. It does not measure model confidence.
- **Changes and approvals.** Compare versions, review proposed additions, estimate hours and cost, adjust delivery, export agreements and track client responses. Revoke pending links or draft reminders from Projects.
- **Recovery.** A failed analysis can fall back to limited or manual review. Recheck the source before saving. A failed save requires a retry.

## Quick start from source

Install Git, Python 3.12 and Node.js 24 with npm. Clone the repository and create a virtual environment.

```sh
git clone https://github.com/ankan288/ScopeWise.git
cd ScopeWise
python -m venv .venv
```

Activate it with `source .venv/bin/activate` on macOS or Linux, or `.venv\Scripts\Activate.ps1` in Windows PowerShell. Use `python3.12` or `py -3.12` for the creation step if needed. Run the following commands from the repository root. The local demo uses SQLite and the built-in bakery fixture by default. It needs no AI credentials.

```sh
python -m pip install -r api/requirements.txt
npm --prefix web ci
npm --prefix web run build
cd api
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Open [the local app](http://127.0.0.1:8000) or [API documentation](http://127.0.0.1:8000/docs). For frontend development run `npm --prefix web run dev` from the repository root in a second terminal. Rebuild the UI and restart FastAPI after changing the bundled frontend. For OCR, install Poppler and Tesseract with English, Bengali and Hindi language data.

## System architecture

The freelancer and client use separate views of the same React app. Vercel forwards API requests to Render. FastAPI checks workspace access or the private review link before returning project data.

```mermaid
flowchart LR
    W["Freelancer workspace"] --> V["React app on Vercel"]
    P["Client portal"] --> V
    V -->|API requests| A["FastAPI on Render"]
    V -->|In browser| PDF["PDF export"]
    A <-->|Projects and approvals| DB[("Neon PostgreSQL")]
    A -->|Live analysis| AI["Gemini"]
    A -.->|Fallback| G["Groq"]
    A -.->|Private originals| R["Cloudflare R2"]
    A -.->|Invitations| M["Resend"]
```

Dashed arrows show optional integrations. In the default local demo, FastAPI serves the built frontend, SQLite stores projects and the bakery fixture supplies suggestions without calling a model.

[Editable workflow and architecture diagrams](evidence/ScopeWise_Diagrams.drawio)

## What runs where

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Browser | React, TypeScript, Vite, Tailwind CSS, jsPDF | Editor, dashboard, client portal and PDF generation |
| API | FastAPI, Pydantic, Uvicorn on Render | Sessions, project ownership, evidence checks, readiness and job status |
| Storage | Neon PostgreSQL when hosted, SQLite locally | Projects, versions, sessions and review history |
| Analysis | Gemini, optional Groq fallback, local rules | Propose terms, check context and help users recover when a provider fails |
| Optional services | Cloudflare R2 and Resend | Retain private originals and send invitations when configured |

Vercel serves the frontend. Set `RENDER_API_ORIGIN` on Vercel and leave `VITE_API_BASE_URL` empty for same-origin browser sessions. Keep provider and database credentials server-side. See [deployment settings](docs/hosting.md) and [backup and recovery](docs/reliability.md).

### How the review works

[Pass A](prompts/extract.md) proposes fields and source quotes. The API validates the proposals against the messages. [Pass B](prompts/verify.md) checks meaning against the conversation and prior decisions. The reviewer makes the final call. An online menu alone does not establish that customers can place orders.

The main API routes are `POST /v1/intake`, `POST /v1/analyze`, `POST /v1/check`, `POST /v1/scope-creep`, `POST /v1/impact`, `GET /v1/jobs/{job_id}`, `GET` and `POST /v1/projects`, and `POST /v1/portal/{token}/respond`. See [route handlers](api/app/main.py) and [contracts](contracts).

## Verification record

Local run on 1 January 2027 against [b670087](https://github.com/ankan288/ScopeWise/commit/b67008700c40e22241357fd8eecd2985affd5759), using disposable databases and fictional input.

| Check | Result | Reproduce from the repository root |
| --- | --- | --- |
| Backend | 222 passed, including PostgreSQL checks | `(cd api && python -m pytest -q)` |
| Web | 110 passed | `npm --prefix web run test:ci` |
| Production bundle | Built successfully | `npm --prefix web run build` |
| Operations | 9 passed | `python -m pytest -q ops` |
| Main browser journey | Passed | `python tests/browser.py` |
| Additional browser journey | Passed | `python tests/additional.py` |

Use a disposable PostgreSQL database for `TEST_DATABASE_URL`. The operations checks need PostgreSQL command-line tools and pyrage. See [CI prerequisites](.github/workflows/verify.yml). The [100-case benchmark](web/tests/benchmark.test.ts) is part of the web suite. All 100 synthetic cases passed. This does not predict accuracy on unseen client conversations.

Browser coverage included English, Banglish and Bengali review, authentication, phone-sized layouts, PDF content, client responses, revoked links, change orders and failure recovery. The tests simulated R2 and Resend. Real email delivery, cloud storage, microphone quality, live AI and production capacity remain separate checks. The [feedback log](evidence/feedback.csv) has no independent participant entries yet.

## Team Olympus · Member contributions

| Team member | Role | Contributions and responsibilities |
| --- | --- | --- |
| **Ankan Ghosh** (@ankan288) | Backend and AI | Built the FastAPI service and integrated the AI models. Implemented checks that match proposed requirements to client messages, handled revisions and tested recovery from provider failures. |
| **Mehali Basu** (@basumehali1) | Frontend and UI/UX | Designed the review screens, built the editable project brief and connected the interface to the API. Leads usability testing for the review and approval workflow. |

[Contribution record](evidence/contributions.csv) · [Project submission](evidence/submission.md) · [Editable diagrams](evidence/ScopeWise_Diagrams.drawio) · [External resources](evidence/resources.csv) · [Third-party notices](THIRD_PARTY.md)

## Access and data handling

Sign in to access your own projects. Every new account starts as an editor, including the first. Editors and owners can create, change and delete their own projects. Viewers have read-only access. Existing role assignments are preserved. If role administration is needed, verify the account offline and run `python provision_owner.py EMAIL` from api/ against the intended database. Accounts never share a project list. Reviewers use a version-specific link. A typed name is not identity verification.

Use the same origin for the app and API. Login is required for every workspace action, including fixture mode. The old REQUIRE_AUTH switch no longer bypasses login. The password recovery link is hidden. Sessions use a keyed digest stored in the active database. Render generates SESSION_SECRET for new Blueprint deployments. For an existing service, set SESSION_SECRET once in the service environment using a private random value generated with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Keep the value out of Git. Local runs without a configured secret use a fresh process key. Restarting with a new key or upgrading from the previous session format requires another login. Use HTTPS and COOKIE_SECURE=true in production. The hosted Blueprint requires Neon PostgreSQL. Preserve any legacy disk until the migration is verified. Check hosting costs before deploying.

## Start on Windows

1. Extract the complete ZIP into a writable folder. Use Python 3.12 with pip.
2. Double-click **Start_BriefReady.bat**. The launcher creates a project-local virtual environment and installs the pinned dependencies on first run. Initial setup needs internet. A source checkout needs Node.js 24 to build the UI. A packaged demo containing web/dist only needs Python.
3. The browser should open automatically. If it does not, open the local address printed in the terminal. Keep that window open. Press Ctrl+C to stop the service.

On Linux or macOS, run `python3.12 start.py` from the extracted folder. If you prefer a manual start, use the quick start above. Do not open web/dist/index.html directly. FastAPI serves both the compiled UI and the API. It tries port 8000 by default. The local launcher picks an available port if that one is occupied.

**Data handling** — The initial unsaved request can persist in browser local storage under the account ID. Clear it on a shared device. Save a version to preserve the reviewed decisions. Saved versions, client details, comments and approval links persist in Neon when hosted. The local demo uses SQLite at `api/scopewise.db` on a fresh installation. Use `SCOPEWISE_DB_PATH` to select a database. Use **Projects → Open** after a refresh. Reset clears the workspace. Deleting a project removes its history and links from the database. Keep the database outside the web root and source control.

### Upgrading an existing installation

Back up the database before the first start. Older projects lack reliable ownership records. After verifying each assignment offline, run `python assign_owner.py PROJECT_ID ACCOUNT_EMAIL` from api/ with the same database configuration. The tool only assigns unclaimed projects. Existing user passwords remain valid.



ScopeWise uses the first configured path from `SCOPEWISE_DB_PATH` and the older `BRIEFREADY_DB_PATH`. Without either setting, it keeps using `api/briefready.db` if that file exists and `api/scopewise.db` does not. It never renames or combines databases.

If both files exist, ScopeWise defaults to `api/scopewise.db`. To reopen an older project, stop the app, back up both databases and set `SCOPEWISE_DB_PATH` in `api/.env` to the absolute path of the original file. Restart and check **Projects**. Only links from the selected database will work. An existing environment variable takes precedence over `api/.env`.

## Share a brief for review

1. Save a version with no blockers. Choose **Brief → Client portal → Copy portal link**. Reopening the portal for the same pending version reuses the link.
2. For a local demo, open the link in a private browser window on the same computer. A URL starting with `localhost` or `127.0.0.1` points to the recipient's own device. For another device, use a trusted, reachable deployment of the frontend with the same API and database. The link uses the current page by default. Set `VITE_PUBLIC_APP_URL` to the full frontend URL at build time only if an alternate address is required.
3. The reviewer enters a name, optionally adds notes and chooses **Approve** or **Request changes**. The owner can select **Refresh client response** or reopen the project. A response closes that version for further submissions. Saving a revision retires earlier pending links and requires fresh approval.
4. If a link is missing, confirm the project still exists under **Projects** on that server. Check that the deployment kept its database across restarts. A new database cannot recover old links.

ScopeWise review links contain `?portal=`. GitHub repository collaborator invitations are handled separately by GitHub. With an email provider and PUBLIC_APP_URL configured, the owner can also send a private review link from the portal dialog.

## Five-minute walkthrough

1. In **Demo mode**, select **Load bakery example**, then **Analyse request**. Confirm the proposed website scope and use **Keep open** on the three unclear items. Inspect the full message, check the acknowledgement and save version 1.
2. Five high-priority decisions remain. Two more optional questions concern content and design. Select the questions to copy. Choose **Add reply → Load next reply → Analyse reply**. Review each proposed change, check the acknowledgement and save. Two blockers remain.
3. Load the next reply in the same way. Confirm the four changes after checking the quotes. Version 3 is ready for review. Copy the brief. For the fictional exercise, simulate external sign-off and use **Record approval**.
4. Add the next message about deposits. Compare the previous exclusion and the new question. Choose **Mark disputed** and save. The updated version has one blocker. It cannot be marked approved.
5. Review and save the final clarification. Version 5 has no blockers and requires fresh sign-off. In **History**, switch between v3, v4 and v5. The original approval remains attached to v3.

The sample path expects the provided conversation and corresponding reviewed values. An unrelated message, modified source or incompatible prior fact opens manual review. The top badge identifies the configured mode. A visible notice explains any manual fallback.

## Use a different request

For a manual entry choose the relevant decision, select **Edit**, set the status, type the interpretation and highlight the exact words in the full source or paste a matching quote. A confirmed decision requires a source and an explicit acknowledgement. Disputes require two distinct passages. You can also revise question wording, change optional priorities within their floors and copy a draft even when checks are temporarily unavailable. Use **Edit decisions** on a saved snapshot to create an edit-only revision.

## Scope change alerts

Compare a new reply with an established brief. Payment and deadline terms inside declined requests are ignored. An Android app counts as added scope. Live mode merges keyword matches with model suggestions, checks quoted text against the original reply and filters negated evidence. A later affirmative request can still raise an alert. These English rules are advisory and may miss complex wording.

## Enable Gemini and Groq

Copy `api/.env.example` to `api/.env`. Set the following values locally and restart the service. Existing environment variables take precedence. Never commit this file or use a browser-prefixed variable for the key.

```dotenv
APP_MODE=live
GEMINI_API_KEY=your_server_side_key
GROQ_API_KEY=your_server_side_fallback_key
GROQ_MODEL=openai/gpt-oss-120b
GEMINI_MODEL=gemini-3-flash-preview
```

The example value matches the repository configuration. Use a model accessible to your Google account that supports structured JSON output. The default model ID is configurable. Live mode can send the submitted conversation, catalog and decisions to Google and the configured Groq fallback. Obtain consent before submitting client data. A second request checks candidate meanings against the source. Exact matching, validation and readiness run in Python. A failed call leaves the previous version intact. The live badge reports configuration only. To confirm provider access, use the optional smoke test below. Requests may consume provider quota.

| APP_MODE | Behaviour |
|---|---|
| fixture | Default. Guided bakery suggestions from checked-in JSON. Other inputs use manual review. |
| manual | No model calls. The user enters decisions and confirms their evidence. |
| live | Gemini suggestions with optional provider fallback. Limited or manual review remains available when live analysis is unavailable. |

## Browser and live verification

From the root with Python dependencies installed, the browser test starts a separate loopback server in fixture mode. It drives Chromium and writes screenshots into test-output/. Each script uses a temporary database and sends no requests to Gemini. Install Poppler’s `pdftotext` to check the downloaded PDF text as well as the file signature.

```sh
python -m pip install playwright==1.62.0
python -m playwright install chromium
python tests/browser.py
python tests/additional.py
```

To use an existing Chromium installation, set CHROMIUM_PATH to its executable. The optional command below sends a fictional request to the configured Gemini service and requires live mode and a funded or otherwise eligible provider key. It checks the provider path only. A human must still review the output.

```sh
python tests/live_smoke.py
```

## Optional container

```sh
docker build -t scopewise:0.1.0 .
docker run --rm -v scopewise-data:/data -p 127.0.0.1:8000:8000 scopewise:0.1.0
```

Pass `--env-file api/.env` before the image name to choose a mode. The container uses one service with the UI bundled. The Docker image writes to /data. Render uses DATABASE_URL. For local SQLite, attach a writable volume and set SCOPEWISE_DB_PATH to a file on it. Use one API instance with SQLite. The tested path is the local Python service. Set billing limits before public live access. See the reliability guide for rate limits and shared state.

## Project structure

| Path | Purpose |
|---|---|
| [start.py](start.py) and [Windows launcher](Start_BriefReady.bat) | Start the local demo |
| [web/src/main.tsx](web/src/main.tsx) and [Workspace.tsx](web/src/Workspace.tsx) | Public routes and signed-in project editor |
| [api/app/main.py](api/app/main.py) and [provider.py](api/app/provider.py) | API routes and model calls |
| [api/tests](api/tests), [web/tests](web/tests) and [tests](tests) | Backend tests, frontend checks and browser journeys |
| [docs](docs) and [evidence](evidence) | Architecture, release notes, walkthroughs and testing records |
| [ops](ops) and [.github/workflows](.github/workflows) | Backup and recovery utilities, automated checks and releases |
| [api/app](api/app) | Strict Pydantic models, PostgreSQL and SQLite storage, client portal, provider and readiness rules |
| [web/src](web/src) | React workspace, editor, version handling, copy and manual recovery |
| `web/dist` | Generated frontend served by FastAPI, excluded from Git |
| [contracts](contracts), [prompts](prompts), [fixtures](fixtures) | Design contract, live system instructions and five fictional revisions |
| [Release checks](evidence/TESTS.md) | Results, limitations and browser screenshots |
| [Build guide](BriefReady_Build_Guide.pdf) | Original planning document. The live source and this README describe the implemented release. |
| [Planning index](PLANNING.md) | Original design documents and feedback forms |
| [Third-party notices](THIRD_PARTY.md) | UI library and font notices |

## Limitations

The app supports one website conversation per brief of up to ten messages with 4,000 characters per message and 16,000 overall. The default request limit is 128 KiB. Project history and file imports have larger limits. A missing source or failed meaning check cannot become a model-confirmed item. A human can still enter an incorrect interpretation in manual review. Screenshots show simulated client exchanges. See the submission record for user testing and release status.

## Change review and operations

* Open **Import a message or voice note** to preview UTF-8 chat exports, plain-text EML, DOCX paragraphs, PDF text from the first 20 pages (with OCR on up to five pages if no text is extracted), or screenshots. The server accepts up to 4 MiB. Trim the preview to 4,000 characters per message. For local installs, add Poppler (pdftotext) and Tesseract with English, Bengali and Hindi data to PATH. Docker includes them. Browser dictation depends on browser support. Consented recording uploads require live Gemini. Obtain client permission before sharing sensitive material.
* In **Brief**, use **Change estimate, negotiation & documents**. Verify hours, rate, baseline and added days. The local quote uses whole currency units. AI suggestions in English, Hindi or Bengali use the configured live provider and never modify the quote automatically. Review the text templates before sending. Saving a change appends its terms and resets approval. A certificate records a named portal response only.
* New approval links last 1 to 30 days, default 7. Existing links expire seven days after creation on upgrade. Keep links private. Anyone holding a valid link can view the version including source messages. Choose **Projects** to revoke a pending link, see review deadlines or draft a reminder in the local email client. Confirmed requirements can receive individual comments. A revision requires **Request changes**. The open brief checks for a client response every ten seconds while idle. The dashboard counts current approvals and saved revisions.
* Use RESEND_API_KEY and RESEND_FROM. Local installations can alternatively use SMTP over TLS. On the same host with the same database and environment, optionally schedule `cd api && python -m app.reminders` hourly. This sends owners one reminder in the final 24 hours of each pending review. Client reminders stay under user control.
* Monitor `/health` for process and provider configuration and `/ready` for database access. Use persistent storage and a single instance when running SQLite. Back up the database before upgrades (see `ops/backup.py`, `ops/rollback.py`, and [docs/reliability.md](docs/reliability.md)). For async background jobs, run `cd api && python -m app.worker`. Rebuild `web/dist` after switching branches. CI exercises the offline workflow and packages the built app. Live model output, microphone permissions, SMTP delivery and hosted storage require separate deployment checks.

## Release and deployment checks

Use the **ScopeWise-demo** artifact from the latest successful [verification run](https://github.com/ankan288/ScopeWise/actions/workflows/verify.yml). Extract the inner ScopeWise.zip before launching. It contains web/dist. A GitHub source archive requires a frontend build.

For Render, follow [production setup](docs/hosting.md). The password reset link remains hidden. Confirm the database migration, email sender and access settings before sharing the deployment.

When analysis falls back to manual review, custom replies are still checked against confirmed decisions using the keyword rules. Manual review skips model calls. See the [release record](evidence/submission.md) for limitations.
