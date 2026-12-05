# ROWS job completion

## IDs completed

- **BACKEND-2:** Duplicate tracking checks read the full tracking column through the last used row and cache those reads for the duration of one request.
- **BACKEND-1:** An append request rejects duplicate tracking numbers within its own batch.
- **BACKEND-3, BACKEND-M4, CLEAN-M1, CLEAN-M2:** Automatic sends hold repeat tracking numbers and continue with non-repeat cards. An explicit **Skip** action holds repeats and sends the rest; cancelling or marking the last repeated card as sent restarts automatic sending.
- **V38-5, V38-M1:** A row is treated as already logged only when the server confirms it belongs to the current device's tab. Missing tab information does not claim another person's row.
- **RELIAB-M1:** Replaced “Send all anyway” with **Skip** behavior.
- **RELIAB-2:** Cancel and marking the final repeat as sent both restart the automatic send flow.
- **CLEAN-3, FEATURES-M2, CLEAN-M4:** Row updates compare current sheet cells with the values originally sent, show both versions when a conflict is found, and preserve intervening hand edits. The backend rechecks the expected row immediately before writing to catch edits made after the client read.
- **FEATURES-M1:** The update action remains scoped to the selected card.
- **FEATURES-6:** Undo retains previous cell values for 10 minutes, uses the same conflict protection, and is consumed after a successful undo.
- **V38-6, V38-M5:** Automatic sending pauses when the watch list cannot be loaded and resumes after a successful reload.
- **V38-M3:** End-of-list searches clamp to the current watch-list boundary after rows move or are deleted.
- **BACKEND-6:** Tracking is rechecked immediately before photo links are written.

## Tests added and results

Added focused backend tests for batch duplicates, old duplicates, photo write guards, update write guards, and watch ranges; browser tests cover cross-tab duplicates, repeat handling, update races, undo, and watch-list pauses.

Passed:

- All 10 `tests/v40_rows_*.js` tests.
- `review/v40/testkit/g6_backend_watch.js`.
- `review/v40/testkit/t00_smoke.js` using the available system Chromium binary.
- JavaScript parsing for `index.html` and `backend/Code.gs`.

The existing `g6_backend_append.js` and `g6_backend_photos.js` checks were also run and fail on expectations outside this ROWS job: legacy append/cache behavior and the separate large-photo feature. Those paths were not changed here.

## Not done

No requested ROWS IDs remain incomplete. The backend contract stays at v10 for compatibility with v39 phones; no service worker version or layout changes were made.

## Merge notes

The client sends the row snapshot with an update request; the backend accepts that guard optionally so v39 clients continue to work. Watch-list reads and row-boundary handling remain within the existing v10 backend interface. Changes are prepared for a pull request targeting `v40/rows`.
