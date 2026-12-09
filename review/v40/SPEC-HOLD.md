# SPEC: Hold a box (red row + reason note)

Branch `hold` (worktree `C:\Users\wildr\SideProjects\v40-hold`), based on v40-loop `7c4065d`. Line numbers below are from that
commit. Written by the designer on 7 Dec 2026, before any code.

**Revision 2 (7 Dec 2026, same day).** Closes the critic's 23 gaps. Section 10 says where each accepted one is handled,
and why the rejected parts were rejected. The big changes:
- a hold record exists only while the box is held, and a hold whose write was cut off is finished by its retry (never
  answered "released");
- the backend itself ends a hold whenever it takes the box's code off its row, for every app build;
- new rows never land on a held row;
- every phone applies a hold or release answer only to the tap it belongs to.

**Revision 3 (7 Dec 2026, the builder).** Small fixes found while building; section 11 lists them.

## The owner's request (Michael, 7 Dec 2026)

> "Maybe a hold button to highlight the row solid red to show that the item is being held and the operator can give a
> description of what is wrong and why the package is being held."

His answers:
- **Red where:** the box's sheet row turns solid red, so the office sees it, and its card on the phone turns red too.
- **Reason:** a Google Sheets cell note (the corner triangle) on the row. No column the office uses is touched.
- **Reason input:** quick buttons (Damaged, Wrong count, Missing items, Opened/customs, Wrong label) and/or typing.
  A reason is required.
- **Held before it went to the sheet:** it goes into the sheet right away as a red row, with the reason in the note.
- **Ending a hold:** the card shows "Release hold". It clears the red on the sheet and the card, and a line in the note
  says it was released and when.
- **Colors:** every main card button has its own color (updated by the owner the same day, after the design; this
  replaces his first list, which had Send white/black and Looks good green):
  - Send to sheet: green, on the card and on the bottom bar while it offers "Send N to sheet"
  - Looks good: white in dark mode, black in light mode (the old Send look)
  - Phone camera: the camera yellow
  - Update sheet row: blue, on the card and on the bar's "Update N changed rows"
  - Delete box: red outline
  - Hold: red
  - Release hold: a style no other main button has, and not like Delete box
- Nothing goes to the live app without the owner's GO.

## 0. Key decisions (the short version)

1. **One new backend op, `hold`, with `mode: 'hold' | 'release'`.**
   - It finds the row by box code only, under the script lock. It is refused with `NO_IDS` when box codes are off
     (v11 before `setup()`), and with "Unknown request." on v10 and on today's v11 (7c4065d).
   - The app knows the backend has it from a new flag, `hold: 1`, in `doGet`, `ping`, `dayRows` and `locate`. The
     app's `holdMode() = idMode() && S.hold === 1`. VERSION stays 11, as for `ids`.
2. **The hold's truth is one script property per held box, and it exists only while the box is held.**
   - Name: `HOLD_<stamp>` for the main log, `HOLD_<stamp>:<tab>` for another log (the existing `key_` rule). So a
     stamp on two logs has two separate holds.
   - It holds the hold (key, who, when, reasons) and the row's original backgrounds.
   - Release **deletes** it. The keys of ended holds go into one capped property, `HOLDS_DONE`, so a retried request
     is answered "released" and never brings a hold back. The number of `HOLD_` properties is the number of boxes on
     hold right now, usually a handful.
   - `idCfg_` already reads every script property once per request. So `dayRows` and `locate` can tell every phone
     which rows are held with **no extra Sheets read** on the 30-s path.
   - The red and the note are only what the hold looks like in the sheet. The app never reads colors or notes back.
3. **What turns red is A..BJ of the box's row: every column of the log left of the box code (columns 1..ID_COL-1).**
   - The original backgrounds are saved first.
   - On release, a cell goes back to its saved color only if it is still the hold red. A cell the office recolored
     meanwhile keeps the office's color.
   - A saved `#ffffff` is restored as "no fill", which keeps banding and the sheet's default look.
   - Nothing else is touched: no separator or date row, no value, no font, and not BK.
4. **The note goes on column A (the customer cell).** The app only ever adds lines to it. It never edits or removes what
   is there, including the office's own note text.
   - A new hold adds a `HELD <when> · <device> · <tracking>` block. The tracking says which delivery the note is about,
     even on a copy.
   - A second phone holding a held box adds an `ALSO …` line.
   - A release adds `RELEASED <when> · <device>`, but only to a note that holds this hold's own HELD line.
   - The device name comes from the backend's own device record, so the app can't fake it.
