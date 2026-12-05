# MERGE NOTE (from Claude; overrides JOB-MERGE.md where they differ)

Your sandbox cannot write `.git`, so Claude did the git part of Step 1. Branch `v40` now has all five jobs merged
(commits "Merge v40 job tests/rows/photos/speed/ui"). Do NOT run git commands that write (merge, commit, add, checkout,
stash, reset). Reading is fine: `git log`, `git diff`, `git show origin/job/<job>:<file>`. Claude will commit your work.

Left for you in Step 1:
- Conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) remain in `index.html` (from the speed and ui merges, so some may
  be nested) and `backend/Code.gs` (photos merge). See `tests/_merge/CONFLICTS.txt`. Resolve every one by combining both
  sides; compare with each job's own file via `git show origin/job/<job>:index.html` and its DONE-<JOB>.md. When you are
  done, `grep -n '^<<<<<<<\|^=======$\|^>>>>>>>' index.html backend/Code.gs` must print nothing.
- Test helpers: `tests/h.js` and `tests/lib_g6.js` are the TESTS job's versions. The other jobs' versions are in
  `tests/_merge/<job>-h.js` and `tests/_merge/rows-lib_g6.js`. Fold what their tests need into the one `tests/h.js`
  (and `lib_g6.js`), make every `tests/*.js` work with it, then delete the `tests/_merge/` folder.
- Then do Step 1's last bullets (sw.js CACHE `intake-v40`, backend VERSION 11), Step 2 and Step 3 of JOB-MERGE.md.
  Write `review/v40/DONE-MERGE.md` but do not commit it.
