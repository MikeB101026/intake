# DONE PHOTOS

## Changes by id

- **RELIAB-1:** `bitmap()` uses `createImageBitmap()` when available and falls back to decoding a temporary object URL through `Image`; the URL is revoked after decode.
- **V38-1, RELIAB-8, PERF-3:** `putPhotoAndBox()` saves both records in one IndexedDB transaction. `attachToBox()` uses it for camera, phone-camera, gallery, and Drive-import photos. The gallery no longer writes the photo before attaching it. `withBoxWrite()` serializes attaches and `patchBox()` updates per box to avoid lost list updates. Startup repairs photos whose box list missed them and makes photos from deleted boxes unsorted.
- **RELIAB-11, RELIAB-M4, V38-3, V38-M2:** `linkPhotos()` uploads every photo and marks the box saved only after Drive confirms each one. The backend `savePhotos_()` stores all files, links the first 15 in the sheet, and rechecks the row under lock before writing links. Cards report any unsaved count; `driveSavedIds()` and `purgeCandidates()` allow deletion only for Drive-confirmed photos.
- **V38-2:** `currentBox()` finishes and queues yesterday’s open box when a new photo arrives after midnight. Reads use the box’s own date in `readOnce()` and `labelRead()`.
- **RELIAB-4:** camera, finish, and send controls display a loading state and remain disabled until boot has loaded and repaired saved data.
- **RELIAB-5, RELIAB-M2:** `frameGrab()` checks for a live stream and a non-black frame. Startup labels QUICK CAM as “preview quality” on iPhone.
- **RELIAB-3, V38-7:** `shoot()` and camera save handlers show a red failed-save notice. Startup checks the result of `navigator.storage.persist()` and `storageInfo()` warns in Settings if storage protection was refused.
- **BACKEND-5, V38-M4:** `linkPhotos()` uses stable box/photo labels; `savePhotos_()` reuses a matching Drive file by name on retries.
- **LAYOUT-6:** `openLb()` resets the removal confirmation and the viewer’s Remove photo control requires a second tap; its CSS placement separates it from other photo controls.
- **LAYOUT-M1:** the Settings purge action asks “Tap again to delete N photos” before deleting any eligible photos.
- **RELIAB-6:** a `visibilitychange` handler requests the screen wake lock again when the open camera returns to the foreground.
- **PERF-M1:** `dropPhoto()` revokes object URLs and clears photo, Base64, and crop map entries; delete, purge, pending-clear, and viewer-remove paths use it.

## Tests

- Added `tests/v40_photos_atomic_attach.js` for concurrent atomic attaches and `tests/v40_photos_drive_retry.js` for full upload, stable-name reuse, first-15 sheet links, and the locked row recheck.
- Existing WIP tests cover bitmap fallback, startup rehoming, uploading more than 15 photos, and purge confirmation/saved-only deletion.
- `node tests/v40_photos_drive_retry.js`: **PASS**.
- Inline app script parse: **PASS**. `git diff --check`: **PASS**.
- Browser tests (`t00_smoke.js` and the `v40_photos_*` Playwright tests): **not runnable here**. Chromium launch fails with `spawn EPERM` before test code executes. No live Apps Script/Drive calls were made, per the job rules.

## Not done / merger notes

- No photo behavior is intentionally left unimplemented. Real iPhone camera behavior and the Apps Script Drive integration still need runtime confirmation because the local browser cannot start and network calls are prohibited.
- Changes touch `index.html` camera and photo code, the shared `patchBox()`/`attachToBox()` write path, and `backend/Code.gs` `savePhotos_()`. Preserve these changes when merging other jobs. No version bump was made.
- The requested commit could not be created: Git's worktree index is under the shared parent repository at `.git/worktrees/v40-photos`, outside the writable roots, so `git add` is denied when creating `index.lock`. The changes remain in the working tree; nothing was pushed.
