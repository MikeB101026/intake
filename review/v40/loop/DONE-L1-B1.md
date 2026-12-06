# DONE loop 1, batch 1: backend (Code.gs)

Branch `v40-loop`, one commit. Nothing pushed or deployed. Full suite: **216 PASS, 0 FAIL** (`run-L1-B1.txt`), and
`review/v40/testkit/t00_smoke.js` passes. Every red test of the batch failed here first, for its stated reason, and
passes now. No existing assertion was weakened, and no test was skipped or deleted.

## What was wrong, and what changed

### 1. v39_gone (high): old phones on v11 got answers they don't know

**What was wrong.** Backend v11 gave every app round 8's new append answers: `gone`, `twoRows`, `elsewhere`, and
`placed: []` with `again` and `cells`. App v39 sends no `cv`. The round-7 test build (c75b5d6, the owner's test phone)
sends `cv: 39`, the same value the round-8 app sent. Both apps read only `placed`. They said "✓ Box is in the sheet
(rows Infinity–-Infinity)", wrote nothing, and with auto-send on they sent the same append about 85 times in 4 s.

**What changed.**
- `index.html:2294-2296` adds `SEND_CV = 40`. Both append calls (`index.html:2248` and `2383`) now send `cv: SEND_CV`.
  The round-8 app is now the only one that says it knows the new answers.
- `backend/Code.gs:973`: `old = !(cv >= 40)`.
- `Code.gs:975`, `said()`: an old app gets v10's answer shapes. That means no `ids`, `gone`, `twoRows` or `elsewhere`,
  and a repeat's answer has `placed: []`, as on v10 (`Code.gs:991`).
- `againIds_` (`Code.gs:1102` onward), for an old app:
  - **again:** the entry is `{id, row, stamp}`. It has no `cells` and no `again` flag.
  - **Own code on an emptied row:** the code is taken off, read back (see 3) and the box is written again as a new row.
  - **Row deleted (stamped cache entry), or a pre-codes entry that no longer matches:** the box is written again, as
    v10 does.
  - **Two rows carry its code:** an error text the old app shows in red. "Not sent: rows N and M of the sheet both carry
    the box code of X (a row copied by hand?). Delete the extra row in the sheet, then send again." It is checked
    before anything is changed for any box of the send (`Code.gs:1105`).
  - **Its row is in another log (only with a retry flag, which old apps never send):** an error text (`Code.gs:1128`).

The round-8 app (cv 40) keeps every new answer unchanged.

### 2. reused_row_links (medium), with its dupe emptied_row_links

**What was wrong.** `appendRows_` takes a row whose A–G the office emptied as free. It overwrote that row's old box
code but left the old box's photo links in AV–BJ. `photosId` then adds the new box's links beside the old ones.
`dayRows` and `linkIds` then showed the old box's photos as the new box's photos.

**What changed.** `Code.gs:1025-1028`: before the cells are written, link formulas in AV–BJ of the rows being written
are cleared. Values typed there by hand stay (owner choice below).

### 3. code_clear_race (low): writes that only clear a code were not read back

**What was wrong.** Claim release, claim keep and the resend (fresh) clear of an emptied row's code wrote `''` by row
number with no read-back. A row inserted by hand in that instant wiped the neighbour's code, the answer was ok, and
nothing went into ROWLOG.

**What changed.**
- **New `codesCheck_` (`Code.gs:652`).** After any such write it flushes and reads the code column again. It checks
  that the codes meant to change are where they belong now, and that no other box lost its code.
  - If they are, it returns the fresh column.
  - If not, the write missed its row. It works out by how many rows things moved: from where the meant code's rows went,
    or else from how many rows the column gained or lost.
  - The code that the write took off another row then goes back, and only when that row's code is gone from the sheet.
  - The answer is MOVED with a ROWLOG line, which says "put back …" or "lost …".
- **Where it is used:**
  - claim release (`Code.gs:805`);
  - claim keep (`Code.gs:815`): the kept row must be the one holding what was shown, and the answer gives its current
    row;
  - attach's clear of the box's old code (`Code.gs:843`);
  - `againIds_`'s emptied-row clear (`Code.gs:1121`);
  - the code `againIds_` writes onto a pre-codes row (`Code.gs:1145`). If that write misses, the new code comes off
    again, the neighbour's code goes back, and the answer names the row that really carries the code.
- **Result in the red test.** In all 3 cases the neighbour (ANNA) keeps its code, and the answer is also MOVED with a
  ROWLOG line.

### 4. Extra gap: the round-7 build (c75b5d6) on v11

It sends `cv: 39`, so a fix keyed on "no cv" would have missed it. It is covered by the `cv >= 40` line in item 1.

New test `v40_loop_old_apps_rows`:
- **r7, lost answer then row deleted:** was "✓ … Infinity" plus 41 appends in 4 s. Now the box is written once and shown
  at that row.
- **r7, lost answer then row emptied:** same.
- **v39, lost answer then row copied:** was "✓ … Infinity" plus 84 appends. Now it shows the red error and nothing is
  written.

r7 binds a copied row itself (by exact cells), so it never sends in that case. v39 is the app that reaches `twoRows`.

### 5. Extra gap: an append cut off part-way

**What was wrong.** An error after A–H were written, before the codes, left a row with no code and no cache entry, so a
vendor-name box was written twice on the retry. A row inserted by hand between the two writes put the code on the
neighbour's row. The retry then answered "again" with the neighbour's row, and the neighbour (another phone's box) had
lost its code. A delete gave "gone" for a row that is in the sheet. The new test `v40_loop_append_cut` covers these
cases for v40 and v39; it was red on HEAD.

**What changed.**
- **Pend mark (`Code.gs:1017-1023`).** Before a group's rows are written, each box gets a cache mark: `pend`, with the
  row being written and the exact A–G being written. The normal end of the append replaces it.
- **Retry with a pend mark (`againIds_`, `Code.gs:1132-1150`):**
  - Nothing of it is in the sheet (that row is free and has no code): it is written now.
  - That row holds exactly what was written and has no code: it gets its row back, and the row gets its code (read
    back).
  - Its code is on its own empty row: the code comes off, and the box is then found as above.
  - Anything else: v40 gets "gone" (pause, ask the operator). An old app gets it written again, as v10.
- **Read-back mismatch (`cutStart_` `Code.gs:1067`, `cutOff_` `Code.gs:1078`, called at `Code.gs:1038`):**
  1. Just before writing, a small read of the code column 20 rows around the rows is kept.
  2. On a mismatch, the shift is the one count that puts every box's cells on a row holding exactly what was written.
     If no count does, or two do, the shift is treated as unknown.
  3. A code this send wrote onto a row that is not its box's gets back the code that row had. If the shift is unknown,
     the code is only taken off.
  4. Each box's pend mark is pointed at where its cells went.
  5. A ROWLOG line is written, then the old "didn't read back" error.
- **Write order kept: A–H, then codes.** Writing the codes first would turn a hand insert between the two writes into
  an overwrite of the row that slides down. A misplaced code can be put right; an overwritten row cannot.

### 6. Critic's two extra sites

Attach's old-code clear, and the code written onto a pre-codes row, are both covered by `codesCheck_`.

New test `v40_loop_code_write_race`:
- **(b) pre-codes row:** was red on HEAD. The code landed on the neighbour's row and the answer gave the box that row.
- **(a) attach:** a guard; HEAD only reported MOVED there. The neighbour now keeps its code.

## Decisions taken (safest defaults; easy to change)

1. **Where "new answers" start.** `SEND_CV = 40` in the app; old means `cv < 40` (one comparison, `Code.gs:973`). A
   later app that knows the answers sends 40 or more.
2. **Old apps, two rows / another log.** The error stops the whole send. Other boxes in the same send wait until the
   extra row is deleted. Nothing is guessed.
3. **Old apps, again.** `{id, row, stamp}`: the extra `stamp` is kept, as spec 2.3c keeps it on written rows. Old apps
   ignore it.
4. **Stale links on a reused row.**
   - Link formulas are cleared, and plain values typed by hand stay.
   - The emptied box's Drive files are not deleted; only their sheet links go. That box's phone has it as gone, and
     purging needs an `ok` box, so its photos stay on the phone.
   - The alternative (skip a row that still holds links, in `nextFree_`) is a one-place change.
5. **Restore only where certain.** A neighbour's code is put back only when the shift is known and that code is gone
   from the sheet. Otherwise the answer is only MOVED, with ROWLOG naming the lost code.
6. **Cut-off append.**
   - v40 gets a pause ("gone") whenever the pend row does not hold exactly what was written. It is never written a
     second time.
   - Old apps get v10's behaviour, written again (owner decision for old apps).
   - The cut-off append still answers the old "didn't read back" error, now with a ROWLOG line.
7. **`CUT_NEAR_ = 20`.** A hand insert or delete of more than 20 rows at that instant is not put right; it is only
   reported.

## Tests

**Added. Batch red tests, copied with only their names and paths changed:**
- `v40_loop_v39_gone`
- `v40_loop_reused_row_links`
- `v40_loop_code_clear_race`
- `v40_loop_emptied_row_links`
- `lib_loop_oldphones.js`, the copied `redlib_oldphones.js`

**Added. New tests, each red on HEAD unless marked as a guard:**

| Test | Covers |
|---|---|
| `v40_loop_old_apps_rows` | browser: r7 deleted and emptied rows, v39 copied row |
| `v40_loop_old_shapes` | backend: old answer shapes, for no cv and for cv 39 |
| `v40_loop_append_cut` | errors and hand edits at each write; v40 and v39 retries |
| `v40_loop_code_write_race` | (b) red; (a) guard |

**Added. The critic's guards, copied:**
- `v40_loop_guard_readonly_ops` and `v40_loop_guard_upload_shift`: names only.
- `v40_loop_guard_again_code`: `cv: 39` → `cv: 40`. Its phone A is the round-8 app (it sends `retry`, which only round 8
  sends), so it now sends cv 40, as decided. Its assertions are unchanged, and it passes on HEAD and here.

**Changed.** `tests/v40_ids_backend_append.js`: `cv: 39` → `cv: 40` in its sends; no assertion changed. It tests the
round-8 app's answers (`retry`, `fresh`, `gone`, `twoRows`, `elsewhere`). Under the owner decision only cv ≥ 40 gets
them, and cv 39 is the round-7 build.

**Not changed, still correct.** These send `cv: 39` to model v39 appends that simply write a row, and old shapes don't
change that:
- `lib_ids.js` `other()`, which uses only `row` and `stamp`
- `r_R3_lost_edit`, `v40_rows_legacy_try`, `v40_rows_backend`, `v40_ids_backend_versions`, `v40_ids_versions_a`

**Suite.** `JOBS=6 node tests/run-all.js`: **216 PASS, 0 FAIL** (313 s). `t00_smoke` (testkit) PASS. The app script
parses. No `tests/site-*` folders are left.

## Second pass

Two reviewers (regress, tests) reported 7 findings on c6ed022. Each red test was run 3 times on c6ed022 and its code
path read before anything changed. All 7 are real; none was rejected. Full suite: **224 PASS, 0 FAIL**
(`run-L1-B1-2.txt`; 216 before, plus the 8 tests below), and `t00_smoke` passes. No existing test was changed.

### Findings

| Slug | Kind | Check on c6ed022 | Verdict | What was done |
|---|---|---|---|---|
| `pend_row_taken` | regression, medium | FAIL 3/3: all three cases answer `gone` for a box that never reached the sheet | real | fixed (1) |
| `cut_written_twice` | regression, medium | FAIL 3/3: CORA on rows 104 (no code) and 105 | real | fixed (2) |
| `cut_code_copied` | regression, medium | FAIL 3/3: OTTO's code on rows 101 and 102, v40 and v39 | real | fixed (3) |
| `sep_code_race` | not fixed, low | FAIL 3/3: OTTO's code wiped, plain success, empty ROWLOG | real | fixed (4) |
| `links_codes_off` | not fixed, low | FAIL 3/3: BRUNO's row links 2 of ALMA's files | real | fixed (5) |
| `reused_rows_two` | test gap, medium | PASS 3/3; FAIL on plant `p3_links_first_row` | real | kept as a suite test |
| `app_cut_retry` | test gap, high | PASS 3/3 (browser); FAIL on plants `p4_cut_changed_written` and `p2_app_cv39` | real | kept as a suite test |

Each red test is now `tests/v40_loop_<slug>.js`. Only its file name and its `NAME` line changed. Every
`tests/red_review_b1_*.js` file is gone.

### What changed (backend/Code.gs only)

1. **pend_row_taken: the mark after an error says what reached the sheet.**
   - The writes of a group are now in a `try` (`Code.gs:1033-1050`): `cutStart_`, the link clear, the A–H write, the
     box-code write and the flush. The `try` also covers `cutStart_`: a read error there left the mark too.
   - On an error, the `catch` calls the new `pendCut_` (`Code.gs:1123`) and rethrows. If the sheet can't be read then
     either, the mark stays as it was: the safe side, a pause.
   - **Nothing of the box near its row** (no row with exactly its cells, none with its code): the mark is removed, so
     the retry writes the box. This covers a row taken later by another phone or typed by hand, and an emptied row
     whose old code stays in BK.
   - **Its row holds exactly its cells, with no code or its own:** the mark points there, as before.
2. **cut_written_twice: never a mark on a row the box's cells left.** `cutOff_` now hands every box to `pendCut_`
   (`Code.gs:1111`), not only when one shift fits the whole send.
   - **The box's row:** the send's shift, when one fits. Otherwise its own row if that row holds exactly its cells. Otherwise
     the one row within `CUT_NEAR_` that does.
   - **That row has no code or its own:** the mark points there, so the retry gets the row back (CORA: row 104).
   - **Anything else** (no such row, two such rows, or that row carries another code): the mark is `left`.
     `againIds_` (`Code.gs:1180-1181`) treats `left` as neither "nothing reached the sheet" nor "the same row". So v40
     gets `gone` (a pause), never a second row. An old app gets it written again (owner decision for old apps, as v10).
3. **cut_code_copied: a code goes back only if it is gone from the sheet.**
   - `cutOff_` reads the code column (`readIds_`).
   - A code from the row `d` rows away is put back only when it is no longer anywhere in the sheet, or is one of this
     send's stamps (`Code.gs:1106`).
   - A row inserted right at the row being written came from nowhere: it gets no code. This is the same guard
     `codesCheck_` has, and decision 5 again.
4. **sep_code_race: a separator's code clear is read back.**
   - `sepRow_` (`Code.gs:943`) writes the code column only when the row carries a code. It no longer writes on every
     new day.
   - It then calls `codesCheck_`. If a row inserted or deleted by hand in that instant sent the clear onto another box's
     row, that box gets its code back, and the answer is MOVED with a ROWLOG line. The phone's retry then writes the
     box once.
   - Its "ok" test is "one row fewer carries the old code", not "no row does". A copied row with the same stale code
     elsewhere would otherwise make every new day's first append MOVED.
5. **links_codes_off: stale links are cleared with box codes off too.**
   - The stale-link clear moved out of `if (idsOn)` (`Code.gs:1035-1039`). It doesn't depend on codes.
   - v11 before `setup()` gives the round-7 build's box only its own links, as live v10 did.
6. **Small guard on the same lines.** `cutOff_`'s and `pendCut_`'s row reader gives an empty row past the sheet's last
   row (`BLANK7_`, `Code.gs:1082`). Before, `exact_` of a missing row was true, so a shift onto rows that don't exist
   could "fit".

### Tests added

- **The 7 reviewers' tests, moved:**
  - `v40_loop_pend_row_taken`
  - `v40_loop_cut_written_twice`
  - `v40_loop_cut_code_copied`
  - `v40_loop_sep_code_race`
  - `v40_loop_links_codes_off`
  - `v40_loop_reused_rows_two`
  - `v40_loop_app_cut_retry`

  The first five went from red to green. The last two were green on c6ed022 and stay green.
- **New guard `v40_loop_cut_mark_left`.** It covers two cases the reviewers' prototype (`review-L1-B1/proto`) still
  wrote twice. It is red on c6ed022 and red on the prototype.
  - **(a)** The office inserts a row between a send's two rows, and a hand-typed twin of CORA's row is a few rows above.
    CORA's own shift is ambiguous, so its mark must not stay on the blank inserted row. v40 gets `gone` for CORA, never
    a third CORA row.
  - **(b)** The box-code write fails with a Sheets error, and a row is inserted at the row being written in that same
    instant. For v40 and v39 the box must be on one row, carrying its code.

### Decisions (safest default; easy to change)

1. **Error before anything reached the sheet.** "Nothing reached" means no row within `CUT_NEAR_` holds exactly the
   box's cells or its code. If an identical row (a twin) is near, the retry is a pause (`gone`) for v40 rather than a
   write. The test is in `pendCut_`, one line.
2. **Shift not known.** The mark is `left` and v40 gets `gone`. The app still says "Its row went into the sheet but was
   removed before this phone got the answer". That wording is the app's (not batch 1), and it may not fit a cut-off
   send. Flag for the app batch.
3. **Old apps (cv < 40) with a `left` mark** get the box written again, under the owner decision for old apps (v10
   wrote it again).
4. **Not changed: an error after A–H over an emptied row that kept its old code.** In this case the code write itself
   failed, so the row holds the box's cells with the old box's code. The retry still gives v40 `gone`, as c6ed022 did.
   Giving the row the box's code would need certainty that the old code is stale. It is left as a pause.
