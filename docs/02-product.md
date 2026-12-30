# What the first build must do

A freelancer needs to know whether an online menu means a price list, a checkout flow or both before estimating the work.

## One user, one website request

The freelancer pastes an English request, checks the evidence, copies questions and enters replies. The client stays in the existing conversation. The app records a freelancer’s account of sign-off for one version. It never contacts the client, issues a quote or authenticates a signature.

## Acceptance criteria for the MVP

| ID | Capability | A reviewer can verify that… |
|---|---|---|
| R01 | Start a session | A sample or pasted message starts one in-memory draft. Blank input is rejected. Refresh loss is explained before entry. |
| R02 | Inspect claims | Each proposed claim opens its exact source in context. A missing quote or a failed meaning check cannot become a confirmed item. |
| R03 | Ask questions | Open items have editable questions and priorities. Copy includes each selected question once, highest priority first. |
| R04 | Review a reply | The user sees old and proposed values, can reject changes and can preserve earlier versions without overwriting the source. |
| R05 | Control readiness | Unresolved high priorities and all disputes block approval. A question about deposits reopens a payment exclusion. |
| R06 | Copy the brief | The brief separates scope, exclusions, delivery, inputs and acceptance. The label shows its version and review state. |
| R07 | Recover safely | A failed analysis retains the previous draft and unsaved reply. Manual review stays available without silently accepting changes. |
| R08 | Limit exposure | Use fictional text only. Keep credentials on the backend and message bodies out of logs. Reset clears all in-tab data. |

> **Scope boundary**  
> Defer accounts, storage, PDF export, email imports, shared approvals, multilingual input and other project types. If time runs short, keep manual dispute controls and defer automatic conflict suggestions.
