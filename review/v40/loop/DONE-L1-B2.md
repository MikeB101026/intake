# DONE loop 1, batch 2: the gate when a box is bound by its code

Branch `v40-loop`, one commit. Nothing pushed or deployed. Full suite: **237 PASS, 0 FAIL** (`run-L1-B2.txt`), and
`review/v40/testkit/t00_smoke.js` passes. Every red test of the batch (6 findings, 3 dupes) failed here first, for its
stated reason, and passes now. No assertion was weakened, and no test was skipped or deleted. One existing test changed how it
taps (see Tests).

## What was wrong

The gate (SPEC-8 P3a, "GATE", section 5) pauses a box whose row was changed by hand. A row the office emptied (A:G) and
typed again with another delivery keeps the box's hidden code in BK, so the gate is the only thing that can catch it.
Every place where a box was found by its code **for the first time** skipped the gate:

| Where | What it did |
|---|---|
| `noteAnswer`, append answered `again` (a lost answer sent again, or "Send as a new row") | took the row's cells as the box's (`takeRowFix`, `accepted` = the row, `ok`), queued its photos, printed its label |
| `bindRow`, the sheet check binding a box that had no row yet (lost answer; "Send as a new row" not answered; a box `gone` before it ever had a row) | `base` was empty, and `!base.length` passed any row |
| `noteAnswer`'s `gone` branch | left the box with nothing to gate against (so the sheet check above bound it to any row later) |
| `placedNote` / `placedBack` (start-up after a failed save on the phone) | noted the row's cells as accepted and restored `ok` |
| `attachTo`, `markSent`, `claimTyped`, `onIdMode` (byTracking) | a claim answered `again` (the box's code is already on a filled row) was bound with the row's cells, never compared with what the operator was shown |
| `[Attach to row N]` (the hint) | re-read the day and attached whatever row had number N now |
| Update with a lost answer | nothing remembered what it asked to write, so the row holding exactly that looked like a hand edit (CHECK) |
| "Send as a new row" question | read a missing `sentCells` as "its tracking has no number" |

Two extra gaps (no red test before):
- **Check, then gone, kept the other delivery on the card.** A check shows the row's cells on the card (spec 3.4). Only
  an answered [Not this box] put the box's own cells back. When the box went GONE any other way (the release's answer lost,
  or the office deleted that row), "Send as a new row" wrote the other delivery's cells as this box.
- **Old apps on v11 (v39, the round-7 build) have no gate.** `againIds_` answered `again` with a retyped row, and the old
  app linked its photos there by row number. Live v10 wrote such a box anew (its lost-answer memory no longer matched).

## What changed

### App (`index.html`)

- **`sentBases` / `foundOk` (`index.html:970-976`).** What a box found by its code for the first time is gated against:
  `accepted`, `sentCells`, `sendTry.sent` (each try's cells), `resendFrom.accepted`, `wrote`, the cells of this request,
  and the card's own cells. It is never empty. The row passes when it passes `gateOk` against any of them, because each
  is something this box was. So a strong box passes on its tracking alone, and a vendor-name or BOL box on all of A-G.
- **`noteAnswer` (`index.html:2459-2520`).**
  - An `again` that fails the gate puts the box in `check`: `stateInfo.cells` = the row, `accepted` = what it sent,
    `rid` = its code.
  - Nothing is taken over (`takeRowFix`), queued (`queueLinks`) or printed (`autoLabel`).
  - The box is listed in `checked`. `finishSend` (`index.html:2523`) says "Box #N was not written again: see its card"
    instead of "✓ in the sheet".
  - The `gone` branch (`index.html:2497`) keeps `accepted` = what was sent, so a later sheet check has a baseline. This
    also gives such a box the "Row M holds exactly this box" hint.
- **`placedNote` / `placedBack` (`index.html:2428-2443`).** The note keeps the gate's decision (`check`: the row's cells;
  `acc`: what was sent). The start-up restores `check`, not `ok`.
