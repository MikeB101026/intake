# Loop 1 batch 3

| Finding | Change |
| --- | --- |
| `typed_sync_shot` and `bind-typed-cam` | Recheck the current card under its write lock before deleting it. A card with local photos, edits, an open camera, or an active field stays and can show that the typed row changed. `index.html:3002` |
| `typed-twins-churn` and `bind-typed-twins` | Group typed cards by their cell key and match existing cards at their current sheet positions first. Identical rows each keep a card, and a claim still requires an unambiguous exact match. `index.html:3093` |
| `bind-dup-other-day` | A day response with one copy cannot resolve DUP. Locate the code across the log with the existing backoff before resuming saves. The Keep action can trigger an immediate check. `index.html:2805`, `index.html:3015` |
| `bind-otherlog-back` | Recheck bindings when the device comes back to the box's log. A lost append can bind by its box ID even when the earlier elsewhere reply gave the phone no code. With no matching code available, an uncoded card waits for legacy attachment. `index.html:3015` |
| `sync-resaves-all` | Persist and redraw a bound card only when its state changed. Unchanged CHECK details keep their timestamp. `index.html:2943` |
| `wait-cards-pile-up` | Share typed-card matching and removal with WAIT. Replace stale office views and leave the phone's own records in place. Refresh the day totals after removal. `index.html:3093`, `index.html:3122` |
| `office_contents_fix` | Preserve an adopted sheet Contents edit through a reread. The edit covers prior reviewed photos and notes, so unread photos already on the card still get flagged. `index.html:2357`, `index.html:2943`, `index.html:3387` |

All nine supplied tests reproduced their stated failures before the patch. The added `v40_loop_office_contents_during_camera` also reproduced an unread shot disappearing from the review when the office revised the count during capture.

The 320px layout check exposed a phone issue when the web font is unavailable, as it can be offline. The fallback text stretched the camera grid past the viewport. The grid and tile labels now fit at that width. The purge confirmation test waits for the asynchronous deletion to report completion before checking the stored photos. The rollback test gets the same v39 page through the shared pinned-revision helper, so a local branch called `main` is unnecessary. The pinned v39 file and the original checkout's v39 file have identical Git blob IDs.

## Verification

The app script parses. The loop tests and testkit smoke use system Chromium. The separate lost-append probe verified that a phone moved away from MARC could return and save both waiting photos against the original code.

The full suite passed all 266 tests with four workers. [Run log](run-L1-B3.txt)
