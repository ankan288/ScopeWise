# ScopeWise production setup

Run FastAPI on Render using the repository Dockerfile and render.yaml. Use /ready for the instance health check. Keep SESSION_SECRET stable and COOKIE_SECURE=true. Enter secrets only in the service environment.

Import the same revision into Vercel. Choose web as the project root, Vite and Node 24. Set RENDER_API_ORIGIN to the actual HTTPS Render origin without a path. Leave VITE_API_BASE_URL and VITE_PUBLIC_APP_URL unset. Set ALLOWED_ORIGIN on Render to the final HTTPS Vercel origin. Use different databases and storage credentials for preview deployments.

Vercel forwards /v1, /health and /ready before React handles page requests. Use the Vercel URL for login and review links. Verify /ready returns JSON, sign in, reload, open a shared link in a private window and sign out. Verify that /v1/projects returns 401 after sign-out. Do not cache account or review responses. A Vercel frontend requires a running backend.

## Neon PostgreSQL

Set DATABASE_URL on Render to a pooled Neon PostgreSQL connection string including sslmode=require or stronger. Keep REQUIRE_POSTGRES=true on the hosted service. The first connection initializes the tables and indexes. Transaction-level locks serialize competing edits. SQLite remains available to local demos with no database URL. Never point TEST_DATABASE_URL at real data.

For an existing workspace, stop writes, keep the original disk and take a consistent SQLite backup before changing the deployment. Use the current SQLite schema, including owner and expiry columns. Run `python migrate_sqlite.py /path/to/backup.db` from api/ with DATABASE_URL pointing to a new empty database. The transaction copies accounts, projects, reviews and reminder markers. Sessions and reset tokens are intentionally excluded. Verify account access and existing review links before switching traffic. Retain the original snapshot for rollback. Do not detach a Render disk until the migration is verified.

## Cloudflare R2

Create a private R2 bucket. Grant the backend a bucket-scoped object read/write token. Set R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY only on Render. Use a separate bucket for each environment. No public bucket or browser storage token is required.

Open a saved brief and expand **Private project files**. Attach an original up to 4 MiB, download it, then remove it. Importing text alone never saves a file. Version links exclude attachments. Deletion hides the file immediately and attempts physical removal. During a provider outage, run `python -c "from app.main import files; files.cleanup()"` from api/ on a schedule to retry batches of 100. Preserve the bucket and object prefix when migrating the database.

## Resend

Set RESEND_API_KEY, RESEND_FROM (a verified sender) and PUBLIC_APP_URL (the HTTPS Vercel origin) on Render. Resend takes precedence over optional SMTP. Reset codes, owner notifications and scheduled reminders use the same transport. The login recovery link stays hidden. The reminder scheduler is optional and runs separately.

Save a client email, open Client portal and choose Email review link. Confirm the recipient before sending. The server uses the saved client address and a pending link for that owner. Acceptance means the email provider acknowledged the request. Verify actual delivery using a mailbox you control before inviting others.

## Gemini and Groq

Use APP_MODE=live, GEMINI_API_KEY and GROQ_API_KEY. Override GEMINI_MODEL and GROQ_MODEL with models available to your accounts. Gemini is primary. Groq can take over text extraction, verification, change analysis and reply drafting. Audio transcription requires Gemini and consent. The text provider may receive original messages and approved terms. Keep all provider secrets off the frontend.

## Release verification

1. Run the GitHub Actions verification workflow. It builds the SPA and Docker image, replaces the test container, exercises a PostgreSQL service and records a fixture walkthrough. For a local PostgreSQL run set TEST_DATABASE_URL to a disposable empty instance separate from DATABASE_URL. The integration tests create accounts and a test schema.
2. Check /ready from the frontend domain, register two test users and verify isolation. Create and approve a brief in a second browser context. Verify a private attachment cannot be retrieved by the second user.
3. Test a synthetic brief in live mode and verify the output, then use a staging environment with only the Groq key for the fallback check. Use a controlled test address to verify Resend delivery. Upload and remove a non-sensitive file and verify removal in the R2 dashboard.
4. Switch production traffic only after the checks pass. Never reuse staging credentials for production. If the cutover fails, disable writes before restoring the previous configuration and reconciling any new records.

## Frontend delivery and CDN

