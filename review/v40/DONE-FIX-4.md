# DONE FIX-4

Fix round 4 for app v40, against `review/v40/recheck-3.json`. Four branches were merged into `v40` one at a time with
`git merge --no-ff`, in this order: `fix4/tests` (1e40b0f), `fix4/rows` (3ec4274), `fix4/photos` (0bed149),
`fix4/camera` (a507352). The full run-all output is in `review/v40/test-run-5.txt`.

## Merge

- **tests, then rows:** both merged with no conflicts.
- **photos:** two files had conflicts, and both sides were kept.
  - `backend/Code.gs` `savePhotos_`: rows' `cellKey_`/`holdsCells_` check (expectCells) runs before the upload and
    again inside the lock. The photos changes are also kept: the `drop` list, plain values in AV–BJ left as they are,
    only changed cells written, and `dropped` in the reply.
  - `index.html` `linkPhotos`: rows' `rowLost` throw comes first, then photos' fresh `backendV(true)` re-ask when a
    remembered v11 has not been confirmed this start. The `api('photos')` body carries both `expectCells` (rows) and
    `drop` (photos).
- **camera:** two files had conflicts.
  - `index.html` boot repair: both changes are kept. Photos' change skips photos their box already lists (only the
    others are read in full) and re-checks after each read. Camera's change gathers a box's missing photos and makes
    one `attachToBox` call (one read) per box. Because the attach now comes after the whole loop, each photo is also
    checked again just before it goes back. A photo that was moved, removed or put back in its box meanwhile is left
    alone.
  - `tests/v40_speed_batch.js`: the tests branch's behaviour test is kept. It replaces the source grep, which camera
    had only widened. Camera's preSort cap (8 photos / 3 s) has its own test, `v40_camera_presort_cap`.
- **Checked after each merge:**
  - `index.html`'s script parses in `vm.Script`.
  - No top-level `const`/`function` name is declared twice.
  - `backend/Code.gs` parses.
  - No functions removed by photos (`picsHere`, `picsNotHere`) are still referenced.
  - Rows' `sendFailed` rule still holds a box only on a real backend refusal (`e.backend`, set in `post()`). The
    rewritten `v40_rows_auto_send` depends on that.
  - The tests branch's bottom-bar CSS survived the rows merge.

## Findings

### ROWS (fix4/rows, 3ec4274)

| Finding | Outcome |
| --- | --- |
| A box whose tracking has no number, or shares one BOL number with another row, binds to a neighbouring row after a hand insert/delete (takes its cells; Update and photos go there) | **Fixed.** `syncDay` treats such a box as "weak". It follows its A–G (`holdsRow`, exact cells) to its row and never binds to the row now at its old number. If no row holds its cells, it is marked `rowLost`: `linkPhotos` throws, `retryLinks` skips it, and its row never comes back as a second card. `updateRows` refuses a row that isn't the box's. `linkPhotos` sends `expectCells`, and backend v11 `savePhotos_` checks them (normalised the way the app reads A–G) before and after the upload. v39 phones are still checked by tracking only. Tests: `v40_rows_weak_shift`, `v40_rows_backend_photo_cells`. Behaviour change: a weak-tracking box is refused photo saves on v11 while its sentCells don't match the row. Its photos stay on the phone and save after the next sync or Update. |
| One dropped connection holds three clean boxes as "Automatic send failed" and pauses auto-send | **Fixed.** In `sendFailed`, an automatic send with no backend answer (no `e.backend`) is not held, shows no error and doesn't count toward the 3-failure pause. It goes again on `online` or at the next sheet check that gets an answer (`S.sendOffline`). A real refusal still holds the box. Test: `v40_rows_offline_send`. `g3_send_retry` part 1 was updated to this rule. |
| A box skipped by auto-send while its note or fields are being edited is not retried when the edit ends | **Fixed.** `editEnded(id)` runs on `focusout` and after the 700 ms save. It waits 1.5 s, then for the box's pending writes, and skips while + Camera is open or starting on that box. Test: `v40_rows_edit_retry`. This is also the CAMERA "SPEED low" item below. |
| "Send as a new row" offered for any own box above the day's first row, with no 3-day limit | **Fixed.** For a tracking with no number, where the repeat check can't stop a second row, the app asks first and names the row to check in the sheet. A numbered tracking still has the repeat check. Test: `v40_rows_lows` (2). |
| Deleting one card hides every other row with the same tracking that day (and v39 row-number entries) | **Fixed.** A deleted card is noted by day, tracking and A–G (`goneFp`), so another pallet of the same BOL still shows. A v39 row-number entry is converted to the row's fingerprint on first sight. Test: `v40_rows_lows` (1). |
| "Mark as sent" can take a row another phone's box already owns and add this phone's photos to it | **Fixed.** `adoptOk` refuses a row another box here already has, or one with photo links. The button names the row's customer. `adoptRows` refusals count as backend refusals. Test: `v40_rows_lows` (3). |
| MARC `dayRows_` reads back to the 3,000-row floor on every 30-second sync | **Fixed.** `started()` on another person's log stops paging once the day's first block is reached. It reads the separator order, so a late box's "sep X, row, sep newest" block is not taken for the start. Test: `v40_rows_backend_marc_paging`. |

