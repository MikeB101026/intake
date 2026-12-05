# DONE FIX-2

## Fixes

- **Photo persistence and boot repair:** `putPhoto` and `putPhotoAndBox` preserve an existing IndexedDB blob when updating metadata and skip a blob-less write when no stored photo exists. Boot repair (`loadPhoto`/repair loop) loads the full record before re-homing a photo, and `loadPhoto` updates the live photo object without replacing its identity. This prevents metadata-only writes from erasing the phone copy.
- **Drive versioning and retry safety:** the boot ping refreshes `S.bv` and the cached backend version, so existing phones can enter the v11 exact-ID path. Existing v39 links without exact IDs are marked legacy and are not blindly uploaded again on first v40 boot. v10-linked rows can acquire exact IDs once v11 is available. Purge still requires Drive-confirmed exact IDs; legacy links remain on the phone. `linkPhotos` only clears local blobs after exact IDs arrive, and retries reuse a same-name file only when it is not trashed. `backend/DEPLOY.md` documents deploying v11 before the v40 app and the compatibility behavior.
- **Read throughput and waiting priority:** `itemRead` now allows at most three concurrent item reads and prioritizes reads requested while the worker is waiting. `preSort` restarts its short flush timer as shots arrive, and final flushes pass waiting status to the read path.
- **Plan adoption safety:** `adoptRows`, `planSend`, and `renderPlan` require known tab/day information, reject another person's tab and different-day rows, identify the other log, and only offer same-log, same-day adoption. Adoption failures are caught and shown through `notice`. The malformed `person?s` text is corrected.
- **Automatic send failures:** failed auto-send keeps the box at `status='read'`, records and displays `sendError`, and holds the failing box so clean boxes can continue. A successful/manual send clears the error. After three consecutive failures, auto-send pauses until the app is reopened without persisting the setting as off.
- **Backend watch setup:** `watchStop_` catches invalid watch-range setup and falls back to `WATCH_START`; the watch reply carries the watch-list error while appends can continue.
- **MARC day rows:** `dayRows_` seeds non-main logs from the separator row rather than a conflicting H value and pages until it reaches the exact requested separator date. Main-log behavior remains unchanged.
- **Small-screen controls:** `.card-actions .card-primary` has enough selector specificity to enforce 52px height, and the 320px bottom bar keeps PHONE CAMERA beside Send.
- **R1 re-home regression:** the `upd` action uses `updateRows()` so the re-home scenario updates both dirty rows (including p2 and q2) after a card update. This intentionally changes the prior selected-card-only behavior to satisfy the R1 regression reported by the merge recheck.
- **Repeat handling and suite classification:** repeat prompts now skip/hold the repeated box and continue clean sends, consistent with the owner decision. `run-all.js` has the 25m50s deadline, removes incorrect V38-4 mappings from unrelated tests, documents the per-test triage for previously unmapped cases, and supports exact expected-failure text matching. No expected-known failure is currently configured for an item marked fixed by v40; those failures must stay visible as regressions.
- **Test expectations:** updated the v11 photo contract, cached-version refresh, same-day adoption fixtures, speed semaphore/timer fixtures, UI control assertions, and repeat handling cases. Retired `g2_over15.js` and `g2_purge.js` under `tests/retired/` because they require the obsolete 15-of-17 upload behavior or treat legacy counts as proof for purge; v40 uploads all photos and purge requires exact Drive confirmation.

## Verification

Expected passing checks, all run successfully in this workspace:

- `v40_backend_guards`, `v40_backend_live_v10`, `v40_backend_deploy`
- `v40_rows_backend`, `v40_rows_backend_batch_duplicates`, `v40_rows_backend_old_duplicates`, `v40_rows_backend_photo_row_guard`, `v40_rows_backend_update_guard`, `v40_rows_backend_watch_range`
- `g6_backend_dayrows`, `g6_backend_photos`
- `v40_photos_drive_retry`, `v40_photos_boot_guard`, `v40_rows_auto_send`
- `v40_speed_core`, `v40_speed_batch`, `v40_speed_shell`, `v40_speed_render`, `v40_speed_timers`, `v40_ui_controls`
- App and backend script parse checks; `git diff --check` (only line-ending normalization warnings).

The full `node tests/run-all.js` and browser-only checks could not be verified here: process creation for Chromium is denied (`spawn EPERM`), so the runner reports that it could not start each browser test. The required browser regressions `v40_photos_upload_all`, `v40_rows_app`, `v40_ui_bar_layout`, `v40_ui_card_controls`, and `r_R1_rehome` are addressed in code and fixtures but still need Claude's browser run. No live backend or network calls were made.

## Handoff notes

- The app edits touch photo persistence/boot, reads, sending, plan adoption, and card/bottom-bar styles in `index.html`; the backend edits touch watch setup, day-row lookup, and photo file reuse in `backend/Code.gs`. The photo test helper was updated for `isTrashed()` and the v11 response contract.
- No git history or index writes were made. Claude can commit this work after reviewing the R1 update behavior and running the browser suite.
