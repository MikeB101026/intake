# DONE FIX-6

Fix round 6 for app v40, against the 7 confirmed items of `review/v40/recheck-5-diff.json`. Two branches were merged
into `v40` one at a time with `git merge --no-ff`, in this order: `fix6/rows` (1d1e960) and `fix6/other` (180a567).
The full run-all output is in `review/v40/test-run-7.txt`.

## Merge

- **rows:** merged with no conflicts.
- **other:** merged with no conflicts.
- The two branches change different parts of `index.html`:
  - rows: `repKey`, the `rowWrites` count in `api()` and `adoptRows`, `rowJudge`/`holdsRow`, `syncDay`'s placement,
    `adoptOk`, the `rowLost` line on the card, and `driveSavedIds`.
  - other: `APP_ID`, the IndexedDB name, `slowErr`/`slowRetry` in `readBox` and `readWaiting`, and the one-copy
    lock, channel and stop mark. It also changes `sw.js`, `tools/make_test_build.py` and `tests/README.md`.
- **Checked after the merge:**
  - The inline script of `index.html` parses in `vm.Script`. `backend/Code.gs` and `sw.js` parse too.
  - No conflict markers are left.
  - The new top-level names (`repKey`, `rowWrites`, `rowJudge`, `APP_ID`, `SLOW`, `slowErr`, `ONE_STOP`) are each
    declared once.
  - Every `holdsRow` call uses rows' new three-argument form (`linkPhotos`' v10 pre-check and `updateRows`).
  - The test build's new guard (`SHARED_FIXED_RE` in `make_test_build.py`) finds no fixed shared name in the merged
    `index.html`. So rows' new code doesn't name storage, locks or channels by fixed text, and the test build still
    builds.
  - Reviewed by hand where the branches meet:
    - other's `readWaiting` still runs right after `syncDay`'s `dayRows` answer. It now comes before rows' new
      stale-answer return (`rowWrites !== wrote`), so a sheet check that drops its rows still retries waiting reads.
    - other's `slowRetry` mark (`patchBox`) doesn't count as a row write. Only `append`/`update` calls and
      `adoptRows` move `rowWrites`, so the mark can't make a sheet check drop its answer.
- No fix was needed after the merge.

## The 7 items

"In live v39?" asks whether the problem also exists in the app phones run today (v39, `main`, with backend v10).

