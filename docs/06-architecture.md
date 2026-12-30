# Where each responsibility lives

React owns the working session. FastAPI checks the evidence and calculates readiness. The model can suggest a change but has no way to save it.

```mermaid
flowchart TD
    U[Freelancer] --> R[React workspace]
    R <--> H[In-memory version history]
    R -->|Analyze or check| A[FastAPI]
    A --> V[Pydantic and Python rules]
    V -->|Analysis only| G[Gemini adapter]
    G -->|Proposed changes| V
    V -->|Suggestions or readiness| R
```

## Technical decisions and trade-offs

| Decision | Reason and consequence |
|---|---|
| React, TypeScript and Tailwind | Render the same decision type in the checklist, comparison and brief. A reducer can preserve immutable snapshots. Refresh loses all work. |
| FastAPI and Pydantic | Validate untrusted inputs and model output in Python. Keep the API key on the server. Each request carries its own context, so enforce a size limit. |
| Two Gemini passes | Extract candidates, then check meaning in context. This adds latency and shares model blind spots. A human still reviews every commitment. |
| Rules in Python | Readiness uses explicit field states and priorities. A separate proposed check route lets manual edits use the same rules without running AI again. |
| No database or accounts | A short fictional session needs no identity system. History cannot survive refresh, demonstrate identity or serve as a durable approval record. |

> **Deployment boundary**  
> Plan for a Vercel frontend and a Render API. Provide a local fixture mode for the same workflow. Label the mode on screen and in the demonstration.
