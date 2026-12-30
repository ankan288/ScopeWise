# How judges can run the build

Offer a judge-accessible repository and a working route into the same version. Keep a short recorded walkthrough or local fixture path available if live analysis fails.

## Proposed deployment sequence

| Step | What to configure and verify |
|---|---|
| 01   Freeze | Commit lockfiles, setup instructions, sample environment files with blank secrets and repeatable tests. Record the commit and the intended operating mode. |
| 02   Backend | Deploy the FastAPI service from api/ on Render. Set the model ID, key, allowed origin and demo mode. Bind the service port and check /health. Verify a live request separately. |
| 03   Frontend | Build web/ for Vercel with the public API base URL. Allow the deployed origin in FastAPI. Verify the browser can post to both routes over HTTPS. |
| 04   Smoke test | Open a clean browser, complete v1 through v4, force manual recovery and copy the brief. Confirm labels, latency and access. Record failures and rollback instructions. |
| 05   Handoff | Link the tagged repository, demo or installation steps, architecture and limitations in the README. Test judge permissions without relying on the team’s signed-in session. |

## Proposed 150-second demonstration

| Time | Show on screen |
|---|---|
| 0–30 s | Paste the bakery request. Highlight “online menu” and explain why it leaves payment unresolved. |
| 30–70 s | Copy questions and review the two replies. Show five blockers falling to two, then zero. Open the exact budget evidence. |
| 70–110 s | Copy v3 for review. Simulate separate sign-off. Add the deposit question and reopen commerce. Compare versions without changing v3. |
| 110–150 s | Show manual recovery during an outage, the repository and one real test or feedback result if collected. Identify any simulated behaviour. |

> **Release fallback**  
> If hosting fails, provide tested setup instructions and a clear recording of the functional build. Mark fixture output explicitly. Never present a scripted response as live extraction.