### PHOTOS (fix4/photos, 0bed149)

| Finding | Outcome |
| --- | --- |
| "+ Camera" on a sent box: lost update (`pending` worked out outside the box lock) | **Fixed.** What is left to save is judged inside `patchBox` on the box as it is then (`photosLeft`). Test: `v40_photos_link_race`. |
| v39 legacy links: more than 15 photos, labels-first ordering, purge | **Fixed.** `markLegacy` records exactly which 15 photos v39 saved (labels first, `legacyIds`) before the box's photos change. Legacy photos are never re-sent and never purged (Drive can't confirm them one by one). Test: `v40_photos_legacy_boot`. |
| NEW: v39 boxes with more than 15 photos never upload photos 16+ when the backend is deployed first | **Fixed.** On the first start against v11, the boot ping marks the legacy 15 and sets `photosLinked = false` when other photos remain, so they upload. Test: `v40_photos_legacy_boot`. |
| Boxes with nothing to upload are reset/relinked every start (`linkedBv` not set on the empty path) | **Fixed.** The empty path sets `linkedBv`. The boot ping stamps boxes with nothing unsaved instead of relinking them. |
| Remove/Move photo on a sent box must update AV–BJ on v11 | **Fixed.** `dropLinks` holds that photo's Drive id. The next save sends `drop`, and `savePhotos_` removes only those links (never another phone's link or a hand-typed value). Test: `v40_photos_edit_links`. |
| Erased photo comes back after an in-flight upload | **Fixed.** A photo removed or moved during its upload is never written back. Its new link goes on the drop list. Test: `v40_photos_link_race`. |
| Purge never clears Drive copies of other phones' photos, or shots added after the send | **Fixed.** Purge deletes exactly the Drive-confirmed photos, whenever they were shot. It works box by box inside `withBoxWrite`, and the purge message counts kept photos truthfully. Test: `v40_photos_purge_drive`. `g2_purge` expects the new message. |
| v10 relink of another phone's card re-uploads all photos and can drop its newest link | **Fixed.** On backend below v11 nothing is sent for another phone's row (`noRetry`). The shot waits on the phone, and the card says it waits for backend v11. Test: `r_R2_stale_links_v10`. `g2_imported` and `r_R7` now run on a v11 fake (`lib_g2 makeBackend11`). |
| `savePhotos_` blanks non-formula AV–BJ values | **Fixed.** Plain values count as taken and are never written. Only changed cells are written. Test: `v40_backend_photo_cells`. |
| A Drive photo moved from another phone's card into this phone's box is never saved for the new box | **Fixed.** Move clears `driveId` and changes `src: 'drive'` to `'moved'`, so the new box saves it. Test: `v40_photos_edit_links`. |
| Boot ping (and purge) write stale box objects outside `withBoxWrite` | **Fixed.** Each box is handled inside its write lock, on the live box. |
| Delete box on a sent box with unconfirmed photos must warn | **Fixed.** The confirmation says how many photos Drive hasn't confirmed. Test: `v40_photos_delete_warn`. |
| Boot repair reads every full photo record | **Fixed.** Only photos their box doesn't list are read, and each is re-checked after the read. In the merge this is combined with camera's one-attach-per-box. Test: `v40_photos_boot_repair`. |
| Stale "Claude tags it label / inside right away" comment | **Fixed** (comment only). |
| TESTS r_R2: v11 fake hides lost AV–BJ links against live v10 | **Fixed** by a new `r_R2_stale_links_v10` on lib_g2's faithful v10 fake. `r_R2` keeps the v11 case. |
| TESTS r_R25: Drive IDs injected, legacy-purge scenario gone | **Fixed.** `r_R25` was restored without Drive ids. The old-app photos are kept and counted. |

