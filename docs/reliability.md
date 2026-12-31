# ScopeWise operations

## Test a release without production data

Run `docker compose -f compose.staging.yaml up --build` and open http://127.0.0.1:8020.
Register a test account and try the bakery example. Stop with
`docker compose -f compose.staging.yaml down`. The local database lives in memory
and resets when the container stops.

For a hosted site, create a **separate** Render Blueprint from this repository
with path `render.staging.yaml` on main after merge. Check plan availability and
the proposed resources before applying. Use the new service's HTTPS URL.
The service serves both the frontend and API. It uses fixture responses, a
separate generated session secret and disposable SQLite. Do not attach
production environment groups, real client data or provider credentials.
The site is public if provisioned. Keep authentication enabled.
Check the homepage, GET /live, /ready and /health, then check that GET
/v1/projects without cookies returns 401. The fixture site cannot validate live AI.

## Runtime settings on the API service

| Setting | Effect |
| --- | --- |
| FEATURE_LIVE_AI=false | Switch live analysis to manual review. Fixture mode stays available. |
| FEATURE_INVITATIONS=false | Stop outbound portal invitations. Direct review links still work. |
| FEATURE_UPLOADS=false | Block new project attachments while retaining access to saved files. |
| API_TIMEOUT_SECONDS | Positive seconds to response headers, default 40. Health probes use 10. |
| METRICS_TOKEN | A random private bearer token. Omit to disable metrics access. |
| OTEL_EXPORTER_OTLP_TRACES_ENDPOINT | HTTPS collector URL including /v1/traces. Without a configured OTLP endpoint, spans stay local. |
| OTEL_EXPORTER_OTLP_TRACES_HEADERS | Optional secret headers required by the collector. |

Flags default on subject to existing configuration. Restart after changes.
The browser JSON helper uses a 45-second ceiling on browsers with AbortSignal.any.
A timeout cannot undo a committed write or stop every synchronous worker.
Check saved state before retrying. Do not embed operator credentials in Vite variables.

## Diagnose latency and errors

GET /live checks the process. GET /ready queries users and projects.
GET /health describes configuration without making paid calls.
Keep Uvicorn access logging disabled to avoid raw portal URLs.
Search the JSON request logs by X-Request-ID, then use trace_id to locate AI attempts.
The server records route templates, status, elapsed time and error type.
Provider events omit client content. Treat the collector and logs as private.

    curl -fsS -H "Authorization: Bearer $METRICS_TOKEN" "$RENDER_ORIGIN/v1/ops/metrics"

The response contains per-route, aggregate api and ai latency and 5xx counts.
The ai_jobs group measures queue wait plus execution. The ai group covers analyze, impact and scope-creep including manual and fixture
calls. The nearest-rank p95 uses up to 2,048 observations per group over five
minutes, including response delivery and background work. Recent errors hold the
last 50 server failures. Each worker resets on restart. For longer history or
multiple replicas, aggregate elapsed_ms in the log service before computing p95.
Investigate sustained p95 increases alongside 5xx counts and provider cooldowns.

## Nightly PostgreSQL backup

1. Create a private R2 bucket dedicated to backups with a bucket-scoped read/write
   token and a lifecycle rule appropriate to your retention policy. This job
   copies database records only. Protect original attachments separately.
2. Run `age-keygen -o recovery.key` on a trusted recovery machine. Back up the
   private key offline. Give Actions only its public age1 recipient.
3. Set GitHub Actions secrets BACKUP_DATABASE_URL (direct Neon connection with
   sslmode=require or stronger and read access), BACKUP_AGE_RECIPIENT,
   BACKUP_R2_ACCOUNT_ID, BACKUP_R2_ACCESS_KEY_ID, BACKUP_R2_SECRET_ACCESS_KEY
   and BACKUP_R2_BUCKET. Use a dedicated database. The dump includes private
   project data and account hashes but skips sessions and password reset rows, queued jobs, rate events and provider circuit state.
4. Set repository variable ENABLE_DB_BACKUPS=true. Run **Encrypted ScopeWise
   database backup** manually on main, then check Actions daily at 20:17 UTC.
   The job checks the archive table list before encryption and remote size after upload.
   Review failed or missing runs. Perform a restore drill before relying on it.

Download one .dump.age object to a private machine. Point libpq environment
variables at an **empty disposable** database and verify the target before restoring. Match the PostgreSQL client and recovery
server major version to the source. The scheduled job detects the source version.

    psql -c 'SELECT current_database(), current_user'
    set -o pipefail
    age -d -i recovery.key backup.dump.age | pg_restore --exit-on-error --no-owner --no-acl -d "$PGDATABASE"
    psql -c 'SELECT count(*) FROM projects'
    psql -c 'SELECT count(*) FROM sessions'

Check sample projects, empty sessions and portal access in isolation.
Rotate secrets and review restored access links before any cutover.
Never restore directly over the active database.

## Guard Render releases

After testing on a separate service, configure Actions secret RENDER_API_KEY
and variables RENDER_SERVICE_ID, RENDER_ORIGIN (direct Render HTTPS URL without
trailing slash) and ENABLE_RENDER_ROLLBACK=true. Only enable for deployments
with backward-compatible schemas. The guard runs on main pushes, checks the
origin against the Render service, and waits for the exact commit to go live.
Three failed application probes 15 seconds apart can trigger a rollback to the
previous deactivated release. A changed deployment, unreachable network or
failed readiness check stops recovery for manual investigation.

The job reports failure even after verified recovery so the team investigates.
Check the Render events, auto-deploy setting and deployment SHA before shipping
a fix. This does not revert Git, Vercel, environment changes or database writes.
Disable the variable when performing planned maintenance.

## Verification

Run the existing API and web suites. For `python -m pytest -q ops`, install
the API requirements and pyrage==1.4.0. Provide PostgreSQL client tools on PATH
and TEST_DATABASE_URL pointing to a disposable local server with CREATE DATABASE
privileges. The restore test uses two unique databases and a simulated object
store. Discard the test cluster afterwards. Release guard tests simulate Render.
