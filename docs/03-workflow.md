# From request to sign-off

The freelancer owns each decision. BriefReady prepares a draft and checks it. The client answers questions through the channel they already use.

```mermaid
sequenceDiagram
    participant C as Client
    participant F as Freelancer
    participant B as BriefReady
    C->>F: Website request
    F->>B: Paste original message
    B-->>F: Show proposed fields and gaps
    loop While blocked
        F->>C: Send selected questions outside the app
        C->>F: Clarify scope
        F->>B: Paste reply and review changes
        B-->>F: Save reviewed version and show blockers
    end
    F->>C: Share a version for approval
    C-->>F: Approve that version externally
    F->>B: Record external sign-off
```

## What happens at each handoff

| When | Next action |
|---|---|
| A request arrives | Keep the source immutable. Inspect each proposed value and the words that support it. Mark a gap whenever the meaning remains uncertain. |
| A reply arrives | Stage it next to the last saved version. Resolve or flag every change and check for anything the model missed. Save one revision per batch. |
| Questions remain | Copy the open questions. A new reply repeats the same review loop. A disputed field shows the prior and new sources together. |
| No blockers remain | Copy the version labelled “For client review”. After explicit external sign-off, record that exact version as approved. |
| The client changes scope | Suspend the prior approval while reviewing the new message. Save a fresh version, clarify the conflict and obtain fresh sign-off. |

> **The distinction to demonstrate**  
> A reviewer can confirm a field. Only the client can approve the complete brief. The app records that external decision separately.
