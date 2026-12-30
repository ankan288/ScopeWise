# How a message becomes a decision

The same analysis route handles the original message and every reply. It returns proposed changes. A separate review step creates a saved version.

```mermaid
flowchart TD
    A[Validate request] --> B[Extract candidates]
    B --> C{Exact source match?}
    C -->|No| W[Drop and warn]
    C -->|Yes| D[Check meaning against history]
    D --> E[Stage suggestions and disputes]
    W --> F[Human review]
    E --> F
    B -->|Failure| M[Manual checklist]
    D -->|Failure| M
    M --> F
    F --> K{Validated and clear?}
    K -->|No| Q[Ask client or correct draft]
    K -->|Yes| S[Share for sign-off]
```

## Rules for turning results into suggestions

| Server observation | Action before the reviewer sees the draft |
|---|---|
| Missing or wrong quote | Check the exact contiguous span in the named, unmodified source. Discard invalid candidates and return a field warning. Never invent a citation. |
| Supported in context | Require a non-empty claim and a matching verdict. Return pending_review with the quote, source ID and short reason. |
| Vague or unsupported | Use unclear for ambiguous evidence. Drop unsupported claims and show a warning. Keep the question open until someone checks it. |
| Conflicting request | Retain both sources. A new question about deposits challenges the old exclusion. The freelancer may flag this manually if AI misses it. |
| Malformed pass or outage | Discard the incomplete batch. Preserve the last good draft and open the manual checklist. A retry cannot create another revision. |

> **Why both checks matter**  
> “online payment” can occur inside “No online payment.” Show the complete sentence. Exact occurrence establishes where words came from, while the reviewer must decide what they mean.
