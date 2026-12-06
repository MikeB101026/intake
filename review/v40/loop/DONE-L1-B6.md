# DONE loop 1, batch 6: reads and the contents list

Branch `v40-reads`, from 7c3b5b2. Only `index.html` changed in the app. `backend/Code.gs` (v11) and `sw.js` are
unchanged, so the live v10 backend, v39 phones and the round-7 test build are not affected. No owner rule was
changed. The suite output is in `review/v40/loop/run-L1-B6.txt`: 216 PASS, 0 FAIL. `review/v40/testkit/t00_smoke.js`
passes and the app script parses.

## The red tests

All 10 tests of the batch (8 findings and 2 duplicates) were copied from `fable-r8/tests` as `tests/v40_loop_<slug>.js`.
`redlib_reads.js` was copied as `tests/lib_loop_reads.js`. Only the `require` path, the `NAME` and the helper's first
comment line changed. No assertion changed. Before the fix, each one failed here for the reason the batch states
(3 of 3 in stage 1, and once more here). No earlier batch had fixed any of them, because this lane has no earlier
batch. Each one passes now.

| Test | What was wrong | Fixed in |
| --- | --- | --- |
| `v40_loop_merge_dropped` | The combining (merge) call left out the lamp. Nothing checked that every inside photo was on a line, so the box read Ready and auto-send wrote it without the lamp. | `readAhead` + `loosePhotos` + `reasons` |
| `v40_loop_nothing_read` (dupe) | A photo whose own reading found nothing sat loose under the lines with no word, and the box went in by itself. | same |
| `v40_loop_nothing_read_single` (dupe) | Same, for a box with one inside photo: empty Contents, Ready, sent. | same (the one-photo branch goes through the same check) |
| `v40_loop_reread_loose` | Read again (the full read, `readOnce`) put 2 of 3 photos on no line. The box turned from Check to Ready and was sent short. | `readOnce` + `loosePhotos` |
| `v40_loop_weight_thousands` | `roundWeight` read "1,250" as 1.25, so the box logged weight 1. A typed "2,400" became 2. | `roundWeight` |
| `v40_loop_offline_stuck` | In a dead zone, every return to the app spent one of a failed read's 3 retries, and those retries could not reach anything. Once the signal came back, the box was never read again by itself. | `post` + `readWaiting` |
| `v40_loop_cam_reload` | A + Camera shot on a finished card was never read if the app reloaded before DONE. A sent box never got the item. An unsent Ready box was auto-sent with its old read. | `attachToBox` + `queueRead` + boot |
| `v40_loop_fallback_check_twice` | When the read ahead could not finish, the full read paid for the tracking check again with identical inputs. | `readOnce` |
| `v40_loop_note_amend_twice` | The merge took the live note, not the note the read started with. The re-read then sent the same merge again. | `readNoteOf` + `readAhead` / `readOnce` |
| `v40_loop_totals_roundtrip` | No (TOTAL) and back replaced a count typed by hand with the read's old count. | `toggleTotals` |

## What changed (index.html)

