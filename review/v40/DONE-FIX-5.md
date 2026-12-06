# DONE FIX-5

Fix round 5 for app v40, against the 45 confirmed items of `review/v40/recheck-4-ultra.json`. Five branches were merged
into `v40` one at a time with `git merge --no-ff`, in this order: `fix5/rows` (5823ef3), `fix5/photos` (782a31d),
`fix5/reads` (7728ecd), `fix5/ui` (db3f5eb), `fix5/platform` (185fff2). The full run-all output is in
`review/v40/test-run-6.txt`.

## Merge

- **rows:** merged with no conflicts.
- **photos:** one conflict, in `index.html` `linkPhotos`. Both sides are kept. Rows' lines come first: the "sent to
  another log" refusal (`b.tab`), and `weakish`, which decides who gets `expectCells` and the v10 row read. Photos'
  `fullSave` ("Send as a new row") is kept: `leg = full ? new Set() : legacySet(b)`. The boot block got rows'
  `placedBack()` and photos' Drive-id restore (`b.driveIds`) with no conflict.
- **reads:** merged with no conflicts. Reads' `readWaiting()` call landed in rows' rewritten `syncDay`, right after the
  `dayRows` answer, as reads intended.
- **ui:** merged with no conflicts, but it broke one thing (fixed, see below). Reads had replaced the `noteAsk` map with
  `noteReadOn`. ui's new `noteAfterTap` still wrote `noteAsk`, so it would throw a ReferenceError.
- **platform:** one conflict, in `syncDay`'s "own lost send" branch. Rows' rewrite is kept: the log check on
  `sendTry.tab`, `goneNums`/`goneFps`, and the `fit()` test for lost cells. Platform's third argument is added:
  `adoptRows(..., tab, true)`, so a recovered own row auto-prints its label. The two `adoptRows(..., true)` calls in
  `planSend` and the `autoLabel` call in rows' rewritten `finishSend` merged cleanly.
- **Checked after each merge:**
  - The inline script of `index.html` parses in `vm.Script`. `backend/Code.gs` and `sw.js` parse too.
  - No top-level `const`/`let`/`function` name is declared twice.
  - No conflict markers are left.
  - No name a branch removed is still used. The only removed names are rows' `goneList` and reads' `noteAsk`.
  - No call goes to an identifier that isn't declared (a scan, compared with the pre-merge code).
  - Reviewed by hand where branches meet:
    - ui's `api()` calls `tabSeen` on every `dayRows`. That reaches rows' `sheetEnd`, which follows a log change.
    - Photos' async `adoptOk` sits in rows' repeat bar.
    - Platform's `!S.ready` guard is in rows' other-day `syncDay` recursion.
    - ui's `retryLinks` guard is beside rows' other-day wait.
    - Platform's `autoLabel` is in rows' `finishSend` and `adoptRows`.

## Fixes after the merge

Commits "v40 fix5 merge: …" (f827ff3 and 6ee47db).

- **`noteAfterTap` used `noteAsk`, which reads had removed (ui + reads).** It now just runs `noteRead` after the tap's
  click. `noteRead` asks reads' `noteReadOn`, which knows the note a waiting or running read takes. So a tap that
  started a read of the box with this note still costs no second read, which was ui's intent. A read that started
  with an older note is still read again, which was reads' intent. `v40_ui_note_send_tap` and
  `v40_reads_send_during_note` pass.
