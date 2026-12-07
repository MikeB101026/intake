# Loop 1 batch 4

| Finding | Change |
| --- | --- |
| `claimed_by_other` and `wait_taken` | Attach offers a row whose code belongs to another phone, then locates that code and rechecks the displayed cells before binding. A WAIT-era numbered box can use the same path after an exact by-tracking claim returns TAKEN. Photos are added beside the existing links, and a quiet imported view of the row gives way to the bound card. `index.html:3731`, `index.html:4433`, `index.html:4497` |
| `rollback_stuck` | An own CHECK card keeps the Still this box and Not this box controls even with no pending writes. When an old stamp was left on a row reused during rollback, the operator can release it and confirm the WAIT box's row. `index.html:3437` |
| `own-row-second-card` | WAIT and code-enabled sheet checks use the known row and real tracking to keep a weight edit from creating a second card for a local legacy box. Exact saved cells still hide the original row in the display. Selection of a write target still requires a code. `index.html:3015`, `index.html:3124` |
| `wrong_row` | A v39 card known to have been marked sent on the wrong row migrates to GONE and offers the recovery actions. `index.html:4403` |
| `wait_mark_edit` | Mark as sent on v10 checks the named row and uses its actual cells as the baseline. The operator's edit remains visible as Changed in WAIT and when the row gets a code later. `index.html:3750` |

A foreign code remains on its row when this phone lets go of its own card that was attached to it. The owner of a code already held by another card on this phone keeps that binding. A WAIT box chooses a coded row automatically only after the backend finds the exact cells and the lookup verifies the single coded row. A stale row selection leaves the card waiting for confirmation.

All six supplied tests failed for the reported reasons before the changes and passed after. The app script parses. An additional probe retyped a coded row after Attach listed it. The waiting photo stayed on the phone and the existing links stayed on the sheet.

The repeat-handling fixture now returns the log tab in its v10 day response, as Code.gs does. The repeat and auto-send assertions are unchanged. A concurrent browser test could delete the first test's site before discovering the port was occupied. The harness now reserves its port before building the site. A two-browser probe reproduced the reload failure and passed after the change.

The full suite passed all 272 tests with system Chromium and four workers. The testkit smoke passed. [Run log](run-L1-B4.txt)
