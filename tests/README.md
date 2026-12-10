# Intake regression tests

These tests run against this checkout. Node, Playwright, and its Chromium browser are needed for browser tests. The test kit's Playwright installation is here:

```powershell
$env:NODE_PATH = 'C:\Users\wildr\SideProjects\intake-testkit\node_modules'
node tests/run-all.js
```

Run one test with `node tests\<name>.js`. Backend-only tests do not need Playwright. If Playwright's bundled Chromium is unavailable, set `$env:CHROMIUM_PATH` to an installed Chrome executable. `v40_platform_test_app_apart.js` also runs `tools/make_test_build.py` with Python (`python` on the path, or `$env:PYTHON`). The runner executes tests one at a time, reports every test as PASS or FAIL, and exits nonzero if any test fails. Tests in `retired/` are excluded only when their behavior conflicts with an owner decision or the current backend contract; each reason is listed in that folder's README.

Fake backends answer as ONE backend version, never a mix. The live v10 is lib_g1's / lib_g2's / lib_g4's / h.js's faithful fake (or the real 258f790 Code.gs through `lib_g6`); app v40 is in WAIT mode there (it only sends; photos and Update wait). Backend v11 is never faked: `ctl.v = 11` (lib_g1, lib_g2's `makeBackend11`, lib_g4, `$env:BACKEND_V = 11`) answers every sheet request with `backend/Code.gs` itself, box codes on, through `lib_g6.bridge` on the library's own sheet model. `lib_ids.js` runs the app against Code.gs directly (boxes sent through the app; hand edits with the fake sheet's `insertRowsBefore`, `deleteRows`, `moveRow`, `cutRow`, `cutCells`, `copyRow`, `clearCells`, `sortRows`).

The piece count asked as a box starts (Settings → FEATURES, on for workers) is off in tests: `h.js` and `lib_loop_oldphones.js` set `askPieces` to `0` on a phone that never had it set (`lib_loop_oldphones.js` also the old version's copy's own `intake-v39:askPieces`). A test that needs it passes `askPieces: true` (or `null`: a new phone, nothing set) or turns it on in the page; the `v40_pieces_*`, `v40_old_copy_pieces*` and `v39_main_pieces*` tests do.

App v39 itself with the piece count added back (live after the rollback of Dec 9 2026) is built by `tools/make_v39_main.py` (git 258f790's page with the old version's copy's piece count only; its sw.js, manifest and icons as they were): `lib_loop_oldphones.js` serves it as `phone(W, { app: 'v39main' })`, against the live v10 with `world({ v: 10 })`; `v39_main_build.js` checks the build (Python needed, as for `v40_old_copy_build.js`). `t00_smoke.js` runs on it with `$env:REPO` set to the build's folder.

Fast labels (Dec 9 2026): `backend-v39/Code.gs` is the live v10 (258f790's Code.gs) with a box's labels queued in its Send and a print helper side that never waits for the script lock; the build also turns automatic printing on by default and sends each box's labels with its row. `world({ v: 10, v10file: 'backend-v39/Code.gs' })` runs that file as the live v10 (without `v10file`, 258f790's as before). `v39_print_backend.js` (Code.gs on the lib_g6 fakes, a script lock with real holders) and `v39_print_app.js` (the built app against it, then against 258f790's) check it (review, 9 Dec 2026: a box whose set doesn't fit is answered `full` and never printed label by label; a job's cache marks go a minute after it left the queue; `backend-v39/DEPLOY.md`: all three deployments on one version). Like the other `v39_*` tests, they are run by name, not by `run-all.js`.

`lib_g6` records cell changes during each request, including reads and refusals. It checks the device's log, the requested or placed row, authorized columns, and new copies of a box code. Test-driven office edits are tracked separately. The simulated last-instant move must still produce the documented `MOVED` response. The legacy fake backends check their sheet model for changes to the request's log, row and fields. A breach prints `FAIL invariant …` and fails the test.