| # | Item | Severity | Outcome | How | In live v39? |
| --- | --- | --- | --- | --- | --- |
| 0 | `syncDay` `fit()` binds a weak box to a non-own row this phone has never seen | high | Fixed (rows) | `fit()` moved into `rowJudge()`, one rule for the sheet check, the v10 photo pre-check and Update. A weak box (tracking with no number, or a number on two rows) takes a row anywhere in the day only when the row holds exactly its last-synced cells or its own Drive photo ids. A small hand edit (one or two fields, with the customer or tracking the same) counts only at its own row number. Even there it never takes a row that another box here last synced more closely, a deleted card's row, or a row with photo links that can't be its own. Off its own number, nothing is taken by likeness: the box stays `rowLost`, its card now says so, and the operator decides. Rows that may be a lost box's (`near`) still don't come in as second cards, unless they carry another phone's photo links. Test `v40_rows_fit_new_row`. `v40_rows_edit_shift` cases A and B now expect both boxes `rowLost`, with no photo or Update going anywhere. Round 5 expected the box to follow a row that had moved and been typed over, which is the unsafe case this item describes. | No: binding by likeness is round-5 v40 code. v39 binds a box to whatever row sits at its number. |
| 1 | Stale `dayRows` answer applied after a concurrent send finishes | high | Fixed (rows) | `api()` counts row writes, each `append`/`update` both when it is asked and when it is answered (`rowWrites`). `adoptRows` counts each box it marks as sent. `syncDay` drops a `dayRows` answer if that count changed while the rows were being read. Boxes that got their row during the round are left for the next round (`inRows`). Test `v40_rows_stale_dayrows`. | No: v39 also reads rows while a send runs, but it never places a box by its cells. |
| 2 | Mark as sent adopts whatever row now sits at the repeat's row number | high | Fixed (rows) | At the tap, `adoptOk` checks that the row is still the repeat: the same repeat key as the tracking the check matched (`repKey`, which mirrors Code.gs `dupKey_`), the customer the button names, and on a retry every cell read when the bar opened. If any of these differs, nothing is marked, and the notice says to Cancel and Send again. Test `v40_rows_adopt_shift`. | Yes: v39 marks the row number with no check at all. |
| 3 | v10 photo-save pre-check uses lenient `holdsRow` at the box's old row number | medium | Fixed (rows) | The live-v10 photo pre-check in `linkPhotos` and Update both use `holdsRow(b, r, rows)` on `rowJudge`. The save or Update is refused if the box's own row is found exactly elsewhere in the day, if another box here has its real number on the row, or if the strict rule rejects the row. Test `v40_rows_v10_pallets`. | Yes, worse: v39 saves photos to the row number with no row check. |
| 4 | Purge can delete a resent box's photos before "Send as a new row" saved them | low | Fixed (rows) | While "Send as a new row" hasn't saved yet (`fullSave`), `driveSavedIds` counts none of the box's photos as saved: their Drive ids are the old row's. So the purge and the delete warning keep those photos. Test `v40_photos_resend_purge`. | No: v39 has no purge. |
| 5 | Timed-out reads auto-retried and paid again, endlessly for owed reads of sent cards | medium | Fixed (other) | A read the phone gave up on ("took too long") is most likely paid for anyway. `readWaiting` now retries it by itself only once (`slowRetry`). The mark is kept on the box across app starts and cleared by a read that ends well. If the read takes too long again, the card says it isn't retried and to tap Read again (`slowErr`). An owed read of a sent card stays owed until that tap. No-signal retries are unchanged. Test `v40_reads_timeout_once`: 10 paid reads before the fix, 2 after. | No: round-5 regression. v39 reads have no timeout. |
| 6 | Test app and live app share one Web Lock and BroadcastChannel | medium | Fixed (other) | `index.html` has one build-time `APP_ID` (`'intake'`). It names the IndexedDB database, the Web Lock (`intake-app`), the channel (`intake-one-copy`) and the stop mark (`intake:oneStopped`). `make_test_build.py` makes all of them from `TEST_ID` `'intake-test'`: the `APP_ID`, the localStorage prefix and the cache name. It refuses to build an app that names any of these by fixed text. `sw.js` now clears only its own app's old caches; before, the live worker also deleted the test app's cache. The live names are unchanged, except that the per-tab stop mark is now `intake:oneStopped` (v40 isn't live, so no phone uses the old key). Test `v40_platform_test_app_apart`, which serves a real test build beside the live app; it needs Python. | No: the one-copy guard is v40 code. |

Every item is fixed. None was left unfixed.

## Test results

- **Before the full run:** the 7 new tests of the two branches all pass on the merged code:
  - `v40_rows_fit_new_row`, `v40_rows_stale_dayrows`, `v40_rows_adopt_shift`, `v40_rows_v10_pallets`,
    `v40_photos_resend_purge`
  - `v40_reads_timeout_once`, `v40_platform_test_app_apart`

  The changed `v40_rows_edit_shift` and the nearby `v40_reads_timeout` and `v40_platform_one_copy` pass too.
- **Final run, run 1** (`review/v40/test-run-7.txt`): **188 PASS, 0 FAIL, 0 KNOWN-BUG** (1435.9 s). Command:
  `NODE_PATH=…\intake-testkit\node_modules REPO=$PWD node tests/run-all.js`.
  - 188 = the 181 tests of run 6 + 5 from rows + 2 from other.
  - No test or check was changed in the merge. The only expectation change this round is rows' `v40_rows_edit_shift`,
    described at item 0.
- `review/v40/testkit/t00_smoke.js`: PASS against the merged code.
- **Suite time:** the suite now takes about 24 minutes, close to the runner's 25 min 50 s limit (`run-all.js` marks any
  test it couldn't start in time as FAIL). That leaves about 114 s for new tests. The next round will likely need a
  faster suite or a split run.
- `v40_platform_test_app_apart.js` needs Python (`python` on the path, or `$env:PYTHON`), as noted in `tests/README.md`.
- `backend/Code.gs` wasn't changed this round. It stays VERSION 11 and isn't deployed; the live backend is v10. So live
  v39 phones on v10 are unaffected.
- No `tests/site-*` folders or `zz_` files are left. Nothing was pushed.
