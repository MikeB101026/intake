# DONE FIX-8: a box's row is the row that carries its code

Fix round 8 for app v40 and backend v11, on branch `v40` from 3126e3b, one commit. Rounds 4 to 7 patched `syncDay`,
`rowJudge`, `holdsRow` and `fit()` with likeness rules. Every recheck found a new HIGH where a box took another box's or
another person's row. This round removes all of that. It implements the box-code spec (backend v11 writes each box's
code into the sheet; the app writes only by that code). Nothing was pushed or deployed.

## Design chosen

| Rule | What it means |
|---|---|
| **The stamp** | Every row the backend writes gets its box's code, `<box id>.<device tag>`, in a hidden column (`ID_COL`, default 63 = BK, right after the photo links). The device tag is the first 4 hex characters of SHA-256 of the device id (`main` for the main access code). The code is an ordinary cell, so it moves with its row when a whole row is inserted, deleted, dragged, cut and pasted, sorted or undone. Copying a row copies the code. Moving only part of a row (A:G) leaves the code behind. |
| **P1: only the backend sets or clears codes** | It writes one when it appends a row and when a claim succeeds. It clears one on keep and release, on a separator row, and on "Send as a new row" when the box's old row was emptied. |
| **P2: writes name a code, never a row number** | This covers photos (`photosId`), Update and Undo (`updateId`), mark as sent and Attach (`claim`). The backend finds the row by its code inside the script lock, right before it writes. No row gives `NO_ROW`, two rows give `TWO_ROWS`, an emptied row gives `CLEARED`, and every one of these is a coded refusal. After the write it reads the code back. If it changed, the answer is `MOVED` and a line goes into the `ROWLOG` property. |
| **P3: content never chooses a row** | Cells are used in two ways only. (a) The gate: a box with a real tracking number pauses only if its tracking changed; any other box pauses if any of A–G changed (`CHECK`, until the operator taps [Still this box]). (b) A claim: it stamps an unstamped row whose A–G are exactly what the operator was shown, and only when no other row of that day matches. |
| **P4: the 30-second sheet check is display only** | It binds cards to rows by code, imports other phones' rows (with their codes) and typed rows (typed cards), and asks `locate` where a missing code went. Nothing writes because of it. |
| **P5: WAIT mode** | Below "backend v11 with box codes" (the live v10, a rollback, or v11 without `setup()`), the app only appends. Photos and Update wait on the phone, and the card and the bar say so. While something waits, the app pings every 5 minutes. When it sees `ids:1`, it claims the WAIT-period boxes that have a real tracking (`byTracking`) and the photo queue starts again. |

## What changed

### Backend (`backend/Code.gs`, VERSION still 11, +368 lines)

| Change | Details |
|---|---|
| Setup and flags | `setup()` → `setupIds_()`: it checks that BK is empty on every log (and adds columns if a tab is too narrow), writes the header, hides the column and protects it with a warning only, then sets `ID_READY`. Every request reads `ID_READY`, `ID_COL` and `PHOTO_COL` once (one `getProperties`). |
| New answer fields | `ping` and `doGet` add `ids`. `dayRows` adds `v`, `ids` and each row's `bid`. A dupe's info adds `cells` and `bid`. |
| New ops | `locate`, `photosId`, `updateId` and `claim` (attach, byTracking, keep, release). Without codes they answer `NO_IDS`. `refuse_` makes coded refusals, and `doPost` returns `{error, code, ...}`. |
| `appendRows_` | Before the repeat check it looks for each box's own code: `again` (with the row's cells), `gone`, `twoRows`, and `elsewhere` (on a retry, in the other logs). A box written by v10 (its cache entry has no `stamped`) gets `again` plus its code when its fingerprint still matches, otherwise `gone`. It writes the codes with the rows, the separator clears a stale code, the read-back checks the codes, and the cache entry gets `stamped`. Without codes the code is byte for byte today's. |
| Old ops for v39 phones | `savePhotos_` now refuses a row whose code belongs to another device, with v39's own text (owner question 4). `updateRow_` and `holdsCells_` are unchanged and unused by v40. |
| `DEPLOY.md` | New step: run `setup()` once, then check that every `/exec` shows `"ids":1`. |

