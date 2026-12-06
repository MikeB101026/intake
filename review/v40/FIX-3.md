# FIX ROUND 3 for v40 (from Claude). Same rules: no git writes; Claude commits. Owner wants v40 CLEAN before he tests:
# no serious findings left AND the v38 suite done (each test passes, or is retired only with a real owner decision).

Inputs: `review/v40/recheck-2.json` (Claude's check of round 2) and `review/v40/test-run-2.txt` (Claude's browser run).

## A. Claude's findings (recheck-2.json): fix every item with verdict.real true, and the lows.
Most important:
- Expanding another device's card re-uploads its photos, overwrites that row's AV-BJ links and can loop forever. Never
  upload or relink photos for a box this phone did not send; relinking a sent box must never blank links for photos
  that are not on this phone.
- A note edit (typing or a phrase chip) must start a new read again (after the debounce), and the box must not auto-send
  while its note is being edited.
- Card "Update sheet row" updates ONLY that box (`updateRows(id)`; FEATURES-M1). Change r_R1_rehome.js instead.
- '+ Camera' on a sent box: persist photosLinked=false; v39 legacy links must not trigger re-uploads.
- Offline start must still retry interrupted uploads when the connection comes back.
- Boot repair must not read every photo record one by one before the app is ready (do it in the background or batch).
- MARC dayRows_: a late-box separator for the same day must not cut the day short; tests/h.js fake must follow the
  same MARC rule so browser tests cover it.
- sendError cleared when a box is adopted/sent; after a held failure call autoSend() so clean boxes still go out.
- 320px bar: PHONE CAMERA beside Send (tests/v40_ui_bar_layout.js still fails: 791 !== 853 = it wraps to a new line).

## B. Failing v40 tests (must pass): v40_rows_app, v40_rows_update_undo, v40_ui_bar_layout. Read each test.

## C. The v38 suite (g*_*.js, r_R*.js): 37 pass, 74 fail in test-run-2.txt.
Go through EVERY failing one, read the test and its failure text, and do one of:
1. Fix the app so it passes (default: these tests describe real bugs the owner wants fixed; v38 fixed them).
2. Fix the test when it only fails because of how it drives the app (e.g. it taps purge once, but v40 needs "Tap
   again" by owner decision: make it tap twice).
3. Retire it to tests/retired/ ONLY when it checks behaviour an owner decision in review/DECISIONS.md rules out; give
   that decision in the README line. Put g2_purge.js back unless a decision rules it out (fix its taps instead).
Write the list in DONE-FIX-3.md: test -> fixed app / fixed test / retired (decision).
- run-all.js: drop the dead known-map code or make it work; a failing test is FAIL. It must run every test (deadline
  about 30 minutes) and exit 0 only if all pass.

Tests that only grep the source are not enough for the fixes in A: write behaviour tests (browser or the Node fakes).
You cannot run Chromium; reason from the tests. Claude will run everything after. Finish with review/v40/DONE-FIX-3.md.
