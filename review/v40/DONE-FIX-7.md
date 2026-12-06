# DONE FIX-7

Fix round 7 for app v40, against `review/v40/recheck-6-diff.json`: its 3 confirmed items and its 3 unverified lows.
Worked directly on `v40` (from 83ac4c2), one commit. Only `index.html` changed in the app; `backend/Code.gs` (v11, not
deployed) and `sw.js` are unchanged, so the live v10 backend and phones on v39 are not affected. The final run-all
output is in `review/v40/test-run-8.txt`.

## What a lost row means now

A box whose tracking can't find its row (no number, or one number on two rows) is told by its cells (`rowJudge`).
Round 6 let such a box take a row by likeness (one or two fields typed over) only at its own row number. That was
still wrong once the box had lost its row, because its old number is stale: a new row lands there.

- **rowLost** (as before): no row of its day holds the box for sure.
- **rowUnseen** (new, kept on the box, not shown): the last sheet check found no row of the box's day at its number
  (the row was deleted, or on the live v10 it may be above where v10 looked). v10 doesn't say where it looked, so that
  alone isn't "lost". It only marks that the number can't be trusted any more.
- While either is set, the box takes a row back **only** by fit 0: a row holding exactly its last-synced A–G, or a row
  with one of its own Drive photo ids. Likeness never counts, at any number, and its tracking alone doesn't either
  (`syncDay`'s `weak` counts these boxes as weak). Both marks clear once a row holds it that way.
- Its old number also no longer counts as "taken" for other boxes (`hasRow`).

## The items

"In live v39?" asks whether the same problem exists in what phones run today (v39 on backend v10).

| # | Item | Severity | Outcome | How (functions) | Test | In live v39? |
| --- | --- | --- | --- | --- | --- | --- |
| c0 | A rowLost box still takes a new row by likeness at its old row number | high | Fixed | `rowJudge.fit` returns -1 for anything but 0 while `rowLost`/`rowUnseen`. `syncDay` sets `rowUnseen` when no row of the day is at a weak box's number and clears it (with `rowLost`) only when a row holds the box at fit 0. Its `weak` counts such boxes as weak, so a BOL left on one row isn't followed by tracking alone. `weakTrk` (Update) and `linkPhotos`' `weakish` (v10 pre-check, v11 `expectCells`) treat them the same way. On v10 the box in the repro was never rowLost (its day had no rows left); it is `rowUnseen` now. Once the other phone's row appears at its number it becomes rowLost. | `v40_rows_lost_own_number`: the verifiers' repro, on v11 and the live v10 (git 258f790). The last row is deleted, then another phone's similar pallet is appended and lands at the same number. The box stays lost and keeps its fields. No photo save or Update goes to that row. When that phone saves its photo there, its link stays and the row comes in as its own card. Then the box's row is typed back in exactly at 101: the box takes it and its photos save there. Fails on 83ac4c2, passes now. | Yes, worse: v39 binds a box to whatever row is at its number. |
| c1 | A rowLost box has no way out | low | Owner question (asked); no re-bind feature added | The card now says what to do. It names the day and the exact A–G to put back ("make its row in the sheet read exactly, A to G: …"); the next sheet check then finds the row and the photos save. If the box isn't in the sheet any more, delete the card. Nothing is written meanwhile: `linkPhotos` still refuses, `retryLinks` still skips. `unlinked()` no longer counts the box, so the bar doesn't offer "Save photos". `dirtyBoxes()` and `updateRows` refuse it, and the card hides "Update sheet row" and "Undo update". | `v40_rows_lost_own_number` checks the card text, that there's no Update button, and that no Update call is sent. `v40_rows_lost_lows` A follows the card's advice: the row is put back, the box takes it and saves its photos, and a weight fix typed again is then taken over. | No rowLost in v39. |
| c2 | `foreign()` takes the box's own links from a save with no answer for another phone's | low | Fixed | `linkPhotos` notes `linkTry` = {row, labels sent} on the box before the save goes (kept across app starts). It is cleared by the save's answer, and put back as it was if the backend refuses that try (nothing written). `rowJudge`'s `foreign` no longer counts links at the box's own number whose labels a pending try sent. This holds only while that number is still known to be the box's (not rowLost/rowUnseen). `syncDay` moves `linkTry.row` with the box when its row moves. The Drive ids are still learned only from an answer: nothing unconfirmed counts as saved, so the purge can't erase a photo Drive didn't confirm. | `v40_rows_own_links_lost_answer`, 4 variants (v11/v10 × phone on/app reopened). The save is written, the weight is fixed by hand, and the answer is lost. The box keeps its row, takes the fix, and its photos save there; no second card. Fails on 83ac4c2 (rowLost plus an imported duplicate carrying the box's own links), passes now. | No: `foreign()` is round-6 code. |
| l0 | A rowLost box above the day's rows is flagged wrongRow and offered "Send as a new row" | low | Fixed | `syncDay`'s wrongRow loop skips rowLost boxes, and marking a box rowLost clears wrongRow. A strong box (real number) is still flagged as before. | `v40_rows_lost_lows` A: a weight fix plus an earlier day's row inserted above. Now rowLost, never "Not in sheet", and the card has no resend button. Fails on 83ac4c2. | No wrongRow-by-`from` in v39 (v11 only). |
| l1 | A rowLost box's stale number blocks another box's own lost send at that number | low | Fixed | `hasRow(o, row)` ignores rowLost/rowUnseen boxes. It is used in `isOwnLostRow`, `planSend`'s `oldRow`, and `adoptOk`'s "another box's row" checks before and after the read. | `v40_rows_lost_lows` B (v11, v10): a numbered box's lost send lands at the lost box's old number. "Mark as sent" takes it; one row; the lost box stays lost; no extra card. C: the same for a vendor-name box, where Send again takes its own row and never writes a second one. Both fail on 83ac4c2 ("Row 100 is box #1's"; written twice). | v39 has no rowLost. |
| l2 | `adoptOk` can't tell pallet rows of one BOL apart on a first try | low | Fixed | `planSend` now also reads the named row for a first try when the bar will open (not for automatic sends, which only hold). `adoptOk` then compares every cell at the tap, as it did for a retry. If that read failed and the BOL is on more than one row of the day, nothing is marked ("tap Cancel, then Send again"). | `v40_rows_adopt_pallets` (v10, v11). 1) A row inserted above two pallets of one BOL and customer: refused, and nothing written. 2) The bar-open read failed: refused. 3) Control: Send again, and mark as sent at the row the bar names works; the sync then takes that row's weight and the photos go there. Fails on 83ac4c2. | Yes: v39 marks the row number with no check at all. |

## Earlier tests

No earlier test encoded unsafe behaviour, so no expectation was changed. Round 6 had already moved
`v40_rows_edit_shift` to expect rowLost, and `v40_rows_fit_new_row` covers the other-number case. Two things came up in
the first full run (190 PASS, 2 FAIL):

- **`v40_rows_placed_save` failed because of this round's code.** The `linkTry` note is written to phone storage before
  the photo save goes. When the storage connection is lost for good (the case this test is about), that write threw
  and the save never went. The note is now best effort: kept in memory if storage fails, and the save still goes (the
  same for putting the note back after a refusal). The test is unchanged and passes.
- **`g6_photos_all` is flaky under load, and fails the same way at 83ac4c2.** With 4 copies at once it failed 4 of 4
  times at 83ac4c2 and 4 of 4 times here; alone it passes. The "page errors" are `Failed to load resource:
  net::ERR_FILE_NOT_FOUND` for `blob:` URLs. A thumbnail of the card was still loading when the purge deleted its
  photo and revoked its URL (logged with `requestfailed`). The test now ignores exactly that console message, which
  is what the shared `pageErrors()` helper of the other tests already does. Every other error still fails it, and
  its checks are unchanged.

## What is still open (not changed, and why)

- **One sync window.** A row deleted and a similar row landing at the same number between two sheet checks (about
  30 s for the day on screen, longer while the phone is locked) still looks like a one-field hand edit at the box's own
  number. The phone sees the same thing in both cases. This is unchanged since round 5. The `linkTry` exemption narrows
  one more guard in that window: if the box has a save with no answer and the other phone's links carry the same labels
  ("LABEL 1", "INSIDE 1"…), they are not taken for another phone's. Outside that window, a lost or unseen box never
  takes a row by likeness.
- **No re-bind button.** Confirmed item 1 is the owner's question. The card's two ways out are to fix the row in the
  sheet (typed back exactly as listed) or to delete the card. Deleting still warns about photos Drive hasn't confirmed.
- **`isOwnLostRow`'s "at or below where the sheet ended" rule** (`sendTry.from`) is unchanged. Say the log's last row
  is deleted and this phone's send then lands at that number with its answer lost. The phone had noted the log's end
  one row further down before the delete. So a row at that number counts as one that was there before the try, and a
  vendor-name box doesn't take it by itself. The rule protects against an identical pallet row that really was there
  before the try. Test C sets `nextRowSeen` to 0 to reach the case the low describes. A numbered box goes through
  "mark as sent" (test B), which has no such rule.

## Test results

- New tests, all PASS on this commit and all FAIL on 83ac4c2 (run against a `git archive` copy):
  - `v40_rows_lost_own_number`
  - `v40_rows_own_links_lost_answer`
  - `v40_rows_lost_lows`
  - `v40_rows_adopt_pallets`
- Final run-all (`review/v40/test-run-8.txt`): **192 PASS, 0 FAIL, 0 KNOWN-BUG** (405.6 s, 4 at a time). 192 = the
  188 of run 7 + these 4. Command: `NODE_PATH=…\intake-testkit\node_modules REPO=$PWD node tests/run-all.js`.
- `review/v40/testkit/t00_smoke.js` against this repo: PASS. It needs the same `NODE_PATH`; without it, Node can't find
  `playwright`.
- The app script parses (`new Function` on the inline script). No `tests/site-*` folders left. Nothing pushed.