- The Vite production build splits public pages, the workspace and PDF export into separately loaded modules. Workflow artwork is delivered as fingerprinted WebP files; the browser can defer each offscreen image.
- Vercel's global CDN automatically caches public static files and negotiates Brotli/gzip for supported clients. Use the existing Vercel project and Render API rewrite configuration above; no additional CDN account is required. See [Vercel CDN compression](https://vercel.com/docs/how-vercel-cdn-works/compression) and [static-file caching](https://vercel.com/docs/caching/cdn-cache).
- When serving the same build directly from FastAPI (local port 8000 or the Render Docker container), the build includes precompressed JS/CSS variants. The server negotiates Brotli or gzip and returns the original MIME type, with `Vary: Accept-Encoding`. Only successful fingerprinted public assets receive one-year immutable caching. HTML and private data remain `no-store`.
- Do not enable cache-everything rules for the site, `/v1/*`, auth, portal links, attachments, health or readiness responses. In Vercel, use the existing rewrite to Render for API calls and honor the backend's no-store policy; do not add shared caching headers to those paths.
- After deployment, check the production **or preview** URL in DevTools: open Network, refresh, select a JS/CSS asset, and inspect `Content-Encoding` (Brotli when supported) and caching. Confirm Home does not request Workspace or PDF JS chunks until necessary, and that repeated static requests use browser/CDN caching. Verify sign-in, sign-out, client approval links, and `/v1/projects` still return uncached account-specific responses. Do not cache or share the portal token.
- Live CDN behavior requires a deployed URL; a localhost build cannot measure CDN performance. Compare the launch and revisit timings from the deployed site's Network panel before enabling production traffic.

## Startup and browser audit notes

- The greeting uses native CSS for the same multilingual sequence, white background, timing and curved exit. Its styles ship with the entry CSS; the Motion runtime is only needed by the workspace. Start the requested public route download alongside the session check, without displaying it until authentication is known.
- The build preloads the existing Latin DM Sans and Manrope font files (other language subsets remain available) and explicitly minifies JavaScript. Logo dimensions reserve a square before download; responsive CSS still controls the rendered size.
- HTML remains `no-store` because a single React document can show private projects after sign-in or a client approval link; private API responses remain uncached too. Some browsers therefore report a back/forward cache limitation. Keep this safeguard rather than relaxing it for a Lighthouse score. Same-document public navigation still uses history state and cached static modules.
- Test a fresh production build, ideally in a clean browser profile, on desktop and mobile. Lighthouse can measure only the greeting rather than the complete Home reveal, and a software-rendered GPU can distort GhostFibers timings. Check the actual page reveal and interaction separately.

## AI jobs and multiple backend instances

The React client requests asynchronous processing for live analysis and AI impact
advice. The API returns HTTP 202 and an owner-scoped job ID; the browser polls
`GET /v1/jobs/{id}` until a result is available. Legacy callers without
`Prefer: respond-async` retain the synchronous contract. Manual and fixture
analysis remain immediate. The existing SQLite database works locally; no
additional package or Redis installation is needed. No new UI is required.

- Deploy all replicas against **one PostgreSQL DATABASE_URL**, with the same
  persistent **SESSION_SECRET**, provider configuration and R2 bucket. Local
  SQLite and the development-only process secret are not multi-server production
  settings. Database migrations create the new coordination tables automatically.
- By default each API process runs one embedded worker. For separate workers,
  set `AI_JOB_WORKER=external` on the API and run `python -m app.worker` from
  `api/` in a separate process with identical database and provider settings.
  Do not enable external mode without a running worker (jobs will wait/expire).
- Queue claims are transactional, with a 90-second lease and at most two
  attempts after worker interruption. At most 50 active jobs globally and four
  per user; waiting input expires in 10 minutes and completed results expire
  after 15 minutes. Private payloads are cleared on completion; no job content
  is logged. Closing a browser stops polling, not the durable job. A worker
  crash can repeat an external AI call; the lease prevents stale workers from
  publishing results, not exactly-once billing by an AI provider.
- Three consecutive transient provider failures open that provider's circuit
  for 30 seconds; rate-limit responses respect retry hints (capped at 24 hours).
  Recovery permits one half-open probe. Gemini and the configured fallback have
  independent circuits. The existing process-local short-lived AI cache is
  only an optimization; in PostgreSQL mode circuit state and request rate limits
  are shared across replicas.
- Send one unique `Idempotency-Key` per logical project save or client response
  and reuse it for transport retries. Keys are scoped to the authenticated owner
  or review token and operation. A different payload under the same key returns
  409. Results are recorded in the same transaction as the write and retained for
  24 hours; duplicate portal responses do not send another email. The browser
  holds unresolved keys in memory for retries in the same page session.
- This prepares the backend for horizontal scaling, but does not provision
  replicas/load balancing or increase external AI quotas. Test production
  PostgreSQL using a disposable database (`TEST_DATABASE_URL`) before scaling.
