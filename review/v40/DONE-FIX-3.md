# DONE FIX-3

## Part A and Part B

- **Photo ownership and relinking:** `attachToBox`, `linkPhotos`, `runLinks`, `adoptRows`, and `savePhotos_` now keep imported boxes out of photo relinking, upload only locally owned/new photos for a sent box, retain legacy link counts, append new Drive links without blanking existing AV–BJ formulas, and queue a second pass when photos arrive during an upload. `+ Camera` changes the sent box's persisted `photosLinked` state. Reconnection queues interrupted sent-photo uploads again.
- **Note edits:** `saveFieldRaw`, the note field change handler, `notephrase`, `queueRead`, `readBox`, and `planSend` now reread after note edits, limit sent-box note rereads to contents/flags, and hold an explicit Send request until an unsent box's stale note has been read. `sendable()` still excludes focused or debounced edits.
- **Send state:** `adoptRows` clears `sendError`; `sendFailed` releases clean boxes behind a held failure and pauses auto-send after three consecutive failures without changing the saved auto-send preference.
- **Startup repair:** boot draws the screen before loading individual photo blobs; orphan repair continues in a background task.
- **MARC paging:** `dayRows_` no longer stops on a separator for the requested day. MARC scans the bounded 3,000-row window; the fake in `tests/h.js` includes same-day late separators without truncating that day's results.
- **Rows and layout:** the card's Update action again calls `updateRows(id)`. At 320px, Copy hides so PHONE CAMERA stays beside Send. Repeat wording now says “logged on another day” or “day could not be confirmed.”
- **Purge tests:** restored `tests/g2_purge.js`; it taps twice, models exact local Drive IDs, keeps legacy and wrong-row photos, checks new-photo relinking, uses Skip, and does not expect a foreign box to upload. `r_R25_legacy_purge.js`, `r_R9_purged_read.js`, and `r_R30_no_photos_note.js` now use the confirmation tap and current purge marker. Of the purge tests, only `g2_over15.js` remains retired, because it expects 15 of 17 photos to upload, against the owner's “upload every photo” decision.
- **Runner:** removed the empty known-bug classification from `tests/run-all.js`. Active failures now remain FAIL, and the runner still runs active tests sequentially under its 25:50 deadline. Updated `tests/README.md` and marked `DONE-TESTS.md`'s prior 7 PASS / 74 KNOWN-BUG result as historical.

## Test results

Passed without Chromium:

- `node -e` app-script parse check.
- `node --check` on every active `tests/*.js` file.
- `g6_backend_dayrows.js`, `g6_backend_photos.js`, `v40_backend_guards.js`, `v40_backend_deploy.js`, and new `v40_backend_photo_merge.js`.
- Conflict-marker scan of `index.html` and `backend/Code.gs` returned no markers.

The browser suite was not run because FIX-3 says Chromium cannot be run in this pass. The `test-run-2.txt` results are the prior baseline, before the fixes above. Part B's three named failures (`v40_rows_app.js`, `v40_rows_update_undo.js`, `v40_ui_bar_layout.js`) have corresponding code changes, but their browser outcomes remain unverified.

## Part C: every failing v38 test in test-run-2

“Fixed app, not rerun” means the failure is directly addressed by the described code changes above; it is not a claim that the browser test passed. “Unresolved” means its `test-run-2.txt` failure still needs a focused fix and browser verification. The table lists all 71 failing v38 tests and adds the restored `g2_purge.js`; the three Part B failures are called out above. No test below was retired unless the owner decision is stated above.

