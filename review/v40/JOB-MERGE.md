# JOB MERGE: put the five v40 jobs together on branch `v40`, then fix every confirmed problem

Read `review/v40/RULES.md` and `review/DECISIONS.md` first. You are in a full clone (`C:\Users\wildr\SideProjects\v40-merge`),
so you CAN commit here. Commit after each step below with a clear message. Never push. Never touch `main`.

## Step 1: merge
On branch `v40` (already created from main), merge in this order with `git merge --no-ff`:
`origin/job/tests`, `origin/job/rows`, `origin/job/photos`, `origin/job/speed`, `origin/job/ui`.
- Keep every job's work. Where two jobs edit the same function, combine both changes by hand; never pick one side blindly.
  Each job's `review/v40/DONE-<JOB>.md` lists what it changed ("merger notes").
- `tests/h.js`: every job added its own. Keep ONE: start from the TESTS job's version (it imitates the live backend v10)
  and add whatever the other jobs' tests need from theirs. All `tests/*.js` must use that one file.
- `.gitignore`: one copy with `tests/site-*/`.
- Keep the ROWS "Undo update" button in the UI job's More row (the UI job left a spot for it).
- After the merge: `sw.js` CACHE = `intake-v40`; `backend/Code.gs` VERSION = 11.

## Step 2: fix every confirmed problem
The Claude review's findings are in `review/v40/review-rows-tests.json` and `review/v40/review-photos-speed.json`.
Fix every finding whose `verdict.real` is true. Also look at the `lows` and fix the ones that are simple and safe.
Several findings appear twice (two reviewers); fix once. The most important:
- ROWS: the plan's "mark as sent" must never adopt a row from another person's tab (keep dupeInfo and tab in S.plan;
  adoptRows refuses other-tab rows). Test `tests/v40_rows_app.js` fails today because of this.
- ROWS: auto-send failures: hold the failing box with its error on its card; after 3 in a row PAUSE auto-send until the
  app is reopened (owner decision: do not save autoSend = '0'). Count failures from executeSend's automatic path too.
- ROWS: Undo update must be able to put back a cell that was blank before the update.
- ROWS: a watch-list setup error must not block sheet writes; the photo-row recheck runs under the script lock.
- TESTS: V38-4 dayRows_ must keep the per-tab day rule (MARC's day comes from its separator rows).
- TESTS: BACKEND-M3 pairing limit must not be keyed on a name the caller chooses; keep a global cap too.
- TESTS: run-all.js must report KNOWN-BUG only when the failure matches the known bug, not for any failure.
- TESTS/printPeek (owner decision): without the access code a print check still answers (so the laptop's printer
  program keeps working) but cannot mark the printer online; with the code it can.
- PHOTOS: labelRead uses an undefined `b` (pass the box day in). attachToBox must update the caller's objects (or
  preSort must use the stored copies), so photos are not saved back with box:null.
- PHOTOS: a photo may be deleted from the phone ONLY when Drive has confirmed that exact photo: Drive file names must
  come from the photo's own id (not its position), no position-based guessing in driveSavedIds / legacy purge.
- PHOTOS: the new backend must stay safe for v39 phones (no reusing another box's Drive file for them), and the new app
  must work, without data loss, against the live v10 backend until the backend is updated (feature-check by version).
- SPEED: a sort batch that is never flushed must not make readBox wait forever (timeout/flush on read). Restore read
  ahead while shooting where the job removed it, if the owner's rule allows ("fast mode only while waiting").
- SPEED: lightbox actions on a photo whose blob is not loaded must not save a record without its blob.
- SPEED: debounced card edits: normalise values before saving and before any auto-send; a note edit must still queue
  a re-read.
- SPEED: limit how many item reads start at once after Finish (Apps Script allows 30 at a time across all phones).
- UI: `tests/v40_ui_bar_layout.js` fails: at 320px wide, PHONE CAMERA must stay beside Send. `tests/v40_ui_card_controls.js`
  fails: the main card button must be at least 52px tall.

## Step 3: tests and report
- Add or fix a test for each high finding. Run every test you can (`node tests/<name>.js`; Node-only tests work here).
  Browser tests may fail to start in your sandbox (`spawn EPERM`); say so. Claude will run them all afterwards.
- Write `review/v40/DONE-MERGE.md`: the merge (conflicts and how you combined them), then each finding (job + title):
  fixed how / not fixed why. Commit it.
