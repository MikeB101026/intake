# v40 build rules (every job reads this first)

You are one of five builders working AT THE SAME TIME on separate copies of this repo. Your job file says which
improvements are yours. The owner's decisions are in `review/DECISIONS.md`; the checked findings (what is wrong, where,
and the agreed change) are in `review/verified.json` (per-finding: `change`, `note`) and `review/plan.json` (merged items,
by id). Read the entries for YOUR ids before changing anything. Context about the app: `review/REVIEW-BRIEF.md`.

## Hard rules
- Change only what your ids need. Other builders edit the same files in parallel; keep each change local to the
  functions involved. Do NOT reformat, re-indent, rename or move code you are not changing. No drive-by cleanups.
- Do NOT bump the version (`sw.js` CACHE stays `intake-v39`; the merger makes it v40). Do NOT commit, push, or run git
  commands that change history. Do NOT deploy anything or call any network address (no backend, no Anthropic, no npm).
- The app stays one static `index.html` + `sw.js` + `manifest.webmanifest`; the backend stays `backend/Code.gs`.
  Keep the existing code style: compact JS, short comments in plain words saying WHY, no new libraries.
- The live backend is v10 (Apps Script). Backend changes must keep working with phones still on app v39 until they
  update (old request shapes keep their old answers).
- Nothing may lose a box or photo, or write a sheet row twice. Rows can be edited by hand in the sheet at any time.
- The unmerged branch with v38 fixes is checked out read-only at `C:\Users\wildr\SideProjects\700-islands-intake-v38`.
  Where a V38 id is yours, read how v38 solved it and port the idea onto today's code (v39 added per-person tabs, MARC,
  MRK/MBS label tags, cross-tab duplicate checks; keep all of that).

## Tests
- Test kit: `C:\Users\wildr\SideProjects\intake-testkit\tests-v38` (the v38 regression tests, patched to run here).
  Run one test against YOUR copy: in that folder,
  `NODE_PATH=..\node_modules REPO=<your repo folder> node <test>.js` (prints PASS/FAIL). `t00_smoke.js` must PASS.
  Many v38 tests describe v38 behaviour and may fail on v39 code; use the ones that match your ids as guides.
- NEVER use network ports 8000-9999 (a live service on this PC uses 8790). The kit already uses 18790-19790.
- Add new tests for your changes in `tests/` of YOUR copy (copy `h.js` from the kit; same style, one file per behaviour,
  name `v40_<job>_<what>.js`). Each must PASS on your copy.
- Finally check the app script parses: `node -e "const s=require('fs').readFileSync('index.html','utf8');new Function(s.match(/<script>([\s\S]*)<\/script>/)[1])"`.

## When done
Write `review/v40/DONE-<JOB>.md`: per id, what you changed (function names), what you did NOT do and why, the tests you
added and their results, and anything the merger must know (places where you touched code another job may also touch).
Your final message: one line "DONE <JOB>" plus that file's summary.
