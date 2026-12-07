# SPEC: Hold a box (red row + reason note)

Branch `hold` (worktree `C:\Users\wildr\SideProjects\v40-hold`), based on v40-loop `7c4065d`. Line numbers below are from that
commit. Written by the designer on 7 Dec 2026, before any code.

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
- **Colors:** every main card button has its own color:
  - Send to sheet: white in dark mode, black in light mode
  - Looks good: green
  - Phone camera: the camera yellow
  - Update sheet row: blue
  - Delete box: red outline
  - Hold: red
  - Release hold: a style no other main button has, and not like Delete box
- Nothing goes to the live app without the owner's GO.

## 0. Key decisions (the short version)

1. **One new backend op, `hold`, with `mode: 'hold' | 'release'`.**
   - It finds the row by box code only, under the script lock. It is refused with `NO_IDS` when box codes are off
     (v11 before `setup()`), and with "Unknown request." on v10 and on today's v11 (7c4065d).
   - The app knows the backend has it from a new flag, `hold: 1`, in `doGet`, `ping` and `dayRows`. The app's
     `holdMode() = idMode() && S.hold === 1`. VERSION stays 11, as for `ids`.
2. **The hold's truth is a script property `HOLD_<stamp>`, not the sheet.**
   - The property holds the hold (key, who, when, reasons) and the row's original backgrounds.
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
   - A new hold adds a `HELD <time> · <device>` block.
   - A second phone holding a held box adds an `ALSO …` line.
   - A release adds `RELEASED <time> · <device>`.
   - The device name comes from the backend's own device record, so the app can't fake it.
5. **Every hold and release carries a key (the app's uid), so a retry never writes twice.**
   - A hold already on with that key answers "again".
   - A hold whose key was already released answers "released" and is not put back.
   - A release whose key is no longer the current hold is refused (`HOLD_CHANGED`), so it never ends a newer hold.
6. **The phone keeps the hold first, then the sheet follows.**
   - The card turns red at the tap, and the sheet write is queued like a photo save.
   - The write goes as soon as the box can be written: in the sheet, bound by its code, state `ok`, own log.
   - Until then the card says why: still being read, not ready, no connection, check the row first, or backend not
     updated.
7. **A box held before it is in the sheet goes in at once.** It is sent as if Send to sheet were tapped the moment it is
   Ready. The usual repeat, watch-list and Ready checks still apply. The hold follows the append's answer. The row is not
   red for the 1–3 s between the two requests.
8. **Other phones learn of holds from the backend's records.** Each `dayRows` / `locate` row carries `hold`, so within
   30 s every phone's card for that box turns red with the reason. Any phone of that log can release it.
9. **Hold is in the card's MORE row** as a solid red "Hold box" button, after Print 1/N… and before Undo update.
   - A bottom sheet asks why: 5 quick toggle buttons plus a text box. "Hold box" stays off until a reason is given.
   - "Release hold" is solid kraft (the cardboard color of the box-number badge) with a dashed dark border. It sits in
     the red hold panel at the top of the opened card, far from Delete box, and needs a second tap
     ("Tap again to release").
10. **Updates, photos, Undo and sends never change colors or notes.**
    - The test harness now fails any op other than `hold` that changes a background or a note.
    - A held row stays red through Update and Undo update.
    - Photos of held boxes are never cleared from the phone.
    - Delete box only warns.

## 1. Principles

- **H1. A hold belongs to a box code (stamp).** It is found, written and ended by that code only, never by a row number,
  exactly as SPEC-8 P2. No row, or two rows, is a coded refusal (a release of a row that no longer exists simply ends
  the hold).
- **H2. A hold never writes a cell value.**
  - It writes only the backgrounds of A..BJ of one row and the note of that row's A cell.
  - Nothing else in the system writes backgrounds or notes.
- **H3. The phone is where the hold starts.** The card is red at the tap. The sheet follows when the box can be written.
  Nothing typed is lost (no connection, backend not updated, row to check).
- **H4. Every hold and release is said, and kept, in the note.** It only adds lines.
- **H5. Simple over complete.** Anything the office does by hand that the app can't see (recoloring, removing the note,
  restoring a version) is left to the office. The app's state is the backend's record.

## 2. Backend (backend/Code.gs)

### 2.1 Flag

- `doGet` adds `hold: 1`: `{ ok, app, v: 11, ids, hold: 1 }`.
- `ping` adds `hold: 1`.
- `dayRows` adds `hold: 1` (beside `v` and `ids`), so a rollback during a session is seen within 30 s.
- `doPost`: `case 'hold': return out(needIds_(() => hold_(req, who)));`.
- Header comment: a "v11 holds" paragraph. Script properties list: `HOLD_COLOR` (optional, default `#ff0000`) and
  `HOLD_<code>` (written by the app; one per held box).
- DEPLOY.md: no new step (no column, no setup). Mention `HOLD_COLOR`.

### 2.2 The hold record (script property `HOLD_<stamp>`)

```js
{ on: 1|0, k: '<key>', t: '<tab>', at: <ms>, when: '7 DEC 2026 14:32', by: '<device name>',
  why: ['Damaged', ...], txt: '<typed, ≤300>', c: '#ff0000',            // the color it was painted with
  bg: [['#ffffff', 7], ['#fff2cc', 1], ['#ffffff', 54]],                // A..BJ before the hold, run-length
  also: [{ k, at, when, by, why, txt }],                                // a second phone's hold of the same box
  relAt: <ms>, relWhen: '…', relBy: '…' }                               // once released (on: 0)
```

- **Read path (memo).**
  - `idCfg_` keeps `all` (the `getProperties()` it already reads).
  - `holds_()` parses the `HOLD_` keys from it once per request into `{stamp: rec}`, `on` records only.
  - No new Properties read on the 30-s path.
- **Inside `hold_` (under the lock):** read `PROPS.getProperty('HOLD_' + stamp)` again, fresh. Never use the memo
  there: another request may have changed it since this one started.
- **Size:** about 0.3–1 KB per record (limit 9 KB per value, 500 KB total).
- **Pruning:** only when there are more than 300 `HOLD_` keys, and only inside `hold_` under the lock.
  - Released records older than 30 days are deleted.
  - Held records older than 30 days whose stamp is on no row of their tab are deleted (one `readIds_` per tab).
- `pub_(rec)`: the record as answered to phones, without `bg` and `c`:
  `{ k, at, when, by, why, txt, also }`.
- `holdBy_(who)`:
  - `who.id ''` (the main access code): `'main code'`.
  - Otherwise the `name` of `DEV_<id>` from the memo, with newlines removed, trimmed, at most 40 characters, or
    `'a linked device'`.

### 2.3 `hold` with `mode: 'hold'`

**Request.**