- **Every inside photo is on a line or flagged** (owner's lamp report, decision of 6 Dec).
  - `loosePhotos` (2110-2121) runs at the end of `readAhead` (2100) and of `readOnce` (1995). It looks at each inside
    photo that is on no contents line and is not a packing slip or invoice:
    - If the photo's own reading named items, they are added as their own line(s) with that photo. The photo gets the
      flag `PHOTO n: LEFT OUT OF THE CONTENTS — ADDED FROM ITS OWN READING: <lines>`.
    - If its own reading found nothing, or it has no reading, it gets the flag `PHOTO n: NOTHING READ — RETAKE IT OR TYPE IT IN`.
  - In `readAhead`, the photo's own reading is its per-photo read. That covers the one-photo branch and a merge answer
    with the wrong shape (for example a bare array, which gave empty Contents before).
  - In `readOnce`, the photo's own reading is the per-photo read ahead that was already answered: `itemAhead` (2030)
    now keeps its answer on the job (`job.read`). No new request is made for it.
  - `readBox` (1899, 1930-1934) puts these flags on the box. Contents fixed by hand are an exception: a photo that the
    hand fix was made against gets no flag. A newer photo that read nothing is still flagged. A newer photo's line is
    already reported by the existing `NOT IN CONTENTS` flag.
  - `reasons` (2174-2175) turns each flag into a Check reason:
    - "Photo n: nothing read. Retake it or type it in, then tap “Looks good”."
    - "PHOTO n: LEFT OUT … — check it, then tap “Looks good”."
  - The box therefore shows Check and auto-send never takes it. "Looks good" or a new read ends it.
  - On a box already in the sheet, "Looks good" is offered for these flags and clears them (3385, 3664).
  - On the card, a loose inside photo that is on no line shows its number ("IN 3") in its tag (3376), so the operator
    can find the "Photo 3" the flag names.
  - Control cases still hold: two photos on one line as one unit stay Ready with no flag, and a slip photo on no line
    is not flagged.
- **Thousands comma** (`roundWeight`, 534-540).
  - "1,250" is 1250 and "12,345,678" is 12345678. This holds for the label read and for a typed weight
    (`normalField` uses `roundWeight`).
  - "12,5" and "0,500" are decimal commas (12.5 → 13, 0.5 → 1).
  - No lookbehind is used, so older iPhones still parse the script.
- **No retry spent in a dead zone** (`netDown`, 928-937; `readWaiting`, 3954-3956).
  - A request that finds no connection sets `netDown`. Any request that gets an answer clears it. So do the 30-s sheet
    check and the phone's `online` event (its own listener at 929, registered before `readWaiting`'s).
  - While `netDown` is set, `readWaiting` does not retry a read that failed for "No connection", and does not count one.
  - Every retry that does go out still counts toward the 3. So when the sheet check answers but the Claude call keeps
    failing, the box is tried at most 3 times; it never becomes a 30-s paid loop. See the new guard test below.