5. **Every hold and release carries a key (the app's uid), so a retry never writes twice.**
   - A hold already written with that key answers "again".
   - A hold whose write was cut off (an error, a lost run, a row moved at that instant) is finished by its retry with
     the same key. Cells already red keep their saved originals.
   - A hold whose key was released answers "released" and is not put back.
   - A release whose key is not the current hold's is refused (`HOLD_CHANGED`), so it never ends a newer hold.
6. **The backend ends a hold whenever it takes the box's code off its row, or finds its row gone.**
   - "Not this box", "Keep row N" (for the copies), "Attach to a row…", "Send as a new row", and an older app's resend
     all take the red off the row they take the code from and add a `NOT HELD` line.
   - This holds for every app build, old or new. No build has to remember to release first.
7. **New rows never land on a held row.** `nextFree_` (used by every append and every date separator) skips a row
   whose A cell is hold red, or whose code has a hold.
8. **The phone keeps the hold first, then the sheet follows.**
   - The card turns red at the tap, and the sheet write is queued like a photo save.
   - The write goes as soon as the box can be written: in the sheet, bound by its code, state `ok`, own log.
   - Until then the card says why: still being read, needs a tap, no connection, check the row first, or backend not
     updated.
   - An answer is applied only to the tap it belongs to. A newer tap is never undone by an older answer.
9. **A box held before it is in the sheet goes in at once.** It is sent as if Send to sheet were tapped the moment it is
   Ready. The usual repeat, watch-list, Ready and count-pause checks still apply. The hold follows the append's answer.
   The row is not red for the 1–3 s between the two requests.
10. **Other phones learn of holds from the backend's records.** Each `dayRows` / `locate` row carries `hold`, so within
    30 s every phone's card for that box turns red with the reason. Any phone of that log can release it.
11. **Hold is in the card's MORE row** as a solid red "Hold box" button, after Print 1/N… and before Undo update.
    - A bottom sheet asks why: 5 quick toggle buttons plus a text box. "Hold box" stays off until a reason is given.
    - "Release hold" is solid kraft (the cardboard color of the box-number badge) with a dashed dark border. It sits in
      the red hold panel at the top of the opened card, far from Delete box, and needs a second tap
      ("Tap again to release"), at least 0.6 s after the first.
12. **Updates, photos, Undo and sends never change colors or notes.**
    - Only `hold`, and the hold endings of decision 6, write backgrounds or notes. The test harness fails anything else.
    - A held row stays red through Update and Undo update.
    - Photos of held boxes are never cleared from the phone.
    - Delete box only warns, and a held card comes back while its row is held.

## 1. Principles

- **H1. A hold belongs to a box code (stamp) in one log.** It is found, written and ended by that code only, never by a
  row number, exactly as SPEC-8 P2. The one exception is a cleared row whose code is gone: it is cleaned by its saved
  row number only when its note proves it is this hold's (2.4 a).
- **H2. A hold never writes a cell value.**
  - It writes only the backgrounds of A..BJ of one row and the note of that row's A cell.
  - Nothing else writes backgrounds or notes, except the hold endings of 2.8, which use the same restore.
- **H3. The phone is where the hold starts.** The card is red at the tap. The sheet follows when the box can be written.
  Nothing typed is lost (no connection, backend not updated, row to check, the card's row typed over).
- **H4. Every hold and release is said, and kept, in the note.** It only adds lines, and only to the hold's own note.
- **H5. A red row always has a held record behind it.** If the sheet is red because of a hold, every phone of that log
  can see it and release it. The one exception is the documented sub-second race with a hand insert (2.3 step 8.5).
- **H6. Simple over complete.** Anything the office does by hand that the app can't see (recoloring, removing the note,
  restoring a version) is left to the office. The app's state is the backend's record.

## 2. Backend (backend/Code.gs)

### 2.1 Flag

- `doGet` adds `hold: 1`: `{ ok, app, v: 11, ids, hold: 1 }`.
- `ping` adds `hold: 1`.
- `dayRows` adds `hold: 1` (beside `v` and `ids`), so a rollback during a session is seen within 30 s.
- `locate` adds `hold: 1` at the top of its answer.
- `doPost`: `case 'hold': return out(needIds_(() => hold_(req, who)));`.
- Header comment: a "v11 holds" paragraph. Script properties list:
  - `HOLD_COLOR` (optional, default `#ff0000`; `#rrggbb` or `#rgb`, anything else is ignored);
  - `HOLD_<code>` and `HOLD_<code>:<tab>` (written by the app; one per box on hold now);
  - `HOLDS_DONE` (written by the app; the keys of ended holds).
- DEPLOY.md: no new step (no column, no setup). Mention `HOLD_COLOR`.

### 2.2 The hold record

```js
// HOLD_<stamp> (main log) or HOLD_<stamp>:<tab> (another log). It exists exactly while the box is held.
{ k: '<key>', at: <ms, server>, tap: <ms, the phone's tap>, when: '7 DEC 2026 14:32', by: '<device name>',
  hdr: 'HELD 7 DEC 2026 14:32 · Dock phone · 1Z999AA10123456784',   // the exact HELD line written to the note
  why: ['Damaged', ...], txt: '<typed, ≤300>', c: '#ff0000',          // the color it was painted with
  bg: [['#ffffff', 7], ['#fff2cc', 1], ['#ffffff', 54]],              // A..BJ before the hold, run-length
  row: 101,                                                           // the row it was last written on
  painted: 1,                                                         // 0: its write is not finished yet
  also: [{ k, at, when, by, why, txt }] }                             // other phones' holds of it (the last 10)

// HOLDS_DONE: ended holds, newest last, trimmed from the front to at most 8,000 characters (about 60 holds)
[{ ks: ['<key>', '<also key>', ...], when: '7 DEC 2026 15:10', by: 'Office phone' }]
```

- **Names.** `holdKey_(stamp, tab) = key_('HOLD_' + stamp, tab)`.
- **Read path (memo).**
  - `idCfg_` keeps `all` (the `getProperties()` it already reads).
  - `holds_(tab)` parses the records of that tab from it once per request into `{stamp: rec}`. Only keys whose stamp
    part matches `STAMP_RE_` count, so `HOLD_COLOR` is never read as a record.
  - Each `JSON.parse` is in try/catch. A bad value (edited by hand, cut short) is skipped and never breaks `dayRows`
    or `locate`.
  - No new Properties read on the 30-s path.
- **Fresh reads.** Inside `hold_`, `lift_` and `endNoRow_` (all under the lock), read
  `PROPS.getProperty(holdKey_(stamp, tab))` again. Never use the memo there: another request may have changed it since
  this one started. A bad value counts as no record, and a new hold overwrites it.
- **`done_(rec, when, by)`:** deletes the record and adds `{ks: [rec.k, ...rec.also.map(a => a.k)], when, by}` to
  `HOLDS_DONE`, trimmed. A bad `HOLDS_DONE` value counts as `[]`. `doneOf_(key)` gives the newest entry with that key,
  or null.
- **Size:** at most about 6 KB per record (62 runs of `bg`, 10 `also` entries of at most 450 bytes each). The limit is
  9 KB per value and 500 KB in all.
- **Pruning:** only inside `hold_` under the lock, and only when there are more than 20 `HOLD_` keys. A record older
  than 30 days whose stamp is on no row of its tab is ended as a release of it would end it (2.4 a, `noRowEnd_` by
  `'pruned'`): its own cleared row, if one is found, goes back to its colors with `RELEASED <now> · pruned`. One
  `readIds_` (and at most one read of column A's notes) per tab, shared by its records; a Sheets error keeps the record
  (pruned another time). (Fix round 2: before, `done_` only — the cleared row stayed red under an un-ended HELD note,
  and no phone could release it any more.)
- **`pub_(rec)`:** the record as answered to phones, without `bg`, `c` and `hdr`:
  `{ k, at, when, by, why, txt, also, painted }`.
- **`holdBy_(who)`:**
  - `who.id ''` (the main access code): `'main code'`.
  - Otherwise the `name` of `DEV_<id>` from the memo, with newlines removed, trimmed, at most 40 characters, or
    `'a linked device'`.
- **`holdColor_()`:** `HOLD_COLOR`, trimmed and lowercased. `#rgb` becomes `#rrggbb`. Anything that is not then
  `#rrggbb` gives `#ff0000`. Sheets reports backgrounds as lowercase `#rrggbb`, so the restore's comparison always
  works. `holdColors_(tab)` = `holdColor_()` plus every record's `c` of that tab (memo).

### 2.3 `hold` with `mode: 'hold'`

**Request.**

```js
{ op: 'hold', mode: 'hold', stamp, tab, row /* hint, messages only */, key, tap: <ms>,
  expect: [7] /* the box's accepted A–G: the gate */, why: ['Damaged', ...], text: '...' }
```

**Steps.** `waitLock(30000)`, as `updateId_`.

1. `tabCheck_` gives `OTHER_TAB`; `stampCheck_` gives `BAD_STAMP`. `key` must match `/^[0-9a-z]{8,40}$/`, else
   `BAD_KEY` ("This hold has no valid key. Nothing was written.").
2. Clean the reason:
   - `why` keeps only the five quick words (`HOLD_WHY_`), in that list's order, without repeats.
   - `txt = String(text).replace(/\s+/g, ' ').trim().slice(0, 300)`.
   - With no `why` and fewer than 2 letters or digits in `txt`: `NO_REASON` ("Say why the box is held. Nothing was
     written.").
3. `rec` = the fresh record. Then `R = oneRow_(sh, tab, stamp)`, which gives `NO_ROW` or `TWO_ROWS {rows}` (nothing
   written).
4. **This key was seen before.**
   - `rec` and `key` is `rec.k` or one of `rec.also[].k`:
     - `rec.painted`: answer `{ ok: true, row: R, hold: pub_(rec), again: true }`. **No write.**
     - not painted: its write was cut off. Go on with steps 5 and 6, then step 8 with this record.
   - Otherwise `doneOf_(key)` (with or without a newer `rec`): answer `{ ok: true, row: R, hold: rec ? pub_(rec) :
     null, released: { when, by } }`. **No write.** That hold was released after it went in, and a retry must not
     bring it back, not even as an ALSO line on a newer hold.
5. **The gate.** `live = A:H display`.
   - The row is emptied (`empty_`): `CLEARED {row}`.
   - `gate_(live7, expect)` fails: `CHECK {row, cells}`. The phone shows CHECK; nothing is made red on a row that may
     hold another delivery now.
6. `cur` = the backgrounds of A..BJ of R (lowercased). `n = idCol_() - 1` (62 = BJ).
7. **Held already, by another key (a second phone).**
   - **The office took the red off by hand:** `rec.painted` and no cell of `cur` is `rec.c`. End it:
     `done_(rec, nowText_(), 'the sheet (red taken off by hand)')`. The new hold's note lines start with
     `RELEASED in the sheet (red taken off by hand), seen <now>`. Then go on as a new hold (step 8 with no `rec`), so
     the row turns red again and the office sees the new hold.
   - **Otherwise:** write through steps 8.2–8.5 with the extra line `ALSO <when> · <by>: <reason>`. Steps 8.2 and
     8.3 act only on a record not painted yet, so the colors of a painted record are not repainted, and an office
     recolor made during the hold stays. After the check (8.5), push `{k, at, when, by, why, txt}` to `rec.also` (keep
     the last 10), set `painted: 1` and `row: R`, save, and answer `{ ok: true, row: R, hold: pub_(rec), added: true }`.
8. **Write the hold.** This one path serves a new hold, the retry of a cut-off one, and an ALSO.
   1. **A new hold** (no `rec`):
      - `late` = `tap` is a number, not later than now + 1 minute, not older than 30 days, and more than 5 minutes
        before now. `when` = the tap time when `late`, otherwise now, formatted as `nowText_` does.
      - `hdr = 'HELD ' + when + (late ? ' (in the sheet ' + nowText_() + ')' : '') + ' · ' + holdBy_(who) + ' · ' + id`,
        where `id` is B as read now (at most 40 characters), or A when B is empty. An ALSO line uses the same `late`
        rule for its time.
      - **Save the record first:** `{k: key, at: now, tap, when, by, hdr, why, txt, c: holdColor_(), bg: rle(cur),
        row: R, painted: 0, also: []}`.
   2. **A record not painted yet** (step 4's retry, or step 7's ALSO on it): its saved `bg` stays the truth for cells
      that are red now:
      `bg[i] = cur[i] === rec.c ? unrle(rec.bg)[i] : cur[i]`. Save the record with that `bg` and `row: R` (still
      `painted: 0`). A cell red from the earlier try never becomes an "original".
   3. **Paint**, only when `!rec.painted`: `sh.getRange(R, 1, 1, n).setBackground(rec.c)`, one call.
   4. **Note.** `note0 = sh.getRange(R, 1).getNote()`. The lines to add, in order:
      - the "red taken off by hand" line of step 7, if any;
      - the HELD block (`rec.hdr` + `\n` + the reason line), only when `note0` does not already contain `rec.hdr`
        (so a retry never writes it twice);
      - the ALSO line, if any.
      If there is any, `setNote(join(note0, lines))`.
   5. `SpreadsheetApp.flush()`. If `idAt_(sh, R) !== stamp`, a hand insert or delete moved the rows at that instant:
      - add `MOVED <stamp> <R> <time> (hold)` to the ROWLOG;
      - `refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row R was made red. Check rows
        R-1–R+1 (File → Version history).', {row: R})`.
      - The record stays as it is (a new hold: `painted: 0`). The retry with the same key writes again on the real
        row, and step 8.2 keeps the saved originals of any cell already red there.
      - Red that reached another row at that instant is not undone: the same documented race as photosId (SPEC-8 risk
        1), said in the ROWLOG.
   6. `rec.painted = 1`, `rec.row = R`, save. Answer `{ ok: true, row: R, hold: pub_(rec) }`.
   7. **Any other error after the record is saved:** the record stays with `painted: 0` and the error goes back. The
      retry (same key) finishes the write through step 4. It is never answered "released".

**Why save the record before painting?** So that red in the sheet always has a record behind it (H5). A run that dies
anywhere after the save leaves `painted: 0`. Its retry finishes the write, and cells already red keep their saved
originals, so red is never saved as the "original". If that phone never retries, every phone still sees the hold (with
"not red in the sheet yet") and any of them can release it, which takes off whatever red is there.

### 2.4 `hold` with `mode: 'release'`

**Request.** `{ op: 'hold', mode: 'release', stamp, tab, key, expect: [7] /* the box's accepted A–G */ }`.

**Steps.** Under `waitLock(30000)`.

1. Tab, stamp and key checks, as above. `rec` = the fresh record.
2. **No record:**
   - `doneOf_(key)`: answer `{ ok: true, row: 0, hold: null, released: { when, by } }`;
   - otherwise `{ ok: true, row: 0, hold: null, again: true }` (nothing of it is held).
   - **No write.** (A lost answer retried, or another phone released it first.)
3. `key` is neither `rec.k` nor in `rec.also`: refuse `HOLD_CHANGED` ("Box was held again since (<by>, <when>). Nothing
   was released.", `{hold: pub_(rec)}`).
4. Find the rows: `hit = rowsWith_(readIds_(sh, tab), stamp)`.
   - **0 rows:** step a below.
   - **2 or more:** `TWO_ROWS {rows}` (a copied row: Keep one first).
5. **One row, `R`.**
   1. `live = A:H display`. `own` = A's note contains `rec.hdr`.
   2. **The gate.** The row may be released when `own`, or the row is emptied (`empty_`), or `gate_(live7, expect)`
      passes. Otherwise refuse `CHECK {row, cells}` and **write nothing**: the code's row may hold another delivery now
      (part of the row moved by hand), and its colors and note are not this hold's. The phone shows CHECK. After "Still
      this box" the release goes again with the new accepted cells and passes; after "Not this box" the claim ends the
      hold (2.8).
   3. `restore_(sh, R, rec)` → `{restored, kept}`.
   4. `own`: append `RELEASED <now> · <by>` to A's note. Not `own`: the note is left as it is (the office edited or
      deleted it).
   5. `flush()`. `idAt_(sh, R) !== stamp`: ROWLOG line and `MOVED {row: R}`. The record stays, so the retry releases
      the real row (its restore touches only cells still red, and its note line goes only on the hold's own note).
   6. `done_(rec, now, by)`. Answer `{ ok: true, row: R, hold: null, restored, kept }`.

**a. The code is on no row (`noRow`).** Its row was deleted, or cleared as a whole (the code went with the contents).
- At `rec.row`, when it is a row of the sheet: if it has **no code** and A's note **holds this hold's own block**
  (`ownNote_`, 2.6), it is the hold's own cleared row. `restore_` it, append `RELEASED <now> · <by>` to the note, and
  answer `cleaned: rec.row`.
- **`rec.row` doesn't prove it** (fix round 2): `rec.row` is the row the hold was last written on, and the office may
  have inserted, deleted or dragged rows since, so the cleared row is elsewhere and `rec.row` holds another box or a
  delivery. Then every row of the log is looked at by its note: one `getNotes()` of column A from row 2 to the last row
  the app may write (`stopOf_`, not only the last with content: a row cleared at the end of the log, or dragged below
  it, has none), with the code column release already read (`readIds_`; past its last value a row has no code). A row
  with **no code**, A's note holding **this hold's own block** and **empty** (`empty_`) is a candidate:
  - **exactly one:** it is the hold's own cleared row: cleaned as above, `cleaned: R`;
  - **two or more** (the row and a copy of its cells, both emptied): neither can be shown to be the hold's. Nothing is
    written; `redLeft` = the first.
  - A copy of the cells that still holds a delivery is never a candidate (never touched, 5). A cleared row whose note
    the office deleted too can't be found: nothing is written, nothing said.
- Otherwise, if `rec.row` has **no code**, is **empty** (`empty_`, A..H) and every cell of A..BJ is `rec.c`, nothing is
  written and the answer says `redLeft: rec.row` (a red row that can't be proved to be this hold's). Never a row with a
  code (another box's row moved up there when the held row was deleted — held or not), nor one holding a delivery (the
  office's own red): "recolor it" would take the red off something else (fix round 1).
- `done_(rec, now, by)`. Answer `{ ok: true, row: 0, hold: null, noRow: true, cleaned?, redLeft? }`.
- `endNoRow_(sh, tab, stamp, by)` is the same cleanup and end, for a record found by `appendRows_` and `claim` (2.8),
  and pruning (2.2) is too.
- **Cost:** the note scan runs only on this path (a held code on no row: rare), one read of column A.

**`restore_(sh, R, rec)`**, used by release, the noRow cleanup and every hold ending of 2.8:
1. `cur = getBackgrounds()` of A..BJ (lowercased). `orig = unrle(rec.bg)`.
2. For each cell `i`:
   - `cur[i] === rec.c`: the target is `orig[i]`, or **no fill** when `orig[i]` is `#ffffff` or missing. It counts as
     restored.
   - otherwise the office recolored the cell: leave it. It counts as kept.
3. Write the targets in **runs** of equal neighbouring targets: `getRange(R, a, 1, len).setBackground(color | null)`.
   This relies only on `setBackground(null)` = reset, which Apps Script documents. Most rows take 1–3 calls.
4. Return `{restored, kept}`.

### 2.5 Which cells, and why

- **Columns 1..ID_COL-1** (A..BJ today, on both MAIN LOG (MBS) and MARC: 62 columns) of the one row carrying the stamp.
  - The whole width the office sees, photo links included, so the row reads red wherever the office scrolls.
  - Not BK: the hidden code column is never written by a hold, so the hold can never disturb a code. The invariant
    checks this.
  - Not beyond BK: that is outside the log.
  - Not the whole sheet row (`R:R`): that would also paint columns past the log.
- **Never another row:**
  - not the separator or date row above, and no separator is ever written onto a held row (2.8, `nextFree_`);
  - not MARC's pre-filled rows;
  - not the copies the office made (Keep row N takes the red off them, 2.8).
- **Restore rule** (2.4 `restore_`): saved originals, only where the hold red is still there. That covers:
  - the office's own colors before the hold (they come back);
  - the office's colors added during the hold (they stay);
  - white or default cells (they go back to "no fill", so banding shows again).
- **Color:** `holdColor_()`, default `#ff0000`, the owner's "solid red".
  - Black text on it is 4.43:1. The blue photo links on it are 1.64:1, so they are hard to read while the row is held.
    See owner check G4.
  - A value Sheets would not report back the same way (`red`, `#F66 `, `ff6666`) is normalized or ignored, so a
    release always finds its red.
  - The color is saved in the record (`c`), so a later change of `HOLD_COLOR` never breaks a release.

### 2.6 The note (cell A of the row)

The note is plain text, and lines are only ever added:

```
<the office's own note, untouched>

HELD 7 DEC 2026 14:32 · Dock phone · 1Z999AA10123456784
Damaged, Wrong count: corner crushed, 2 of 3 pieces
ALSO 7 DEC 2026 14:35 · Phone 2: Missing items
RELEASED 7 DEC 2026 15:10 · Office phone

HELD 8 DEC 2026 09:02 (in the sheet 8 DEC 2026 09:40) · Dock phone · 1Z999AA10123456784
Wrong label
NOT HELD 8 DEC 2026 10:05 · Dock phone — box code taken off this row (not this box)
```

- **The HELD line** (`rec.hdr`, saved in the record): when, who, and the delivery's tracking (or customer). A hold
  tapped with no signal and sent more than 5 minutes later shows the tap time, then "(in the sheet <time>)". A copy of
  the note on another delivery's row plainly names a different tracking.
- **Reason line:**
  - the quick words joined by `, `;
  - then `: ` and the text, when there is text;
  - only the text, when no quick word was picked.
- **`join(old, lines)`:**
  - empty `old`: the lines themselves;
  - otherwise `old` without trailing whitespace, then `\n\n` before a HELD block, or `\n` before any other line.
- **Lines written only to the hold's own note** (`ownNote_`): `RELEASED` (release, noRow cleanup) and `NOT HELD` (2.8).
  A note that doesn't have it (edited or deleted by the office, or another delivery's note now) is left as it is.
- **`ownNote_(note, rec)`:** the note contains `rec.hdr` (the last one), and nothing ended that block since. Only what
  the backend writes ends it: a `RELEASED …` or `NOT HELD …` line carrying ` · ` (every one it writes does), or a newer
  HELD block (always after a blank line). The block's **reason line** (the one line right under the header) is never
  read as an end, so a reason typed in capitals that starts like one ("HELD AT DOCK, box wet", "RELEASED seal broken",
  "NOT HELD by customs yet?") is just the operator's text; nor is a line the office adds under it ("HELD UNTIL FRIDAY",
  "RELEASED TO DRIVER?"). Before fix round 1, such a reason made the hold's own note look ended: no RELEASED line, the
  HELD block written again by a second phone's hold, no NOT HELD line, and a cleared row left red.
- **Who:** `holdBy_(who)`. **When:** `nowText_()` (America/New_York, as elsewhere).
- **An office note already on A:** kept as is; the app's block goes under it.
- **Repeated hold and release:** each hold is a new HELD block under a blank line, so the history stays readable.

### 2.7 What the read ops add

- **`dayRows_`** (box codes on): each row whose `bid` has a record in `holds_(tab)` gains `hold: pub_(rec)`. The answer
  gains `hold: 1`. No new Sheets call (records come from the memo).
- **`locate_`:** each entry gains `hold` the same way, and the answer gains `hold: 1`. Used by the phone's locate path,
  Update and the photo purge. The answer also gains **`noRowHold: {stamp: pub_(rec)}`**: each code asked that is on no
  row and still held (its row deleted, or cleared as a whole). A code on no row missing from it is held no more
  (released on another phone, or ended), and its phone lets go of it too (3.6). An answer without `noRowHold` (an
  earlier build) says nothing about such codes.
- **`ping`, `doGet`:** `hold: 1`.

### 2.8 Every other op

**Values only.** `updateId`, `photosId`, v39's `update` and `photos` write values, formulas, number formats or font
sizes only. **A held row stays red and keeps its note through all of them.** Sheets keeps formatting and notes when
values change. Tests check this (7.2 B5).

**New rows never land on a held row (`nextFree_`).** After the existing checks pass for a block of n rows, two more
small reads: A's backgrounds for the n rows and, with codes on, BK for the n rows. A row is **not free** when:
- its A background is one of `holdColors_(tab)`, or
- it carries a code that has a hold record (a fresh `getProperty`, only for rows that carry a code; that is rare in a
  free block).

This covers every append and every date separator (`sepRow_` calls `nextFree_`, so it never lands on a held row and
never clears a held code). It covers:
- the office clearing the held row as a whole (code gone, red kept);
- A:G cleared with the code kept;
- blank rows the office inserts next to a held row, which may take its red (G3).

Such a row stays as it is until it is released (2.4 a) or the office recolors or deletes it. New rows go below it.

**An op that takes a code off a row ends that row's hold (`lift_`).** Under the op's lock, right after its read-back
(`codesCheck_`) confirmed the code is off, and only when a record exists for that code (fresh read):
- `restore_` that row (only cells still hold red);
- if A's note contains `rec.hdr`: append `NOT HELD <now> · <by> — box code taken off this row (<why>)`;
- `done_(rec, now, by)`: the hold ends, and its keys are answered "released" from then on.

| Op | The row | `<why>` |
|---|---|---|
| `claim` release ("Not this box") | the row the code comes off | `not this box` |
| `claim` attach / byTracking | the box's old code on an emptied row | `attached to row N` |
| `append` (`againIds_`): "Send as a new row" (fresh), an older app's box whose row changed (`theirs`), a cut-off send's emptied row | the row the code comes off | `sent as a new row` |

**`claim` keep (a copied row):** each row that loses the code is restored and, when its note contains `rec.hdr`, gets
`NOT HELD <now> · <by> — copy of row N; the hold stays on row N`. The record stays on, with `row` = the kept row.

**A code written onto a row while its hold has no row (`endNoRow_`).** Just before `appendRows_` writes its stamps, and
before `claim` attach / byTracking puts the stamp on R: a stamp with a record (memo first, then the fresh read) has no
row by then (any row with it was handled above). Its hold ends with 2.4 a's cleanup. The phone holds the new row with a
new key (3.7).

**Why the backend and not the app.** Each of these ops takes the code off for good. An app that forgot to release first
(an earlier v40 build still cached on a phone, the TEST build, a race with another phone's hold) would leave a red row
that is no longer the box's, or another delivery under a HELD note. Done here, under the same lock, it can't be
forgotten.

**The invariant (7.1)** allows exactly these writes and no others.

**Cost.** `lift_` is one `getProperty` per code taken off (rare ops). `nextFree_` adds 2 small reads per append.
`endNoRow_` adds nothing unless the memo has a record for a stamp being written.

### 2.9 Old backends and old app builds

| Backend | `hold` op answers | Phone |
|---|---|---|
| v10 (live today, 258f790) | "Unknown request." | WAIT mode: never sends `hold` (no `ids`) |
| v11 without holds (e.g. 7c4065d, this branch's base) | "Unknown request." | no `hold: 1` flag: never sends it; if it does (flag lost), sets `S.hold = 0` |
| this v11, box codes off (before `setup()`) | `NO_IDS` | WAIT mode (`S.ids = 0`) |
| this v11, codes on | works | hold mode |

In every case the hold is kept on the phone (card red), and the card says the sheet can't show it yet. On an older
backend the phone leaves its holds as they are (3.6), so a rollback never makes a held card plain.

| App build against this backend | What it can do to a held row | Result |
|---|---|---|
| v39 | Update and photos by row number; a resend whose row changed (`theirs`) | values only, the row stays red; the resend ends the hold (`lift_`) |
| an earlier v40 build (cached), the TEST build | Not this box, Keep row N, Attach, Send as a new row | the backend ends the hold and takes the red off (2.8) |
| any | an append onto a held row | never (`nextFree_`) |

## 3. App (index.html)

### 3.1 Mode and request plumbing

- **`S.hold`** (0/1), set in `idsSeen`:
  - `if (j.v != null) S.hold = +j.hold === 1 ? 1 : 0;`
  - `else if (fromDay) S.hold = 0;`
  - On 0 → 1: `setTimeout(() => retryHoldOps(true), 0)`.
- **`holdMode = () => idMode() && S.hold === 1`.**
- **`api()`:**
  - `writes` counts `hold` too, so `syncDay` drops a `dayRows` answer that overlapped a hold or release (no flicker
    back).
  - `TAB_OPS` adds `hold`.
  - For `op === 'hold'`: `NO_IDS` → `S.ids = 0` (WAIT). "Unknown request." → `S.hold = 0` only. Never `S.ids = 0` for
    it: a v11 without holds still has codes.
- **Naming.** The app already has `S.held`, `heldTrk` and `countHeld` (auto-send holds and the count pause), and tests
  have `lib_ids.hold()` (it pauses photo saves). The new code uses **`onHold` / `isOnHold` / `holdOp*`** names, and CSS
  `.onhold`, so the two meanings never mix in code.
- **Copy.** The one card string that says "held" for the auto-send kind (line 3723, "This box is held; fix it and tap
  Send.") becomes "**This box waits; fix it and tap Send.**" The builder greps the visible copy for "held" and "hold":
  only the hold feature may use them.

### 3.2 The box's hold (one field)

```js
b.onHold = {
  k: '<uid>', why: ['Damaged'], txt: '…', at: <ms>, tap: <ms of the tap>, when: '…' /* backend's text, once in the sheet */,
  by: '<device name, or "this phone" until the sheet answers>', also: [ {k, at, when, by, why, txt} ], painted: 0|1,
  due: 'hold' | 'release' | undefined,   // a change made here that the sheet hasn't confirmed yet
  send: '<watch hits seen at the tap>' | undefined,   // held before it was in the sheet: send it when Ready (3.3)
  rekey: 1 | undefined,                  // the box lost its row: the hold goes to its next row under a new key (3.7)
  err: '…', errAt: <ms>, fails: <n>, refused: <bool>, row: <n>   // the last failure (refused: the backend answered it)
}
b.holdAt = <ms>   // the last hold or release tap, or the last hold answer applied: sheet reads asked before it are ignored (3.6)
```

- `isOnHold(b) = !!b.onHold && b.onHold.due !== 'release'`. The card is red exactly when this is true.
- **`waits(b)`** (line 1012) adds `|| !!(b.onHold && b.onHold.due)`. Then:
  - a CHECK, DUP, GONE or LEGACY box with a hold to write shows its action panel (Still / Keep / Send as a new
    row / This is its row);
  - it counts in "need checking";
  - it is located every 2 minutes;
  - WAIT mode pings every 5 minutes.
- **Field keeping:** no migration is needed. Every place that rebuilds a box keeps `onHold` and `holdAt`; the builder
  greps for object rebuilds. `resendFrom` does not need it.
- **`removeQuiet`** (line 3149) keeps a card that has `onHold`, or whose hold sheet is open (`S.holdFor === id`), as it
  keeps a card with its own photos or edits. A typed card the office is still typing then stays with its hold and
  shows its typed-changed panel; the hold goes once it is attached.

### 3.3 Hold (the tap)

Hold box (MORE) → reason sheet (4.2) → "Hold box":

```js
patchBox(id, x => { x.onHold = { k: uid(), why, txt, at: Date.now(), tap: Date.now(), by: 'this phone', also: [], due: 'hold' };
                    x.holdAt = Date.now();
                    if (!x.sheetRow) {
                      const seen = watchHits(x).join(' · ');
                      if (S.sending.has(x.id)) HOLD_SEND.set(x.id, seen);           // its own send on its way is the hold's
                      else if (!S.held.has(x.id) && !(S.plan && S.plan.list.some(q => q.id === x.id))) x.onHold.send = seen;   // (else he sends it)
                    } });
then: x.sheetRow ? queueHoldOp(id) : autoSend();
```

| The box is… | What happens |
|---|---|
| in the sheet, `ok`, own log, `holdMode()` | `hold` request now. Row red, card red. Notice "✓ Box #N is on hold. Row R is red in the sheet." |
| in the sheet, `holdMode()` false (v10, codes off, v11 without holds) | Card red. Panel: "Kept on this phone: the sheet can't show holds until the backend is updated." No request. It goes when the flag appears (`idsSeen` 0 → 1, `onIdMode`). |
| in the sheet, no connection | Card red. The request fails with no answer. Panel: "Not in the sheet yet: no connection. It goes again by itself." It goes again at once when any sheet check answers (3.4), on 'online' and at start-up; otherwise with the photo-save backoff. |
| CHECK / DUP / LEGACY | Card red. Panel: "On this phone only: the sheet turns red after you check its row (below)." It goes when the box is `ok` again (Still this box, Keep row, This is its row). |
| typed card (row typed by hand) | The hold is a write intent: `claimTyped` (SPEC-8 3.8), then the hold. Refused (typed-changed): local only, the card stays (3.2 `removeQuiet`) and says so. |
| another phone's card (imported, `ok`) | The same as an own box: holds that phone's row by its code. |
| GONE or OTHER LOG | No Hold button (section 4.1). Nothing in the sheet could turn red. |
| not in the sheet: Ready | `autoSend()`'s first loop (below) sends it now, as a tap on Send. When the append answers, `noteAnswer` queues the hold. |
| not in the sheet: being read, queued, or the camera still open on it | Card red. Panel: "Not in the sheet yet. It goes in red as soon as it is read." It goes when the read ends Ready (`autoSend` runs after every read, line 1923). |
| not in the sheet: Check (warnings) or a read error | Card red. Panel: "Not in the sheet: fix what the card asks below and tap Looks good (or Read again). Then it goes in red." The bar counts it (3.8). It goes after "Looks good"; the `ok` handler calls `autoSend()` when `b.onHold && b.onHold.send != null`. |
| being sent (`S.sending`) | Card red. That send is the hold's (`HOLD_SEND`, not `send`): when the append answers, `noteAnswer` queues the hold; with no answer it goes again at the next sheet check that answers (`sendFailed` puts `send` back); refused, or a repeat: the operator's ("Tap Send to sheet…"), never sent again by itself. Notice "Box #N is on hold. It goes into the sheet in red with its send." (fix round 2) |
| not in the sheet, waiting for the operator: the repeat bar open on it (`S.plan`), or a send he skipped or that was refused (`S.held`) | Card red, no `send`. Notice "Box #N is on hold on this phone. It goes into the sheet in red when you send it."; the panel "Not in the sheet. Tap Send to sheet to put it in (red)." Skip never sends it again by itself (fix round 2). |
| a box of another day | The same: rows are found by code, any day. |

**The hold's send.** In `autoSend()`'s first loop, beside `S.sendAfter`:

- **Which boxes:** `x.onHold && x.onHold.send != null && x.onHold.due !== 'release' && !x.sheetRow && !S.sending.has(x.id)
  && x.id !== S.current && !camOn(x.id) && !hasPendingEdit(x.id) && !countHeld(x) && viewStatus(x) === 'ready' &&
  !x.mayBeIn && !x.heldTrk` (`holdSends`).
  - `!countHeld(x)`: the 2-second count pause after + / − taps, as `autoNext`. A "Wrong count" box never goes in with
    its count half fixed. `countHold` already calls `editEnded`, which runs `autoSend` when the pause ends.
- **Steps:**
  1. Clear `send` (saved) before trying.
  2. A watch-list warning that wasn't on the card at the hold stops it: notice "Box #N: <warning> — check it, then tap
     Send."
  3. Otherwise `planSend([x])`, the tap path. A repeat opens the repeat bar for the operator, as a tap does.
- **`sendFailed` with no answer** (`!e.backend`): for each box of the list with `onHold`, put `send` back (as it was)
  and set `S.sendOffline = true`. The next sheet-check answer then calls `autoSend()` again: offline means it goes when
  the signal is back, without a loop.
- **A refusal or a repeat:** `send` stays cleared (and `HOLD_SEND` too: `planSend`'s repeat branch drops it). The card
  says "Not in the sheet. Tap Send to sheet to put it in (red)." The operator decides, as for any box.
- **Boxes with `mayBeIn` / `heldTrk`** ("may already be in the sheet", a repeat held before) never go by the hold. The
  operator decides first.
- **The auto-send setting doesn't matter:** this is the owner's "goes in right away".
- **Warnings are not skipped.** A hold does not count as "Looks good": a wrong count or missing weight must not go in as
  if checked. Owner question Q1 (section 8) asks whether he wants that.

### 3.4 The hold queue (one request at a time, like photo saves)

`HOLDQ = { q: [], running: false, cur: null }`, `queueHoldOp(id)`, `runHoldOps()`, `retryHoldOps(force)`.
`retryHoldOps` works as `retryLinks`: backoff 2, 4 … 60 minutes after each failed try; `force` skips the backoff only
for holds whose last failure got no answer (`!refused`), as `force && !linkRefused`.

**Where it is queued.** Next to every `queueLinks(id)` that follows a box getting its row:
- `noteAnswer` (the boxes taken);
- `bindTo`, and `bindRow` when found;
- the `still` handler;
- `claimTyped` success;
- `attachTo` success.

**Where it is retried.**
- `syncDay`'s answer: **`retryHoldOps(true)`**. A sheet check that answered proves the signal is back, and the
  'online' event often doesn't fire at the edge of coverage or on Wi-Fi without internet (lines 950, 3058). Holds the
  backend refused keep their backoff.
- `onIdMode`, the boot ping and the 'online' handler: `retryHoldOps(true)`.

**`holdOp(b)`:**

```
h = b.onHold; nothing due, or !holdMode()              → return (the card says why)
k0 = h.k, mode0 = h.due                                 (the request belongs to this tap)
due 'hold':
  rowState 'typed'                                     → claimTyped(b) first; false → return
  !canWrite(b)                                         → return (waits: check / dup / gone / otherlog / legacy)
  api('hold', {mode:'hold', stamp:b.rid, tab:b.tab, row:+b.sheetRow, key:k0, tap:h.tap, expect:b.accepted, why:h.why, text:h.txt})
due 'release':
  !b.rid                                               → delete onHold (nothing of it is in the sheet)
  !ownTab(b)                                           → return (otherlog: no Release button anyway)
  rowState not 'ok' and not 'gone'                     → return (check / dup / legacy: after the check, as a hold)
  api('hold', {mode:'release', stamp:b.rid, tab:b.tab, key:k0, expect:b.accepted})
```

**The answer belongs to its tap.** Every answer and every refusal is applied inside `patchBox`, and only while
`x.onHold && x.onHold.k === k0 && x.onHold.due === mode0`. Otherwise the operator tapped again meanwhile: the answer is
dropped and `queueHoldOp(id)` runs, so the newer tap goes next. Examples:
- Release in flight, then Hold again (a new key): the release's answer is dropped; the new hold goes (a new HELD block,
  or an ALSO line if the release never landed). The new hold and its typed reason are never deleted.
- Hold in flight, then Release: the hold's answer is dropped; the release of that key goes and ends it.

**Applying an answer** (always also `holdAt = Date.now()`):

```
hold:    answer.released  → notice "Box #N was already released (<by>, <when>)."; then
                            answer.hold (a newer hold) ? onHold = sheetHold(answer.hold) : delete onHold
         answer.hold      → onHold = sheetHold(answer.hold), row = answer.row (due, err cleared)
                            added: notice "Box #N was already on hold (<by>). Your reason was added to its note."
release: ok               → delete onHold; notice by the answer:
                            row R      "✓ Box #N released. Row R is back to its colors."
                            noRow      "✓ Box #N released. Its row is no longer in the sheet."
                              + cleaned "Row N is back to its colors."  + redLeft "Row N may still be red: recolor it in the sheet."
                            released / again: the same notice without a row part
```

**Refusals.** Nothing was written, and none counts toward `fails`.
- `NO_ROW`, `CLEARED`, `TWO_ROWS`, `CHECK`, `OTHER_TAB`, `BAD_STAMP` → `refusedWrite(b, e)`. The state says why; `due`
  stays and goes again when the box is `ok` (a release: `ok` or `gone`).
- `HOLD_CHANGED` (release) → `onHold = sheetHold(e.info.hold)` (due cleared). Notice: "Box #N was held again on
  another phone (<by>, <when>: <reason>). Your release was not done."
- `MOVED` → once more at once (`HOLD_MOVED_ONCE`, as `MOVED_ONCE`): the retry with the same key finishes the write on
  the real row (2.3 step 8.2). The second time: `movedText` notice and `setState('check', {why: 'moved'})`, as
  `linkRefused`.
- `NO_REASON`, `BAD_KEY`: a bug, not a wait. Notice with the backend's text. `err` is set, `refused` true and `fails`
  set to 99, so it is not retried by itself (the bar's `holds` mode can still retry it). `due` stays, so the card never
  claims the sheet is red.

**No answer, or another error.** `err`, `errAt`, `fails++`, `refused = !!e.backend`. The first time: notice "Box #N is
on hold on this phone, but row R couldn't turn red yet (<error>). It tries again by itself."

### 3.5 Release (the tap)

"Release hold" → the button turns into "Tap again to release" (`S.relTap = {id, from, until}`; the owner's own "Tap
again" pattern from Settings) → a second tap **between 0.6 s and 4 s** after the first. A second tap sooner (a double
tap, a bouncing finger) is ignored and the label stays. After 4 s the label goes back.

- **Never in the sheet:** `!b.rid` (not sent, legacy, typed, WAIT, or its code given back by "Not this box"). Delete
  `onHold` and `send`. No request. If a hold may have landed (a lost answer), the next sheet check shows it red again
  from the sheet, and the operator can release it there.
- **Otherwise:** `due = 'release'`, `delete rekey`, `holdAt = Date.now()` (the card stops being red at once, and shows
  the "Releasing…" line), then `queueHoldOp(id)`.
- **Its row in another log than this phone's now** (`otherlog`, the device was moved): a hold the sheet confirmed has
  no Release here (4.5 line 11). A hold not in that log yet (`due 'hold'`) keeps Release hold; a release (tapped there,
  or before the move) waits on the phone like any other and goes when the phone logs into that log again (nothing can
  go from here: `holdCanGo` is false). Neither counts in the bar's `holds` (3.8).

### 3.6 Other phones (the sheet check)

Each row of `dayRows` and `locate` may carry `hold`. `syncIds` passes `holdOn` (the answer had `hold: 1`) down to
`bindRow` and `located`. The hold part of `bindRow` runs only when:
- **`holdOn`** — an answer from a backend without holds (a rollback, the base 7c4065d) can't say "not held", so it
  leaves `onHold` as it is (card red, photos kept); and
- **`asked >= (x.holdAt || 0)`** — a sheet read asked before the box's last hold tap or answer is older than what the
  phone knows, so it is skipped for the hold (the next round has it).

```
no due              → r.hold ? onHold = sheetHold(r.hold) : delete onHold
due 'hold'          → r.hold, r.hold.painted, and h.k among its keys (k or also[].k)
                         → onHold = sheetHold(r.hold)                 (a lost answer: it went)
                      else keep (the queue sends it; a cut-off write is finished by the retry)
due 'release'       → !r.hold → delete onHold   (a lost answer: it went)   else keep
```

- **A box whose code is on no row** (`located`: deleted, or on an emptied row): `goneHold` takes the hold from
  `noRowHold[rid]` (deleted; only when the answer has `noRowHold`) or the emptied row's own `hold`. A hold the sheet
  showed here (no `due`, no `rekey`, the same code, `asked >= holdAt`, no Attach of the box on its way: `rowActions`)
  that the sheet no longer has ends here too, so
  the card stops being red and "Send as a new row" never brings a released hold back. One the sheet still has stays
  (or takes the sheet's newer record). A box gone with a hold waits (`waits`), so it is looked for every 2 minutes.
- `importCard(…, r, extra)` sets `onHold = sheetHold(r.hold)` when present.
- `sheetHold(h) = {k, why, txt, at, when, by, also, painted}`, with no `due`.
- So within one 30-s check, every phone of that log shows the box red with the reason, and any of them can release it.
- **Old phones** (v39, earlier v40 builds) ignore `hold`. Their Update and photo saves keep the red (2.8), and their
  claims and resends end the hold cleanly in the backend (2.9).

### 3.7 A held box leaving its row

The backend ends the hold of a row whose code it takes off (2.8). The app only carries the hold to the box's next row:

- **Own box, "Not this box":** after the claim succeeds, the box is GONE without a code. `onHold` stays (no `due`) with
  `rekey: 1`, and the card stays red: "Its row is no longer in the sheet. Send it as a new row or attach it, and it
  goes in red there." The old row is already back to its colors with a `NOT HELD` line.
- **"Send as a new row" and "Attach to a row…" on a held GONE box:** `rekey` is **not** set at the tap (fix round 2).
  Until the backend takes the old hold off, the box's hold is an ordinary gone hold: an Attach list opened and closed,
  or a "Send as a new row" that found a repeat and was Skipped or Cancelled, changed nothing in the sheet, so a release
  on another phone ends it here too at the next sheet check (`goneHold`), and a later "Send as a new row" writes a
  plain row. (Before, `rekey: 1` at the tap made `goneHold` skip it, and the released hold came back red on the next
  row.) `rekey: 1` is set when the backend did end it, or may have:
  - the box gets its row (`holdToRow(x, lost)`, lost = it was GONE or it carried `resendFresh`): `bindTo` (Attach,
    mark as sent), `noteAnswer` (the resend's answer, also `again`), `bindRow` (a resend whose answer got lost);
  - Skip or Cancel (`undoResend`) of a resend whose code was on a row the office had **emptied**: the fresh append took
    the code off that row before it found the repeat (`againIds_` → `lift_`, NOT HELD), so the hold goes to the box's
    next row;
  - an Attach claim answered `MOVED` (its hold ended before the code went on) or not answered at all; `bindRow` then
    takes a pending `rekey` to the row the box is found on.
- **The first answer that gives the box a row** (`noteAnswer`, `attachTo`'s claim, `bindRow`'s first find) re-keys:
  `k = uid(), due = 'hold', also = [], by = 'this phone'`, `delete rekey`, then `queueHoldOp`. The new key is needed:
  the old one is in `HOLDS_DONE` now and would be answered "released".
- **Another phone's card (imported), "Not this box":** `delete onHold` here only. The row and its hold belong to the
  other phone's box, which keeps both. Nothing is released.

### 3.8 Interplay

| Feature | Held box |
|---|---|
| Auto-send | Unsent held boxes go by the hold's send (3.3). Any setting, not paused by `autoSendPaused`, not by the watch list not loaded (it's a tap). The count pause applies. |
| Send to sheet (card or bar) | As usual. The hold follows the answer. An unsent held box sent by the operator's tap: that tap is its hold's send (`planSend` clears `send` into `HOLD_SEND`, as autoSend does; a hold with no `send` — held while the operator decided — goes into `HOLD_SEND` all the same, fix round 2), so a repeat Skipped then never comes back by itself, and a send with no answer goes again at the next sheet check that answers. |
| Update sheet row, Undo update | As usual (`updateId`). The row stays red with its note: values only, 2.8. The hold is no part of the Undo. |
| Photos (`photosId`) | As usual. The row stays red. |
| Print label, Print 1/N… | Unchanged (no "HELD" on the label: left out). |
| Delete box | The confirm adds a line (4.5). A card with a code and a hold: its code is **not** added to `goneBids`, so the card comes back (as another phone's card) at the next sheet check of its day while its row is held, with Release. Once released, deleting it again keeps it away as usual. A hold only on this phone ends with the card: no code, or one the sheet hasn't confirmed (`due 'hold'`: no connection, its row in CHECK) — the confirm says so and never promises red or a comeback (if it reached the sheet after all, its card comes back held). Its row in another log: the confirm says the red stays there and to release it from a phone of that log. Its row GONE (deleted, or emptied by the office): no sheet check lists it, so the card never comes back and no phone could release it — the confirm says to release it first and promises no comeback, nor that its row stays in the sheet (fix round 2). |
| Photo purge (Settings) | `purgeSafe(b)` returns an empty set while `b.onHold` is set (held, or releasing): a held box's photos are the evidence. The purge's own `locate` answer protects too: a box whose entry carries `hold` keeps its photos, even if its card hasn't seen the hold yet (another phone held it). The result line adds "Kept N photos of boxes on hold." After release, the usual rules (7 days, confirmed in Drive). |
| Read again, + Camera, Phone camera | Unchanged. Hold doesn't block them. |
| Card list filters and stats | 4.3. |
| Bottom bar | New mode **`holds`**, after `check` and before `day`. n = held boxes of any day whose hold is not in the sheet and needs a tap or a retry: `due 'hold'` with `err`; an unsent box whose `viewStatus` is check or error, or whose hold's send was cleared (refused, repeat skipped); `due 'release'` with `err`. Text "{n} hold{s} not in the sheet yet — tap to see". Tap: `retryHoldOps(true)`, then open the first such box's day with the "held" filter (a release waiting: no filter, the day's whole list — the "held" filter would hide it) and expand its card. Holds waiting for a row check count in "need checking" instead. A box whose row is in another log than this phone's (`otherlog`) never counts: no tap can send it from here, and counting it would hide the bar's other modes (`day`, `photos`) for good. |
| Work meter | Unchanged. |

## 4. UI

### 4.1 Where the buttons go

- **"Hold box"** goes in the card's **MORE** row, after Print 1/N… and before Undo update, so its place never moves when
  Undo comes and goes.
  - Why MORE: holds are rare, MORE has room, and a solid red button is easy to find among neutral ones. The primary
    area stays for the per-box flow (Send, Looks good, Update, the cameras).
  - It is shown when `!isOnHold(b)` and `b.rowState` is not `'otherlog'` or `'gone'`, and not on a typed card that
    already failed to attach (`stateInfo.why`).
- **The hold panel** is the first thing in the opened card's `.detail`, above any error and state panel, whenever
  `b.onHold` is set. It holds the reason and **"Release hold"** (full width). Release is never in MORE and never near
  Delete box (bottom right of the card).
- **OTHER LOG:** the panel shows the hold without Release. Text: "Held in {TAB}. Release it from a phone that logs into
  {TAB}."

### 4.2 The reason sheet

A bottom sheet built from the print prompt's classes (`.pp` / `.pp-in`), id `holdPrompt`, `role="dialog"`,
`aria-modal`. `.pp-in` gets `max-height: 85dvh; overflow: auto`, so a phone's keyboard can't hide the buttons.
`S.holdFor` is the box id while it is open.

```
┌───────────────────────────────────────────┐
│ HOLD BOX #12 — ACME CORP                  │  <b id="hpTitle">
│ What is wrong? Tap one or more, or type.  │  .muted
│ ┌───────────────┐ ┌───────────────┐       │  .hold-why: 2 columns, 48 px rows, aria-pressed toggles
│ │ Damaged       │ │ Wrong count   │       │
│ ├───────────────┤ ├───────────────┤       │
│ │ Missing items │ │ Opened/customs│       │
│ ├───────────────┤ └───────────────┘       │
│ │ Wrong label   │                         │
│ └───────────────┘                         │
│ ┌───────────────────────────────────────┐ │
│ │ Type more (optional if you tapped one) │ │  <textarea id="hpText" maxlength="300">, 16 px, ≥ 88 px
│ └───────────────────────────────────────┘ │
│ Pick a reason or type one.                │  #hpHint, aria-live polite, shown only while Hold box is off (its place kept)
│ [ Cancel ]              [ HOLD BOX ]      │  52 px; Hold box = .btn.hold, disabled until a reason
└───────────────────────────────────────────┘
```

- **A pressed quick button:** shows "✓ " before its word and takes the pressed style (4.4). Its state is never shown by
  color alone.
- **The sheet never moves under the finger** (fix round 1). It is a bottom sheet, so anything that grows or shrinks in
  it moves everything above. So: the hint keeps its place while Hold box is on (`visibility: hidden`, not `hidden`);
  the ✓ sits in the quick button's own left padding (`.ck`, absolutely placed; `padding-left: 22px` on every quick
  button), so a pressed word wraps exactly as before; the pressed edge is drawn inside the 1 px border (an inset
  shadow), not as a 2 px border. A fast second tap lands on the reason it was aimed at.
- **Line breaks:** a quick word breaks only between words or after its slash ("Opened/" + "customs": `<wbr>` after the
  slash, `overflow-wrap: break-word`), never inside a word.
- **Reason required:** at least one quick word, or at least 2 letters or digits typed. Same rule as the backend's
  `NO_REASON`.
- **Opening:** focuses the first quick button and starts empty.
- **Escape and Cancel:** close it, and nothing is kept. A tap outside does nothing (as the print prompt).
- **The card gone while open** (deleted by the operator, or another phone's card dropped): the sheet closes. A card the
  sync would drop stays while the sheet is open on it (3.2 `removeQuiet`).
- **Hold box:** closes it, then 3.3.

### 4.3 The held card

The card is red exactly when `isOnHold(b)`:
- `<article class="card onhold">`: a 3 px solid red border.
- **The `card-top` header:** solid red, white text. The sub line (`.who span`, normally muted) is white too. The box
  number badge keeps its kraft color.
  - Collapsed, a held card is a red bar in the list.
- **The badges:** a "HELD" badge (`.st.onhold`, white badge, red text) **above** the usual status badge ("HELD"
  "Check", "HELD" "Ready", "HELD" "✓ Row 12"), both in the header's one status column (`.st-pair`, a right-aligned
  column; the HELD badge a little smaller: 11 px, 2 px × 6 px padding). A held box that still needs a tap reads
  differently from one that is red in the sheet, even collapsed. Fix round 1: side by side, the extra column took the
  customer's name down to 3 letters at 320 px ("ACM…"); stacked, the name keeps a plain card's width (less the 3 px
  border) and the header is no taller.
- **A chip:** `HELD: Damaged, Wrong count` (or the start of the typed text), at most 60 characters, solid red.
- **The hold panel:** `.hold-panel`. It does not look like the red error panel (`.err`), which may sit right under it:
  - a **solid red strip** on top, white text: `HELD · 14:32 · Dock phone` (another day: `HELD · 7 DEC 14:32 · Dock
    phone`);
  - under it, on a light red tint with a 2 px red border, dark red text:

  ```
  Damaged, Wrong count: corner crushed, 2 of 3 pieces
  Also 14:35 · Phone 2: Missing items             (one line per also)
  <status line, 4.5>
  [        Release hold        ]                  (.btn.release, full width, 52 px)
  ```

- **Releasing** (`due === 'release'`): not red. A muted line takes the panel's place: "Releasing… row R goes back to
  its colors." After a failure, an amber `.reasons` line: "Release not in the sheet yet (<error>). It goes again by
  itself."
- **List filters and stats:**
  - The day stats line adds ` · N held` (the day on screen).
  - A new day chip "N held" (`key: 'onhold'`, solid red, `.day-chip.onhold`) filters to held cards
    (`boxMatchesFilter`: `isOnHold(b)`).

### 4.4 Colors, sizes, CSS

New tokens:
- on `:root`: `--hold:#B3261E; --hold-ink:#FFFFFF; --hold-bg:#FBE3E1; --hold-tx:#7A1712;`
- in the `@media (prefers-color-scheme: dark){:root{…}}` block: `--hold:#CC2D2D; --hold-ink:#FFFFFF; --hold-bg:#3B1412;
  --hold-tx:#FFB4AB;`

The app has no manual theme switch; the dark block is the only override.

```css
.btn.hold{background:var(--hold);color:var(--hold-ink);border-color:var(--hold)}                 /* Hold box: solid red */
.btn.release{background:var(--kraft);color:var(--kraft-ink);border:2px dashed var(--kraft-ink)}  /* Release hold: its own */
.card.onhold{border:3px solid var(--hold)}
.card.onhold .card-top{background:var(--hold);color:var(--hold-ink)}
.card.onhold .who span{color:var(--hold-ink)}
.st.onhold{background:var(--hold-ink);color:var(--hold)}
.st-pair{display:flex;flex-direction:column;align-items:flex-end;gap:2px}   /* HELD above the status (fix round 1) */
.st-pair .st.onhold{padding:2px 6px;font-size:11px}
.chip.onhold,.day-chip.onhold{background:var(--hold);color:var(--hold-ink)}
.hold-panel{display:flex;flex-direction:column;gap:6px;border:2px solid var(--hold);background:var(--hold-bg);color:var(--hold-tx);border-radius:8px;padding:0 12px 10px;font-size:15px;overflow:hidden}
.hold-panel .hold-strip{margin:0 -12px;padding:8px 12px;background:var(--hold);color:var(--hold-ink);font:700 18px/1.1 var(--f-display);letter-spacing:.05em;text-transform:uppercase}
.hold-panel .btn{width:100%;min-height:52px}
.hold-why{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.hold-why .btn{position:relative;min-height:48px;min-width:0;padding-left:22px;overflow-wrap:break-word}   /* (fix round 1) */
.hold-why .ck{position:absolute;left:7px;top:50%;transform:translateY(-50%)}                                 /* its ✓ */
.hold-why .btn[aria-pressed="true"]{background:var(--hold-bg);color:var(--hold-tx);border-color:var(--hold);box-shadow:inset 0 0 0 1px var(--hold)}
#hpText{width:100%;min-height:88px;font-size:16px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);padding:10px 12px;resize:vertical;text-transform:none}
#holdPrompt .row-actions .btn{flex:1;min-height:52px}
```

**Main card buttons, one style each.** A fast tapper tells them apart by color, fill and place:

| Button | Look (light / dark) | Where |
|---|---|---|
| Send to sheet | solid green (`.btn.go`); the bar too while it offers "Send N to sheet" | top of the actions |
| Looks good | solid black / solid white (`.btn.primary`) | top |
| Update sheet row | solid blue (`.btn.upd`); the bar's "Update N changed rows" too | top |
| Phone camera | solid camera yellow (`.btn.tape`) | middle pair |
| **Hold box** | **solid red** (`.btn.hold`) | MORE row |
| **Release hold** | **solid kraft (cardboard) with a dashed dark border** (`.btn.release`) | red hold panel, top of the card |
| Delete box | red outline, no fill (`.btn.danger`) | bottom right |

Why Release is kraft and dashed:
- No other button is kraft or dashed.
- Kraft is the box's own cardboard color: "back to a normal box".
- Against red, kraft is much lighter (L 0.33 vs 0.11), so even with red-green color blindness it doesn't read as the red
  Hold or the red-outlined Delete.
- Purple was rejected: with protanopia it looks like Update's blue.
- The dashed border makes it unique in grayscale too.

**Contrast, computed with the WCAG formula:**

| Pair | Light | Dark |
|---|---|---|
| Hold box, held header, chip, panel strip: white on `--hold` | 6.54 | 5.28 |
| HELD badge: `--hold` on white | 6.54 | 5.28 |
| Hold panel text `--hold-tx` on `--hold-bg` | 8.77 | 9.55 |
| Release: `--kraft-ink` on `--kraft` | 6.12 | 4.89 |
| Red border vs card (non-text, ≥ 3) | 6.30 | 3.18 |
| Release's edge vs the hold panel (non-text, ≥ 3) | 13.85 (dashed border) | 4.27 (fill) |
| Pressed reason border vs its fill (non-text) | 5.35 | 3.07 |

**Sizes:**
- Hold box: 48 px (`.card-actions .btn`).
- Release hold: 52 px, full width.
- Quick reasons: 48 px, two per row down to 320 px wide.
- Sheet buttons: 52 px.
- Textarea: ≥ 88 px, 16 px text (no iOS zoom).
- No horizontal page scroll at 320 px with the sheet open.

### 4.5 Copy

Plain, short. Each string appears once in the code.

- **Buttons:** "Hold box" · "Release hold" → "Tap again to release" · sheet: "Cancel", "Hold box".
- **Sheet:**
  - title "Hold box #{seq} — {CUSTOMER}";
  - "What is wrong? Tap one or more, or type.";
  - placeholder "Type more (optional if you tapped one)";
  - hint "Pick a reason or type one.".
- **Quick words** (exactly these, also the backend's list): Damaged · Wrong count · Missing items · Opened/customs ·
  Wrong label.
- **Badge, strip and chip:** "HELD" · "HELD · {time} · {by}" · "HELD: {reasons}".
- **Hold panel status lines** (one at a time, first that applies):
  1. In the sheet: "Row {R} is red in the sheet. The reason is in a note on its customer cell."
  2. In the sheet, its write not finished (`painted` 0, another phone's hold): "Held, but row {R} isn't red in the
     sheet yet. The phone that held it tries again."
  3. Request on its way: "Putting it on the sheet…"
  4. Not sent, being read or queued: "Not in the sheet yet. It goes in red as soon as it is read."
  5. Not sent, needs a tap (check warnings, read error): "Not in the sheet: fix what the card asks below and tap Looks
     good (or Read again). Then it goes in red."
  6. Not sent, the hold's send was refused, or the operator skipped a repeat: "Not in the sheet. Tap Send to sheet to put
     it in (red)."
  7. No connection or an error: "Not in the sheet yet ({error}). It goes again by itself."
  8. Check, dup or legacy: "On this phone only: the sheet turns red after you check its row (below)."
  9. Backend without holds or codes: "Kept on this phone: the sheet can't show holds until the backend is updated."
  10. Gone: "Its row is no longer in the sheet. Send it as a new row or attach it, and it goes in red there."
  11. Other log, the hold confirmed in that log: "Held in {TAB}. Release it from a phone that logs into {TAB}." (no
      Release button). Not in that log yet (`due 'hold'`): "Not in {TAB} yet, and this phone logs into {THIS TAB} now:
      the hold goes when this phone logs into {TAB} again." (Release hold stays.)
- **Releasing, its row in another log:** an amber `.reasons` line: "Release not in {TAB} yet, and this phone logs into
  {THIS TAB} now: it goes when this phone logs into {TAB} again. Until then its row there may stay red."
- **Notices:**
  - "✓ Box #{seq} is on hold. Row {R} is red in the sheet."
  - "Box #{seq} is on hold. It goes into the sheet in red now." (unsent, ready)
  - "Box #{seq} is on hold on this phone. It goes into the sheet in red once it is ready." (unsent, not ready)
  - "Box #{seq} is on hold. It goes into the sheet in red with its send." (its send on its way)
  - "Box #{seq} is on hold on this phone. It goes into the sheet in red when you send it." (the repeat bar open on it,
    or a send skipped or refused)
  - "✓ Box #{seq} released. Row {R} is back to its colors."
  - "✓ Box #{seq} released. Its row is no longer in the sheet." + "Row {N} is back to its colors." / "Row {N} may still
    be red: recolor it in the sheet."
  - "Box #{seq} was already on hold ({by}). Your reason was added to its note."
  - "Box #{seq} was already released ({by}, {when})."
  - "Box #{seq} was held again on another phone ({by}, {when}: {reason}). Your release was not done."
  - "Box #{seq} is on hold on this phone, but row {R} couldn't turn red yet ({error}). It tries again by itself."
- **Delete confirm, added:**
  - held, with a code, the hold confirmed by the sheet (no `due`): "Release it first if the problem is solved: deleting
    the card doesn't take the red off. While its row is held, its card comes back."
  - the same, its row in another log: "Deleting the card doesn't take the red off its row in {TAB}: release it from a
    phone that logs into {TAB}."
  - held on this phone only — no code, or the sheet hasn't confirmed the hold (`due 'hold'`): "Its hold is only on this
    phone and ends with it."
  - the hold confirmed, its row GONE: "Its row is no longer in the sheet, but its hold is still on: tap Release hold
    (above) first. Once the card is deleted, no phone can release it, and a row the office only emptied stays red."
    (and not "Its row stays in the sheet.")
- **Auto-send error line** (line 3723, changed): "Automatic send failed: {error}. This box waits; fix it and tap Send."
- **Bar:** "{n} hold{s} not in the sheet yet — tap to see".
- **Day stats and chips:** "· {n} held" · "{n} held".

## 5. The office's hand edits

| Office does | Result |
|---|---|
| Inserts or deletes rows above, drags the row, cuts and pastes the whole row, sorts the whole sheet | Code, colors and note move together. Release finds it by its code and restores it. |
| Deletes the held row | The red goes with it. The card goes GONE (by the sheet check or a refusal). Release answers `noRow` and ends the hold. "Send as a new row" ends it too (2.8 `endNoRow_`) and holds the new row. |
| Clears the whole row (selects the row number, presses Delete: A..BK, the code too) | Red and note stay; the card goes GONE. New rows go below it, never onto it (`nextFree_`). Release (`noRow`), "Send as a new row", Attach and pruning find it by its HELD line — at its saved row number, or anywhere in the log after rows were inserted, deleted or dragged (2.4 a) — take the red off and add RELEASED. If it can't prove the row, the notice says "Row N may still be red". |
| Clears A:G only (the code stays) | Red and note stay; the card goes GONE (emptied). New rows skip it. Release works on an emptied row and takes the red off. Hold refuses `CLEARED`. |
| Copies the held row | Two red rows with one code: the card goes DUP. Release is refused (`TWO_ROWS`) and waits. "Keep row N" takes the red off the copy and adds `NOT HELD — copy of row N` to its note; the hold stays on row N, and the release goes. |
| Copies the held row's **cells** (A..BJ, not the row: BK is hidden) into another row | The copy is red with a copy of the note, and no code. It is **not held**: no phone sees it, and the app never touches it. Its HELD line names the held box's tracking, which is not the copy's. The office recolors it. Owner check G7. |
| Moves part of a row (cut A:G, sort A:H only) | The code stays; the gate catches the content (CHECK). Release takes the red off the code's row only if its A still has the hold's note, or the row is emptied, or it still passes the gate. Otherwise release waits on CHECK, and nothing is written to the delivery now on that row. Red that moved with the cells stays (office). The owner was told not to do this (SPEC-8 Q6). |
| Recolors cells while held | Kept on release. |
| Had colored or noted the row before | Its colors come back on release. Its note stays above the app's lines. |
| Edits or deletes the note | The app never reads it, except to find its own HELD line. Without it, release still takes the red off but writes no RELEASED line. |
| Takes the red off by hand | Not seen: the phones still show held until Release is tapped. If another phone then holds it, the row turns red again and the note says the earlier hold's red was taken off by hand. |
| Inserts a row right next to a held row | Sheets may copy the red into the new row. It is not held; new boxes skip it; the office recolors it. Owner check G3. |
| Restores an older version | Colors and note return to that version; the records don't. Left out (rare, visible). |

## 6. Deliberately left out

- **Adding to a hold's reason from the phone that held it:** release and hold again; the note keeps both. Another phone
  can add a reason by holding (it gets "added").
- **Releasing from the sheet** (the office removing the red): not detected, except when a new hold meets it (2.3 step
  7).
- **Removing the red from cell copies or inserted neighbours:** that is the office's (they have no code).
- **Holding from another log's phone:** hidden. **Holding a GONE card:** use Send as a new row / Attach first.
- **"HELD" on the printed label, an email or alert to the office, a hold history screen on the phone.**
- **Undoing red written onto the wrong row in the sub-second MOVED race:** it is reported and logged, as for photos
  (SPEC-8 risk 1). The hold itself is finished on the real row by the retry.
- **Refusing a hold tapped offline that reaches the sheet after another phone released the box:** it lands, and its
  HELD line shows the tap time, so the office sees the order.
- **Keeping photos after a release:** the normal rules apply.
- **A font or text color change for readability on red:** only backgrounds and the note are touched, to keep the
  restore simple. `HOLD_COLOR` can pick a lighter red.
- **Detecting conditional formatting that hides the red:** owner check G2.

## 7. Test plan

Write every test first. Run it on the base commit (7c4065d) and see it **FAIL for the right reason**: no `hold` op, no
flag, no fake formats, no button. Then build until it passes. New shared helpers go in **`tests/lib_hold.js`**:
- `RED = '#ff0000'`;
- `bgs(sh, r, n = 62)` → 62 colors;
- `noteAt(sh, r)`;
- `holdRec(be, stamp, tab)` (the parsed property or null) and `doneKeys(be)`;
- `holdCall(be, stamp, o)` / `relCall(be, stamp, o)`, which build the request bodies;
- `holdTap(T, id, {why, text})` (MORE → sheet → picks → Hold box);
- `releaseTap(T, id)` (both taps, 0.7 s apart).

Not in `lib_ids.js`, whose `hold()` means something else.

### 7.1 The fake sheet (tests/lib_g6.js)

**Formats.**
- `Sheet.fmt = new Map()`: row → `Map(col → {bg, note})`.
- The helpers `sh.bg(r, c)` (default `'#ffffff'`), `sh.note(r, c)` (default `''`), `sh.paint(r, c1, c2, color)` (an
  office recolor) and `sh.clearFormats(r, c1 = 1, c2 = 63)`.
- **Moves exactly as Sheets moves formatting:**
  - `insertRowsBefore`, `deleteRows`, `moveRow`, `cutRow`, `copyRow` and `sortRows` without `cols` carry the row's
    formats;
  - `sortRows` with `cols`, `cutCells(c1..c2)` and `copyCells(c1..c2)` carry only those columns' formats; a cut's
    source cells lose theirs;
  - `clearCells` (clear contents, any columns, A..BK included) keeps formats;
  - `getLastRow()` ignores rows that only have formats or notes.
- **`Range`:**
  - `getBackgrounds()` / `getBackground()`: lowercase `#rrggbb`, `'#ffffff'` when unset.
  - `setBackground(c)`: every cell; `null` resets. A CSS name (`'red'`) or `'#F66'` is stored as Sheets would report
    it (`'#ff0000'`, `'#ff6666'`), so a missing normalization fails the B1 color variant.
  - `setBackgrounds(grid)`: `null` resets.
  - `getNote()`, `getNotes()`.
  - `setNote(t)`: `''` or `null` deletes. `setNotes(grid)`.
- Each `set*` first fires `ss.beforeWrite` (the hand edit at the last instant, as `setValues` does). A test can make it
  throw once (`ss.failOnce = 'note'`) to act as a transient "Service Spreadsheets failed".
- Each `set*` records `audit.fmtWrites.push({sheet, row, cols, kind: 'bg' | 'note'})` while an audit is on. Office
  helpers bypass it, as for values.

**Invariant (`checkInvariant`), new rules:**
- (a) an op other than `hold` writes formats only as a hold ending (2.8): each fmt write is on a row whose code that
  same request wrote `''` (a lift), or on a row with no code whose A note had a `HELD ` line before the request (an
  `endNoRow_` cleanup); otherwise "`<op>`: changed colors or notes of row N";
- (b) `hold` with any value write (`audit.writes`) → violation (no branch allows it);
- (c) every fmt write (any op) is notes only in column 1 and backgrounds only in columns 1..idCol-1; every `hold` fmt
  write is on `out.row` of the request's tab, which carries `body.stamp` after the request, or on the answer's
  `cleaned` row, or — only when that request ended a hold as `'pruned'` (`HOLDS_DONE`) — on a row with no code whose A
  note had a `HELD ` line (a pruned hold's cleared row), unless the answer is `MOVED` with a ROWLOG line (the documented
  race);
- (d) `hold` joins `photosId|updateId|claim` in the "outside the request's log" tab check.

`bridge()` (lib_g2 and lib_g4 models) doesn't need formats: those tests never hold.

### 7.2 Backend tests (node, the real Code.gs through lib_g6)

**B0 `v40_hold_fake_sheet.js`: the fake itself.**
- (a) default `'#ffffff'`; set/get round trip lowercased; `'red'` reads `'#ff0000'`; `setBackground(null)` resets;
  notes set, read and deleted;
- (b) formats follow `insertRowsBefore`, `deleteRows`, `moveRow`, `cutRow`, `copyRow` and whole-row `sortRows`;
  `sortRows(..., 8)`, `cutCells(A:G)` and `copyCells(A:BJ)` move or copy only those columns; `clearCells` (A..BK) keeps
  formats; `getLastRow` ignores a format-only row;
- (c) `beforeWrite` fires before `setBackground` and `setNote`; `failOnce = 'note'` throws once;
- (d) a Code.gs patched (`src`) to `setBackground` in `updateId_` gives an invariant violation (`be.violations`),
  and so does one that writes a value in `hold_` (the pattern of `v40_loop_invariant_blind.js`; reset
  `process.exitCode` after).

**B1 `v40_hold_backend_basic.js`.** An `idsBackend`, a separator at 99, rows 100–102 of today. Row 101: C101
`#fff2cc` and AV101 `#d9ead3` (office colors), and a note "call first" on A101. The stamp `s` is on 101.
- **Flags:** `doGet`, `ping`, `dayRows` and `locate` answer `hold: 1`.
- **Hold** `{why: ['Damaged', 'Wrong count', 'Bogus'], text: ' corner\n crushed '}`:
  - answer `ok`, `row 101`, `hold.why = ['Damaged', 'Wrong count']`, `hold.txt = 'corner crushed'`, `hold.by = 'main
    code'`, `hold.painted = 1`;
  - `bgs(101)` all `RED`; BK unchanged; A–BK values unchanged;
  - rows 99, 100 and 102: backgrounds and notes unchanged;
  - the note is exactly `call first\n\nHELD <when> · main code · <B101>\nDamaged, Wrong count: corner crushed`;
  - property `HOLD_<s>` has `painted: 1`, `row: 101` and the run-length originals.
- **Reads:** `dayRows` row 101 has `hold.k`; rows 100 and 102 have no `hold`. `locate [s]` has `hold`.
- **Again:** the same key gives `again`, and the audit shows **zero** writes of any kind.
- **Release:**
  - `restored: 62, kept: 0` (every cell was still hold red; 60 go back to no fill, C and AV to the office's colors);
  - C101 `#fff2cc` and AV101 `#d9ead3` are back, every other cell `'#ffffff'` (no fill);
  - the note ends with `\nRELEASED <when> · main code`;
  - `HOLD_<s>` is gone; `HOLDS_DONE` has the key.
- **Again:** release again gives `released: {when, by}`, zero writes. A hold with the released key gives `released`,
  zero writes.
- **A new hold** with a new key: a second HELD block after a blank line, and the row red again.
- **Late tap:** a hold with `tap` 20 minutes ago: the HELD line shows that time, then `(in the sheet <now>)`. A `tap`
  in the future or 40 days ago is ignored (now).
- **Color variants** (fresh backends): `HOLD_COLOR` `'red'` and `'xyz'` paint `#ff0000`; `' #FF6666 '` and `'#f66'`
  paint `#ff6666`. After each, release restores every cell (no cell left red).
- **Done list:** 100 hold/release cycles on three stamps: `HOLDS_DONE` stays ≤ 8,000 characters, the newest released
  key still answers `released`, and no `HOLD_` property is left.

**B2 `v40_hold_backend_refusals.js`.** Nothing is written for any of these: each checks no value, background or note
changed anywhere, and no `HOLD_` property was added.
- **Old backends:**
  - `ID_READY` unset: `NO_IDS` (hold and release);
  - `v10src()`: "Unknown request.";
  - `gitShow('7c4065d:backend/Code.gs')`: "Unknown request.", and `ping` has no `hold`.
- **Bad requests:**
  - `OTHER_TAB` (tab MARC from a main device);
  - `BAD_STAMP`;
  - `BAD_KEY`;
  - `NO_REASON`: no `why` and text `' . '`; and `why: ['Bogus']` with no text.
- **Rows:**
  - `NO_ROW` (an unknown stamp);
  - `TWO_ROWS` after `copyRow` (hold, and release of a held row);
  - `CLEARED` after `clearCells`;
  - `CHECK`: a weak box with its weight edited by hand; a strong box with its tracking edited. Answers carry
    `cells`.
  - A strong box with only its weight edited: the hold **passes**.
- **`HOLD_CHANGED`:** release with an unknown key on a held row; the answer carries `hold`.
- **Two logs, one stamp:** the same stamp on a MAIN row and a MARC row. Held from MARC: MAIN's `dayRows` row has no
  `hold`, MAIN's release answers `again` and writes nothing, and the MARC row is still red.
- **A bad record:** `HOLD_<s>` set by hand to `'{not json'`: `dayRows` and `locate` answer normally (the row has no
  `hold`), and a new hold on `s` works and overwrites it. A bad `HOLDS_DONE` counts as empty.

**B3 `v40_hold_backend_office.js`.** Hold row 101, then each separately on a fresh backend:
- **Moves:** `insertRowsBefore(100, 2)` → release finds 103 and restores it exactly. `moveRow(101, 108)` → the same at
  108. Whole-row `sortRows` → the same.
- **Office recolors** D101 `#00ff00` while held: release keeps it (`kept: 1`); the rest are restored.
- **Delete:** `deleteRows(101, 1)` → release gives `noRow: true`, `row: 0`, no `cleaned`, no `redLeft`, no writes,
  record gone.
- **Delete, a held neighbour moves up** (fix round 1): rows 101 and 102 both held; `deleteRows(101, 1)` → box 101's
  release: `noRow`, no `redLeft`, no writes; row 101 (box 102's) stays red with its record. The same with a delivery
  typed by hand (no code) the office colored solid red moving up into the held row's place.
- **Clear A:G:** `clearCells(101, 1, 7)` → release restores the colors and adds RELEASED (emptied row); hold on that row
  gives `CLEARED`.
- **Partial move:** `cutCells(101 → 110)` (A:G) → release paints only cells of 101 still red (H..BJ: the row is
  emptied), writes no note line (the note went with A), and A:G at 110 stay red (the documented partial-move result).
- **Partial move, another delivery pasted:** after that cut, another delivery's A:G (with its own note "fragile") goes
  into 101 → release answers `CHECK`, nothing is written, and A101's note is still exactly "fragile".
- **Whole-row clear, then append** (hold the **last** row of the log, 102): `clearCells(102, 1, 63)` (code too).
  - Append 1 box: it lands on 103, not on 102. Row 102 is still red with its note.
  - The next day's first box: its date separator is not on 102 and is not red.
  - Release: `noRow`, `cleaned: 102`; row 102 is back to its colors with a RELEASED line.
  - Variant: the row at the saved row number is red but its note has no HELD line of this hold → `redLeft`, nothing
    written there.
- **A:G cleared, code kept, on the last row:** append 1 box → it lands below; BK of the held row still has its stamp.
- **Inherited red:** a blank row 103 painted `RED` by hand under the held row 102: append 1 box → it lands on 104.
- **MARC:** a MARC device holds its row under a MARC separator. The separator row's backgrounds (preset `#cfe2f3`) and
  font size are unchanged after hold and release.
- **Copy:** `copyRow` → DUP; `claim keep` of 101 → the copy's cells are back to the originals (no `RED`), its note ends
  with `NOT HELD … copy of row 101`; 101 still red; the record stays with `row: 101`. Then release works.
- **Cell copy:** `copyCells(101, A..BJ → 120)` → row 120 is red with the note copy and no code; nothing the backend does
  (append, release) touches 120.
- **Prune:** 21 records older than 30 days with no row are ended on the next hold (`HOLDS_DONE` by `'pruned'`); one
  with a row is kept.

**B4 `v40_hold_backend_two_phones.js`.** Devices A and B (`G6.device`).
- A holds (key a). B holds (key b): `added: true`; the note has one HELD block plus `ALSO <when> · <B name>: Missing
  items`; the audit shows no background write in B's call; one record with `also[0].k === b`.
- B's retry: `again`. B releases with key b: released (b is one of its keys).
- A's lost-answer retry of hold with key a: `released`, no write.
- C holds again (key c). A's hold retry with key a: `released` (with C's hold in the answer), no write, no ALSO line.
  A releases with stale key a: `HOLD_CHANGED`, still held, still red.
- **The office took the red off:** C's hold is on; the office paints A..BJ back to white and C101 `#fff2cc` by hand.
  B holds (key e): a normal hold (not `added`); the row is red again; the note has the `RELEASED in the sheet (red
  taken off by hand)` line and a new HELD block; C's keys answer `released`. Release with e restores C101 `#fff2cc`.
- **Also cap:** 12 phones' keys on one hold: the record keeps the last 10 `also`, stays under 9 KB, and the note has
  all 12 lines.
- `holdBy_` uses the device records' names (not anything in the request).

**B5 `v40_hold_backend_keeps_red.js`.** On a held row:
- `updateId` (weight change), `photosId` (one photo), Undo (`updateId` back) and v39's `update` and `photos` by row
  number: after each, `bgs` are all `RED`, the note is unchanged, and the invariant shows no fmt write.
- `append` of 3 new boxes below: their rows and the separator have no red and no note.
- `dayRows` and `locate`: no write of any kind (extends the read-only ops test idea).

**B6 `v40_hold_backend_moved.js`.** Row 101 has C101 `#fff2cc`.
- **Insert at the paint:** `ss.beforeWrite` inserts a row above 101 at the instant of the hold's `setBackground`:
  answer `MOVED {row: 101}`, ROWLOG has `MOVED <s> 101 … (hold)`, the record has `painted: 0`. The invariant accepts it
  (the documented race).
  - The retry with the same key is **not** `released`: it paints the real row (now 102) and answers `ok`; the note of
    102 has one HELD block.
  - Release: 102 is back (C `#fff2cc`, the rest no fill).
- **Insert after the note, before the check:** `beforeWrite` inserts the row right after the hold's `setNote` (the
  write reached the real row): `MOVED`. The retry answers `ok`, writes no second HELD block, and keeps the saved
  originals. Release: C `#fff2cc`, the rest no fill, **no cell red**.
- **A transient error after the paint:** `ss.failOnce = 'note'` → the hold answers an error; the row is red, the
  record has `painted: 0`, and `dayRows` shows the row held with `painted: 0`. The retry answers `ok` (not
  `released`), writes one HELD block, and release brings back C `#fff2cc` and no fill elsewhere.
- **Release:** the insert at the restore's first `setBackground`: `MOVED`, record still there; the retry restores 102.

**B7 `v40_hold_backend_lift.js`.** Hold-unaware request shapes (what an earlier v40 build or v39 sends) on a held row.
After each: no row without the stamp has any `RED` cell (except where noted), the invariant passes, and the record is
ended unless noted.
- `claim release` (Not this box, its exact cells): the row is back to its colors; its note ends with `NOT HELD … (not
  this box)`; the stamp's keys answer `released`.
- `claim keep` after `copyRow`: as B3's copy case (the record stays on the kept row).
- `claim attach` of the box to another row of the day while its old code is on its emptied row: the old row is back to
  its colors with `NOT HELD … (attached to row N)`; the new row is not red.
- `append` with `fresh` (Send as a new row) while its code is on its emptied row: the same, `(sent as a new row)`; the
  new row is not red.
- An older app's append (`cv` 39) whose row now holds another delivery (`theirs`): the code comes off, the row is
  restored, and its note gets the NOT HELD line.
- `append` with `fresh` after the held row was deleted: the record ends (`endNoRow_`) before the new row is written;
  the new row is not red and no `HOLD_` property is left.
- `sepRow_` never meets a held code: with the held row emptied as the last row, a new day's separator goes below it.

**B9 `v40_hold_backend_note_lines.js`** (fix round 1, 2.6 `ownNote_`). A reason typed with no quick word that starts
like an end line ("HELD AT DOCK, box wet", "RELEASED seal broken", "NOT HELD by customs yet?"): a second phone's hold
adds one ALSO line (the HELD block once), release adds one RELEASED line and the row loses its red; "Not this box" adds
its NOT HELD line; the held row cleared as a whole is `cleaned` (not `redLeft`) with its RELEASED line. A line the office
adds under the block ("HELD UNTIL FRIDAY", "RELEASED TO DRIVER?", "NOT HELD — ASK MARIA") ends nothing either. Two
holds in a row on one row still each write their own HELD block and RELEASED line.

### 7.3 App tests (Chromium, the real Code.gs: lib_ids `open()` / `sendBoxes()`)

For each: no write op names any other row; `snap()` of every other row is unchanged; `t.errs` is empty.

**A1 `v40_hold_app_after_send.js`.**
- **Setup:** send box a; open its card. MORE shows, in order, Read again · No (TOTAL) · + Camera · Print 1/N… · Hold
  box.
- **The sheet:** tap Hold box. "Hold box" in the sheet is **disabled**. Tap Damaged (`aria-pressed=true`, "✓
  Damaged"); now enabled. Type "corner crushed"; tap Hold box.
- **Requests:** exactly one `hold` request (`mode 'hold'`, `stamp = rid`, `expect = accepted`, `why ['Damaged']`,
  a numeric `tap`).
- **Sheet:** row red A..BJ; note as 2.6.
- **Card:** `.card.onhold`; header background is `--hold`; a "HELD" badge above the status badge; chip "HELD:
  Damaged: corner crushed"; the panel's strip reads "HELD · <time> · …"; the panel says "Row N is red in the sheet.";
  Hold box no longer in MORE.
- **List:** day stats "· 1 held"; the "1 held" chip filters to it.
- **Yesterday's box:** a box b of yesterday held from its own day: its row is red and its card held.
- **Typing alone:** with no quick word, typing "x" keeps Hold box off; "xy" turns it on.

**B3b `v40_hold_backend_stale_row.js`** (fix round 2, 2.4 a, 2.2). Boxes on 100–102, one held; the office moves the held
row, then clears it as a whole (A..BK):
- (a) a delivery typed into a row inserted above → release: `noRow`, `cleaned: 102`, RELEASED, no red anywhere; row 101
  (the hold's old row number, another box) untouched; (b) a row deleted above → "Send as a new row": old row 100 back
  to its colors with RELEASED; after the new row is held, one red row; (c) dragged to 108 (below the log's last row)
  → `cleaned: 108`.
- (d) a copy of the cells (still a delivery) on 120 too → only the cleared row is cleaned, the copy untouched; (e) the
  copy emptied too → nothing written, `redLeft` the first; (f) the note deleted too → nothing written or said.
- (g) the last row, moved and cleared, released; then `HOLD_COLOR` changed and two boxes sent: none lands under an
  un-ended HELD note.
- (h) pruning (31 days, 20 other holds), the cleared row in place and after a row inserted above: any hold request
  prunes it, the row is back to its colors with `RELEASED … · pruned`; only the new hold's row is red; the invariant
  holds.

**A2 `v40_hold_app_before_send.js`.** Auto-send off.
- (a) **Ready, not sent:** Hold (Damaged + Wrong count + "corner crushed") → exactly one `append` then one `hold`
  carrying both words and the text. The row is written and red, and its note ends "Damaged, Wrong count: corner
  crushed". No Send tap was needed.
- (b) **Being read:** a box whose read is held by the fake Claude (`ctl` delay). Hold → no `append` while it reads;
  the panel says "Not in the sheet yet. It goes in red as soon as it is read."; the read ends Ready → append + hold.
- (c) **Warnings:** a box with a "No weight" warning: Hold → nothing sent; the panel says "Not in the sheet: fix what
  the card asks below…"; the badge reads HELD + Check; the bar reads "1 hold not in the sheet yet — tap to see", and a
  tap opens its card with the "held" filter. Type the weight and tap Looks good → append + hold.
- (d) **Repeat:** its tracking already in the sheet → the repeat bar opens (no `hold`). Skip → the card says "Tap Send
  to sheet to put it in (red)", and no loop of repeat bars over 3 `autoSend()` calls.
- (d2) **The box in progress, held, then its own Send tap:** held while it is `S.current` (nothing goes), then the
  operator taps Send to sheet on it → the repeat bar opens. Skip → it never opens again by itself, one `append` in all,
  no `hold`; the card says "Tap Send to sheet to put it in (red)".
- (d3) **Hold with the repeat bar open** (fix round 2): Send tapped, the bar opens, then Hold → the notice is "…in red when
  you send it." (not "now"); Skip → one `append` in all over 3 `autoSend()` calls, no repeat bar again, the panel says
  "Tap Send to sheet…". The repeat row goes; Send tapped with no answer → it goes again at the next sheet check, and
  the hold follows.
- (d4) **Hold while its own send is on its way, the send refused:** never sent again by itself (one `append`), the
  panel says "Tap Send to sheet…". (d5) **…the send not answered:** it goes again at the next sheet check that answers,
  and the hold follows (`append`, `append`, `hold`, the row red).
- (e) **Watch list:** a watch-list name that appeared after the hold (`S.watch` changed) stops the send with the notice.
- (f) **Release first:** Release before it was sent → no request at all; the box is unsent and not held.
- (g) **Count pause:** a held unsent box flagged COUNT UNSURE; tap + once (the flag clears, Ready), then end another
  box's read at once (`autoSend` runs) → no `append` until the 2-s pause ends; tap + twice more inside it → the append
  carries the final count.

**A3 `v40_hold_app_release.js`.**
- **Setup:** hold a sent box whose C cell the office had colored `#fff2cc`.
- **First tap:** the Release button reads "Tap again to release", and no request is sent.
- **Double tap:** a second tap 0.2 s after the first sends nothing; the label still reads "Tap again to release".
- **After 4 s:** it reads "Release hold" again.
- **Two taps 0.7 s apart:** exactly one `hold` with `mode 'release'`, `key = onHold.k` and `expect = accepted`. The row
  is back (C `#fff2cc`, others no fill); the note has RELEASED; the card is not `.onhold`; Hold box is back in MORE; the
  notice is as in 4.5.
- **Look:** `.btn.release` computed style has `border-style: dashed`, and its background differs from every other
  card button's.

**A4 `v40_hold_app_offline.js`.**
- (a) **No connection:** `ctl.hook` aborts every `hold`. Hold → the card is red; the panel has "Not in the sheet yet";
  one notice. After the 4 tries, the bar shows "1 hold not in the sheet yet — tap to see".
- **Back online:** the hook is removed; the next `syncDay` answer → the row turns red; the bar leaves `holds` mode.
- (b) **Lost answer:** `ctl.lose.hold = 1` (written, answer lost) → the retry answers `again`. The note has exactly
  one HELD block. The card is held, from the sheet.
- (c) **Lost release answer:** `ctl.lose.hold = 1` on the release → the next sync (no `hold` on the row) ends the
  "Releasing…" state with no second RELEASED line.
- (d) **Offline before send:** the hold of an unsent ready box with `append` aborted (no connection) → the send flag
  is back and `S.sendOffline` is set. The hook is removed and the next sync → append + hold.
- (e) **Long backoff:** a hold failed with no answer 5 times (`fails 5`, `errAt` now: a 32-min wait). The hook is
  removed; **the next `syncDay` answer** sends it at once (no 'online' event). A hold refused by the backend
  (`refused`) is not sent by that answer.
- (f) **Release with no connection:** after its tries the bar shows "1 hold not in the sheet yet — tap to see"; its tap
  opens the card in the day's whole list (not the "held" filter, which would hide it: it isn't held any more), with
  "Release not in the sheet yet (…)". The next sheet check that answers releases the row.

**A5 `v40_hold_app_two_phones.js`.** This phone plus "phone 2" (`G6.device`, `be.call`).
- **Phone 2 holds this phone's box:** after one sync, this card is red with phone 2's name and reason, and it has
  Release.
- **This phone releases:** the row is back; phone 2's keys answer `released`.
- **Phone 2 holds again; this phone holds the same box:** "added" notice; one HELD block plus one ALSO line; the card
  shows both.
- **Stale release:** phone 2 releases and holds again (new key) while this phone is offline with a pending release
  (key old). Online → `HOLD_CHANGED` → the card stays red with phone 2's new reason, and the notice says the release
  wasn't done.
- **A new tap during a request:** the release is held in flight (`ctl` delay); tap Hold again with a new reason → the
  release answers ok → the new hold is still `due` and goes next; the row ends red with the new reason in a new HELD
  block. And the mirror: Hold in flight, Release tapped → the hold's answer is dropped, the release goes, the row ends
  with its colors.
- **Rollback:** the backend is swapped for the base Code.gs (no `hold` flag) → after two syncs the held card is still
  held, and Delete photos… keeps its photos.
- **Stale read:** a `dayRows` asked before a hold's answer (held with `ctl` delay) and answered after it → the card
  stays held.
- **Imported card:** phone 2's own box shows as an imported card here. Hold it from here → its row red, its stamp
  unchanged. Then phone 2 holds its box; the office edits the row so this phone shows CHECK; "Not this box" here →
  **no** `hold` or `claim` request; the row is still red with phone 2's hold.

**A6 `v40_hold_app_office_moved.js`.**
- **Insert and drag:** hold box a (row 101), then `insertRowsBefore(100, 2)` (a goes to 103) and `moveRow(103, 110)`.
  Sync: the card follows (`sheetRow` 110); still held. Release → row 110 is restored, and the inserted rows and rows
  101 and 103 are untouched.
- **Update while held:** hold again; change the weight on the card; Update sheet row → the row's value changed, still
  all `RED`, note unchanged. Undo update → still red.
- **Copy:** the office copies the held row → DUP. Release → `TWO_ROWS` → waits. Keep row N → the copy's red comes off
  (NOT HELD line), then the release goes and the kept row is restored. No `RED` cell is left.

**A7 `v40_hold_app_old_backends.js`.** Three runs.
- (a) **`v: 10`:** send a strong box, hold it → the card is red with "Kept on this phone: the sheet can't show holds
  until the backend is updated."; **no `hold` request**; the row has no red and no note. Release → no request.
- (b) **`'11off'`:** the same. Then `T.be.setup()` → the next sync gives `ids: 1` → the strong box claims its row by
  tracking (`onIdMode`) → the hold goes → the row is red.
- (c) **Base Code.gs** (`gitShow('7c4065d:backend/Code.gs')`, codes on, no `hold` flag; lib_ids `open()` gains a
  `src` option passed to `loadBackend`): hold → no `hold` request; WAIT text; the card stays held through 3 syncs.
  Force one `hold` call (set `S.hold = 1` in the page) → "Unknown request." → `S.hold` back to 0 and `S.ids` still 1
  (photos still save).

**A8 `v40_hold_app_states.js`.**
- **CHECK:** a weak box whose weight the office edited → hold → local, "check its row" text, the CHECK panel shows its
  buttons. Still this box → the hold goes.
- **Not this box:** on a held row in CHECK → **one** request, `claim release` (no separate release). The row has no
  red and a `NOT HELD … (not this box)` line. The card is GONE and still held, with the Gone status line. Send as a new
  row → the new row is red (a new key, not answered `released`) and its note has the hold's quick words and typed text
  ("Damaged, Wrong label: two labels on it"); the old row has no red.
- **GONE:** a gone card has no Hold box button. A held card that went GONE (row deleted) → Release → `noRow` → not
  held. A held card whose row was cleared as a whole → Release → `cleaned` → that row is back to its colors.
- **OTHER LOG:** after `setTab` the card has no Hold box, and the held panel has no Release, with the TAB text.
- **Typed card:** a typed card (a row typed by hand) → Hold → one `claim` (attach), then one `hold`; the row is red.
  The office changed the row first → the claim is refused → held locally, "typed-changed" text, no `hold` request; the
  next syncs (the office still typing) keep the card and its hold.
- **Reason sheet open on a typed card** while the office edits its row: the card stays and the typed text is kept.

**A9 `v40_hold_app_delete_purge.js`.**
- **Delete confirm:** on a held card it contains "Release it first if the problem is solved"; on an unsent held card,
  and on a sent card held with no connection (the sheet never confirmed it), "Its hold is only on this phone and ends
  with it." and nothing about red or the card coming back. On a held card whose row the office emptied (GONE): "Its
  row is no longer in the sheet, but its hold is still on: tap Release hold (above) first…", never "comes back" nor
  "stays in the sheet" (fix round 2).
- **Delete a held sent card:** confirm → the card goes; after the next sync it is back (held, with Release); Release
  works (row back to its colors). Deleted again → it stays away.
- **Purge:** two 8-day-old sent boxes with confirmed Drive photos, one held. "Delete photos…" twice → only the
  not-held box's photos go; the message has "Kept N photos of boxes on hold."
- **Purge, held elsewhere:** phone 2 holds the other box after this phone's last sync of that day → "Delete photos…"
  keeps its photos too (the purge's `locate` answer carries `hold`).

**A10 `v40_hold_ui_look.js`.** In light and dark (`emulateMedia`):
- **Colors:**
  - Hold box background is red (r > g + 80 and r > b + 80) and differs from Delete box's background (transparent);
  - Release's background and border style differ from Send, Looks good, Update, Phone camera, Hold and Delete;
  - the hold panel has a strip whose background is `--hold`, and an error panel (`.err`) right under it has none;
  - contrast ≥ 4.5 for: Hold box text, Release text, the HELD badge, held header text, the panel strip, hold-panel
    text, the pressed quick word.
- **Sizes:** Hold box ≥ 48 px tall; Release ≥ 48; quick reasons ≥ 48 and two per row at 360 px and at 320 px; sheet
  buttons ≥ 48.
- **Layout:** no horizontal page scroll at 320 px with the sheet open and the keyboard-sized viewport (height 400).
- **Focus:** opening the sheet focuses Damaged; Escape closes it.
- **Copy:** no visible text outside the hold feature contains "held" or "hold" (the auto-send error reads "This box
  waits").

**A11 `v40_hold_ui_fit.js`** (fix round 1). Dark and light, at 320, 360 and 412 px, height 800:
- **Header:** collapsed, a held card's customer name ("ACME CORP") is at least a plain card's width less 6 px and never
  cut, with "✓ Row N" and with "Check"; its header is at most 4 px taller than a plain one; both badges show whole
  inside the header, HELD first.
- **Reason sheet:** after the first quick reason, the second, typing, and turning everything off again, every quick
  reason, the text box, Hold box and the title are exactly where they were; a tap at the old centre of "Missing items"
  after Damaged lands on "Missing items". With nothing picked, Hold box is off and the hint shows.
- **Line breaks:** every quick reason breaks only after a space or its slash, pressed or not (its ✓ aside).

**A12 `v40_hold_app_otherlog.js`** (fix round 1, 3.5, 3.8). A MAIN LOG (MBS) device; #2 and #4 red in MBS; with no
connection: Hold box on #1 and #3, Release hold on #2. Another phone moves the device to MARC; after the sheet checks:
- #1: held, Release hold there, "Not in MAIN LOG (MBS) yet, and this phone logs into MARC now: the hold goes when this
  phone logs into MAIN LOG (MBS) again." (not "Release it from a phone…").
- #2: releasing, "Release not in MAIN LOG (MBS) yet, … Until then its row there may stay red." (not "It goes again by
  itself").
- #4 (confirmed red in MBS): the TAB text and no Release.
- The bar never says "holds"; `retryHoldOps('tap')` and `retryHoldOps(true)` send nothing. Release hold on #3 sends
  nothing and shows the release line.
- Moved back to MBS: #1's row turns red; #2's and #3's releases go (no red, no record, #2's note ends RELEASED); #4
  still red; the bar has no holds.

**A13 `v40_hold_app_gone_released.js`** (fix round 1, 3.6). Held #1 (row deleted by the office) and #2 (row emptied, its
code kept) stay held and GONE through two sheet checks. Phone 2 releases both; the next sheet check lets go of both
here (not red). #1, changed on the card and sent as a new row: a plain row (no red, no HELD note, no `hold` request).
#3 held, its row deleted, nobody releases: it stays held through two sheet checks.

**A14 `v40_hold_app_gone_abandoned.js`** (fix round 2, 3.7). Five held boxes, GONE (rows deleted; #4's emptied):
- #1: "Attach to a row…" opened and closed; phone 2 releases → after two sheet checks not held here; changed and sent
  as a new row: a plain row, no `hold` request.
- #2 / #3: "Send as a new row" finds a repeat (another phone sent its tracking); Skip / Cancel; phone 2 releases → not
  held here after two sheet checks.
- #4 (emptied): "Send as a new row" finds a repeat (the backend took its code and hold off the emptied row); Skip →
  still held through two sheet checks; the repeat row goes, "Send as a new row" → the new row red, HELD note, a new key.
- #5: attached to a row the office typed back → that row red, under a new key.

### 7.4 Existing tests to extend (each failing first where it asserts something new)

- **`v40_ui_card_controls.js`:** the MORE row order including Hold box, and that it is 48 px.
- **`v40_ui_day_filters.js`:** the "held" chip appears only with a held card, and filters.
- **`v40_ui_bar_layout.js`:** the `holds` mode text fits on one bar line at 320 px.
- **`v40_loop_readonly_ops.js`, `v40_loop_guard_readonly_ops.js`:** the snapshot also covers backgrounds and notes
  (read-only ops change neither).
- Any test asserting the old auto-send error text ("This box is held") takes the new text.

### 7.5 Run

- One test: `cd /c/Users/wildr/SideProjects/v40-hold && export NODE_PATH='C:\Users\wildr\SideProjects\intake-testkit\node_modules' REPO=$PWD; node tests/<name>.js`.
- Then `JOBS=8 node tests/run-all.js`: every test must pass (329 after the build, 333 with fix round 1's 4 new
  files, 335 with fix round 2's 2). `ID_READY=1` must pass too for the `g6_backend_*`,
  `v40_backend_*`, `v40_rows_backend_*` and `v40_hold_backend_*` suites.
- Parse check: `node -e "const s=require('fs').readFileSync('index.html','utf8');new Function(s.match(/<script>([\s\S]*)<\/script>/)[1])"`.

## 8. Owner checks on a COPY of the sheet (before the live GO)

- **G1.** Hold and release on a row with banding (alternating colors): after release, the banding shows again
  (`setBackground(null)` = no fill).
- **G2.** Does any conditional formatting rule on MAIN LOG (MBS) or MARC hide the red? If yes, the rule wins: tell
  the owner.
- **G3.** Insert a row directly above and below a held row: does Sheets copy the red into it? (New boxes skip a red
  blank row either way.)
- **G4.** Solid `#ff0000`: are the row's text and the blue photo links readable enough (4.43:1 and 1.64:1)? If not, set
  the script property `HOLD_COLOR` (e.g. `#ff6666`; a value that isn't `#rrggbb` or `#rgb` is ignored). Holds made
  before keep working (the color is in each record).
- **G5.** The note triangle on the customer cell is easy to find; hovering shows the HELD block with the tracking.
- **G6.** Speed: hold and release each take ≤ 1.5 s; `dayRows` is no slower (no new Sheets read); an append is at most
  0.3 s slower (`nextFree_`'s two small reads).
- **G7.** Select a held row's visible cells (A..BJ), copy, paste into an empty row: the copy is red with the note, the
  app shows nothing for it, and its HELD line names the held box's tracking. Recolor and clear it by hand.
- **G8.** Script properties page after a week of use: only the boxes on hold now have `HOLD_` lines, plus
  `HOLDS_DONE`.
- **Q1 (a question for the owner).** A box held before it went to the sheet still waits for its warnings (Check, read
  error) to be fixed and "Looks good" tapped, then goes in red by itself. Should a hold count as "Looks good" instead,
  so it goes in at once even with a count or contents warning? The default built here is **no**: a wrong count must not
  go in as if it were checked.

## 9. Build order and size

1. Fake sheet and invariant (7.1) + B0.
2. Backend `hold_`, `restore_`, `lift_`, `endNoRow_`, `done_`, `nextFree_`, flags, `dayRows` and `locate` fields
   + B1–B7. About +200 lines.
3. App model, queue (answers bound to their tap), sync (`holdOn`, `holdAt`), `rekey`, interplay (sections 3.1–3.8).
   About +230 lines.
4. UI: sheet, card, panel with strip, CSS, copy (section 4). About +95 lines.
5. A1–A10 and the 7.4 extensions; the full suite; the parse check.

Commit messages end with the two lines given in the job. No push, no deploy: Claude main does the TEST deploy after
review.

## 10. Critic points, revision 2

**Accepted, and where.**

| # | Gap | Where it is handled |
|---|---|---|
| 1, 9 | A failed or MOVED hold saved as off, so its retry was answered "released"; a naive fix saves red as the original | 2.2 (a record exists only while held; ended keys in `HOLDS_DONE`), 2.3 steps 4, 8.2, 8.5, 8.7 (`painted`; the retry finishes the write; red cells keep the saved originals; the HELD block is never written twice); 3.6 (`painted` before a lost answer counts as gone); B6 |
| 2 | An emptied held row is free to `nextFree_` | 2.8 `nextFree_`; 2.4 a (`rec.row`, `cleaned`, `redLeft`); B3 |
| 3 | Ops that take a held code off a row leave red behind | 2.8 `lift_`, `claim keep`, `endNoRow_`; 2.9; invariant (a); B7 |
| 4 | Release writes RELEASED to another delivery's note | 2.4 step 5.2 (gate: own note, emptied, or `gate_` with `expect`; otherwise CHECK, nothing written); 2.6; B3 |
| 5 | `HOLD_COLOR` not checked | 2.2 `holdColor_`; fake 7.1; B1 color variants |
| 6 | One property per held box kept 30 days | 2.2 (deleted at release, `HOLDS_DONE` capped by size, try/catch per record, `also` capped at 10, prune above 20); B1 done list, B2 bad record, G8 |
| 7 | Copying the visible cells copies the red with no code | 2.6 (the HELD line names the tracking); section 5; G7; B3 cell copy |
| 8 | Records keyed by stamp alone | decision 2 and 2.2 (`HOLD_<stamp>:<tab>` through `key_`); B2 two logs |
| 10 | Late answers overwrite a newer tap | 3.4 "The answer belongs to its tap"; A5 |
| 11 | Delete box hides a held row's code for good | 3.8 Delete box (no `goneBids` while held); 4.5; A9 |
| 12 | A held unsent box that needs a tap says it goes by itself | 3.3 table, 4.3 badges, 4.5 status line 5, 3.8 bar; Q1 for the owner; A2 (c) |
| 13 | The office took the red off, a second phone's hold only adds a line | 2.3 step 7; B4 |
| 14 | "No hold on the row" applied from answers that can't know | 3.6 (`holdOn`, `holdAt`); A5 rollback and stale read; A7 (c) |
| 15 | A hold with no answer waits out the photo backoff | 3.4 (`syncDay`'s answer calls `retryHoldOps(true)`; `refused` keeps its backoff); A4 (e) |
| 16 | An offline hold lands with its arrival time | 2.3 step 8.1 and 2.6 (the tap time in the HELD line); B1 late tap. The refusal part is rejected below. |
| 17 | "Not this box" on another phone's card lifts that phone's hold | 3.7 (no app-side release at all; an imported card only drops its hold here); A5 |
| 19 | The hold's send skips the count pause | 3.3 (`!countHeld(x)`); A2 (g) |
| 20 | A local hold on a typed or imported card is dropped by `removeQuiet` | 3.2 `removeQuiet`, 4.2; A8 |
| 21 | The hold panel looks like the error panel; "held" used for two things | 4.3 strip, 4.4 CSS, 3.1 and 4.5 copy; A10 |
| 22 | A quick double tap gets past "Tap again" | 3.5 (0.6–4 s); A3 |
| 23 | The purge ignores a hold its own `locate` reports | 3.8 Photo purge; A9 |

**Rejected critic points**

- **#1 "Better still for MOVED: find the stamp's row and answer ok":** the retry is now idempotent and finishes the
  write on the real row with the right originals, so a false MOVED costs one silent retry; a second search path adds
  code for the same result.
- **#9 "In the 7.7 catch, also try to write bg0 back first":** the retry finishes the hold instead of undoing it; a
  restore inside the catch can fail itself and race that retry.
- **#3 "Refuse with a new HELD code unless the request carries liftedHold":** old builds have no Release button, so a
  refusal would leave them stuck; ending the hold in the same op (the other option offered) is taken instead.
- **#5 "Read back getBackground() of A and store it as rec.c":** once `HOLD_COLOR` is validated to `#rrggbb`, Sheets
  reports exactly that value, so the read-back is one more call per hold for nothing.
- **#6 "Pack the records into HOLDS_n shards":** with release deleting the record, the property count is the number of
  boxes on hold now; shards would only add a 9 KB value every hold contends for.
- **#10 "Hide Hold box while a release is in flight":** binding answers to their tap already makes a hold tapped during
  a release land correctly, and hiding the button for a request's second makes it flicker.
- **#11 "Or refuse Delete box while held":** the card coming back while held keeps Release reachable without blocking a
  legitimate cleanup.
- **#16 "Answer releasedAfter and offer Hold again":** a late hold landing is the safe direction (a red row the office
  checks), and its HELD line shows the tap time before the release; refusing it would drop a problem nobody resolved
  on that phone.
- **#18 "An Add a reason button":** low severity; release and hold again keeps both reasons in the note, and a second
  pending operation per box would double the queue's states (left out, section 6).
- **#20 "For typed-changed, offer Attach to a row…":** the kept card already shows its typed-changed panel with the
  existing actions; no new button is needed.

## 11. Builder's changes (revision 3, 7 Dec 2026)

Found while checking the stopped builder's work and the screenshots. Each has a test that fails without it (commit
"Hold: tests"), except the copy change.

- **2.3 step 8.4: a new hold always writes its HELD block.** The "note already has `rec.hdr`" check is only for a retry
  of the same record. A new hold whose header is the same as an ended hold's (same minute, same phone, same box: e.g.
  the office took the red off and the same phone holds it again) got no HELD block. Test: B4 "same minute".
- **3.4 retries.** The bar's `holds` tap retries every hold that is not in the sheet at once, also one the backend
  refused (as 3.4 promised for `NO_REASON` / `BAD_KEY`). A hold refused as a bug (`fails` 99) is never retried by
  itself (before, it went again every 60 minutes). Test: A4 (e).
- **3.3 / 4.5 line 7: an unsent held box whose send got no answer.** The hold keeps the error (`err`, `errAt`) with its
  `send`; the card says "Not in the sheet yet ({error}). It goes again by itself." (not "Putting it on the sheet…"), and
  the bar counts it. Everything of the send's failure is cleared when the box gets its row (`holdToRow`: `send`, `err`,
  `errAt`, `fails`, `refused`; then `rekeyHold`). A send the backend refused keeps nothing (the operator taps Send).
  Test: A4 (d).
- **3.5: Release on a backend that can't show holds** (v11 before holds, codes off). A hold the sheet never confirmed
  (`due 'hold'`, not on its way) ends on the phone with no request, as one with no code does; if it landed after all,
  a sheet check shows it again and it is released there. A confirmed hold keeps its release on the phone, and the card
  says "Release kept on this phone: the sheet can't show holds until the backend is updated." (not "Releasing… row R
  goes back to its colors"). Test: A7 (c).
- **3.2 `removeQuiet`:** a card is kept for its hold only while the hold is this phone's change not in the sheet yet
  (`due`), on a typed card, or while its reason sheet is open. Another phone's card that only shows the sheet's hold
  goes when this phone's box is bound to that row (`bindForeign`, "Mark as sent"): the bound box shows the hold at its
  next sheet check. Before, both cards stayed on one code. Test: A5 9.
- **4.5 lines 5 and 8, copy:** the hold panel is the first thing in the opened card, so what to fix is *below* it: "fix
  what the card asks below and tap Looks good (or Read again)" and "after you check its row (below)".
- **3.3 notice:** "It goes into the sheet in red now." only when the box really goes now (the same test as the hold's
  send: Ready, not the box in progress, no camera or edit open, no count pause, not a possible repeat); otherwise
  "…once it is ready."
- **3.8 Delete box:** the card's code always goes into `goneBids`, and a held card's also into `goneHeld`. A sheet check
  brings a deleted card back only when its code is in `goneHeld` and its row is held in the sheet now. Before, a card
  deleted while its hold had not reached the sheet (no connection) came back at the next sheet check, plain. Test: A9.

## 12. Fixes, round 1 (7 Dec 2026)

From the round-1 review (sheet, flows, UI and tests lenses). Each has a test that fails without it.

- **2.4 a, `redLeft`:** only for an empty row with no code. Two held neighbours, the first one's row deleted: its
  release said "Row 101 may still be red: recolor it in the sheet" about the second box's live hold (and the same for a
  delivery the office had colored red on purpose). Test: B3 "a held neighbour moves up".
- **2.6 `ownNote_`:** the reason line under the header is skipped, and only the backend's own end lines (with ` · `) or
  a newer HELD block (after a blank line) end the block. A typed reason "HELD AT DOCK…" / "RELEASED…" / "NOT HELD…", or
  an office line "HELD UNTIL FRIDAY", made the hold's note look ended: no RELEASED or NOT HELD line, the HELD block
  written twice by a second phone, a cleared row left red. Test: B9.
- **3.5 / 3.8 / 4.5, another log:** a hold or release that hadn't reached the sheet when the device was moved to
  another log said "Release it from a phone that logs into MBS" (no phone could: nothing was there) or "It goes again
  by itself" (it couldn't), had no Release, and blocked the bar ("2 holds not in the sheet yet") for good. Now: Release
  hold stays on a hold not in that log yet, both say they go when the phone logs into that log again (they do), and
  neither counts in the bar. Test: A12.
- **3.8 bar tap:** a release waiting opened the "held" filter, which hid it. Now the day's whole list. Test: A4 (f).
- **3.8 Send to sheet:** an unsent held box sent by the operator's own tap kept its hold's `send`, so after Skip on a
  repeat the hold's send went again by itself and the repeat bar came back. The tap now clears it (into `HOLD_SEND`).
  Test: A2 (d2).
- **2.7 / 3.6 a held box gone, released elsewhere:** `locate` answers `noRowHold`; the phone lets go of a hold the
  sheet no longer has for a code on no row (or on an emptied row), so "Send as a new row" never brings back a released
  hold. Test: A13.
- **3.8 / 4.5 delete confirm:** a hold the sheet never confirmed (`due 'hold'`) gets "Its hold is only on this phone and
  ends with it." — not "doesn't take the red off… its card comes back". Test: A9.
- **4.2 the reason sheet never moves:** the hint keeps its place; the ✓ sits in the button's own padding; the pressed
  edge is an inset shadow. The first quick reason moved the whole sheet 34 px down, so a fast second tap at "Missing
  items" turned Damaged off. Test: A11.
- **4.3 badges:** HELD above the status in one column. At 320 px the name showed 3 letters ("ACM…"). Test: A11.
- **4.2 "Opened/customs":** breaks after the slash (`<wbr>`, `overflow-wrap: break-word`), not "Opened/custo / ms".
  Test: A11.
- **Tests:** A2 (a) and A8's "Send as a new row" now hold with two quick words and typed text and check the request and
  the note; a build that drops the typed reason when the box gets its row (checked on a scratch copy) fails both.

## 13. Fixes, round 2 (7 Dec 2026)

From the round-2 review (sheet and flows lenses). Each has a test that fails without it.

- **2.4 a, a held row moved and then cleared as a whole:** `noRowEnd_` looked only at `rec.row`, the row number the
  hold was last written on. After the office inserted, deleted or dragged rows, that number held another box, so
  release, "Send as a new row" and Attach ended the hold with nothing cleaned and nothing said: the cleared row stayed
  solid red under an un-ended HELD note, every later append skipped it, "Send as a new row" left two red rows for one
  delivery, and after a change of `HOLD_COLOR` a new box landed on it. Now the log is searched by the hold's own HELD
  block (one read of column A's notes, to the last row the app may write): the one empty row with no code that has it
  is cleaned; two such rows: nothing written, `redLeft`. Test: B3b (a)–(g).
- **2.2 pruning:** an old hold on no row was ended with `done_` only, so its cleared row kept the red and the HELD note
  and no phone could release it any more. Now it ends as a release would (`noRowEnd_`, by `pruned`). The harness
  invariant allows a hold request's cleanup of a pruned hold's cleared row (only when it pruned one). Test: B3b (h).
- **3.7 `rekey` at the tap:** "Attach to a row…" opened and closed, or "Send as a new row" Skipped or Cancelled at a
  repeat, left `rekey: 1`, so `goneHold` ignored a release made on another phone and the next row went red again.
  `rekey` is now set only when the backend ended (or may have ended) the old hold. Test: A14.
- **3.3 Hold while the repeat bar is open, or while its own send is on its way:** the hold got a `send` of its own, so
  after Skip (or a refused send) the box went again by itself and the repeat bar came back; the notice said "…in red
  now". Now the send on its way is the hold's (`HOLD_SEND`), a box waiting for the operator (`S.plan`, `S.held`) gets
  no `send`; the operator's own Send tap is then its hold's send (`planSend` puts it in `HOLD_SEND` even with no `send`),
  so a tap with no answer still goes again at the next sheet check. Test: A2 (d3)–(d5).
- **3.8 / 4.5 delete confirm on a GONE held card:** it said "Its row stays in the sheet… While its row is held, its card
  comes back." A gone row is listed by no sheet check, so the card never came back and no phone could release the
  hold. Now it says to release it first and that no phone can after. Test: A9.

## 14. Fixes, round 3 (9 Dec 2026)

From the round-3 review (Dec 7), built on TEST at the owner's word ("fix the 6 rare Hold bugs now, on TEST", Michael,
9 Dec 2026). Each has a test that fails on e868ced and passes after.

- **2.8 Attach / "Mark as sent" onto a red row with the box's old HELD note** (backend). The office copied a held row
  elsewhere and deleted it, or cleared it as a whole and typed the delivery back: the box was GONE and the claim put it
  on that row, but `endNoRow_` only cleaned an *empty* row, so the row kept the red; the phone's new hold saved red as
  its "original" colors, and its Release left the row red for good. Now `claim` attach passes its row to `noRowEnd_`
  (`to`): a row with no code whose note holds this hold's own block is the hold's row — its colors come back (and a
  RELEASED line) before the code goes on. Needs the new Code.gs deployed. Tests: `v40_hold_backend_attach_red` (A, B),
  `v40_hold_app_attach_red`.
- **3.7 A held box that moves to a new box code** (app). Attach to another phone's row, or the repeat bar's "another
  phone's box — mark as that box" (`bindForeign`: no claim), and a phone linked again as a device (its codes change:
  box id + device) attaching or sending a GONE held box as a new row: no request carried the old code, so its hold
  never ended — the old row stayed red, its `HOLD_` property stayed. Now `holdToRow` notes the old code (`oldHold`,
  from `holdFrom` before the box takes its row) and `holdOp` first ends it by a release of that code (works on the live
  v11); a newer hold of it on another phone ends too; no answer: both go again. The backend's claim also ends a hold of
  another code of the same box id that is on no row. Tests: `v40_hold_app_new_code` (#1–#6), `v40_hold_backend_attach_red` (C).
- **4.5 delete confirm on a re-keyed GONE card:** it said "tap Release hold first… no phone can release it… stays red",
  but the backend had already ended its old row's hold. Now: "Its hold is only on this phone and ends with it." Test:
  `v40_hold_app_rekey_delete`.
- **3.3 Hold box on a box the operator decides about after a restart:** `holdBox` looked only at `S.held` and the open
  repeat bar, not the box's own `heldTrk` (a repeat auto-send left) or `mayBeIn`, so the hold got a send of its own and
  the notice said "…once it is ready" for a box that never goes by itself. Now both count: no send, "…when you send it".
  Test: `v40_hold_app_decides`.
- **2.8 Attach onto a row still held for ANOTHER box** (owner, Dec 9 2026: refuse). A held row cleared as a whole (code
  gone, red and HELD note left) with another delivery typed in: Attach, or "Mark as sent" (the same claim), put the
  other box's code there, and the row stayed red under the first box's hold. Now `claim` attach refuses `HELD_OTHER`
  when row R's note holds the un-ended block of a hold record of another box id and R still has that hold's red
  (`heldOther_`); nothing is written, nothing un-held. The card says "This row is still held for another box — release
  that hold first." Once that hold is released (its row gets its colors back), the same Attach works. Red the office
  took off by hand: not held there any more, Attach works. Needs the new Code.gs. Tests: `v40_hold_backend_attach_other`,
  `v40_hold_app_attach_other`.
- **Left as it is:** a phone linked again whose Attach answer got lost does not find the box's new row by itself (the
  sheet check looks a box up by its old code); a second Attach finds it ("again"). Not a hold matter.