- **`bindRow` (`index.html:2869-2899`).**
  - A first bind (`fresh`, not another phone's card) is gated with `sentBases`.
  - On a fail the box is `check` with `accepted` = what it sent, `takeRowFix` is skipped, and no label is printed and no
    photos are queued.
  - The `!base.length` pass is gone.
  - A row that holds exactly what this phone's own lost Update asked for is taken as that Update (`updateTook`).
- **`claimGate` (`index.html:2331-2350`)** is one helper for the four claim callers:
  - `attachTo` (`index.html:4296`)
  - `markSent` (`index.html:3622`)
  - `claimTyped` (`index.html:4270`)
  - `onIdMode` byTracking (`index.html:4341`)

  A claim answered `again` is taken only when that row passes the gate against what the operator was shown (the row
  confirmed, the repeat's cells, the typed card's cells, `wrote`). Otherwise the box is `check` on that row, the notice
  says "Box #N's code is still on row R, which holds something else now … Nothing was attached — see its card", and
  nothing is written. [Not this box] then takes the code off that row, and the box can be attached or sent as a new row.
- **[Attach to row N] (`index.html:3731`).** It reads the day fresh and attaches the one row that holds exactly the box
  now (`accepted`, or `sentCells`). With none or two, the list stays open and the operator picks.
- **Update with a lost answer (`updateTook` `index.html:3131`, `updateRows` `index.html:3164-3197`).**
  - Before `updateId` is sent, the box notes `updTry` = {cells asked for, the card's cells, the base, expectCells}. A
    refusal from the backend drops the note, because nothing was written.
  - When `updateRows` (a second tap) or `bindRow` (the sheet check) finds the row holding exactly `updTry.cells`, the
    Update is done: the same patch as a normal answer (`updateTook`, now shared with the success path).
- **"Send as a new row" question (`index.html:3714`).** It reads the tracking that was sent (`sentCells`, else `accepted`,
  else the card's).
- **`backToAccepted` in `goneState` (`index.html:2713-2726`).** A box leaving CHECK for GONE shows what it was accepted
  with again, as [Not this box] does (spec 3.9). A change the operator made on the card stays.
- **[Still this box] (`index.html:3723`).** It prints the label of a box found on a row that failed the gate (`labelDue`),
  once the operator says it is this box.

### Backend (`backend/Code.gs`)

**`againIds_` (`Code.gs:1161-1171`), old apps only (cv < 40).** A box whose code is on a filled row gets `again` only
while that row still holds it, by either test:
- it passes `gate_` against what the app sends now;
- or it is exactly what was written there (the cache's `fp`, or a pend mark's `w`).

Otherwise its code comes off that row (read back with `codesCheck_`, MOVED on a miss), and the box is written anew. That is
v10's behaviour for a lost answer whose row no longer matches, which is the owner decision for old apps. The round-8 app
(cv 40) keeps `again` with the cells and gates them itself.

## Decisions taken (safest default; easy to change)

1. **What counts as "the box" for a first bind.** Any of the cells it was accepted with or sent (`sentBases`). A row that
   matches none of them waits for the operator.
   - For a vendor-name or BOL box this means that any office edit to A-G between a lost answer and the retry asks one
     [Still this box] tap. This is the same rule as an answered box (owner question 5).
   - A real tracking number pauses only when the tracking changed. `r_R3_lost_edit` and `g4_adopt_edit` keep passing.
2. **No label and no photo save until the operator decides.** [Still this box] prints the label that was held back.
   [Not this box] followed by a new row prints it as any send does.
3. **A claim answered `again` on a row that fails the gate** becomes CHECK on that row, rather than a refusal with
   nothing marked. This is so [Not this box] can take the stale code off, and nothing is guessed. For a typed card
   (another phone's kind of card), [Not this box] only lets go locally (unchanged): its code stays on that row.
4. **`sendTry.sent`** is no longer display only (DONE-FIX-8 departure 3): it is also one of the gate's baselines.
5. **The bindRow gate needs a baseline for every bound box.** A bound own box with neither `accepted` nor `sentCells` (none
   is known to exist) now pauses instead of passing.
6. **The hint attaches by cells, not by number.** If the row moved, the confirm names the row it really is.
7. **Old apps, a retyped row (backend).** Written anew, and the stale code comes off the retyped row (v10 parity). When the
   office fixed a vendor-name box's own row by hand within those 6 hours, an old app's retry also writes it anew (v10 did
   too).
8. **Lost answers to claim keep** were checked by reading the code, and no test was written. A lost keep leaves the box
   DUP, and the next sheet check binds it through the gate (now one row carries the code). No bug was found there.

## Tests

**Added. The batch's red tests,** copied with only `NAME` and the require path changed (`redlib_send.js` →
`lib_loop_send.js`):

| Test | Before | After |
|---|---|---|
| `v40_loop_again_no_gate` | FAIL 3 cases | PASS |
| `v40_loop_bind_check_binds_gone` | FAIL | PASS |
| `v40_loop_bind_again_attach` | FAIL | PASS |
| `v40_loop_bind_hint_shift` | FAIL | PASS |
| `v40_loop_update_lost` | FAIL 2 cases | PASS |
| `v40_loop_resend_no_number` | FAIL | PASS |
| `v40_loop_lost_answer_typed_over` (dupe) | FAIL | PASS |
| `v40_loop_bind_again_resend` (dupe) | FAIL | PASS |
| `v40_loop_bind_check_binds_resend` (dupe) | FAIL | PASS |

**Added. New tests for the extra gaps**, each red on HEAD (3b29244) and green here:

| Test | Covers |
|---|---|
| `v40_loop_claim_again_gate` | A claim's answer is lost, then the row is retyped. Three cases: (A) mark as sent tapped again; (B) a typed card's Update; (C) a WAIT-period box's byTracking claim at the next start. On HEAD all three wrote into the other delivery's row. |
| `v40_loop_placed_back_check` | A lost answer, then the row is retyped, then Send again while the phone's storage fails, then a restart. On HEAD `placedBack` restored `ok` and linked the photos into the other delivery's row. |
| `v40_loop_check_gone_cells` | A check box goes GONE because (1) its release answer was lost, or (2) the retyped row was deleted. On HEAD "Send as a new row" wrote the other delivery's cells. |
| `v40_loop_old_again_typed_over` | v39 and the round-7 build: a lost answer, a row retyped by the same vendor, then Send again. On HEAD v39 linked the photos into the other delivery's row and showed "✓ row 100". The round-7 case passed on HEAD too and stays as a guard. |

**Run and green, not changed:**
- `v40_ids_check_release`, `v40_ids_exits`, `v40_ids_quiet`
- `v40_ids_matrix_a/b/c`
- `r_R3_lost_edit`, `g4_adopt_edit`
- `v40_rows_lost_lows`, `v40_rows_update_undo`, `v40_rows_update_race`

Batch 8's `red_tests_update_gate` and `red_tests_append_gone` were run as temporary copies and pass. They were not
committed.

**Changed: `tests/v40_rows_lows.js` (part 3), how the two quick taps are made, not what is checked.**
- The test tapped two repeat buttons with two Playwright mouse clicks at once. They share one mouse, so their down/up
  events can interleave, and then the first tap never reaches the page: there is only one click event and only one
  claim.
- The test failed this way 2 runs of 3 on HEAD 3b29244 (with the app and backend of HEAD) and in this batch's first full
  run.
- It now taps both buttons in the page in the same tick, which is still both taps before either is answered (recheck 5
  low 1).
- Its assertions are unchanged, and it passes 3 of 3 here and 2 of 2 on HEAD.

## Suite

`JOBS=6 node tests/run-all.js`: **237 PASS, 0 FAIL** (324 s). That is batch 1's 224, plus the 9 batch tests and the 4 new
ones. The output is saved in `run-L1-B2.txt`.

- `review/v40/testkit/t00_smoke.js`: PASS.
- The app script parses.
- No `tests/site-*` folders are left.
- No temporary test copies are left.

The first full run (before the `v40_rows_lows` tap fix and the old-app backend change) gave 234 PASS and 2 FAIL:
- `v40_rows_lows`: the race above.
- `v40_rows_v10_weak_photos`: a 30 s page-load timeout on the busy PC. It passed when run alone.
