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
