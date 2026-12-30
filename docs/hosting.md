# ScopeWise production setup

Run FastAPI on Render using the repository Dockerfile and render.yaml. Use /ready for the instance health check. Keep SESSION_SECRET stable and COOKIE_SECURE=true. Enter secrets only in the service environment.

Import the same revision into Vercel. Choose web as the project root, Vite and Node 24. Set RENDER_API_ORIGIN to the actual HTTPS Render origin without a path. Leave VITE_API_BASE_URL and VITE_PUBLIC_APP_URL unset. Set ALLOWED_ORIGIN on Render to the final HTTPS Vercel origin. Use different databases and storage credentials for preview deployments.

Vercel forwards /v1, /health and /ready before React handles page requests. Use the Vercel URL for login and review links. Verify /ready returns JSON, sign in, reload, open a shared link in a private window and sign out. Verify that /v1/projects returns 401 after sign-out. Do not cache account or review responses. A Vercel frontend requires a running backend.