Not done, outside this round's findings (photos report):

- Phones still on v39 that save against backend v11 still append links, so a v39 phone re-saving a box can add
  duplicate links. This needs v39 phones updated. No v40 change can stop it.

### CAMERA (fix4/camera, a507352)

| Finding | Outcome |
| --- | --- |
| Camera DONE re-reads on every tap (a double tap pays for two fast reads; DONE with no new shots re-reads and clears "Looks good") | **Fixed.** `camClosing()` makes DONE/Close count once. DONE with no new shot doesn't re-read, except for the box in progress (read as Finish does). Test: `v40_camera_done_once`. |
| Shots tapped after DONE/Close while saves drain go to the next box (quick cam) or are lost | **Fixed.** `shoot()` ignores taps once closing, and a shot's box is taken at the tap. Test: `v40_camera_done_once`. |
| "+ Camera" on a sent card, then Close (not DONE), uploads but never reads the new photos | **Fixed.** Close on a sent card calls `readAdded`. Test: `v40_camera_close_sent`. |
| A card note triggers a paid re-read on every 700 ms pause while typing | **Fixed.** `noteRead` reads when the field is left or after 8 s idle, and never asks again for a note already being read. Test: `v40_camera_note_read`. |
| "Read again" on the box in progress doesn't wait for photos still saving, unlike Finish | **Fixed.** `reread` and `send1` on the box in progress run after `afterPhotos`. Test: `v40_camera_reread_wait`. |
| Every "online" event re-reads (paid) boxes that were mid-read at start-up | **Fixed.** `S.resume` is used once at boot, and the `online` handler no longer re-queues it. Test: `v40_camera_online_resume`. |
| A hung item-read fetch holds a read slot forever; queued reads are not moved up | **Fixed.** `post/api/claude` take a timeout (45 s for item reads), and `itemReadsUp` moves a finished box's queued reads to the front. Test: `v40_camera_item_reads`. |
| preSort timer restarts on every shot | **Fixed.** A batch flushes 1.2 s after the last shot, but at most 3 s after its first shot or at 8 photos. Test: `v40_camera_presort_cap`. |
| Repeated red "photos were cleared, so it isn't read again" notices | **Fixed.** No notice per shot while + Camera is open, or for Drive photos loading back. Test: `v40_camera_purged_notice`. |
| `__nativeNextBox`/`__nativeDone` don't wait for READY | **Fixed.** Both await `READY`. Test: `v40_camera_native_finish`. |
| `noteLeft` can stall the photo queue for 60 s in the Android app | **Fixed.** `noteLeft` doesn't wait when the page is hidden or unfocused, and polls for that. Test: `v40_camera_native_finish`. |
| `camOn` relies on `CAM.stream`, so a card can be auto-sent while + Camera is still starting | **Fixed.** `camOn` = `CAM.target === id && !#cam.hidden`. Test: `v40_camera_starting`. |
| `attachToBox` reads a sent box once per photo | **Fixed.** Boot repair puts a box's photos back in one `attachToBox` call (one read). Test: `v40_camera_boot_repair`. |
| SPEED: boot repair reads every stored photo from IndexedDB one at a time | **Not fixed by camera. Fixed by PHOTOS** ("Boot repair reads every full photo record"): only unlisted photos are read. The merged loop has both changes. |
| SPEED low: a box skipped by auto-send during an edit is not retried when the edit ends | **Not fixed by camera. Fixed by ROWS** (`editEnded`, test `v40_rows_edit_retry`). |

### TESTS (fix4/tests, 1e40b0f)

