# JOB PHOTOS: no photo is ever lost (app + backend photo code)

Read `review/v40/RULES.md` first.

Your ids:
- RELIAB-1: older iPhones: `bitmap()` falls back to an Image when createImageBitmap is missing or fails.
- V38-1, RELIAB-8, PERF-3: a photo is always in a box (atomic attach, or a start-up repair that re-homes orphans);
  write each captured photo to IndexedDB once.
- RELIAB-11, RELIAB-M4, V38-3, V38-M2 + owner decision: **every** photo of a box is uploaded to Drive and linked
  (no 15-photo cut); "Delete photos" only ever deletes photos confirmed saved in Drive.
- V38-2: a box left open past midnight is read and sent with its own date.
- RELIAB-4: camera buttons wait until saved boxes have loaded (show "Loading…").
- RELIAB-5, RELIAB-M2: QUICK CAM never saves a black or stalled preview frame; on iPhone label it "preview quality"
  (small tag under the button) so workers pick PHONE CAMERA.
- RELIAB-3, V38-7: a failed photo save shows a red message ("Photo NOT saved: phone storage full?"); check
  `navigator.storage.persist()`'s answer and warn in Settings when refused.
- BACKEND-5, V38-M4: retrying a photo save never leaves extra copies in Drive.
- LAYOUT-6: "Remove photo" in the photo viewer sits apart from Move/Make it inside and asks "Tap again to remove".
- LAYOUT-M1 + owner decision: Settings "Delete photos" asks "Tap again to delete N photos" (by hand only, no auto-clear).
- RELIAB-6: the screen wake lock is asked for again when the app comes back with the camera open.
- PERF-M1: removed/deleted photos are freed from memory (object URLs revoked, map entries dropped).

Main code: index.html camera, shoot/grab/frameGrab, bitmap/scaleTo, IndexedDB helpers, photo upload/link, purge,
photo viewer (lb*), Settings purge button; backend/Code.gs photos/photoGet/link functions.