### App (`index.html`, +742 / −545 lines)

| Area | Change |
|---|---|
| Deleted | `weakTrk`, `hasRow`, `rowJudge`, `holdsRow`, `triedCells`, `findable`, `isOwnLostRow`, `adoptOk`, `adoptRows`, `sheetEnd` / `nextRowSeen`, `backendV('save')`, every `rowLost` / `rowUnseen` / `wrongRow` / `linkTry` rule, the v10 pre-check, the old lost-row loops in `planSend`, and the old `syncDay` body. |
| Modes | `idMode()`, `idsSeen()` (from ping and dayRows), and WAIT when a new op answers `NO_IDS` or "Unknown request.". |
| `planSend` / `finishSend` | `sendTry = {at, tab, bv, ids, trk, sent}`, with `retry` / `fresh` on the rows. `noteAnswer` handles placed / again / gone / twoRows / elsewhere. Holds: a weak try made below v11, or a try made below v11 from a tab that has changed since, gets today's question plus [Already in the sheet: attach…]. |
| `syncDay` | Now `syncIds` (bind by code, or by the id part for a box with no code yet; import unknown codes; typed cards by `typedKey`; locate) plus `syncWait`. |
| Writes | `linkPhotos` uses `photosId` (with keep for "Send as a new row"). `updateRows` uses locate + `updateId`. Mark as sent uses `markSent` (bind to another phone's code, or a claim). Typed cards are claimed on their first change (owner question 3). The Attach list, [Still this box], [Not this box] (release), [Keep row N], `goneBids`, and the state panels, chips and bar "need checking" mode with the spec's texts are new. |
| Purge | `purgeSafe`: a photo needs `savedIds` ∩ `rowLinkIds` on a coded 'ok' box. |
| Migration on load | Old marks are removed. A sent own box without a code becomes 'legacy', and an imported card without a code becomes 'typed'. |
| New box ids | `uid()` is now the time plus 10 random base-36 characters. |

## Departures from the spec (and why)

1. **A claim finds its row by cells, not by row number** (spec 2.9 uses no row number). In recheck-5 #2 and recheck-6 low 2, a pure row shift therefore attaches the right row (the one holding exactly what was shown) instead of answering `NOT_EXACT`. `NOT_EXACT` comes when the shown row was typed over. Tests: `v40_rows_adopt_shift`, `v40_rows_adopt_pallets`.
2. **A moved-tab retry is held only for a try made below v11.** A try made on v11 with codes goes out as a `retry`, so the backend can answer `elsewhere` (recheck-4 #19 asks for this).
3. **`sendTry.sent`** keeps the first try's cells, as display only. When a lost send is found again (again, or by its code), fields the office fixed are taken over and fields the operator changed since stay "Changed" (`takeRowFix`). This keeps both F20 (`g4_adopt_edit`) and R3 (`r_R3_lost_edit`).
4. **`sendTry` is cleared after a repeat refusal.** The backend writes nothing before it answers dupes, so a later fixed tracking is a first try and is not held. Found by `r_R19_held`.
5. **Mark as sent in WAIT mode** with no code on the row notes the box as 'legacy' at that row (no write) instead of failing. It writes nothing until its row is confirmed.
6. **twoRows entries** carry `{row, stamp, cells}`, so the card can offer Keep with the cells shown.
7. **A refusal applies only while the box still has the code it was sent with.** A late `NO_ROW` therefore never marks a box that "Send as a new row" has re-sent. A save answered after a resend leaves `fullSave` pending.
8. **The MOVED read-back** is done inside the lock, after the flush. The spec has it after the flush; inside the lock is no weaker.
9. **The purge rule has a consequence for big boxes.** In a box of more than 15 photos, photos 16+ are in Drive but not in its row's links, so they stay on the phone.
10. **[Not this box] on another phone's card** also adds its code to `goneBids`, so that row doesn't come back as a second card.

## Owner questions

1. Is column BK (column 63, right after the photo links) empty on MAIN LOG (MBS) and on MARC's LOG? Is it OK to add a hidden "APP BOX ID - do not edit" column there with warning-only protection?
   Default: setup() checks that BK is empty and refuses to turn box codes on otherwise. It hides the column and adds the warning-only protection.

2. While the backend is below "v11 with box codes" (after a rollback, or if the app ships before the backend), may v40 save photos and Updates?
   Default: no. Only Send works; photos and Updates wait on the phone.
   Alternative: allow saves for boxes this phone sent that have a unique real tracking number. v10's own risk during the upload then comes back.

3. Rows typed by hand (no box code): may + Camera or Update on such a card attach it automatically?
   Default: yes, but only when the row still holds exactly the cells the card shows and no other row of that day does.
   Alternative: Print label only, plus an explicit "Attach" tap.

4. Old phones still on v39, once backend v11 is live: should their photo saves be refused on a row another phone's box owns?
   Default: refuse photo saves, because v39 replaces every photo link in that row. Leave Update unchanged.
   Stricter option: refuse Updates too. Looser option: refuse nothing.

5. Boxes whose tracking is a vendor name or a freight BOL: should waiting photos and Updates pause for one "Still this box" tap whenever any of A-G was changed in the sheet?
   Default: yes. A real tracking number pauses only when its tracking changes, so a weight or a name fixed by hand never pauses it.
   Alternative: for those boxes too, pause only when the customer or the tracking changes.

The spec's owner question 7 (a box sent in WAIT mode with a real tracking finds its row by that tracking once codes are on, exactly as it wrote it) is implemented as its default.

Still open, for the owner on a copy of the sheet (spec G):
- how BK behaves on an insert, a delete, a drag, cutting and pasting a whole row, copying a row, Undo, and while hidden;
- the timings: `readIds_` on the 9,000-row MAIN LOG; the photosId lock hold, append and dayRows against today.

The fakes can't measure either.

## Tests

`review/v40/test-run-9.txt` has the final full run. `t00_smoke` (`tests/` and `review/v40/testkit/`) passes, the app script parses, and no `tests/site-*` folders are left.

### Harness and infrastructure

| File | What changed |
|---|---|
| `tests/lib_g6.js` | The fake sheet gains `getLastRow`, `getMaxColumns`, `insertColumnsAfter`, `hideColumns` / `protect`, `getValue`, a `beforeWrite` hook (between the lock read and the write) and an `afterFlush` hook. Hand-edit helpers: `copyRow`, `moveRow`, `cutRow`, `cutCells`, `clearCells`, `sortRows` (whole row, or A:H only). Other additions: `idsBackend`, `device`, `stampOf`, `v10src`, `v39html`, and `bridge()` (the real Code.gs behind the older libraries' simple sheets). |
| Harness invariant | It runs on every test that uses Code.gs. After each append / photosId / updateId / claim (and v39's photos / update), only the answered row, the placed rows and separator rows may change (or a code may be taken off a row). The answered row must carry the request's or the placed code. A violation prints a `FAIL invariant` line. It already caught a real bug while this round was being built: an answer whose `placed` list was overwritten. |
| Fake v11 branches removed | lib_g4 and lib_g2 lose their fake v11 photo / update branches (recheck-4 #12). Their v11 is now the real Code.gs through the bridge, and lib_g1 gains the same as `ctl.v = 11`. |
| `lib_g2.sentBox` | Seeds a coded box by default (`coded: false` for an old-app box); `sheetRowFor` carries the code. |
| `lib_p4` | Turns codes on for v11 and gains `coded()`. |
| New libraries | `tests/lib_ids.js` (app tests on the real Code.gs: send through the app, read state, count writes, snapshot rows, tap, the other phone, switching the app to v39) and `tests/lib_matrix.js`. |

### New tests (all PASS)

| Test | Covers |
|---|---|
| `v40_ids_backend_append` | stamps; a separator clears a stale code; read-back mismatch; again after insert / delete / hand edits / expired cache / a re-linked device; gone on a deleted or emptied row; fresh; a v10-era again plus its code, and inexact → gone; elsewhere only on retry; twoRows |
| `v40_ids_backend_photos` | photosId follows insert / delete / drag / cut / a date change; NO_ROW, CLEARED, OTHER_TAB, TWO_ROWS (before any upload), BAD_STAMP; strong and weak gate; a retry makes no new file and no second link; keep (missing), drop, typed values; MOVED with ROWLOG; updateId success, CHANGED, CHECK, repeat, MOVED, NO_ROW |
| `v40_ids_backend_claim` | attach exact / NOT_EXACT / TWINS (also when one twin is stamped) / TAKEN / again / another day; byTracking strong, NOT_STRONG, TWINS, inexact, NOT_FOUND; keep; release; MARC separator days; OTHER_TAB; locate (deleted, emptied, moved day, two rows, 20 cap); dayRows `bid` / `v` / `ids`; dupeInfo `cells` / `bid` |
| `v40_ids_backend_versions` | v39 shapes on rows it stamped itself and on unstamped rows; a refusal and no write on another device's row; main-code phones share one tag; NO_IDS without setup; 258f790 answers "Unknown request." and writes nothing; setup() refuses a filled BK, adds columns, turns codes on |
| `v40_ids_backend_both` | the g6_backend_*, v40_backend_* and v40_rows_backend_* suites again, with ID_READY=1 |
| `v40_ids_check_release` | recheck-4 #2 |
| `v40_ids_exits` | recheck-6 #1: Attach with the hint, Send as a new row, Keep, Delete (goneBids), a typed card's first change |
| `v40_ids_quiet` | lows 27, 35, 40, 58 |
| `v40_ids_versions_a` / `_b` | spec D: v39 → v40 on the same storage; deployed without setup → setup without a reload; WAIT-period strong / weak boxes; v11 → v10 → v11 with an emptied last row → CHECK and no write; app rollback to v39 |
| `v40_ids_matrix_a` / `_b` / `_c` | spec E: 6 box kinds × 13 hand edits, each reaching its expected state, with the invariant on every request |

### Earlier tests changed (and why)

Each "rewritten" test keeps its scenario but now expects the box-code rule: bind by code, the gate, coded refusals, WAIT below codes. Each covers recheck repros, as noted.

**Rewritten in place, rows tests:**

| Test | Repro covered |
|---|---|
| `v40_rows_edit_shift` | recheck-4 #0a, also on v10 |
| `v40_rows_weak_shift` | #0b, the numbered insert, the day's first box under an earlier-day row, pallets / vendor following, a pallet's own row deleted |
| `v40_rows_lost_own_number` | recheck-6 #0, recheck-7 #0 and #1, also on v10 |
| `v40_rows_fit_new_row` | recheck-5 #0, also on v10 |
| `v40_rows_own_links_lost_answer` | recheck-6 #2, recheck-7 #2 and #3. Its old subject, the linkTry exemption, is gone; the test was kept for its scenarios. |
| `v40_rows_lost_lows` | lows 3 and 30, recheck-6 lows 0 and 1, recheck-7 low 0 |
| `v40_rows_v10_weak_photos` | recheck-4 #11 and recheck-5 #3, v11 and v10, today and yesterday |
| `v40_rows_v10_pallets` | recheck-5 #3 variants |
| `v40_rows_adopt_shift` | recheck-5 #2, recheck-7 low 3 |
| `v40_rows_adopt_pallets` | recheck-6 low 2 |
| `v40_rows_stale_dayrows` | recheck-5 #1 |
| `v40_rows_legacy_try` | #38, recheck-5 low 0 |
| `v40_rows_placed_save` | #25 |
| `v40_rows_other_day` | #23 |
| `v40_rows_tabs` | #19 and #20 |
| `v40_rows_cross_tab` | repeats across logs |
| `v40_rows_gone_rollback` | #40, now on v11 with goneBids |
| `v40_rows_changed_elsewhere` | recheck-7 low 2 |
| `v40_rows_photo_cells_app` | #1 |
| `v40_rows_update_race` | Update raced by a hand edit |
| `v40_rows_update_undo` | Update and Undo |
| `v40_rows_app` | Update writes only its own box; conflict prompt |
| `v40_rows_lows` | goneBids, Send as a new row asks first, recheck-5 low 1 |

**Rewritten in place, g4, g6, R and photo tests:**

| Test | Repro covered |
|---|---|
| `g4_row_shift` | F10 |
| `g4_adopt_edit` | F20 |
| `g4_mark_earlier_day` | F9 |
| `g4_update_blind` | F16. Part B is now "a far row is found by its code". |
| `g4_update_merge` | F21 |
| `g4_sheet_fix_kept` | F15 |
| `g4_window_from` | F17 / #18, also on v10 |
| `r_R1_rehome` | pallets; a changed BOL pauses (CHECK) |
| `r_R3_lost_edit` | lost send found by code, fix taken over |
| `r_R14_both_fixed` | own box: CHECK on a changed tracking, then Still |
| `r_R15_nocheck` | the backend's again needs no read |
| `v40_photos_resend_v11` | #3 with keep |
| `v40_photos_resend_purge` | recheck-5 #4 |
| `v40_photos_adopt_links` | #13 and recheck-7 low 1 |
| `v40_photos_rollback_open` | #9 |
| `v40_photos_upload_all` | real Code.gs; v10 → WAIT |
| `g2_purge` | new purge rule |
| `g2_upload_race` | resend races |
| `r_R2_stale_links_v10` | on v10 nothing writes links |

**Moved to backend v11 with codes, expectations unchanged:** `g4_same_bol`, `g4_vendor_lost`, `g4_placeholder`, `g4_stale_plan`, `g6_old_day`, `r_R10_merge`, `v40_rows_offline_send`, `v40_rows_edit_retry`.

**Moved to backend v11 with small expectation updates.** These test photo or Update flows, which v40 runs only on v11 with codes now. The updates: v11 uploads only new photos (it adds links beside the old ones), the op is `photosId`, ids must be valid code parts, and boxes seeded without a code are legacy.

`g1_atomic_attach`, `g1_cam_reading_card`, `g1_finish_phone`, `g2_cam_on_sent`, `g2_lightbox`, `g2_retry`, `g2_retry_notice`, `g2_tracking_edit`, `g5_note_sent`, `g6_photos_all`, `r_R2_stale_links`, `r_R5_backoff`, `r_R6_imported_note`, `r_R9_purged_read`, `r_R10_note_fields`, `r_R19_held`, `r_R25_legacy_purge`, `r_R26_app_resave`, `r_R28_bar`, `r_R30_no_photos_note`, `r_R31_sent_flags`, `v40_camera_close_sent`, `v40_merge_unlinked_sent_read`, `v40_photos_delete_warn`, `v40_photos_drive_retry` (source strings), `v40_photos_edit_links`, `v40_photos_full_driveid`, `v40_photos_legacy_boot`, `v40_photos_legacy_late`, `v40_photos_link_race`, `v40_photos_purge_confirm`, `v40_photos_purge_drive`, `v40_platform_adopt_print`, `v40_ui_day_filters`.

In particular:
- **R5:** a refused save is now gone at once, with no retries.
- **R28:** the old box's day shows "needs checking".
- **The two legacy tests:** a v39 box saves only after its row is confirmed.
- **g6_photos_all and purge_drive:** the purge needs `rowLinkIds`.

**Deleted: none.** Every test whose subject was a removed mechanism (linkTry, rowUnseen, nextRowSeen, wrongRow, the v10 pre-check) was rewritten to keep its scenario as a stamp test, so no scenario was lost.

## Risks that remain

These are the spec's section 7, unchanged:
1. A hand insert or delete in the ~50–100 ms between the code read and the write is caught afterwards (MOVED, ROWLOG), not prevented.
2. Exact twins combined with a partial-range move can't be told apart (claims refuse with TWINS).
3. A whole row copied by the office means a DUP tap.
4. The existing append race (`nextFree_`) is unchanged, but a row it overwrites now loses its code, so its box shows GONE.
5. v39 phones still write by row number on unstamped rows until they update.