```js
{ op: 'hold', mode: 'hold', stamp, tab, row /* hint, messages only */, key,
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
4. Already done:
   - `rec.on` and `key` is `rec.k` or one of `rec.also[].k`: answer `{ ok: true, row: R, hold: pub_(rec), again: true }`.
     **No write.**
   - `!rec.on` and `key` is one of its keys: answer `{ ok: true, row: R, hold: null, released: { when: rec.relWhen,
     by: rec.relBy } }`. **No write.** It was released after this hold went in, and a retry must not bring it back.
5. Read the row:
   - `live = A:H display`. If the row is emptied (`empty_`): `CLEARED {row}`.
   - `gate_(live7, expect)` fails: `CHECK {row, cells}`. The phone shows CHECK; nothing is made red on a row that may
     hold another delivery now.
6. **Held already, by another key (a second phone).**
   - Append to A's note: `ALSO <when> · <by>: <reason>`.
   - `flush`, then `moved_(sh, R, stamp, 'noted')`. A `MOVED` here leaves the record unchanged, so the retry adds the
     line on the real row.
   - Only then push `{k, at, when, by, why, txt}` to `rec.also` and save the record.
   - Answer `{ ok: true, row: R, hold: pub_(rec), added: true }`. The colors are not touched: they are already the
     hold's, and their saved originals stay the first hold's.
7. **New hold.**
   1. `n = idCol_() - 1` (62 = BJ). `bg0 = sh.getRange(R, 1, 1, n).getBackgrounds()[0]` (lowercased).
      `note0 = sh.getRange(R, 1).getNote()`.
   2. `color = (prop('HOLD_COLOR') || '#ff0000').toLowerCase()`.
   3. Save the record **first**: `{on: 1, k: key, t: tab, at, when: nowText_(), by: holdBy_(who), why, txt, c: color,
      bg: rle(bg0), also: []}`.
   4. Write the row:
      - `sh.getRange(R, 1, 1, n).setBackground(color)`, one call.
      - `sh.getRange(R, 1).setNote(join(note0, block))`, where `block` is `HELD <when> · <by>` + `\n` + the reason line.
   5. `SpreadsheetApp.flush()`.
   6. If `idAt_(sh, R) !== stamp`, a hand insert or delete moved the rows at that instant:
      - set `rec.on = 0` and `rec.moved = 1` and save it, so a retry writes again on the real row;
      - add `MOVED <stamp> <R> <time> (hold)` to the ROWLOG;
      - `refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row R was made red. Check rows
        R-1–R+1 (File → Version history).', {row: R})`.
      This is the same documented race as photosId; it is not undone.
   7. Any other error after step 3: set `rec.on = 0`, save, and rethrow (the retry writes again).
   8. Answer `{ ok: true, row: R, hold: pub_(rec) }`.

**Why save the record before painting?** A record saved after the paint would, if the run died in between, leave a red
row with no record. A retry would then save the **red** as the "original" colors, and a release would paint it red
again. Saving first can at worst leave a record without red, which the retry's step 4 answers "again". That is
acceptable and visible: the card says held, and the owner check G3 covers it.

### 2.4 `hold` with `mode: 'release'`

**Request.** `{ op: 'hold', mode: 'release', stamp, tab, key }`. There is no gate: the hold belongs to the code, so
taking the red off the code's row is always right, even if the office changed the row's cells.

**Steps.** Under `waitLock(30000)`.

1. Tab, stamp and key checks, as above. `rec` = the fresh record.
2. Not held (`!rec || !rec.on`): answer `{ ok: true, row: 0, hold: null, again: true }`, plus
   `released: {when, by}` when `rec` exists. **No write.** (A lost answer retried, or another phone released it
   first.)