| Test | Disposition |
| --- | --- |
| `g1_atomic_attach.js` | Fixed app, not rerun: boot repair moved after ready. |
| `g1_bridge.js` | Unresolved: native-shot retry/finish timing; not covered by FIX-3 findings. |
| `g1_cam_reading_card.js` | Unresolved: camera-open/read/auto-send lifecycle. |
| `g1_finish_gallery.js` | Unresolved: gallery photo save/finish coordination. |
| `g1_finish_phone.js` | Unresolved: phone-camera save/finish coordination. |
| `g1_imported_read.js` | Unresolved: imported photo loading and read scheduling. |
| `g1_quickcam_loss.js` | Unresolved: quick-camera save failure recovery. |
| `g1_quickcam_stall.js` | Unresolved: quick-camera stall recovery. |
| `g1_shared_photos.js` | Unresolved: shared photo storage behavior. |
| `g1_sort_flip.js` | Unresolved: sort ordering race. |
| `g2_cam_on_sent.js` | Fixed app, not rerun: sent-box link state and legacy link protection. |
| `g2_imported.js` | Fixed app, not rerun: imported boxes cannot trigger relinking. |
| `g2_lightbox.js` | Unresolved: lightbox photo movement/removal. |
| `g2_purge.js` | Fixed test, not rerun: restored from retired, double-tap confirmation, exact per-photo IDs, foreign-box and Skip expectations. |
| `g2_retry_notice.js` | Fixed app, not rerun: reconnect queues interrupted photo uploads. |
| `g2_retry.js` | Fixed app, not rerun: reconnect queues interrupted photo uploads. |
| `g2_tracking_edit.js` | Unresolved: row tracking recheck during update. |
| `g2_upload_race.js` | Fixed app, not rerun: a photo arriving during upload queues a follow-up pass. |
| `g3_earlier_day.js` | Unresolved: earlier-day box send workflow. |
| `g3_follow_day.js` | Unresolved: day rollover while app stays open. |
| `g3_midnight_one_box.js` | Unresolved: single box spanning midnight. |
| `g3_overnight_boot.js` | Unresolved: unfinished box recovery after restart. |
| `g3_overnight_open.js` | Unresolved: unfinished box recovery while app stays open. |
| `g3_send_retry.js` | Fixed test, not rerun: expects a held error and requires the worker's Send tap after reconnect, per owner decision. |
| `g4_adopt_edit.js` | Unresolved: recover a sent row after a lost reply while preserving edits. |
| `g4_mark_earlier_day.js` | Fixed app, not rerun: repeat bar uses neutral day wording. |
| `g4_placeholder.js` | Unresolved: placeholder tracking values and duplicate rows. |
| `g4_row_shift.js` | Unresolved: row identity after sheet row shifts. |
| `g4_same_bol.js` | Unresolved: distinct freight boxes sharing a BOL. |
| `g4_sheet_fix_kept.js` | Unresolved: sheet corrections after a reread. |
| `g4_stale_plan.js` | Unresolved: repeat plan after sheet changes. |
| `g4_update_blind.js` | Unresolved: update after failed sheet verification. |
| `g4_update_merge.js` | Unresolved: hand edits made during update. |
| `g4_vendor_lost.js` | Unresolved: vendor row adoption across sync. |
| `g4_window_from.js` | Unresolved: row lookup beyond the current scan window. |
| `g5_card_photos.js` | Unresolved: card photo counts after sheet correction. |
| `g5_hand_fix_note.js` | Fixed app, not rerun: sent note reread updates contents/flags only. |
| `g5_hand_fix_photo.js` | Unresolved: photo added after a hand contents fix. |
| `g5_note_send_failed.js` | Fixed app, not rerun: note changes trigger a fresh read before send. |
| `g5_note_sent.js` | Fixed app, not rerun: sent note reread updates contents/flags only. |
| `g5_send_after_read.js` | Fixed app, not rerun: stale-note sends wait for the read. |
| `g5_stale_note.js` | Fixed app, not rerun: stale-note sends wait for the read. |
| `g5_watch.js` | Unresolved: startup watch-list gating and recovery. |
| `g6_photos_all.js` | Unresolved: v11 upload-all browser flow. |
| `r_R10_merge.js` | Fixed app, not rerun: note rereads coalesce with subsequent read requests. |
| `r_R10_note_fields.js` | Fixed app, not rerun: sent note reread preserves other fields. |
| `r_R11_late_stream.js` | Unresolved: late camera stream and wake lock. |
| `r_R12_sorted_stray.js` | Fixed app, not rerun: imported/sent photos are not relinked from another phone. |
| `r_R14_both_fixed.js` | Unresolved: corrected row identity for own and imported boxes. |
| `r_R15_nocheck.js` | Unresolved: repeat handling when dayRows cannot be read. |
| `r_R17_import_slot.js` | Unresolved: imported photo download blocking the read queue. |
| `r_R18_typed_line.js` | Unresolved: hand-entered contents matching photo rereads. |
| `r_R19_held.js` | Unresolved: duplicate-held box state across restart. |
| `r_R2_stale_links.js` | Unresolved: simultaneous photo saves across devices; backend row guard is present, but this cross-device browser flow remains. |
| `r_R21_slow_still.js` | Unresolved: slow still capture fallback. |
| `r_R22_full_storage.js` | Unresolved: full-storage camera/gallery handling. |
| `r_R23_still_first.js` | Unresolved: still capture ordering. |
| `r_R24_one_write.js` | Unresolved: migration of boxes cleared by the previous purge. |
| `r_R25_legacy_purge.js` | Fixed test, not rerun: double-tap confirmation and exact per-photo Drive IDs. |
| `r_R26_app_resave.js` | Unresolved: app resave after row move. |
| `r_R26_row_recheck.js` | Unresolved: backend row changes during multi-photo upload. |
| `r_R27_kept_watch.js` | Unresolved: cached watch list behavior. |
| `r_R28_bar.js` | Unresolved: bottom-bar earlier-day workflow. |
| `r_R29_notice.js` | Unresolved: notice for old/unlinked boxes. |
| `r_R3_lost_edit.js` | Unresolved: recovery after a lost send reply and row shift. |
| `r_R30_no_photos_note.js` | Fixed test, not rerun: confirmation and current purge marker; app now gives the manual-content notice. |
| `r_R31_sent_flags.js` | Unresolved: sent-card note/photo flags. |
| `r_R4_left_open.js` | Unresolved: unfinished overnight box. |
| `r_R5_backoff.js` | Unresolved: backoff scheduling for refused photo saves. |
| `r_R6_imported_note.js` | Fixed app and test, not rerun: note reread is contents-only and the test now checks that corrected row fields stay intact. |
| `r_R7_no_dupes.js` | Unresolved: cross-device duplicate Drive links. |
| `r_R9_purged_read.js` | Fixed test, not rerun: confirmation and current purge marker; newly added photos on a purged sent box are not reread. |

The unresolved tests are not retired: the owner decisions do not rule out their behaviors. They remain the unfinished portion of this pass because the required browser runs are unavailable here and each failure spans a separate behavior outside the directly verified round-3 findings. Claude should run the active suite and continue from the unresolved rows before treating v40 as clean.

## Merger notes

- No Git writes were made. `index.html`, `backend/Code.gs`, `tests/h.js`, `tests/run-all.js`, purge tests, and test documentation changed. These overlap earlier job files; retain the scoped changes when committing.
- `g2_over15.js` is the only active-suite exclusion and its retirement cites the owner's every-photo decision. `g2_purge.js` is active again.