| Finding | Outcome |
| --- | --- |
| 320px bottom bar: the test passed only because Copy rows was hidden, and barMsg still squeezed Send | **Fixed.** Send and PHONE CAMERA share the first line at every width. Copy rows and bar messages go on the line below and are never hidden. `v40_ui_bar_layout` checks 320/360/375/412 px with and without messages. |
| lib_g5, r_R9 and v40_photos_upload_all fakes mixed v10 and v11 behaviour | **Fixed.** Each fake answers as one version. `r_R9` and `v40_photos_upload_all` run a v10 and a v11 phase. `lib_g4` answers as `ctl.v` (default live v10). |
| g6_photos_all had no v10 phase | **Fixed.** It also runs the live v10 Code.gs from git. |
| tests/h.js MARC dayRows rule could not be reached by any test | **Fixed.** `h.js` returns its fake sheet, and MARC appends write separators. The new `v40_tests_marc_dayrows` reaches the rule through the app. |
| h.js repeat precedence and lib_g4 gaps vs Code.gs | **Fixed.** The own log comes last in repeats, v10 photo replies carry links, and `lib_g4` gained the FedEx/USPS keys and the update repeat refusal. `v40_tests_g4_v11` reruns the photo/update tests on v11. |
| r_R3 part B skipped the "mark as sent" check when the sync had already adopted the row | **Fixed.** It asserts the sync did not adopt the row changed by hand. |
| g1_sort_flip could pass without the race it tests | **Fixed.** It waits until the held classify is in flight. |
| F9 race ("Send as a new row" while the old row's save runs) was no longer tested | **Fixed.** `g2_upload_race` restores it with a DELIVERED BY VENDOR box. |
| Fix-round items checked only by grepping index.html | **Fixed.** `v40_speed_batch`, `v40_photos_boot_guard` and `v40_rows_auto_send` are behaviour tests now. |
| r_R2 uses a v11 fake, hiding the loss of AV–BJ links when v40 meets v10 | **Not fixed by tests. Fixed by PHOTOS** (`r_R2_stale_links_v10`). |
| r_R25 was given Drive IDs, so its legacy-purge scenario is gone | **Not fixed by tests. Fixed by PHOTOS** (r_R25 restored without Drive ids). |

Also in the tests branch: `tests/h.js` falls back to a free port in 18790–19789 when the requested one is busy. It
removes the `site-<port>` folder it made for that attempt. This stops the EADDRINUSE failures between parallel agents.

## Fixes after the merge (commit "v40 fix4 merge: …")

- **`tests/g2_upload_race.js` failed in the merged code.** The tests branch had restored its F9 part ("Send as a new
  row" while the old row's save runs) with a DELIVERED BY VENDOR box. The rows branch now asks a `confirm()` before
  "Send as a new row" for a tracking with no number. Playwright dismissed the dialog, so no new row was written and the
  test timed out. The test now answers OK, the way an operator who has checked the old row would. It also asserts that
  the question was asked. None of its checks were removed.
- **`tests/v40_camera_item_reads.js` failed in run 1, and in 1 of 3 runs on its own.** The cause is a race in the
  test, not in the app. It freed three read slots at once, so three uploads started together. The order in which they
  reached the fake backend depended on how long each picture took to encode. The test now frees one slot at a time, so
  the queued reads pass through it strictly in queue order. It still asserts the exact order `L2,L3,A,B` and the
  waiting flags, and it passed 4 of 4 runs. With `itemReadsUp` not called, it fails (checked with a temporary copy).
- **`index.html` small cleanups:**
  - rows' `editEnded` now uses `camOn(id)`, which is the same check camera made `camOn` do.
  - The `shoot()` preSort comment now mentions camera's burst cap.

## Test results

- **Run 1** (merged code, before the fixes above): 138 PASS, 2 FAIL (`v40_camera_item_reads`, `g2_upload_race`).
  Both are explained above.
- **Final run** (`review/v40/test-run-5.txt`): **140 PASS, 0 FAIL** (964 s). Command:
  `NODE_PATH=…\intake-testkit\node_modules REPO=$PWD node tests/run-all.js`.
- `review/v40/testkit/t00_smoke.js`: PASS against the merged code.
- Backend-only checks (`v40_rows_backend_photo_cells`, `v40_backend_photo_cells`, `v40_rows_backend_marc_paging`,
  `g6_backend_photos`) passed straight after the photos merge, on the combined `savePhotos_`.
- No `tests/site-*` folders are left.