3. `key` is neither `rec.k` nor in `rec.also`: refuse `HOLD_CHANGED` ("Box was held again since (<by>, <when>). Nothing
   was released.", `{hold: pub_(rec)}`).
4. Find the rows: `hit = rowsWith_(readIds_(sh, tab), stamp)`.
   - **0 rows:** end the record (`on: 0`, `relAt`, `relWhen`, `relBy`, `noRow: 1`) and answer
     `{ ok: true, row: 0, hold: null, noRow: true }`. Nothing is painted: the row went with its red.
   - **2 or more:** `TWO_ROWS {rows}` (a copied row: Keep one first).
5. One row, `R` (an emptied row is fine: its red comes off too).
   1. `cur = getBackgrounds()` of A..BJ (lowercased). `orig = unrle(rec.bg)`.
   2. For each cell `i`: if `cur[i] === rec.c`, the target is `orig[i]`, or **no fill** when `orig[i]` is `#ffffff`
      or missing (count it as restored). Otherwise the office recolored the cell: leave it (count it as kept).
   3. Write the targets in **runs** of equal neighbouring targets: `getRange(R, a, 1, len).setBackground(color | null)`.
      This relies only on `setBackground(null)` = reset, which Apps Script documents. Most rows take 1–3 calls.
   4. Append `RELEASED <when> · <by>` to A's note. `flush()`.
   5. `idAt_(sh, R) !== stamp`: ROWLOG line and `MOVED {row: R}`. The record stays `on`, so the retry releases the real
      row.
   6. Save the record off (`relAt`, `relWhen`, `relBy`). Answer `{ ok: true, row: R, hold: null, restored, kept }`.

### 2.5 Which cells, and why

- **Columns 1..ID_COL-1** (A..BJ today, on both MAIN LOG (MBS) and MARC: 62 columns) of the one row carrying the stamp.
  - The whole width the office sees, photo links included, so the row reads red wherever the office scrolls.
  - Not BK: the hidden code column is never written by a hold, so the hold can never disturb a code. The invariant
    checks this.
  - Not beyond BK: that is outside the log.
  - Not the whole sheet row (`R:R`): that would also paint columns past the log.
- **Never another row:**
  - not the separator or date row above;
  - not MARC's pre-filled rows;
  - not the copies the office made.
  A box's row is never a separator, because `sepRow_` clears codes.
- **Restore rule** (2.4 step 5): saved originals, only where the hold red is still there. That covers:
  - the office's own colors before the hold (they come back);
  - the office's colors added during the hold (they stay);
  - white or default cells (they go back to "no fill", so banding shows again).
- **Color:** `HOLD_COLOR`, default `#ff0000`, the owner's "solid red".
  - Black text on it is 4.43:1. The blue photo links on it are 1.64:1, so they are hard to read while the row is held.
    See owner check G4.
  - The color is saved in the record (`c`), so a later change of `HOLD_COLOR` never breaks a release.

### 2.6 The note (cell A of the row)

The note is plain text, and lines are only ever added:

```
<the office's own note, untouched>

HELD 7 DEC 2026 14:32 · Dock phone
Damaged, Wrong count: corner crushed, 2 of 3 pieces
ALSO 7 DEC 2026 14:35 · Phone 2: Missing items
RELEASED 7 DEC 2026 15:10 · Office phone

HELD 8 DEC 2026 09:02 · Dock phone
Wrong label
```

- **Reason line:**
  - the quick words joined by `, `;
  - then `: ` and the text, when there is text;
  - only the text, when no quick word was picked.
- **`join(old, block)`:**
  - empty `old`: the block itself;
  - otherwise `old` without trailing whitespace + `\n\n` + block for a HELD block, or `\n` + line for ALSO and
    RELEASED.
- **Who:** `holdBy_(who)`. **When:** `nowText_()` (America/New_York, as elsewhere).
- **An office note already on A:** kept as is; the app's block goes under it.
- **The office edited or deleted the note while the box was held:** the release adds its line to whatever is there (a
  deleted note becomes just the RELEASED line).
- **Repeated hold and release:** each hold is a new HELD block under a blank line, so the history stays readable.

### 2.7 What the read ops add

- **`dayRows_`** (box codes on): each row whose `bid` has an `on` record gains `hold: pub_(rec)`. The answer gains
  `hold: 1`. No new Sheets call (records come from the memo).
- **`locate_`:** each entry gains `hold` the same way. Used by the phone's locate path, Update and the purge check.
- **`ping`, `doGet`:** `hold: 1`.

### 2.8 Every other op stays as it is

- `append`, `updateId`, `photosId`, `claim`, v39's `update` and `photos`, and `sepRow_` write values, formulas, number
  formats or font sizes only. **A held row stays red and keeps its note through all of them.** Sheets keeps formatting
  and notes when values change. Tests check this (7.2 B5).
- `claim keep` (a copied row): the other rows lose the code but keep their red and the note copy. This is left to the
  office (section 6).
- `claim release` ("Not this box") does not touch colors. The app takes the hold off the row first (3.7).

### 2.9 Old backends

| Backend | `hold` op answers | Phone |
|---|---|---|
| v10 (live today, 258f790) | "Unknown request." | WAIT mode: never sends `hold` (no `ids`) |
| v11 without holds (e.g. 7c4065d, this branch's base) | "Unknown request." | no `hold: 1` flag: never sends it; if it does (flag lost), sets `S.hold = 0` |
| this v11, box codes off (before `setup()`) | `NO_IDS` | WAIT mode (`S.ids = 0`) |
| this v11, codes on | works | hold mode |

In every case the hold is kept on the phone (card red), and the card says the sheet can't show it yet.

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
  `.onhold`, so the two meanings never mix.

### 3.2 The box's hold (one field)

```js
b.onHold = {
  k: '<uid>', why: ['Damaged'], txt: '…', at: <ms>, when: '…' /* backend's text, once in the sheet */,
  by: '<device name, or "this phone" until the sheet answers>', also: [ {k, at, when, by, why, txt} ],
  due: 'hold' | 'release' | undefined,   // a change made here that the sheet hasn't confirmed yet
  send: '<watch hits seen at the tap>' | undefined,   // held before it was in the sheet: send it when Ready (3.3)
  err: '…', errAt: <ms>, fails: <n>, row: <n>         // the last failure (backoff as photo saves), the red row's number
}
```

- `isOnHold(b) = !!b.onHold && b.onHold.due !== 'release'`. The card is red exactly when this is true.
- **`waits(b)`** (line 1012) adds `|| !!(b.onHold && b.onHold.due)`. Then:
  - a CHECK, DUP, GONE or LEGACY box with a hold to write shows its action panel (Still / Keep / Send as a new
    row / This is its row);
  - it counts in "need checking";
  - it is located every 2 minutes;
  - WAIT mode pings every 5 minutes.
- **Field keeping:** no migration is needed. Every place that rebuilds a box keeps `onHold`; the builder greps for
  object rebuilds. `resendFrom` does not need it.

### 3.3 Hold (the tap)

Hold box (MORE) → reason sheet (4.2) → "Hold box":

```js
patchBox(id, x => { x.onHold = { k: uid(), why, txt, at: Date.now(), by: 'this phone', also: [], due: 'hold' };
                    if (!x.sheetRow) x.onHold.send = watchHits(x).join(' · '); });
then: x.sheetRow ? queueHoldOp(id) : autoSend();
```

| The box is… | What happens |
|---|---|
| in the sheet, `ok`, own log, `holdMode()` | `hold` request now. Row red, card red. Notice "✓ Box #N is on hold. Row R is red in the sheet." |
| in the sheet, `holdMode()` false (v10, codes off, v11 without holds) | Card red. Panel: "Kept on this phone: the sheet can't show holds until the backend is updated." No request. It goes when the flag appears (`idsSeen` 0 → 1, `onIdMode`). |
| in the sheet, no connection | Card red. The request fails with no answer. Panel: "Not in the sheet yet: no connection. It goes again by itself." Backoff as `retryLinks` (2, 4 … 60 min; at once on 'online', at start-up, and on the next sheet-check answer). |
| CHECK / DUP / LEGACY | Card red. Panel: "On this phone only: the sheet turns red after you check its row (above)." It goes when the box is `ok` again (Still this box, Keep row, This is its row). |
| typed card (row typed by hand) | The hold is a write intent: `claimTyped` (SPEC-8 3.8), then the hold. Refused (typed-changed): local only, and the card says so. |
| another phone's card (imported, `ok`) | The same as an own box: holds that phone's row by its code. |
| GONE or OTHER LOG | No Hold button (section 4.1). Nothing in the sheet could turn red. |
| not in the sheet: Ready | `autoSend()`'s first loop (below) sends it now, as a tap on Send. When the append answers, `noteAnswer` queues the hold. |
| not in the sheet: being read, queued, not read, or the camera still open on it | Card red. Panel: "Not in the sheet yet. It goes in red as soon as it is ready." It goes when the read ends Ready (`autoSend` runs after every read, line 1923). |
| not in the sheet: Check (warnings) | As above, plus the card's "Check before sending" list. It goes after "Looks good"; the `ok` handler calls `autoSend()` when `b.onHold && b.onHold.send != null`. |
| being sent (`S.sending`) | Card red. When the append answers, `noteAnswer` clears `send` and queues the hold. |
| a box of another day | The same: rows are found by code, any day. |

**The hold's send.** In `autoSend()`'s first loop, beside `S.sendAfter`:

- **Which boxes:** `x.onHold && x.onHold.send != null && x.onHold.due !== 'release' && !x.sheetRow && !S.sending.has(x.id)
  && x.id !== S.current && !camOn(x.id) && !hasPendingEdit(x.id) && viewStatus(x) === 'ready' && !x.mayBeIn &&
  !x.heldTrk`.
- **Steps:**
  1. Clear `send` (saved) before trying.
  2. A watch-list warning that wasn't on the card at the hold stops it: notice "Box #N: <warning> — check it, then tap
     Send."
  3. Otherwise `planSend([x])`, the tap path. A repeat opens the repeat bar for the operator, as a tap does.
- **`sendFailed` with no answer** (`!e.backend`): for each box of the list with `onHold`, put `send` back (as it was)
  and set `S.sendOffline = true`. The next sheet-check answer then calls `autoSend()` again: offline means it goes when
  the signal is back, without a loop.
- **A refusal or a repeat:** `send` stays cleared. The card says "Not in the sheet. Tap Send to sheet to put it in
  (red)." The operator decides, as for any box.
- **Boxes with `mayBeIn` / `heldTrk`** ("may already be in the sheet", a repeat held before) never go by the hold. The
  operator decides first.
- **The auto-send setting doesn't matter:** this is the owner's "goes in right away".

### 3.4 The hold queue (one request at a time, like photo saves)

`HOLDQ = { q: [], running: false, cur: null }`, `queueHoldOp(id)`, `runHoldOps()`, `retryHoldOps(force)` (backoff as
`retryLinks`).

**Where it is queued.** Next to every `queueLinks(id)` that follows a box getting its row:
- `noteAnswer` (the boxes taken);
- `bindTo`, and `bindRow` when found;
- the `still` handler;
- `claimTyped` success.

**Where it is retried.** Next to every `retryLinks()`:
- `syncDay`'s answer;
- `onIdMode`;
- the boot ping;
- the 'online' handler (`retryHoldOps(true)`).

**`holdOp(b)`:**

```
nothing due, or !holdMode()                            → return (the card says why)
due 'hold':
  rowState 'typed'                                     → claimTyped(b) first; false → return
  !canWrite(b)                                         → return (waits: check / dup / gone / otherlog / legacy)
  api('hold', {mode:'hold', stamp:b.rid, tab:b.tab, row:+b.sheetRow, key:h.k, expect:b.accepted, why:h.why, text:h.txt})
  answer.hold                                          → onHold = sheetHold(answer.hold), row = answer.row (due, err cleared)
                                                         added: notice "Box #N was already on hold (<by>). Your reason was added to its note."
  answer.released                                      → delete onHold; notice "Box #N was released on <by> at <when>."
due 'release':
  !b.rid                                               → delete onHold (nothing of it is in the sheet)
  !ownTab(b)                                           → return (otherlog: no Release button anyway)
  api('hold', {mode:'release', stamp:b.rid, tab:b.tab, key:h.k})
  ok (also again / noRow)                              → delete onHold; notice "✓ Box #N released. Row R is back to its colors." (noRow: no row part)
```

**Refusals.** Nothing was written, and none counts toward `fails`.
- `NO_ROW`, `CLEARED`, `TWO_ROWS`, `CHECK`, `OTHER_TAB`, `BAD_STAMP` → `refusedWrite(b, e)`. The state says why; `due`
  stays and goes again when the box is `ok`.
- `HOLD_CHANGED` (release) → `onHold = sheetHold(e.info.hold)` (due cleared). Notice: "Box #N was held again on
  another phone (<by>, <when>: <reason>). Your release was not done."
- `MOVED` → once more at once (`HOLD_MOVED_ONCE`, as `MOVED_ONCE`). The second time: `movedText` notice and
  `setState('check', {why: 'moved'})`, as `linkRefused`.
- `NO_REASON`, `BAD_KEY`: a bug, not a wait. Notice with the backend's text. `err` is set and `fails` set to 99, so it
  is not retried by itself (the bar's `holds` mode can still retry it). `due` stays, so the card never claims the
  sheet is red.

**No answer, or another error.** `err`, `errAt`, `fails++`. The first time: notice "Box #N is on hold on this phone,
but row R couldn't turn red yet (<error>). It tries again by itself."

### 3.5 Release (the tap)

"Release hold" → the button turns into "Tap again to release" for 4 s (`S.relTap = {id, until}`; the owner's own
"Tap again" pattern from Settings) → second tap:
- **Never in the sheet:** `due === 'hold'` and `!b.rid` (not sent, legacy, typed, WAIT). Delete `onHold` and `send`.
  No request. If a hold may have landed (a lost answer), the next sheet check shows it red again from the sheet, and
  the operator can release it there.
- **Otherwise:** `due = 'release'` (the card stops being red at once, and shows the "Releasing…" line), then
  `queueHoldOp(id)`.

### 3.6 Other phones (the sheet check)

Each row of `dayRows` and `locate` may carry `hold`. A row with no `hold` means "not held". Applied in `bindRow`, for
own and imported boxes:

```
no due              → r.hold ? onHold = sheetHold(r.hold) : delete onHold
due 'hold'          → r.hold has h.k among its keys (k or also[].k) → onHold = sheetHold(r.hold)   (a lost answer: it went)
                      else keep (the queue adds it; another phone's different hold gets an ALSO line)
due 'release'       → !r.hold → delete onHold   (a lost answer: it went)   else keep
```

- `importCard(…, r, extra)` sets `onHold = sheetHold(r.hold)` when present.
- `sheetHold(h) = {k, why, txt, at, when, by, also}`, with no `due`.
- So within one 30-s check, every phone of that log shows the box red with the reason, and any of them can release it.
- **Old phones** (v39, earlier v40 builds) ignore `hold`. Their Update and photo saves keep the red (2.8).

### 3.7 A held box leaving its row

`liftHold(b)` runs before each of these, when `b.rid && holdMode()`:
- "Not this box" (`notThisBox`, before its `claim release`);
- "Send as a new row" (`resend`, becomes a `rowAction`);
- "Attach to a row…" on a GONE box (`attachTo`).

It does this:
- `api('hold', {mode: 'release', stamp: b.rid, tab, key: h.k})`.
- `NO_ROW`, `HOLD_CHANGED`, or answered: fine, nothing of this hold is left on that row.
- Any other error: notice "Couldn't take the hold off row R (<error>). Nothing was changed." The action stops.
- Then `onHold.k = uid(); onHold.due = 'hold'; onHold.also = []`. The box is still held physically, so the hold lands
  on its new row (the new append's or attach's answer queues it).
- Not lifting would leave a red row that is no longer the box's: another delivery after "Not this box", or an emptied
  row after "Send as a new row".

### 3.8 Interplay

| Feature | Held box |
|---|---|
| Auto-send | Unsent held boxes go by the hold's send (3.3). Any setting, not paused by `autoSendPaused`, not by the watch list not loaded (it's a tap). |
| Send to sheet (card or bar) | As usual. The hold follows the answer. |
| Update sheet row, Undo update | As usual (`updateId`). The row stays red with its note: values only, 2.8. The hold is no part of the Undo. |
| Photos (`photosId`) | As usual. The row stays red. |
| Print label, Print 1/N… | Unchanged (no "HELD" on the label: left out). |
| Delete box | The confirm adds: held in the sheet → "**Its row stays red in the sheet (on hold).** Release it first if the problem is solved."; held on this phone only → "Its hold is only on this phone and ends with it." |
| Photo purge (Settings) | `purgeSafe(b)` returns an empty set while `b.onHold` is set (held, or releasing): a held box's photos are the evidence. The result line adds "Kept N photos of boxes on hold." After release, the usual rules (7 days, confirmed in Drive). |
| Read again, + Camera, Phone camera | Unchanged. Hold doesn't block them. |
| Card list filters and stats | 4.3. |
| Bottom bar | New mode **`holds`**, after `check` and before `day`. n = boxes of any day with `onHold.due`, `onHold.err` and able to go (`holdMode()` and, for hold, `canWrite`; for release, `rid && ownTab`). Text "{n} hold{s} not in the sheet yet — tap to try again". Tap: `retryHoldOps(true)`. Holds waiting for something else (a check, WAIT, being read) are not counted here: their cards say why, and check ones count in "need checking". |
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
│ Pick a reason or type one.                │  #hpHint, aria-live polite, shown only while Hold box is off
│ [ Cancel ]              [ HOLD BOX ]      │  52 px; Hold box = .btn.hold, disabled until a reason
└───────────────────────────────────────────┘
```

- **A pressed quick button:** shows "✓ " before its word and takes the pressed style (4.4). Its state is never shown by
  color alone.
- **Reason required:** at least one quick word, or at least 2 letters or digits typed. Same rule as the backend's
  `NO_REASON`.
- **Opening:** focuses the first quick button and starts empty.
- **Escape and Cancel:** close it, and nothing is kept. A tap outside does nothing (as the print prompt).
- **The card gone while open** (deleted, or another phone's card dropped): the sheet closes.
- **Hold box:** closes it, then 3.3.

### 4.3 The held card

The card is red exactly when `isOnHold(b)`:
- `<article class="card onhold">`: a 3 px solid red border.
- **The `card-top` header:** solid red, white text. The sub line (`.who span`, normally muted) is white too. The box
  number badge keeps its kraft color.
  - Collapsed, a held card is a red bar in the list.
- **The status badge:** "HELD" (`.st.onhold`, white badge, red text) in place of the usual status. Inside the card,
  the panels still say the box's state.
- **A chip:** `HELD: Damaged, Wrong count` (or the start of the typed text), at most 60 characters, solid red.
- **The hold panel:** `.hold-panel`, a light red tint with a 2 px red border, dark red text.

  ```
  HELD · 14:32 · Dock phone                      (another day: "HELD · 7 DEC 14:32 · Dock phone")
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
.chip.onhold,.day-chip.onhold{background:var(--hold);color:var(--hold-ink)}
.hold-panel{display:flex;flex-direction:column;gap:6px;border:2px solid var(--hold);background:var(--hold-bg);color:var(--hold-tx);border-radius:8px;padding:10px 12px;font-size:15px}
.hold-panel b{font:700 18px/1.1 var(--f-display);letter-spacing:.05em;text-transform:uppercase}
.hold-panel .btn{width:100%;min-height:52px}
.hold-why{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.hold-why .btn{min-height:48px;min-width:0;overflow-wrap:anywhere}
.hold-why .btn[aria-pressed="true"]{background:var(--hold-bg);color:var(--hold-tx);border:2px solid var(--hold)}
#hpText{width:100%;min-height:88px;font-size:16px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);padding:10px 12px;resize:vertical;text-transform:none}
#holdPrompt .row-actions .btn{flex:1;min-height:52px}
```

**Main card buttons, one style each.** A fast tapper tells them apart by color, fill and place:

| Button | Look (light / dark) | Where |
|---|---|---|
| Send to sheet | solid black / solid white (`.btn.primary`) | top of the actions |
| Looks good | solid green (`.btn.go`) | top |
| Update sheet row | solid blue (`.btn.upd`) | top |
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
| Hold box, held header, chip: white on `--hold` | 6.54 | 5.28 |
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
- **Badge and chip:** "HELD" · "HELD: {reasons}".
- **Hold panel status lines** (one at a time, first that applies):
  1. In the sheet: "Row {R} is red in the sheet. The reason is in a note on its customer cell."
  2. Request on its way: "Putting it on the sheet…"
  3. Not sent, not ready yet: "Not in the sheet yet. It goes in red as soon as it is ready."
  4. Not sent, the hold's send was refused, or the operator skipped a repeat: "Not in the sheet. Tap Send to sheet to put
     it in (red)."
  5. No connection or an error: "Not in the sheet yet ({error}). It goes again by itself."
  6. Check, dup or legacy: "On this phone only: the sheet turns red after you check its row (above)."
  7. Backend without holds or codes: "Kept on this phone: the sheet can't show holds until the backend is updated."
  8. Gone: "Its row is no longer in the sheet, so nothing there is red."
  9. Other log: "Held in {TAB}. Release it from a phone that logs into {TAB}."
- **Notices:**
  - "✓ Box #{seq} is on hold. Row {R} is red in the sheet."
  - "Box #{seq} is on hold. It goes into the sheet in red now." (unsent, ready)
  - "Box #{seq} is on hold on this phone. It goes into the sheet in red once it is ready." (unsent, not ready)
  - "✓ Box #{seq} released. Row {R} is back to its colors."
  - "Box #{seq} was already on hold ({by}). Your reason was added to its note."
  - "Box #{seq} was released on {by} at {when}."
  - "Box #{seq} was held again on another phone ({by}, {when}: {reason}). Your release was not done."
  - "Box #{seq} is on hold on this phone, but row {R} couldn't turn red yet ({error}). It tries again by itself."
  - "Couldn't take the hold off row {R} ({error}). Nothing was changed."
- **Delete confirm, added:** "Its row stays red in the sheet (on hold). Release it first if the problem is solved." /
  "Its hold is only on this phone and ends with it."
- **Bar:** "{n} hold{s} not in the sheet yet — tap to try again".
- **Day stats and chips:** "· {n} held" · "{n} held".

## 5. The office's hand edits

| Office does | Result |
|---|---|
| Inserts or deletes rows above, drags the row, cuts and pastes the whole row, sorts the whole sheet | Code, colors and note move together. Release finds it by its code and restores it. |
| Deletes the held row | The red goes with it. The card goes GONE (by the sheet check or a refusal). Release answers `noRow` and ends the record. |
| Copies the held row | Two red rows with one code: the card goes DUP. Release is refused (`TWO_ROWS`) and waits. After "Keep row N", the release goes. The copy keeps its red and the note copy: the office deletes or recolors it (left out). |
| Clears the row's contents (A:G) | Red and note stay; the card goes GONE (emptied). Release works on an emptied row (no gate) and takes the red off. Hold refuses `CLEARED`. |
| Moves part of a row (cut A:G, sort A:H only) | The code stays; the gate catches the content (CHECK). The red of the moved cells moves with them. Release restores only cells of the code's row that are still hold red; red that moved elsewhere stays (office). The owner was told not to do this (SPEC-8 Q6). |
| Recolors cells while held | Kept on release. |
| Had colored or noted the row before | Its colors come back on release. Its note stays above the app's lines. |
| Edits or deletes the note | The app never reads it. Release adds its line to whatever is there. |
| Takes the red off by hand | Not seen: the phones still show held until Release is tapped (left out). |
| Inserts a row right next to a held row | Sheets may copy the red into the new row. It is not held; the office recolors it. Owner check G3. |
| Restores an older version | Colors and note return to that version; the records don't. Left out (rare, visible). |

## 6. Deliberately left out

- **Editing a hold's reason:** release and hold again; the note keeps both. Another phone can add a reason only by
  holding (it gets "added").
- **Releasing from the sheet** (the office removing the red): not detected.
- **Removing the red from copies or inserted neighbours:** that is the office's.
- **Holding from another log's phone:** hidden. **Holding a GONE card:** use Send as a new row / Attach first.
- **"HELD" on the printed label, an email or alert to the office, a hold history screen on the phone.**
- **Undoing a hold written onto the wrong row in the sub-second MOVED race:** it is reported and logged, as for photos
  (SPEC-8 risk 1).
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
- `holdCall(be, stamp, o)` / `relCall(be, stamp, o)`, which build the request bodies;
- `holdTap(T, id, {why, text})` (MORE → sheet → picks → Hold box);
- `releaseTap(T, id)` (both taps).

Not in `lib_ids.js`, whose `hold()` means something else.

### 7.1 The fake sheet (tests/lib_g6.js)

**Formats.**
- `Sheet.fmt = new Map()`: row → `Map(col → {bg, note})`.
- The helpers `sh.bg(r, c)` (default `'#ffffff'`), `sh.note(r, c)` (default `''`) and `sh.clearFormats(r, c1 = 1,
  c2 = 63)`.
- **Moves exactly as Sheets moves formatting:**
  - `insertRowsBefore`, `deleteRows`, `moveRow`, `cutRow`, `copyRow` and `sortRows` without `cols` carry the row's
    formats;
  - `sortRows` with `cols` and `cutCells(c1..c2)` carry only those columns' formats, and the source cells lose theirs;
  - `clearCells` (clear contents) keeps formats;
  - `getLastRow()` ignores rows that only have formats or notes.
- **`Range`:**
  - `getBackgrounds()` / `getBackground()`: lowercase `#rrggbb`, `'#ffffff'` when unset.
  - `setBackground(c)`: every cell; `null` resets.
  - `setBackgrounds(grid)`: `null` resets.
  - `getNote()`, `getNotes()`.
  - `setNote(t)`: `''` or `null` deletes. `setNotes(grid)`.
- Each `set*` first fires `ss.beforeWrite` (the hand edit at the last instant, as `setValues` does).
- Each `set*` records `audit.fmtWrites.push({sheet, row, cols, kind: 'bg' | 'note'})` while an audit is on. Office
  helpers bypass it, as for values.

**Invariant (`checkInvariant`), new rules:**
- (a) an op other than `hold` with any `fmtWrites` → "`<op>`: changed colors or notes of row N";
- (b) `hold` with any value write (`audit.writes`) → violation (no branch allows it);
- (c) every `hold` fmt write is on `out.row` of the request's tab, notes only in column 1, backgrounds only in columns
  1..idCol-1, and that row carries `body.stamp` after the request, unless the answer is `MOVED` with a ROWLOG line (the
  documented race);
- (d) `hold` joins `photosId|updateId|claim` in the "outside the request's log" tab check.

`bridge()` (lib_g2 and lib_g4 models) doesn't need formats: those tests never hold.

### 7.2 Backend tests (node, the real Code.gs through lib_g6)

**B0 `v40_hold_fake_sheet.js`: the fake itself.**
- (a) default `'#ffffff'`; set/get round trip lowercased; `setBackground(null)` resets; notes set, read and deleted;
- (b) formats follow `insertRowsBefore`, `deleteRows`, `moveRow`, `cutRow`, `copyRow` and whole-row `sortRows`;
  `sortRows(..., 8)` and `cutCells(A:G)` move only those columns; `clearCells` keeps formats; `getLastRow` ignores a
  format-only row;
- (c) `beforeWrite` fires before `setBackground` and `setNote`;
- (d) a Code.gs patched (`src`) to `setBackground` in `updateId_` gives an invariant violation (`be.violations`),
  and so does one that writes a value in `hold_` (the pattern of `v40_loop_invariant_blind.js`; reset
  `process.exitCode` after).

**B1 `v40_hold_backend_basic.js`.** An `idsBackend`, a separator at 99, rows 100–102 of today. Row 101: C101
`#fff2cc` and AV101 `#d9ead3` (office colors), and a note "call first" on A101. The stamp `s` is on 101.
- **Flags:** `doGet`, `ping` and `dayRows` answer `hold: 1`.
- **Hold** `{why: ['Damaged', 'Wrong count', 'Bogus'], text: ' corner\n crushed '}`:
  - answer `ok`, `row 101`, `hold.why = ['Damaged', 'Wrong count']`, `hold.txt = 'corner crushed'`, `hold.by = 'main
    code'`;
  - `bgs(101)` all `RED`; BK unchanged; A–BK values unchanged;
  - rows 99, 100 and 102: backgrounds and notes unchanged;
  - the note is exactly `call first\n\nHELD <when> · main code\nDamaged, Wrong count: corner crushed`;
  - property `HOLD_<s>` has `on: 1` and the run-length originals.
- **Reads:** `dayRows` row 101 has `hold.k`; rows 100 and 102 have no `hold`. `locate [s]` has `hold`.
- **Again:** the same key gives `again`, and the audit shows **zero** writes of any kind.
- **Release:**
  - `restored: 62, kept: 0` (every cell was still hold red; 60 go back to no fill, C and AV to the office's colors);
  - C101 `#fff2cc` and AV101 `#d9ead3` are back, every other cell `'#ffffff'` (no fill);
  - the note ends with `\nRELEASED <when> · main code`;
  - the record has `on: 0`.
- **Again:** release again gives `again`, zero writes. A hold with the released key gives `released: {when, by}`, zero
  writes.
- **A new hold** with a new key: a second HELD block after a blank line, and the row red again.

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

**B3 `v40_hold_backend_office.js`.** Hold row 101, then each separately on a fresh backend:
- **Moves:** `insertRowsBefore(100, 2)` → release finds 103 and restores it exactly. `moveRow(101, 108)` → the same at
  108. Whole-row `sortRows` → the same.
- **Office recolors** D101 `#00ff00` while held: release keeps it (`kept: 1`); the rest are restored.
- **Delete:** `deleteRows(101, 1)` → release gives `noRow: true`, `row: 0`, no writes, record off.
- **Clear:** `clearCells(101)` → release restores the colors (not refused); hold on that row gives `CLEARED`.
- **Partial move:** `cutCells(101 → 110)` (A:G) → release paints only cells of 101 still red (H..BJ), and A:G at 110
  stay red (the documented partial-move result).
- **MARC:** a MARC device holds its row under a MARC separator. The separator row's backgrounds (preset `#cfe2f3`) and
  font size are unchanged after hold and release.
- **Copy:** `copyRow` + `claim keep` leaves the copy red (documents section 5).
- **Prune:** 301 off records older than 30 days are pruned on the next hold; on records with a row are kept.

**B4 `v40_hold_backend_two_phones.js`.** Devices A and B (`G6.device`).
- A holds (key a). B holds (key b): `added: true`; the note has one HELD block plus `ALSO <when> · <B name>: Missing
  items`; backgrounds written once (the audit shows no bg write in B's call); one record with `also[0].k === b`.
- B's retry: `again`. B releases with key b: released (b is one of its keys).
- A's lost-answer retry of hold with key a: `released`, no write.
- C holds again (key c). A releases with stale key a: `HOLD_CHANGED`, still held, still red.
- `holdBy_` uses the device records' names (not anything in the request).

**B5 `v40_hold_backend_keeps_red.js`.** On a held row:
- `updateId` (weight change), `photosId` (one photo), Undo (`updateId` back) and v39's `update` and `photos` by row
  number: after each, `bgs` are all `RED`, the note is unchanged, and the invariant shows no fmt write.
- `append` of 3 new boxes below: their rows and the separator have no red and no note.
- `dayRows` and `locate`: no write of any kind (extends the read-only ops test idea).

**B6 `v40_hold_backend_moved.js`.**
- `ss.beforeWrite` inserts a row above 101 at the instant of the hold's `setBackground`: answer `MOVED {row: 101}`,
  ROWLOG has `MOVED <s> 101 … (hold)`, the record is **not** on. The invariant accepts it (the documented race).
- The retry with the same key paints the real row (now 102) and answers `ok`.
- The same for release: `MOVED`, record still on, the retry restores 102.

### 7.3 App tests (Chromium, the real Code.gs: lib_ids `open()` / `sendBoxes()`)

For each: no write op names any other row; `snap()` of every other row is unchanged; `t.errs` is empty.

**A1 `v40_hold_app_after_send.js`.**
- **Setup:** send box a; open its card. MORE shows, in order, Read again · No (TOTAL) · + Camera · Print 1/N… · Hold
  box.
- **The sheet:** tap Hold box. "Hold box" in the sheet is **disabled**. Tap Damaged (`aria-pressed=true`, "✓
  Damaged"); now enabled. Type "corner crushed"; tap Hold box.
- **Requests:** exactly one `hold` request (`mode 'hold'`, `stamp = rid`, `expect = accepted`, `why ['Damaged']`).
- **Sheet:** row red A..BJ; note as 2.6.
- **Card:** `.card.onhold`; header background is `--hold`; badge "HELD"; chip "HELD: Damaged: corner crushed"; the
  panel says "Row N is red in the sheet."; Hold box no longer in MORE.
- **List:** day stats "· 1 held"; the "1 held" chip filters to it.
- **Yesterday's box:** a box b of yesterday held from its own day: its row is red and its card held.
- **Typing alone:** with no quick word, typing "x" keeps Hold box off; "xy" turns it on.

**A2 `v40_hold_app_before_send.js`.** Auto-send off.
- (a) **Ready, not sent:** Hold → exactly one `append` then one `hold`. The row is written and red. No Send tap was
  needed.
- (b) **Being read:** a box whose read is held by the fake Claude (`ctl` delay). Hold → no `append` while it reads;
  the panel says "Not in the sheet yet. It goes in red as soon as it is ready."; the read ends Ready → append + hold.
- (c) **Warnings:** a box with a "No weight" warning: Hold → nothing sent. Type the weight and tap Looks good → append
  + hold.
- (d) **Repeat:** its tracking already in the sheet → the repeat bar opens (no `hold`). Skip → the card says "Tap Send
  to sheet to put it in (red)", and no loop of repeat bars over 3 `autoSend()` calls.
- (e) **Watch list:** a watch-list name that appeared after the hold (`S.watch` changed) stops the send with the notice.
- (f) **Release first:** Release before it was sent → no request at all; the box is unsent and not held.

**A3 `v40_hold_app_release.js`.**
- **Setup:** hold a sent box whose C cell the office had colored `#fff2cc`.
- **First tap:** the Release button reads "Tap again to release", and no request is sent.
- **After 4 s:** it reads "Release hold" again.
- **Two taps:** exactly one `hold` with `mode 'release'` and `key = onHold.k`. The row is back (C `#fff2cc`, others no
  fill); the note has RELEASED; the card is not `.onhold`; Hold box is back in MORE; the notice is as in 4.5.
- **Look:** `.btn.release` computed style has `border-style: dashed`, and its background differs from every other
  card button's.

**A4 `v40_hold_app_offline.js`.**
- (a) **No connection:** `ctl.hook` aborts every `hold`. Hold → the card is red; the panel has "Not in the sheet yet";
  one notice. After the 4 tries, the bar shows "1 hold not in the sheet yet — tap to try again".
- **Back online:** the hook is removed; the next `syncDay` answer → the row turns red; the bar leaves `holds` mode.
- (b) **Lost answer:** `ctl.lose.hold = 1` (written, answer lost) → the retry answers `again`. The note has exactly
  one HELD block. The card is held, from the sheet.
- (c) **Lost release answer:** `ctl.lose.hold = 1` on the release → the next sync (no `hold` on the row) ends the
  "Releasing…" state with no second RELEASED line.
- (d) **Offline before send:** the hold of an unsent ready box with `append` aborted (no connection) → the send flag
  is back and `S.sendOffline` is set. The hook is removed and the next sync → append + hold.

**A5 `v40_hold_app_two_phones.js`.** This phone plus "phone 2" (`G6.device`, `be.call`).
- **Phone 2 holds this phone's box:** after one sync, this card is red with phone 2's name and reason, and it has
  Release.
- **This phone releases:** the row is back; phone 2's record shows released.
- **Phone 2 holds again; this phone holds the same box:** "added" notice; one HELD block plus one ALSO line; the card
  shows both.
- **Stale release:** phone 2 releases and holds again (new key) while this phone is offline with a pending release
  (key old). Online → `HOLD_CHANGED` → the card stays red with phone 2's new reason, and the notice says the release
  wasn't done.
- **Imported card:** phone 2's own box shows as an imported card here. Hold it from here → its row red, its stamp
  unchanged.

**A6 `v40_hold_app_office_moved.js`.**
- **Insert and drag:** hold box a (row 101), then `insertRowsBefore(100, 2)` (a goes to 103) and `moveRow(103, 110)`.
  Sync: the card follows (`sheetRow` 110); still held. Release → row 110 is restored, and the inserted rows and rows
  101 and 103 are untouched.
- **Update while held:** hold again; change the weight on the card; Update sheet row → the row's value changed, still
  all `RED`, note unchanged. Undo update → still red.
- **Copy:** the office copies the held row → DUP. Release → `TWO_ROWS` → waits. Keep row N → the release goes; the
  kept row is restored; the copy is still red (documented).

**A7 `v40_hold_app_old_backends.js`.** Three runs.
- (a) **`v: 10`:** send a strong box, hold it → the card is red with "Kept on this phone: the sheet can't show holds
  until the backend is updated."; **no `hold` request**; the row has no red and no note. Release → no request.
- (b) **`'11off'`:** the same. Then `T.be.setup()` → the next sync gives `ids: 1` → the strong box claims its row by
  tracking (`onIdMode`) → the hold goes → the row is red.
- (c) **Base Code.gs** (`gitShow('7c4065d:backend/Code.gs')`, codes on, no `hold` flag; lib_ids `open()` gains a
  `src` option passed to `loadBackend`): hold → no `hold` request;
  WAIT text. Force one `hold` call (set `S.hold = 1` in the page) → "Unknown request." → `S.hold` back to 0 and
  `S.ids` still 1 (photos still save).

**A8 `v40_hold_app_states.js`.**
- **CHECK:** a weak box whose weight the office edited → hold → local, "check its row" text, the CHECK panel shows its
  buttons. Still this box → the hold goes.
- **Not this box:** on a held row in CHECK → the release goes first, then `claim release`. The row has no red, plus a
  RELEASED line. The card is GONE and still held on the phone. Send as a new row → the new row is red (a new key); the
  old row has no red.
- **GONE:** a gone card has no Hold box button. A held card that went GONE (row deleted) → Release → `noRow` → not
  held.
- **OTHER LOG:** after `setTab` the card has no Hold box, and the held panel has no Release, with the TAB text.
- **Typed card:** a typed card (a row typed by hand) → Hold → one `claim` (attach), then one `hold`; the row is red.
  The office changed the row first → the claim is refused → held locally, "typed-changed" text, no `hold` request.

**A9 `v40_hold_app_delete_purge.js`.**
- **Delete confirm:** on a held card it contains "Its row stays red in the sheet (on hold)."; on an unsent held card,
  "Its hold is only on this phone and ends with it."
- **Purge:** two 8-day-old sent boxes with confirmed Drive photos, one held. "Delete photos…" twice → only the
  not-held box's photos go; the message has "Kept N photos of boxes on hold."

**A10 `v40_hold_ui_look.js`.** In light and dark (`emulateMedia`):
- **Colors:**
  - Hold box background is red (r > g + 80 and r > b + 80) and differs from Delete box's background (transparent);
  - Release's background and border style differ from Send, Looks good, Update, Phone camera, Hold and Delete;
  - contrast ≥ 4.5 for: Hold box text, Release text, the HELD badge, held header text, hold-panel text, the pressed
    quick word.
- **Sizes:** Hold box ≥ 48 px tall; Release ≥ 48; quick reasons ≥ 48 and two per row at 360 px and at 320 px; sheet
  buttons ≥ 48.
- **Layout:** no horizontal page scroll at 320 px with the sheet open and the keyboard-sized viewport (height 400).
- **Focus:** opening the sheet focuses Damaged; Escape closes it.

### 7.4 Existing tests to extend (each failing first where it asserts something new)

- **`v40_ui_card_controls.js`:** the MORE row order including Hold box, and that it is 48 px.
- **`v40_ui_day_filters.js`:** the "held" chip appears only with a held card, and filters.
- **`v40_ui_bar_layout.js`:** the `holds` mode text fits on one bar line at 320 px.
- **`v40_loop_readonly_ops.js`, `v40_loop_guard_readonly_ops.js`:** the snapshot also covers backgrounds and notes
  (read-only ops change neither).

### 7.5 Run

- One test: `cd /c/Users/wildr/SideProjects/v40-hold && export NODE_PATH='C:\Users\wildr\SideProjects\intake-testkit\node_modules' REPO=$PWD; node tests/<name>.js`.
- Then `JOBS=8 node tests/run-all.js`: 310 + 17 new must pass. `ID_READY=1` must pass too for the `g6_backend_*`,
  `v40_backend_*`, `v40_rows_backend_*` and `v40_hold_backend_*` suites.
- Parse check: `node -e "const s=require('fs').readFileSync('index.html','utf8');new Function(s.match(/<script>([\s\S]*)<\/script>/)[1])"`.

## 8. Owner checks on a COPY of the sheet (before the live GO)

- **G1.** Hold and release on a row with banding (alternating colors): after release, the banding shows again
  (`setBackground(null)` = no fill).
- **G2.** Does any conditional formatting rule on MAIN LOG (MBS) or MARC hide the red? If yes, the rule wins: tell
  the owner.
- **G3.** Insert a row directly above and below a held row: does Sheets copy the red into it? Also a run cut off after
  the record is saved (not testable live): accepted.
- **G4.** Solid `#ff0000`: are the row's text and the blue photo links readable enough (4.43:1 and 1.64:1)? If not, set
  the script property `HOLD_COLOR` (e.g. `#ff6666`). Holds made before keep working (the color is in each record).
- **G5.** The note triangle on the customer cell is easy to find; hovering shows the HELD block.
- **G6.** Speed: hold and release each take ≤ 1.5 s; `dayRows` is no slower (no new Sheets read).

## 9. Build order and size

1. Fake sheet and invariant (7.1) + B0.
2. Backend `hold_`, flags, `dayRows` and `locate` fields + B1–B6. About +130 lines.
3. App model, queue, sync, `liftHold`, interplay (sections 3.1–3.8). About +220 lines.
4. UI: sheet, card, panel, CSS, copy (section 4). About +90 lines.
5. A1–A10 and the 7.4 extensions; the full suite; the parse check.

Commit messages end with the two lines given in the job. No push, no deploy: Claude main does the TEST deploy after
review.
