# JOB TESTS: a test suite for today's app, plus small backend fixes

Read `review/v40/RULES.md` first.

Part 1, tests (main job):
- Bring the v38 regression suite into THIS repo as `tests/` so it runs against today's code (v39 + live backend v10):
  start from the patched kit at `C:\Users\wildr\SideProjects\intake-testkit\tests-v38` (h.js already uses ports
  18790-19790, reads REPO, and handles Windows line endings; keep those). The fake backend in h.js must answer like
  the LIVE backend v10 in `backend/Code.gs` (tabs, MARC, dupeInfo across tabs, MRK/MBS print tags), not like the v38
  branch's backend.
- Sort every v38 test into: (a) passes on today's code, (b) fails because today's code still has that bug (keep it,
  mark it `KNOWN-BUG` with the finding id from review/verified.json if one matches), (c) tests v38-only behaviour that
  no longer applies (move to `tests/retired/` with a one-line reason).
- Add tests for v39 behaviour the suite does not cover: a device linked to MARC writes to the MARC tab; a repeat found
  in the other person's tab is refused with dupeInfo; print jobs carry MRK/MBS.
- `tests/run-all.js` (Node, works on Windows, no bash) runs everything and prints a PASS/FAIL/KNOWN-BUG table.
  Tests must not depend on each other and may run one after another in under 15 minutes total.
- `tests/README.md`: how to run (NODE_PATH to `C:\Users\wildr\SideProjects\intake-testkit\node_modules`).

Part 2, small backend fixes in backend/Code.gs:
- BACKEND-M2: printPeek must not let anyone without the access code make the printer look online.
- BACKEND-M3: outsiders must not be able to block linking new devices (limit per caller, not one shared limit).
- BACKEND-M5: a printer wait (printWait) must not hold one of Google's 30 parallel slots for 25 seconds; shorten it.
- V38-4: older days list all their rows, not only the last 500 sheet rows.
- V38-9: write `backend/DEPLOY.md` for this backend: how to update all three deployments to one new version, how to
  check each address, how to roll back. Do not mention any secret values.

Do not edit index.html (other jobs are changing it).
