# Loop 1 batch 2 review

Reviewed `45777c7` against SPEC-8 and the merged batch 6 build. The prior batch commit changed one pre-existing test, `v40_rows_lows.js`. It still asserts both claims and the closed repeat plan. The input now delivers two clicks in the same page event loop before either claim responds, which avoids competing Playwright mouse-down/up events.

## Fixes

| Finding | Fix | Regression |
| --- | --- | --- |
| A tracking edit after a lost send could make a reused row pass the gate on retry or after a reload. | `sentBases` uses the saved send or accepted cells where available. Boxes without that history fall back to their available cells. The edited tracking remains a card edit and the row waits for confirmation. `index.html:982` | `v40_loop_retry_edited_card` reproduced a wrong-row photo save on retry and after a reload on an earlier day. Both paths now reach CHECK before writing. |
| Editing one field while a CHECK card showed the office's replacement row carried all of that row's fields into a new send. | `backToAccepted` restores each untouched field and preserves the operator's edits. Both an answered release and the transition to GONE after a lost release use it. `index.html:2784`, `index.html:4395` | `v40_loop_check_release_edit` reproduced the copied delivery with both answered and lost releases. Both now send the original delivery and photos with the corrected weight. |
| A failed local save on a held retry said the box was in the sheet at an invalid row range. | `finishSend` names confirmed rows when present and asks the operator to reopen and check the cards. `index.html:2596` | Added a notice assertion to `v40_loop_placed_back_check`, which reproduced the invalid range. The existing recovery and photo assertions still run. |

## Review checks

- Earlier-day variants on a linked handset passed for the retry gate, first bind, attach and resend claims, and the stale attach hint. The shifted-row probes checked that the old row position received neither the code nor the photos.
- Reload variants passed for an answered GONE with a real tracking number, a lost Update, and a lost Keep answer. The typed-card and WAIT-period lost-claim tests exercised the same gate, and the version tests covered live v10, v39, the round-7 build, and v11 with codes.
- Both release variants preserve the office row and keep the photos with their box. Another phone's card and a typed card were also exercised by the hand-edit matrix.
- Browser verification used `CHROMIUM_PATH=/usr/bin/chromium`. The 30 targeted tests, 10 additional variants, testkit smoke, and inline script parse passed.
