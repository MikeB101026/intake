# Running a v40 job in Codex Cloud (read after RULES.md; it overrides RULES.md where they differ)

- You run in a Linux cloud container on a branch `v40/<job>`. A builder already started this job on the PC and was
  stopped after ~10 minutes: its partial, uncommitted work is the last commit "WIP <JOB>" on this branch. Check it
  (`git show --stat HEAD`), keep what is right, fix or redo what is half done, and finish the job.
- The v38 branch is not a folder here. Read it with git: `git fetch origin claude/no-lost-photos-v38` then
  `git show FETCH_HEAD:index.html`, `git show FETCH_HEAD:backend/Code.gs`, `git show FETCH_HEAD:tests/<file>`.
- Test kit: `review/v40/testkit/` in this repo (the v38 tests, patched: ports 18790-19790, REPO env var, line endings).
  Run: `cd review/v40/testkit && REPO=$PWD/../../.. node t00_smoke.js`. It needs `playwright` with Chromium; if it is
  not installed and you cannot install it, say so in your DONE file and rely on careful reading plus the parse check.
- Paths in the job files that start with `C:\Users\wildr\...` mean the places above.
- You may commit your work on this branch (one or more commits). Do not push to any other branch. Do not touch `main`.
