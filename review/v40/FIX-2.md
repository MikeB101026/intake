# FIX ROUND 2 for v40 (from Claude). Same rules as MERGE-NOTE.md: no git writes; Claude commits.

Two checks of your merge came back:

1. `review/v40/recheck-1.json`: Claude's re-check. Fix every item whose `verdict.real` is true (kind `notFixed` = an
   earlier finding still not (fully) fixed; kind `new` = a new bug, several from how SPEED and PHOTOS met in the merge).
   Also the `lows` where simple. Most urgent:
   - Boot repair writes photo records WITHOUT their blob back to IndexedDB, which erases photos on the phone. Any code
     that saves a photo record must keep its blob (or not save). Never write a blob-less record over a real one.
   - The cached backend version is never refreshed, so the v11 exact-Drive-ID path never turns on for existing phones;
     and dropping the legacy fallback re-uploads every v39-linked box at the first v40 start. Fix both without ever
     deleting a photo Drive has not confirmed.
   - Item reads after Finish are now serialized one at a time across the device: allow a small number in parallel
     (e.g. 3-4), not 1 and not unlimited.
   - renderPlan must not offer "mark as sent" for another person's tab (name that tab instead); catch adopt errors and
     show them; refuse when tab info is missing; fix the `person?s` text.
   - A failed automatic send must NOT set status 'error' / readError (that triggers paid re-reads): keep status 'read',
     store `sendError`, show it on the card, hold the box.
   - watchStop_ must not throw (fall back to WATCH_START); only the 'watch' reply reports a watch-list error.
   - dayRows_ MARC day rule, and the CSS: `.card-actions .btn` outranks `.card-primary` (button is 48px, must be 52px).

2. `review/v40/test-run-1.txt`: Claude ran every test in a real browser (you cannot). Results:
   - Failing v40 tests (must all pass): v40_photos_upload_all, v40_rows_app, v40_rows_repeat_handling,
     v40_ui_bar_layout (at 320px PHONE CAMERA must sit beside Send), v40_ui_card_controls (52px).
   - The v38 suite (g*_*.js, r_R*.js): 31 pass, 80 fail. `r_R1_rehome.js` passed before the merge and fails now: a
     regression, fix it. For the others: when a test checks something a v40 job says it fixed (its finding id in
     run-all.js's `known` map or in a DONE-*.md), make the app pass it. When a test checks v38-only behaviour that v40
     deliberately does differently (owner decisions in review/DECISIONS.md), move it to tests/retired/ with a one-line
     reason. Read the failure text in test-run-1.txt; the tests themselves show exactly what they expect.
   - run-all.js: the `known` map must again mark tests that fail only because of a bug v40 does NOT fix as KNOWN-BUG
     (the test prints `KNOWN-BUG <id>` itself, or the runner matches its expected failure text), so the table shows
     real regressions as FAIL. Raise the suite deadline so every test runs (about 25 minutes is fine).

You cannot launch Chromium, so reason from the test code and the failure text. Claude will run the suite again after.
Write `review/v40/DONE-FIX-2.md`: each item fixed how / not fixed why, and which tests you expect to pass now.
