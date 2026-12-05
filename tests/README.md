# Intake regression tests

These tests run against this checkout. Node, Playwright, and its Chromium browser are needed for browser tests. The test kit's Playwright installation is here:

```powershell
$env:NODE_PATH = 'C:\Users\wildr\SideProjects\intake-testkit\node_modules'
node tests/run-all.js
```

Run one test with `node tests\<name>.js`. Backend-only tests do not need Playwright. If Playwright's bundled Chromium is unavailable, set `$env:CHROMIUM_PATH` to an installed Chrome executable. The runner executes tests one at a time, prints a PASS/FAIL/KNOWN-BUG table, and exits nonzero for an unrecognized failure. Known bugs name their matching finding ID in the output. Tests in `retired/` are excluded and have a one-line reason in that folder's README.
