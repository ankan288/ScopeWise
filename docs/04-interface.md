# What the freelancer sees

Build one workspace with four views. Keep the selected message and the decision it supports visible together wherever space allows.

![Review wireframe](review-wireframe.svg)

## Screen and interaction contract

| View | Required behaviour |
|---|---|
| 01   Intake | Offer “Load bakery example” and “Analyse request”. Show the fictional-data notice, character count, session warning and an inline error for empty input. |
| 02   Review | Select a row to highlight its quote in the source. Show full context and a reason. Offer Confirm, Edit, Ask client and Dispute. Keep a keyboard path to each action. |
| 03   Reply changes | Show old value, proposed value and both sources. Accept or reject each suggestion, then save once. A challenged fact stays disputed until clarified. |
| 04   Brief & history | Show version, open count and status above the preview. Allow copy and read-only prior versions. Disable recording approval and explain why when blocked. |

## Loading, errors and small screens

Disable duplicate submissions. Announce progress and completion in a live region. At 360 px, stack the source above the active decision and provide a jump back to it. Use words as well as colour. If clipboard access fails, show selected plain text and a manual copy instruction.
