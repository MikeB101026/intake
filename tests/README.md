# Intake regression tests

These tests run against this checkout. Node, Playwright, and its Chromium browser are needed for browser tests. The test kit's Playwright installation is here:

```powershell
$env:NODE_PATH = 'C:\Users\wildr\SideProjects\intake-testkit\node_modules'
node tests/run-all.js
```

Run one test with `node tests\<name>.js`. Backend-only tests do not need Playwright. If Playwright's bundled Chromium is unavailable, set `$env:CHROMIUM_PATH` to an installed Chrome executable. The runner executes tests one at a time, reports every test as PASS or FAIL, and exits nonzero if any test fails. Tests in `retired/` are excluded only when their behavior conflicts with an owner decision or the current backend contract; each reason is listed in that folder's README.
