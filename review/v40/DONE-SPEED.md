# SPEED completion

## Findings

- **BACKEND-7:** `claude`, `readBox`, `readAhead`, `itemRead`, `labelRead`, `readOnce`, and `finishCurrent` carry the optional `waiting` flag through every Opus read. Finish and Read again pass `waiting: true`; background and reconnect reads stay normal speed. `callClaude_` preserves the old fast default for phones that omit the field.
- **BACKEND-M1:** `post_` retries a failed fast request without fast mode. It caches the one-hour fast-mode disable only when the API error says the account or organization cannot use it.
- **FEATURES-4 / FEATURES-M5:** `queueRead` no longer inherits careful/high effort from the previous read. Read again applies those settings to that read only.
- **PERF-4:** `preSort` collects a box's photos and `flushSort` sends them through one `classify` request when the box is finished. The camera-add path flushes its target box too. Existing list requests and legacy single-photo request handling remain supported. For a four-photo box, sort requests go from four to one (75% fewer classification round trips); boxes over 20 still use multiple chunks because Claude's request limit is 20 images.
- **PERF-M3:** `bitmap` reuses each decoded image for resizing, crops, and encoding while its 15-second cache entry is live.
- **PERF-5:** `resizeSlot` limits concurrent resize and crop work to three photos, including after a restart.
- **PERF-1 / RELIAB-M3:** `allPhotosMeta` reads startup metadata without retaining photo blobs. `loadPhoto`, `photoUrl`, and `ensurePhotos` load the stored blob only when a thumbnail, lightbox, read, or send needs it.
- **PERF-M4:** `renderList` already compares each card's HTML signature and replaces only changed cards; no additional production change was needed. The regression check covers this behavior.
- **RELIAB-7:** the card `input` listener saves edits after a 700 ms debounce; `pagehide` flushes pending edits.
- **RELIAB-9:** `readWaiting` retries “No connection to the backend” errors on `online` and visible-page return, up to three attempts per box. Successful reads clear the retry count.
- **PERF-7 / RELIAB-12:** `sw.js` returns cached navigations immediately while refreshing in the background, caches only successful responses, and uses the app shell fallback only for navigation. The cache remains `intake-v39`.
- **PERF-2 / PERF-M2:** the Google Fonts stylesheet loads non-blocking with a system-font fallback. No local font files were added.
- **CLEAN-M3:** `backendV` retries a failed ping once and then reports a connection error instead of assuming v1. `warmCache` handles that failure without an unhandled rejection.
- **PERF-6:** the 30-second interval remains per the owner's decision; `syncDay` skips work while the page is hidden.

## Tests

- `tests/v40_speed_core.js` — PASS.
- `tests/v40_speed_shell.js` — PASS.
- `tests/v40_speed_batch.js` — PASS.
- `tests/v40_speed_render.js` — PASS.
- `tests/v40_speed_timers.js` — PASS.
- App script parse check — PASS.
- Backend script parse check — PASS.
- `git diff --check` — PASS.
- Test-kit `t00_smoke.js` — unable to run: Playwright's Chromium launch returned `spawn EPERM` in this environment.

## Merger notes

Production changes touch `index.html` (read/sort, image pipeline, persistence, render, edit/retry paths) and the existing `backend/Code.gs` fast-mode logic from the WIP commit. `sw.js` and non-blocking font loading are also in the WIP commit. Other jobs may touch the shared app/backend files, so preserve these function-local changes when merging. No deploy or network call was made.
