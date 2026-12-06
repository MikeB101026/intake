# Astra cloud jobs for v40 loop 1 (from Claude)

Read first: `review/v40/RULES.md`, then `review/v40/CLOUD.md` (cloud rules; they override RULES.md), then this file, then
your job below. Background: `review/v40/SPEC-8.md` (the box-code design), `review/v40/DONE-FIX-8.md`,
`review/DECISIONS.md` (owner decisions), and what loop 1 did so far: `review/v40/loop/DONE-L1-B1.md`, `DONE-L1-B2.md`,
`DONE-L1-B6.md`.

## The loop's rule

A bug exists only when a test fails because of it. A fix is done only when that test passes and no test was weakened.
Each finding in `review/v40/loop/astra/batch-N.json` was confirmed by two checkers and has a red test in
`review/v40/loop/astra/red/` (file name = the json's `redTest` file name; helpers are `redlib_<lens>.js`). Paths in the
json that start with `C:\Users\wildr\SideProjects\fable-r8\tests\` mean `review/v40/loop/astra/red/`; other
`C:\Users\wildr\...` paths are notes from the PC and are not here.

## Running tests in the cloud

- Browser tests: `CHROMIUM_PATH=/usr/bin/chromium REPO=$PWD node tests/<file>.js`. The full suite:
  `CHROMIUM_PATH=/usr/bin/chromium JOBS=4 node tests/run-all.js` (every test must PASS). Smoke:
  `cd review/v40/testkit && CHROMIUM_PATH=/usr/bin/chromium REPO=$PWD/../../.. node t00_smoke.js`.
- Two red tests contain Windows paths; change only those paths (never an assertion).
- Re-run alone any test that timed out before you judge it.

## Decisions already taken (the owner may change them later)

- Old apps on backend v11 (no cv, or cv below 40) get v10's answers; the app sends cv 40 (done in batch 1).
- Contents: every inside photo is on a contents line or flagged, and such a box waits for a check (done in batch 6).
- Anything else that needs an owner choice: take the SAFEST default (pause and ask rather than write; keep a photo
  rather than purge; refuse rather than guess a row), make it easy to change, and list it in your DONE file.

---

## JOB FIX (branch v40/loop): batches 2, 3, 4, 5, 7, 8, one after another

Batch 2 (`45777c7`, the WIP commit) was fixed on the PC and its suite passed (237 PASS), but it was cut off before its
review. Batch 6 (reads) is merged (`fadf2c6`). For each step below, in this order:

1. **Batch 2 review.** Read `git show 45777c7` and `astra/batch-2.json`. Try to break the fix: run variants of each
   scenario its tests do not cover (another day, WAIT / v10, another phone's card, a typed card, after a reload, a lost
   answer, the office editing in between). Also check that no existing test was loosened. Each real problem gets a red
   test, then a fix. Write `DONE-L1-B2-REVIEW.md`. Commit.
2. **Batches 3, 4, 5, 7, 8**, one at a time, in that order. For each batch N:
   - Copy every red test of `astra/batch-N.json` (findings and dupes) into `tests/` as `tests/v40_loop_<slug>.js`
     (helpers as `tests/lib_loop_<lens>.js`; fix only names and require paths). Each must FAIL first for its stated
     reason. If a test asks for behaviour no rule requires, do not change it: list it under "not fixed" with why.
   - Fix the cause (spirit of SPEC-8: content never chooses a row; pause and ask when unsure). Write a red test first
     for each `extra` gap in the json, then fix it.
   - All batch tests, the full suite and the smoke test pass. Never weaken, skip or delete an existing test; if one
     encoded the bug, change it only with the rule that requires the new behaviour, and say so.
   - Write `review/v40/loop/DONE-L1-B<N>.md` (what was wrong, what changed with file:line, decisions, tests added or
     changed and why, suite result) and save the suite output as `review/v40/loop/run-L1-B<N>.txt`. Commit:
     `v40 loop 1 batch N: <summary>`.
   - Batch 8 is different: its findings are holes in the test suite, not app bugs. Add each gap test as
     `tests/v40_loop_<slug>.js` (it must pass on the fixed app and fail with the planted bug its json describes) and fix
     the harness blind spots it names. If a stronger check fails, the app has a bug: fix the app, never the check.
3. Finish with `review/v40/loop/DONE-L1-ASTRA.md`: one line per batch (fixed, not fixed and why, decisions).

---

## JOB FUZZ (branch v40/fuzz): finish the five invariant fuzzers

The fuzzers are in `review/v40/loop/astra/fuzz/` (with their old saved failures in `fuzz/fuzz-found/`). `rows` and
`reads` are finished and audited. `photos` and `send` were ported to the box-code app but not audited. `monkey` was
built for the code before round 8 and not ported. Copy all ten files into `tests/` (names stay `v40_fuzz_<key>.js` and
`lib_fuzz_<key>.js`). Each file's header says what it does and how to run it (`FUZZ_SEEDS`, `FUZZ_STEPS`,
`FUZZ_REPLAY`, `FUZZ_SKIP`).

1. Port `monkey` to the box-code app: it must reach the new card states (CHECK, GONE, DUP, OTHER LOG, LEGACY, typed,
   WAIT) by seeding its day from the real Code.gs (see `tests/lib_ids.js`) and making office edits. Add the invariant
   "a double tap on any new button does not run its action twice".
2. Audit `photos` and `send` as an adversary. Find invariants that read the app's own state instead of ground truth, or
   that are evaluated zero times. Plant 3 realistic bugs in a scratch copy of the code (outside the repo) and make sure
   each is caught. Fix the fuzzer until it catches them. Never change `index.html` or `backend/Code.gs` in this job.
3. Each default run must end in under 60 s and behave the same 3 times in a row. If known bugs (the batch files list
   them) make a fuzzer fail, give the `FUZZ_SKIP` list that makes its default run pass, and list those bugs.
4. Run a long session (30+ seeds, every backend mode). Re-run each failure 3 times. Save each deterministic one as
   `tests/fuzz-found/<key>-seed<n>-<invariant>.json` and decide: a real app bug (name the cause in the code) or a
   harness mistake (fix the harness).
5. Write `review/v40/loop/DONE-FUZZ.md`. Commit.

---

## JOB REVIEW (branch v40/review): an independent check of what loop 1 already fixed

Batches 1 (`c6ed022`, `3b29244`), 6 (`d7c638d`, `756d74d`), the batch-2 WIP (`45777c7`) and the merge (`fadf2c6`).
Earlier rounds of this project show that each fix tends to create a new serious bug next to it. Hunt for:
- bugs these commits introduced: wrong-row writes, photos erased, a box sent twice or never, hangs, paid read loops,
  states with no way forward, v39 or v10 or WAIT broken;
- findings these batches claim fixed that still fail in a variant of their scenario.

Probe by RUNNING the app. Each finding gets a red test `tests/red_review_<slug>.js`. It must be self-contained, in the
style of the existing tests, fail 3 of 3 on its assertion in under 60 s, and assert the correct behaviour, so a correct
fix turns it green. Do NOT change any other file. Write `review/v40/loop/REVIEW-L1.md`: per finding, severity, scenario,
cause with file:line, and the red test. Commit only the new red tests and that file.
