# v40 merge completion

Claude had already merged the five job branches. I resolved the remaining app and backend conflicts and completed the post-merge fixes. No git write command, commit, deploy, or network call was made.

## Merge and shared files

- Resolved the speed/UI overlaps in `index.html`: retained lazy photo loading and cached image decoding, batched sorting with a timed flush, normal-speed read-ahead while shooting, the UI card hierarchy, and the ROWS Undo update action in More. Kept the 52px primary action and the per-box photo controls.
- Resolved `backend/Code.gs` by keeping the photo-row recheck under the script lock and returning exact Drive file IDs for the new client.
- Kept the TESTS `tests/h.js` v10 fake backend and combined the helpers with duplicate-photo lookup support. Removed `tests/_merge/` as instructed. Updated the row-race test's folder stub for the Drive lookup API.
- Set `sw.js` cache to `intake-v40` and backend `VERSION` to 11.

## Confirmed findings

- **ROWS — cross-tab repeat adoption:** Plan entries retain `tab` and `dupeInfo`; the UI hides adoption for another person's tab and `adoptRows` guards it. Same-tab lost-send adoption remains available.
- **ROWS — automatic send failures:** Automatic failures hold the box, persist its error on the card, and count failures from `executeSend`. Three consecutive failures pause auto-send in memory without saving it off; reopening the app restores the saved setting.
- **ROWS — blank undo cells:** Undo writes the old blank value when the sheet still contains this device's last sent value; hand-edit conflicts still use the existing prompt.
- **ROWS — watch list and photo row race:** Manual sheet writes remain available when watch loading fails. The photo row is rechecked under the script lock before sheet links are written.
- **TESTS — MARC day rows:** `dayRows_` carries each separator date to MARC rows with no explicit date. Added a MARC regression assertion.
- **TESTS — pair-start cap:** Kept the per-name throttle and added a shared cap across caller names in the same 10-minute window.
- **TESTS — runner classification:** `run-all.js` only emits KNOWN-BUG when the test output explicitly names the mapped finding; other failures stay failures.
- **TESTS / BACKEND-M2 — print peek:** Anonymous print checks return the queue count but do not refresh `printSeen`; authenticated checks do. Updated backend guards and the shared browser fake.
- **PHOTOS — label date:** `labelRead` receives the owning box day and no longer references an undefined `b`.
- **PHOTOS — attach identity:** `attachToBox` updates photo objects in place so later sorting and persistence keep the assigned box.
- **PHOTOS — exact Drive confirmation:** Upload names include the photo ID. The backend reuses a Drive file only for a request carrying that stable ID; legacy v39 requests create a fresh file rather than reusing a positional match. Purge trusts only each photo's exact `driveId` or an imported Drive photo, with no saved-count or position fallback.
- **PHOTOS — live v10 compatibility:** The client accepts the old `links` response without claiming exact IDs or clearing local blobs. It requires exact saved IDs before marking photos purgeable on v11.
- **SPEED — batch flush/read-ahead:** Sort batches flush after a short shooting pause and when a read starts; a read waits at most eight seconds for the sort promise before handling undecided photos itself. Label and item pre-reads run at normal speed while shooting; waiting reads carry the fast flag.
- **SPEED — unloaded lightbox photos:** Move and label actions wait for the photo blob and stop with an on-screen message if it did not load.
- **SPEED — edits and reads:** Debounced values are normalized before persistence. A debounced note edit queues a reread; item pre-reads are serialized per device.
- **UI — card controls:** Preserved the primary action, camera/print pair, More row with Undo update and Print 1/N, and Delete row. Retained the phone camera beside Send in the fixed bar.

## Verification

Passed direct Node checks: `v40_backend_guards.js`, `v40_backend_live_v10.js`, `v40_backend_deploy.js`, `v40_rows_backend.js`, `v40_rows_backend_update_guard.js`, `v40_rows_backend_photo_row_guard.js`, `g6_backend_dayrows.js`, `v40_photos_drive_retry.js`, `v40_speed_batch.js`, `v40_speed_core.js`, `v40_ui_controls.js`, and `v40_ui_card_interactions.js`. Both app and backend scripts parse, and `git diff --check` passes.

The required `t00_smoke.js` and browser tests could not launch Chromium (`spawn EPERM`). `tests/run-all.js` also could not spawn its child test processes (`EPERM`), so its reported failures are environment launch failures rather than test assertions. No live Apps Script, Drive, or printer service was called.

## Not completed

- Browser-only regression behavior and the real Apps Script/Drive/printer integration could not be exercised in this sandbox because browser process launch is denied and network access is prohibited. No code finding was intentionally left unfixed; Claude should run the browser suite in an environment that permits Chromium before committing.
- Git commit intentionally remains for Claude, as requested by the merge note.