- **+ Camera shots read after a reload.**
  - `attachToBox` (1645) sets `camUnread` on the box, and saves it with the box, when a shot lands on a finished card
    while its camera is open.
  - `queueRead` (1763) clears it.
  - At start-up, before the start-up send (4405-4407), each box with `camUnread` is read: a sent box through
    `readAdded`, as DONE does it, and an unsent box through `queueRead`.
  - `readAdded` (1676) clears it when it only shows its notice (photos cleared, another phone's box).
- **Tracking check reused** (`readOnce`, 1967). If a read is not careful and the read ahead already answered the check
  for the same label photos, crop and effort, that answer is used. A careful read (Read again) or a failed check still
  asks again.
- **The note the read started with** (`readNoteOf`, 1778).
  - `readAhead` (2065), `readOnce` (1953) and the high label re-read (1884) all use the note `readBox` took at the start
    (`S.readNote` / `noteUsed`), never the live `b.note`.
  - A note amended during a read is read again after it. That second read differs in its note, so no request goes out
    twice with identical inputs.
- **No (TOTAL) round trip** (`toggleTotals`, 3252-3262).
  - When No (TOTAL) is switched on for Contents typed by hand, their text is kept in `totalsText`.
  - Switching back restores that text if Contents were not changed in between.
  - Contents that come from the read behave as before.

## Decisions taken (safest default, easy to change)

1. **Flag wording and the photo number.** `n` is the photo's place in the box, labels included, the same numbering
   the lightbox uses. A loose photo shows "IN n" in its tag.
2. **Typing in Contents does not clear a photo flag.** Only "Looks good" or a new read clears it. A fix to another line
   must not quietly release the box. The reason says "then tap “Looks good”".
3. **A photo's own reading in Read again** (`readOnce`) is the read-ahead reading already paid for. A photo with no such
   reading is flagged "nothing read". So in a careful read, a slip photo that the read put on no line and that has no
   read-ahead reading is flagged. That costs one tap, but it is safe.
4. **Contents fixed by hand.** Photos that the fix was made against get no photo flag. A newer photo that read nothing
   does get one.
5. **A merge answer with the wrong shape** (a bare array) is not parsed as contents. Every photo then goes through the
   check above and is added from its own reading, with a flag, so the box waits on Check.
6. **"0,500" is a decimal comma (0.5).** A thousands group never follows a lone 0. Per the owner's rule, "1,250" is
   1250 whatever the unit.
7. **Offline.** The `online` event and any answer from the backend end `netDown`. The cap of 3 tries is unchanged, and
   it is still reset only by a read that ends well.
8. **Amended note.** Each read keeps its own note, so a note amended during a read still costs one more cheap merge
   (different inputs). A merge cache that would save that call was not added, because the batch asked for the start
   note and the smallest change.
9. **Not fixed: `red_reads_office_contents_fix`.** The prototype in `fable-r8-mut/reads` also changes `syncDay` for it,
   but it is not in this batch, so it was left alone.

## Tests added and changed

- **Added** (all PASS):
  - the 10 batch tests above, and `tests/lib_loop_reads.js` (the helper, renamed);
  - `tests/v40_loop_offline_cap.js` (new guard). Claude requests never arrive and sheet requests answer. Over 8 rounds
    of sheet check, back on screen and `online`, the failed box is tried by itself at most 3 times. Its card still says
    Error, and Read again works once Claude answers. A mutant that resets the retry count when the sheet check answers
    (the stage-1 prototype's approach) fails it: 32 tries.
- **Changed**: none. The first full run had 4 FAILs: `v40_speed_core`, `v40_speed_shell` and `v40_speed_timers`, plus
  `v40_rows_lows`, which was a load flake that passes alone.
  - The 3 speed tests check the source text of `readAhead(b0, labels, items, waiting)` and of the `online` →
    `readWaiting` listener. The code was reshaped to keep that text: the note comes from `S.readNote`, and `netDown`
    has its own `online` listener. The tests were not edited.
- **Full run after that:** 216 PASS, 0 FAIL.

## Second pass

Two reviewers checked commit d7c638d and reported 5 findings. Each red test was run 3 times on d7c638d before any
change, and its code path was read. All 5 are real. None was rejected. The suite output is in
`review/v40/loop/run-L1-B6-2.txt`: 222 PASS, 0 FAIL. `review/v40/testkit/t00_smoke.js` passes and the app script parses.
`backend/Code.gs` and `sw.js` are unchanged.

| Finding | Kind | Check on d7c638d | Real? | What was done |
| --- | --- | --- | --- | --- |
| `online_flap` | not fixed | FAIL 3/3, for the stated reason | real | Code fixed. Test kept as `tests/v40_loop_online_flap.js`. |
| `same_item_twice` | regression | FAIL 3/3, for the stated reason | real | Code fixed. Test kept as `tests/v40_loop_same_item_twice.js`. |
| `weight_zero_comma` | test gap | PASS 3/3; FAIL on the reviewer's plant (1102 lb, "750") | real | Test kept as `tests/v40_loop_weight_zero_comma.js`. |
| `cam_reread_reload` | test gap | PASS 3/3; FAIL on the plant (15 paid requests over 2 starts) | real | Test kept as `tests/v40_loop_cam_reread_reload.js`. |
| `handfixed_nothing` | test gap | PASS 3/3; FAIL on the plant (Ready, no flag) | real | Test kept as `tests/v40_loop_handfixed_nothing.js`. |

When a test was moved, only its `NAME` changed. Its assertions did not change. Every `tests/red_review_b6_*.js` file was
removed. Each plant was put into `index.html` for one run and then taken out, so the commit holds none of them.

### online_flap: only an answer ends `netDown` (index.html 925-930)

- **Cause.** The first pass gave the phone's `online` event its own listener that cleared `netDown`. At the edge of
  coverage the phone fires `online` while no request gets through. Each such event let `readWaiting` spend one of the
  box's 3 tries on a request that could not arrive. After three events the box was never read again by itself.
- **Fix.** The reviewer's prototype A, which removes that listener.
  - Only a request that gets an answer clears `netDown` (`post`).
  - The `online` event still calls `readWaiting(); syncDay()`. While `netDown` is set, `readWaiting` skips the
    no-connection box and counts nothing. When the sheet check answers, it clears `netDown` and calls `readWaiting`
    (2852), so a real reconnect still retries at once.
  - Every try that goes out still counts, and `v40_loop_offline_cap` (the paid-loop guard) still passes.
- **Decision 7 of the first pass is replaced:** the `online` event no longer ends `netDown`. Only an answer from the
  backend does.

### same_item_twice: a photo whose item is already on a line goes on that line (loosePhotos, 2108-2133)

- **Cause.** `loosePhotos` added each line of a loose photo's own reading as a new contents line, without looking at the
  lines already there. In the reviewer's case, one lamp was shot from two sides. The merge made one TABLE LAMP line and
  cited only one of the two photos. The first pass then added a second TABLE LAMP line and the false flag
  "PHOTO 4: LEFT OUT OF THE CONTENTS".
- **Fix.**
  - A line of the photo's own reading whose item name (`caps(noTotal(line))`) is already on a contents line puts the
    photo on that line. No second line is added.
  - The photo array is copied, not pushed into, because lines from the label's paperwork can share one array.
  - Only items that are on no line are added as their own line, with the `LEFT OUT` flag as before.
  - A photo whose reading found nothing is still flagged `NOTHING READ`.
- **Safest default (new decision 10).** The merge said one lamp, but a photo it did not cite may show a second unit. So
  a photo put on a line this way gets the flag `PHOTO n: ON NO LINE — PUT WITH <ITEM> — CHECK THE COUNT`.
  - Its reason is "Photo n was on no line: it shows <ITEM>, so it was put with that line. Check the count, then tap
    “Looks good”."
  - The box waits on Check and is never sent by itself. This matches what the first pass did for these boxes: they were
    on Check then too, but with a false second line. Only the contents lines changed.
  - `PHOTO_FLAG` includes the new flag, so "Looks good" is offered for it on a box already in the sheet and clears it,
    like the other two photo flags.
  - To let such a box go in by itself, set `JOINED_HOLDS` to `false` (2115). The photo still goes on the line.
- **Contents fixed by hand (`readBox`, 1936).** A newer photo put on an older line this way is also flagged (`x.joined`,
  like `x.nothing`). Otherwise the change would have made it silent: `NOT IN CONTENTS` cannot see it, because that line
  already has the older photo. The first pass flagged it, through a separate line.
- **New guard test, `tests/v40_loop_handfixed_joined.js`.**
  - Flow: the box is read Ready, the count is typed by hand, and a + Camera shot of the same item is added. The merge
    cites only the older photo.
  - Expected: the hand-fixed Contents stay, photo 3 is named for a count check, and the box waits on Check and does not go
    into the sheet. The photo the fix was made against is not flagged.
  - It passes. With `x.joined` removed from the hand-fixed branch it fails (Ready, no flag).

### The three test gaps

No code changed for them. The tests pass on d7c638d and on this commit, and each fails on the reviewer's plant:

- **Weight.** `roundWeight` without the `[1-9]` lead turns "0,500" kg into 1102 lb and a typed "0,750" into 750.
- **+ Camera.** `queueRead` without `delete b.camUnread` makes the app pay for 15 requests over two starts.
- **Hand-fixed Contents.** The photo-flag loop reduced to `if (!had)` leaves a newer photo that read nothing unflagged,
  and the box shows Ready.

### Decisions (second pass)

10. **A loose photo whose item is already on a line** goes on that line, and the box waits on Check for the count
    (`JOINED_HOLDS = true`). Setting it to `false` lets such a box go in by itself. Matching is by exact item name
    without the count. A different name is still added as its own line, flagged `LEFT OUT`.
11. **`netDown` ends only on an answer** (this replaces decision 7). On a phone whose sheet check cannot run (another
    send in progress, app hidden), a no-connection read waits for the next answer: the 30-s sheet check (which the
    `online` event and the return to the app also ask for) or any other request that answers.