- **Run 1: 177 PASS, 3 FAIL.** All three were caused by the merge:
  - **`v40_rows_placed_save`** (rows #25). The test closed the storage connection at the append, so that saving the
    box would fail. Platform #26 now opens a lost connection again, so the save went through and the test's premise was
    gone. The fixture now also makes the reopen fail: the storage stays gone until the app is reopened, which is the
    case platform still reports. Every check is kept. Against `fix5/platform` alone the test fails (the box is written
    twice, on rows 640 and 641). On `fix5/rows` and on the merged code it passes.
  - **`v40_speed_core` and `v40_speed_timers`.** Both grep `syncDay`'s first line for the hidden-page skip, and
    platform put `!S.ready ||` in front of it. The grep now accepts that prefix and still requires
    `syncBusy || S.busy || document.hidden`.
- **Found by reading the branches together.** New test `v40_merge_unlinked_sent_read` covers all three points. It
  failed on all three before the fix and passes now.
  - **Owed reads were dropped while unlinked (ui #21 + reads #30).** Reads keeps the read that a box in the sheet is
    owed (`readPending`) while the device isn't linked. But ui's new "not linked" state keeps the access code, so a
    refused read looked finished and `readPending` was dropped. Now a read refused for the link stays owed, and ui's
    `relinked()` asks again for these reads of boxes in the sheet, not only for unsent boxes.
  - **A refused v11 photo save waited minutes after relinking (photos #9 + ui #21).** Photos' `backendV('save')` turned
    a backend refusal of its ping into "Couldn't check the backend version". `relinked()` didn't see that the photo save
    was refused for the link, so it waited for the 2-minute retry. A refusal is now passed on unchanged.
- No check was removed or loosened to make a test pass.

## The 45 items

"In live v39?" asks whether the problem also exists in the app phones run today (v39, `main`, with backend v10).

| # | Item | Outcome | How | In live v39? |
| --- | --- | --- | --- | --- |
| 0 | Box whose row was hand-edited and moved (or deleted) in one sync window binds to the wrong row | Fixed (rows) | `syncDay` places a box whose tracking can't tell its row on the row that holds it best: its cells or its own photo links, a field or two typed over, or customer and tracking typed over in place. It never takes a row that a numbered box here has. If two other rows fit equally, it takes neither (`rowLost`). A numbered box follows its unique number even after a hand edit. Test `v40_rows_edit_shift`. | Yes, worse: v39 never follows a moved row; a box binds to whatever row has its number |
| 1 | expectCells sent for every box, so v11 refuses photo saves for numbered boxes after a hand edit | Fixed (rows) | `linkPhotos` sends `expectCells` only for a box whose tracking can't tell its row: no number, a freight BOL, or a number another box here has. A numbered box is checked by tracking only. Test `v40_rows_photo_cells_app`. | No (v40 + backend v11 only) |
| 2 | Weak box whose customer and tracking are both corrected in place becomes rowLost and returns as a duplicate card | Fixed (rows) | `syncDay`'s `fit()` keeps a row that has its customer and tracking typed over in place, with the rest unchanged, as the box's own. No second card comes back. Test `v40_rows_edit_shift`. | No (fix-round-4 regression) |
| 3 | "Send as a new row" leaves photos marked saved to the old row; the new row gets no links | Fixed (photos) | The box is marked `fullSave`, and `linkPhotos` sends every photo to the new row: the old row's Drive ids, legacy marks and drop list don't count. The mark is cleared once that save is done. Skip/Cancel put it back. Test `v40_photos_resend_v11`. | No (v39's resend sends every photo) |
| 4 | markLegacy treats photos added after a v39 send as already saved | Fixed (photos) | Only photos taken before the box's `sentAt` count as saved by the old app. Shots added later go to Drive on v11. Test `v40_photos_legacy_late`. | Partly: v39 itself never uploads shots added after a send. `markLegacy` is v40 code |
| 5 | Changing the note on a photo-purged sent box re-reads only the remaining photos | Fixed (reads) | `noteRead` never reads a box in the sheet whose photos were cleared, the same rule as `readAdded`. Read again still reads it. Test `v40_reads_purged_note`. | No (v39 has no purge) |
| 6 | "Send to sheet" during a running note read queues a second paid read | Fixed (reads) | `planSend` and Send's pending-edit branch skip `queueRead` when a read that will see this note is already waiting or running (`noteReadOn`). Test `v40_reads_send_during_note`. | No (v39 sends without re-reading the note) |
| 7 | Typing a note then tapping "Send to sheet" loses the tap | Fixed (ui) | While a finger is down the list isn't redrawn (`pressOn`/`pressEnd`). A note left by the tap is read after the click (`noteAfterTap`). The merge points it at `noteReadOn`. Test `v40_ui_note_send_tap`. | Yes (same blur → read → redraw path) |
| 8 | Box reads have no timeout; one hung request blocks all reads | Fixed (reads) | Every `claude()` call times out: 180 s for reads, 60 s for the quick sort and merge. Test `v40_reads_timeout`. | Yes |
| 9 | Rollback to v10 while phones are open: append-mode saves blank other photo links | Fixed (photos) | A v11 (append) photo save asks the backend version right before it (`backendV('save')`). After a rollback to v10 it sends the full set, and another phone's row waits. The merge passes a refusal on unchanged. Test `v40_photos_rollback_open`. | No (v40 + v11 only) |
| 10 | v39 phones on v11: repeated photo saves add duplicate link sets | Fixed (photos, Code.gs) | In `savePhotos_`, a v39 request (no photo ids, nothing to drop) replaces the row's link formulas, as v10 did. Values typed by hand stay. Test `v40_backend_v39_repeat`. | No (only once backend v11 is deployed) |
| 11 | Against live v10, weak-tracking boxes have no row-content check before a photo save | Fixed (rows) | On v10, such a box's row is read (`dayRows`) right before the save and must still hold the box (`holdsRow`). Test `v40_rows_v10_weak_photos`. | Yes |
| 12 | v11 test fakes skip the expectCells check | Fixed (rows) | The `lib_g4` v11 fake and `lib_g2 makeBackend11` check `expectCells` the way Code.gs `holdsCells_` does. Test `v40_rows_photo_cells_app`. | n/a (tests) |
| 13 | Mark as sent on a box's first try skips the photo-link check | Fixed (photos) | `adoptOk` reads the row at the tap, on first tries too. It refuses a row with photo links, another card's row, or a row it can't read. Test `v40_photos_adopt_links`. | Yes (v39 has no check at all) |
| 14 | Re-read of an imported card (Move, Remove photo, flip, + Camera) resets its fields; Update overwrites the other phone's row | Fixed (rows), owner decision needed | Move, Remove and flip in the viewer, and + Camera Close/DONE, don't re-read another phone's card. A notice says the new photo isn't read. Read again still reads it. Test `v40_rows_imported_reread`. | Yes |
| 15 | Reads that failed offline are not retried at start-up or when the backend answers again | Fixed (reads) | `readWaiting` runs when the start-up ping answers and when each sheet check answers. It skips boxes already queued or reading, and retries "took too long" like no signal (3 times). Test `v40_reads_offline_retry`. | Yes (v39 retries only "not linked" reads) |
| 16 | "Watch list not loaded" keeps overwriting "photo NOT saved" and storage-full warnings | Fixed (ui) | The notice shows only when a box would go (`autoNext`/`watchWait`), and never over another notice. The bar says it too. Test `v40_ui_watch_notice`. | No |
| 17 | Fixing counts on a card doesn't hold auto-send | Fixed (ui) | Count fixes hold auto-send for 2 s after the last fix (`countHold`). Each count doubt stays until its own line is fixed (`countDone`). A focused count box counts as an edit. Test `v40_ui_count_hold`. | Yes (v39's + / − fixes clear every doubt at once) |
| 18 | Live v10 dayRows sends no `from`, so sent boxes get "Not in sheet" | Fixed (rows) | Without `from` (live v10), no box is newly flagged; a flag already set stays. Test `g4_window_from`. | Yes |
| 19 | Boxes and send retries don't record their tab | Fixed (rows), owner decision needed | Boxes, imported cards and send tries note their log. The sync leaves boxes of another log alone, Update refuses another log's row, and the photo save waits. A lost send to another log is held (automatic) or asked about (tap). Test `v40_rows_tabs`. | Yes |
| 20 | nextRowSeen is one global value, so lost-answer recovery fails on a smaller tab | Fixed (rows) | `nextRowSeen` starts again on a log change and is brought back down when an exact end is well below it (`sheetEnd`). Test `v40_rows_tabs`. | Yes |
| 21 | An unlinked device still shows as connected; failed reads never resume after "Link again" | Fixed (ui; completed in the merge) | A refused access code, or a log taken out of LOGS, shows the link bar and "Link this device" in Settings, and stops auto-send and photo retries. Reads and photo saves that failed meanwhile go again once linked (`relinked`). The merge added the reads owed by boxes in the sheet, and v11 photo saves. Tests `v40_ui_unlinked`, `v40_merge_unlinked_sent_read`. | Yes |
| 22 | Linked-devices tab picker moves a device on one change, THIS DEVICE included | Fixed (ui, Code.gs) | No picker on THIS DEVICE. A second tap names the device and the log. Code.gs `setTab_` refuses a device moving itself off the main log. A moved phone's header follows at its next sheet check. Test `v40_ui_device_tabs`. | Yes |
| 23 | syncDay only syncs the day on screen | Fixed (rows) | After the day on screen, one other day is synced each round: at once after a refused save, every 2 min while photos wait or a row is lost, every 10 min for yesterday. A refused save of another day waits for that sync. Test `v40_rows_other_day`. | Yes |
| 24 | Midnight switch hides yesterday's "Changed" cards | Fixed (rows) | The bar points to them: "N changed rows of <day> not updated — tap to open that day". Test `v40_rows_changed_elsewhere`. | Partly: v39 hides them after each restart. The switch at midnight while open is v40 |
| 25 | If saving the box fails after a successful append, a restart sends it again | Fixed (rows) | Placed rows are noted in localStorage before the box is saved, and each placed box is saved on its own. At start-up such a box goes back on its row (`placedBack`). Test `v40_rows_placed_save`, adapted in the merge. | Yes |
| 26 | A dropped IndexedDB connection is never reopened | Fixed (platform) | A connection the browser drops is opened again, and a write that hit it runs once more (`withDb`). If it still fails, the app says to close it and open it again. Test `v40_platform_idb_reconnect`. | Yes |
| 27 | Noting a photo's Drive id rewrites the whole picture; with storage full the ids are lost | Fixed (photos) | Drive ids are also noted on the box record (`noteDriveIds`) and put back on the photos at start-up. A refused photo-record write no longer fails the save. Test `v40_photos_full_driveid`. | No (v39 keeps no Drive ids) |
| 28 | Re-linking defaults to the approving phone's log and the phone isn't told | Fixed (ui), owner decision needed | The "Logs into tab" picker starts on no log, and Link asks for one. The new device is told which log it got. Test `v40_ui_device_tabs`. | Yes |
| 29 | Two copies of the app on one phone run with stale state | Fixed (platform), owner decision needed | One copy per phone (Web Locks). A second tab or window waits behind a screen, and "Use it here" asks the other copy to save and stop. Phones without Web Locks work as before. Test `v40_platform_one_copy`. | Yes |
| 30 | A read queued for a box already in the sheet is not resumed after a reload | Fixed (reads) | The read is stored on the box (`readPending`) until it ends, and is asked again after a reload or no signal. The merge keeps it owed while the device is unlinked. Test `v40_reads_sent_resume`. | Yes |
| 31 | A failed label job: other workers keep queuing; Print again queues the whole set | Fixed (platform) | The first failure stops the other senders, and the print ends only when every request has answered. The notice names the labels that didn't go, and the same Print again sends only those. Test `v40_platform_print_stop`. | Yes |
| 32 | Auto-print skips boxes recovered through adoptRows | Fixed (platform) | Labels also auto-print when the app finds a box's own row after a lost send answer. Each box auto-prints once (`autoLabel`). Test `v40_platform_adopt_print`. | Yes |
| 33 | Print queue capped at 100 drops the oldest waiting labels silently | Fixed (platform, Code.gs) | `printAdd_` never cuts a job the helper hasn't taken. Past 200, only jobs already handed out go, and a full queue refuses with an error. The phone warns when live v10 reports more than 100 waiting. Test `v40_platform_print_queue`. | Yes (backend v10) |
| 34 | A failed read-ahead stays cached | Fixed (reads) | A failed item or label read-ahead leaves the `S.pre` cache (`itemAhead`, `labelKey` reset). Test `v40_reads_ahead_failed`. | Yes |
| 35 | High label escalation overwrites pre.labelKey, so later reads pay again | Fixed (reads) | The high re-read of an unsure label, and each effort's tracking check, get their own cache slots. Test `v40_reads_high_reuse`. | Yes |
| 36 | NEXT BOX reads the finished box at fast speed | Fixed (reads) | NEXT BOX (camera and Android) finishes the box at normal speed. Opening its card moves what hasn't gone out to waiting speed (`waitOnRead`). Test `v40_reads_next_box_speed`. | No (waiting/fast reads are v40) |
| 37 | Read again tapped twice runs a second full high-effort read | Fixed (reads) | A second tap while the same high, careful read runs adds no second read. Test `v40_reads_reread_twice`. | Yes |
| 38 | A v39 send whose answer was lost is sent again by v40 (tracking with no number or changed) | Fixed (rows) | A v39 try (no cells) is looked for by its cells. If not found, it is held (automatic) or asked about (tap). Test `v40_rows_legacy_try`. | Yes (v39 sends it again on a tap) |
| 39 | Cache-first navigation delays a rollback or a fix by one cold start | Fixed (platform, sw.js) | The worker gets the page from the network first, and uses the saved copy after 3 s or when offline. `CACHE` stays `intake-v40`. Test `v40_platform_sw_update`. | No (v40 regression) |
| 40 | After a rollback, v39 ignores v40's goneRows fingerprints | Fixed (rows) | v39's `goneRows` list stays readable: row numbers are kept, and v40's deletes add theirs. Fingerprints are in `goneFps`, handled numbers in `goneNums`. Test `v40_rows_gone_rollback`. | No (rollback only) |
| 41 | QUICK CAM is never restarted after iOS stops or freezes the camera | Fixed (platform) | On return to the screen, and at each tap, a paused, muted or ended camera is played or restarted. No shot is taken of a frozen frame. Test `v40_platform_cam_revive`. | Yes |
| 42 | With a filter or search active, a card being typed on is removed mid-edit | Fixed (ui) | A card being typed on stays in a filtered or searched list until the field is left. The active status chip stays on at 0. Test `v40_ui_filter_typing`. | No (filter and search are v40) |
| 43 | bitmapCached keeps full-resolution intake decodes alive for 15 s | Fixed (platform) | Incoming photos (2400 px intake) are decoded once, and the full-size bitmap is closed at once. Test `v40_platform_intake_decode`. | No (v40 regression) |
| 44 | A shot lost to an iOS page reload leaves no trace | Fixed (platform) | Photos on their way in are noted in localStorage. After a reload the app says how many were lost and holds their box on Check (`lostShots`). Test `v40_platform_lost_shots`. | Yes |

## Owner decisions needed

- **#14, another phone's card on this phone.** When a photo on another phone's card is moved, removed, flipped or added
  with + Camera, this phone no longer re-reads that card. A re-read here would replace the other phone's fixes, and
  Update would write them into its row. The new photo is still saved to the row, but what it shows is not read: a
  notice says to type it into Contents. "Read again" still reads the card if you want it. Keep this, or always re-read?
- **#19, a phone moved to another log.** Each box now remembers which log (tab) it went to. If a phone is moved to
  another log while a box's send got no answer, that box is held with "look for it in <old log> first" instead of being
  sent again into the new log. Its photo saves and Update wait as well. Is holding it for a person to check right?
- **#28, linking a new phone.** The "Logs into tab" choice now starts empty, and you must pick a log before Link. The
  new phone is told which log it got. Before, it quietly took the approving phone's log (MAIN LOG). Always ask, or
  default to a log?
- **#29, two copies of the app on one phone.** Only one copy can work at a time. A second tab or window (for example
  the home-screen app plus a Safari tab) shows a waiting screen with "Use it here". That button makes the other copy
  save what it is doing and stop. Is that acceptable?

## Test results

- **Run 1** (merged code, before the fixes after the merge): 177 PASS, 3 FAIL (`v40_rows_placed_save`, `v40_speed_core`,
  `v40_speed_timers`; 1271.5 s). All three are explained above.
- **Run 2** (after the fixes): 180 PASS, 1 FAIL (1311.6 s). The failure was `g2_cam_on_sent`. Its only complaint was
  console errors "Failed to load resource: net::ERR_FILE_NOT_FOUND". The purge at the end of the test deletes the box's
  photos and frees their picture addresses (`dropPhoto` → `URL.revokeObjectURL`). Under the suite's load, the expanded
  card's lazy-loaded thumbnails had not started loading yet. Every functional check of the test passed. It passed 4 of 4
  runs alone and 4 of 4 runs with four copies at once, and it passed in run 3. None of this round's changes touch
  thumbnails, photo addresses or the purge, so this is a load-dependent race in the test, not a merge regression.
- **Final run, run 3** (`review/v40/test-run-6.txt`): **181 PASS, 0 FAIL** (1306 s). Command:
  `NODE_PATH=…\intake-testkit\node_modules REPO=$PWD node tests/run-all.js`.
  - 180 tests are the merged branches' tests plus the earlier rounds'. The 181st is the new
    `v40_merge_unlinked_sent_read`.
  - Only the 2 source-grep checks were adapted (`v40_speed_core`, `v40_speed_timers`), plus one fixture
    (`v40_rows_placed_save`), as described above.
  - The suite now takes about 22 minutes, closer to the runner's 25:50 limit.
- `r_R2_stale_links_v10` and `v40_rows_repeat_handling`, which the branch agents reported as flaky, passed in all three
  runs.
- `review/v40/testkit/t00_smoke.js`: PASS against the merged code.
- Backend/Code.gs stays VERSION 11 (not deployed; the live backend is v10). Its round-5 changes are photos'
  `savePhotos_` replace for v39 requests, ui's `setTab_` self-move refusal and platform's `printAdd_` queue limit.
- No `tests/site-*` folders are left. Nothing was pushed.
