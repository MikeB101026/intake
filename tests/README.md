# Intake regression tests

These tests run against this checkout. Node, Playwright, and its Chromium browser are needed for browser tests. The test kit's Playwright installation is here:

```powershell
$env:NODE_PATH = 'C:\Users\wildr\SideProjects\intake-testkit\node_modules'
node tests/run-all.js
```

Run one test with `node tests\<name>.js`. Backend-only tests do not need Playwright. If Playwright's bundled Chromium is unavailable, set `$env:CHROMIUM_PATH` to an installed Chrome executable. `v40_platform_test_app_apart.js` also runs `tools/make_test_build.py` with Python (`python` on the path, or `$env:PYTHON`). The runner executes tests one at a time, reports every test as PASS or FAIL, and exits nonzero if any test fails. Tests in `retired/` are excluded only when their behavior conflicts with an owner decision or the current backend contract; each reason is listed in that folder's README.

Fake backends answer as ONE backend version, never a mix: the live v10 (photo saves upload the first 15 and rewrite AV–BJ with them, reply `{links}`; update ignores `expectCells`) or v11 as in `backend/Code.gs` (every photo uploaded, links added beside the old ones, reply `{links, saved}`; update checks `expectCells`). `h.js`'s default backend and `lib_g4.js` are v10 unless asked; `$env:BACKEND_V = 11` runs a `lib_g4`/`lib_g5` test against v11 (`v40_tests_g4_v11.js` does that for the tests where the versions differ). `lib_g6.js` runs the real `Code.gs` (and `g6_photos_all.js` also the live v10 one from git).
