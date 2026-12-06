# SPEC for fix round 8: box codes (the judge's chosen design, as given to the builder)

Chosen: A synthesis built mostly on Design 2. The backend writes the box id into a row cell, column BK (ID_COL=63, right after the photo links AV-BJ), inside the same locked append that writes A-H. Every write after the send names that code, and the backend finds the row by the code under its lock at the moment it writes. From Design 0 it takes:
- new op names (photosId, updateId, claim, locate), so a v10 backend answers "Unknown request." and writes nothing;
- the card-state model (OK / CHECK / GONE / DUP / OTHER LOG / LEGACY / typed);
- the lost-answer rules (a resend with the same id gets its row back; a row written and then removed is never written again automatically);
- the claim, keep and release flows.

The content gate is stricter than both designs:
- for a real carrier number, only the tracking is compared;
- for a vendor name or a freight BOL, all of A-G is compared.

While the backend is below "v11 with codes", v40 only appends. That is stricter than both designs. Design 1 (client-only proofs) is rejected as the base: it is another set of likeness rules.

## Why

CRITERION 1: WRONG-ROW WRITES IMPOSSIBLE BY CONSTRUCTION
- Design 1 is rejected as the base.
  - Its proofs EX, TK and CT are a better likeness model, but still a likeness model. CT accepts a row that "keeps the customer, the tracking text, or all of C-G".
  - Its own residual list still contains wrong binds: twin appends, a row replaced in place, TK on a hand-typed number.
  - It depends on keeping a snapshot correct. That is the same kind of patching rounds 4-7 were stuck in.
- Designs 0 and 2 both end the guessing: identity comes from the backend and travels with the row.
- Design 0's write through the Sheets data filter is the only truly atomic write. But its identity carrier is the main risk:
  - developer metadata on drag, cut/paste, copy, sort and Undo is unverified, and the design must be probed before it can be built;
  - Design 0's own budget of about 2,140 tags per sheet forces a daily prune trigger, an ARCHIVED state and tagDays;
  - it needs the Sheets advanced service, and the speed of DeveloperMetadataFinder is undocumented.
- A BK cell (Design 2) behaves in ways that are known and testable:
  - the existing fake sheet already moves whole rows;
  - it travels with whole-row insert, delete, drag, cut/paste and Undo;
  - copying a row gives DUP, which fails safe;
  - partial-range moves are caught by the gate.
- The one thing BK gives up compared with Design 0 is a sub-second race inside the backend run. Every write by row number has that race today. It is detected (MOVED) and documented.

GATE
- Design 2 pauses only when both A and B change. That misses a hand-emptied row retyped with another delivery for the same customer and vendor. It also misses v10 appending into a hand-emptied row (the old stamp stays) after a rollback.
- Design 0's twin rule misses the same retyped-row case when no twin is left.
- My gate closes both:
  - a real carrier number is identity, so only the tracking is compared (no pause for a customer-spelling fix or a weight edit; recheck-4 #1 fixed);
  - a vendor name or BOL compares all of A-G.
- It pauses only boxes that have something to write, and pausing is always safe.

CRITERION 2: LIVE v10 AND v39
- New op names come from Design 0. v10 answers "Unknown request." and writes nothing. That beats Design 2's 'V11ONLY' expectTracking trick.
- On v10, v40 only appends. That is stricter than both designs: Design 0's strict mode and Design 2's fresh-read check both still leave v10's check, then upload, then write by number window.
- v39 appends are stamped from day one. With the backend deployed first, v39 phones that later update bind by stamp, so there are almost no legacy taps.
- v39's whole-set photo replace onto another device's stamped row is refused, which protects v40's links. v39's Update is left unchanged, so v39 requests keep working.

CRITERION 3: OPERATOR AND OFFICE WORK
- Insert, delete, drag or cut a whole row: no work.
- Fix a field in place:
  - strong boxes: no work unless the tracking changed;
  - weak boxes: one tap, only if something is still waiting to be written.
- Deleted row: correct GONE, with Send as a new row, Attach (with a one-tap hint for an exact row) and Delete.
- Lost answers: recovered by the stamp, at any age, with nothing written twice.
- Legacy taps happen only after a WAIT period or for v39-era boxes with later writes.

CRITERION 4: QUOTA AND SPEED
- Single-column reads: +1 small read per dayRows, and about +0.1-0.3 s per append, save or Update.
- No Sheets advanced service and no triggers.
- ID settings are read once per request, so no Properties reads are added.

CRITERION 5: SIZE AND RISK
- Backend: about 180 lines. App: mostly deletion of about 20 heuristics.
- The fake test sheet needs only small helper additions.
- Design 1's snapshot and proof system would be just as large and still guess.

## Spec

IMPLEMENTATION SPEC: row identity from a backend-written box code (v40 app plus backend v11)
Baseline: C:\Users\wildr\SideProjects\v40-merge, branch v40, HEAD 3126e3b. Line numbers below refer to that commit.

0. PRINCIPLES. Every rule below follows from these five.
P1. A box's row is the one sheet row whose ID cell holds the box's code (its "stamp"). Only the backend changes stamps, in these places:
 - it writes a stamp when it appends a row and when a claim succeeds;
 - it clears a stamp on keep and release, on a separator row, and when "Send as a new row" finds the box's old stamp on an emptied row.
P2. Every write after the send names a stamp, never a row number. That covers photos, Update, Undo, mark as sent and Attach. The backend finds the row by its stamp inside the script lock, right before it writes. No row, or two rows, means a coded refusal.
P3. Content never chooses a row. Cells are used only in two ways:
 (a) to pause a write (the gate);
 (b) inside a claim, once, to stamp an unstamped row whose A-G are exactly what the operator was shown and which is the only such row of its day.
P4. The 30-s sheet check only updates what the screen shows. No write waits for anything the sheet check decided, and none uses it.
P5. Below "backend v11 with box codes" (WAIT mode), v40 only appends. Photos and Update wait on the phone.

1. THE STAMP
- Where it lives:
  - the cell is column ID_COL (script property, default '63' = BK) on every log tab;
  - row 1 holds the header "APP BOX ID - do not edit";
  - setup() hides the column and protects it with a warning only (owner question 1).
- Value:
  - the format is `<boxId>.<dev>`;
  - boxId is the box id the app sends in append rows[].id (v39 included);
  - dev is the first 4 hex characters of SHA-256(who.id || 'main');
  - the valid form is /^[0-9a-z]{4,40}\.[0-9a-f]{4}$/.
- Lookups:
  - a phone finds its own boxes' rows by the boxId part, so a re-linked phone still finds them;
  - an imported card stores the whole stamp as `rid`.
- How it moves:
  - it is an ordinary cell, so it moves with the row on a whole-row insert, delete, drag or cut-and-paste, on Undo, and on a whole-sheet sort;
  - copying a whole row copies it (that gives DUP);
  - operations on part of a row (A:G only) leave it behind; the gate catches that.
- New box ids: uid() becomes Date.now().toString(36) plus 10 base-36 characters from crypto.getRandomValues. Old ids are unchanged.

2. BACKEND (backend/Code.gs)
VERSION stays 11, because v11 has not been deployed. The app looks for the `ids` flag, not the version.

2.1 Flags and setup
- DEFAULTS.ID_COL = '63'.
- setup() sets the script property ID_READY='1' only after all of these checks pass:
  - ID_COL > PHOTO_COL+14;
  - on MAIN LOG and on every LOGS tab, getMaxColumns() >= ID_COL (otherwise insertColumnsAfter adds the missing columns);
  - every ID_COL cell from row 2 to getLastRow() is empty.
  setup() then writes the header and logs "Box codes: ready (<tabs>)". If any check fails, it logs the first 10 filled cells and leaves ID_READY unset.
- ids_() = prop('ID_READY')==='1'. Read ID_READY, ID_COL and PHOTO_COL once per request (a small memo), so the 30-s path adds no Properties reads.
- Without ids_():
  - every new op answers {error:'Box codes are not set up: run setup() in the script editor.', code:'NO_IDS'};
  - append, dayRows and dupes behave exactly as today.
- New answer fields:
  - ping adds ids:0|1;
  - dayRows adds v:VERSION and ids:0|1.
- Coded refusals:
  - refuse_(code,msg,extra) throws an Error carrying info={code,...extra};
  - doPost's catch returns Object.assign({error:msg}, err.info).
- doPost gains the cases locate, photosId, updateId and claim.
- DEPLOY.md gains a step after the deploy: run setup() once and check that each /exec ping shows "ids":1.

2.2 Helpers
- devTag_(who) = sha_(who.id||'main').slice(0,4).
- stampOf_(boxId,who) = boxId+'.'+devTag_(who).
- idPart_(s) = String(s).split('.')[0].
- readIds_(sh,tab): ONE getValues of ID_COL over rows 2..min(sh.getLastRow(), stopOf_(sh,tab)), trimmed strings. Read it again inside the lock; never reuse it from outside.
- strongTrk_(t) = !!dupKey_(t) && !/^(DELIVERED BY|PICK ?UP BY|PICKED UP)/.test(caps_(t)).
- gate_(live7, exp7): returns 'CHECK' or ''.
  - Strong tracking (strongTrk_(exp7[1])): CHECK when dupKey_(live[1]) !== dupKey_(exp7[1]).
  - Otherwise: CHECK when any i<7 has cellKey_(live[i],i) !== cellKey_(exp7[i],i).
- empty_(A:H row, tab) = freeRow_(row, tab). For MARC this means only the pre-filled values are left.
- dayBlock_(sh,tab,day): the block read inside dayRows_ (lines 518-550), refactored out. It returns [{row, cells:A-H, pics, bid}].

2.3 appendRows_ (line 656)
rows[i] may carry retry:true and fresh:true. v39 sends neither. Steps with ids_(), all under the existing lock:
a) ids = readIds_(own tab). For each r, find own = the rows whose idPart_ === r.id. Before the dupe check:
 - own has 1 filled row: again += {id, row, stamp, again:true, cells:A-G}. Nothing is written for r.
 - own has 1 empty row:
   - with fresh: write '' to that ID cell and treat r as new;
   - without fresh: gone += id.
 - own has 2 or more rows: twoRows[id] = rows.
 - own has 0 rows and retry is set: run readIds_ on every other log tab. A hit gives elsewhere[id] = {tab,row}, and nothing is written.
 - own has 0 rows, no fresh, and cache 'sent:'+id exists:
   - p.stamped: gone += id;
   - otherwise (written by v10, or before ID_READY): run today's fp test (lines 672-677). If it matches, the answer is again AND the stamp is written to p.row if that ID cell is empty. If it does not match, gone += id.
 - Anything else goes to todo.
b) The dupe check and the writing stay as today for todo, plus three additions:
 - in the same lock hold, before flush, one setValues on ID_COL for the k written rows;
 - sepRow_ (line 642) also writes '' to ID_COL;
 - the read-back also reads ID_COL and throws the existing "didn't read back" error on a mismatch.
c) Answer and cache:
 - placed entries gain stamp;
 - the cache value gains stamped:true;
 - the answer adds gone, twoRows and elsewhere (each only when non-empty) and ids:1.
d) Without ids_(): byte-for-byte today's code.

2.4 dayRows_
- One getValues of ID_COL over the same span as the links read (line 547). Each row gains bid (the stamp, or '').

2.5 dupesAll_
- info[t] gains cells (r.slice(0,7), already read).
- It also gains bid: one getValue of the hit row's ID cell, only when ids_().

2.6 locate {stamps: at most 20, tab}
- A tab other than tabOf_(who) gives OTHER_TAB.
- readIds_ runs once. For each stamp, take its rows (at most 5). For each row:
  - read A:H display values and the AV:BJ formulas;
  - return {row, cells:A-G, day, empty:empty_, linkIds:picsIn_ ids}, where day is dayOf_(H) on main and sepAbove_ on other tabs.
- Answer: {at:{stamp:[...]}}. It writes nothing.

2.7 photosId {stamp, tab, row (hint, used only in messages), expect:[7], photos:[{label, photoId, name, b64}], keep:[{id, label}], drop:[driveId]}
1. Check the tab (OTHER_TAB) and the stamp's form.
2. Without the lock: count the rows carrying the stamp. 0 gives NO_ROW and 2 or more gives TWO_ROWS {rows}, and nothing is uploaded.
3. Upload exactly as savePhotos_ does, reusing a file with the same name.
   - keep: getFileById plus the photoGet_ folder check gives {label, id, url}.
   - A file that is missing or not in the photo folder is listed in `missing`.
4. Under withLock_:
   - read the stamp's rows again: 0 gives NO_ROW, 2 or more gives TWO_ROWS; the one row is R;
   - read A:H of R: an empty row gives CLEARED, and a gate_ failure gives CHECK {row:R, cells:A-G};
   - then run today's non-whole merge (lines 799-811): skip ids already linked, drop by id, keep typed values, write only the cells that change.
5. SpreadsheetApp.flush(). Then read R's ID cell:
   - if it is not the stamp, answer MOVED {row:R} and add "MOVED <stamp> <R> <time>" to the script property ROWLOG (last 20);
   - otherwise read R's AV:BJ formulas to get linkIds.
6. Answer: {ok:true, row:R, saved, links, dropped, missing, linkIds}.

2.8 updateId {stamp, tab, expect:[7], expectCells:[7], cells:[7]}
- Take waitLock(30000), as updateRow_ does.
- Refusals, in order:
  - tab check;
  - stamp rows: 0 gives NO_ROW, 2 or more gives TWO_ROWS;
  - an empty row gives CLEARED;
  - a gate_ failure gives CHECK;
  - live A-G not String-equal to expectCells gives CHANGED {cells};
  - a changed tracking runs the repeat check of updateRow_ (lines 745-749).
- Write A-G with updateRow_'s formatting (lines 755-757), then flush.
- If the ID cell is no longer the stamp, answer MOVED. Otherwise answer {ok:true, row:R, cells: A-G as read back}.

2.9 claim {mode, tab, ...}
Every mode runs under waitLock(30000) and checks the tab first.
- attach {boxId, day, expectCells:[7]}:
  - s = stampOf_(boxId, who);
  - boxId already on a filled row: answer {row, stamp, again:true}; on 2 or more rows: TWO_ROWS;
  - candidates = the dayBlock_(day) rows whose 7 cellKey_ all equal expectCells;
  - 0 candidates gives NOT_EXACT; 2 or more give TWINS (stamped or not); 1 candidate with a bid gives TAKEN {bid};
  - otherwise write s to its ID cell, flush, and read back A-G and the ID cell. If they are not exact, or the ID is not s, clear the ID only if it still holds s, and answer MOVED. Otherwise answer {row, stamp:s}.
- byTracking {boxId, expectCells}:
  - strongTrk_(expectCells[1]) is required; otherwise NOT_STRONG;
  - look at the rows among the tab's last 3,000 with an equal dupKey_ (findEnd_ plus one B read). Exactly one, with exact A-G and an empty ID, gets stamped as in attach;
  - otherwise NOT_FOUND / TWINS / NOT_EXACT / TAKEN.
- keep {stamp, keepRow, expectCells}:
  - among the stamp's rows, the kept row is the one whose A-G equal expectCells exactly; two such rows give TWINS;
  - every other row that still holds the stamp gets its ID cleared.
- release {stamp, expectCells}:
  - the stamp must be on exactly one row (otherwise NO_ROW / TWO_ROWS);
  - its A-G must equal expectCells exactly (otherwise NOT_EXACT);
  - its ID is cleared.

2.10 Old ops for v39 phones (with ids_())
- savePhotos_ checks the target row's ID cell before the upload and again inside the lock. A stamp whose dev part is not devTag_(who) is refused with v39's own text, 'Sheet row N no longer holds this box.' (owner question 4). Rows with no stamp and the caller's own stamps behave as today.
- updateRow_ is unchanged by default.
- v40 never calls photos or update again. Leave both functions and holdsCells_ in place, unused.

3. APP (index.html)

3.1 Modes
- idMode() = S.bvLive && S.bv>=11 && S.ids===1. S.ids comes from ping and is refreshed by each dayRows answer's v and ids.
- Otherwise the app is in WAIT mode:
  - append works as today;
  - linkPhotos, Update, Undo, claim and locate send nothing;
  - the cards and the bar show the WAIT text.
- An answer "Unknown request." or code NO_IDS to any new op sets S.ids=0 immediately. That handles a rollback during a session.
- In WAIT mode, with something waiting, ping every 5 minutes. Seeing ids:1 restarts the photo queue.
- Delete backendV('save') (the ping before every save).
- TAB_OPS adds photosId|updateId|claim|locate. rowWrites counts append|updateId|claim.
- post() copies j.code and the rest of the answer onto the thrown error (e.code, e.info).

3.2 Box fields
- New fields:
  - rid;
  - accepted[7]: the gate baseline;
  - wrote[7]: the exact cells this phone appended, set once and never changed;
  - rowState: 'ok' | 'check' | 'gone' | 'dup' | 'otherlog' | 'legacy' | 'typed';
  - stateInfo {why, cells, rows, at};
  - rowDay;
  - rowLinkIds[];
  - typedKey;
  - sendTry {at, tab, bv}.
- Changed fields:
  - sheetRow is used only for display and as a hint;
  - sentCells keeps its role (Update merge base, "Changed") but is set only from the row the box is bound to by rid.
- Removed when boxes load: rowLost, rowUnseen, wrongRow, linkTry, sendTry.from/cells/later. ls 'nextRowSeen' is no longer read or written.
- Migration when boxes load:
  - an own box with sheetRow and no rid becomes 'legacy';
  - an imported card with no rid becomes 'typed', with typedKey = day + '|' + the cellKeys of sentCells A-G.
- New helpers:
  - mirrors of the backend's cellKey(v,i), strongTrk(t) (built on repKey) and gateOk(rowCells, accepted);
  - waits(b) = (photos && !photosLinked) || isDirty(b) || fullSave || dropLinks.length.

3.3 Sending
- planSend:
  - sendTry = {at, tab:S.tabLive, bv: S.bvLive ? S.bv : 0};
  - rowsOf adds retry (the box had a sendTry before this try) and fresh (b.resendFresh).
- Holds for the operator:
  - a try made below v11 (bv<11, or a v39 try with no bv) of a weak tracking: today's `unsure` hold and text, plus a button [Already in the sheet: attach...];
  - a try whose tab moved: held, as today.
- Delete from planSend:
  - lostRow, oldRow, oldTry, legacyOk, the lost/own adoptRows loops;
  - rowsOfDay;
  - the first-try d.cells/d.pics prefill.
- finishSend (it handles placed rows, including again):
  - sheetRow=row;
  - rid=p.stamp (no stamp means 'legacy', as for a WAIT-mode append);
  - accepted = p.again ? p.cells : the cells sent;
  - wrote = the cells sent, the first time only;
  - rowState 'ok';
  - autoLabel once per box, also for again (recheck-4 #32);
  - placedNote stores the stamp and placedBack restores rid;
  - sheetEnd and nextRowSeen are deleted.
- Other answers:
  - gone[id] gives 'gone' with why 'removed-before-answer' and no sheetRow;
  - twoRows gives 'dup';
  - elsewhere gives 'otherlog';
  - none of them is ever sent again automatically.
- "Send as a new row":
  - offered only for an own box that is 'gone' according to a v11 answer;
  - it sets resendFresh and fullSave and clears rid, accepted, rowState and sheetRow;
  - the existing confirm text stays.

3.4 syncDay (display only; it replaces lines 2824-2952)
1. Ask dayRows {day}. Throw the answer away if rowWrites changed while it was out.
2. Group the rows by bid.
3. Binding. Box b binds to the rows carrying b.rid, or, when b has no rid yet, to the rows whose idPart(bid)===b.id.
 - One row:
   - set sheetRow, rid and rowDay;
   - take the row over for display exactly as today (changed && !isDirty && !S.active);
   - if gateOk, the state is 'ok' and accepted = the row's A-G;
   - if the gate fails on an own box, the state is 'check', stateInfo.cells = the row's A-G, and accepted is kept;
   - if the gate fails on an imported card with nothing waiting, accepted = the row (the card is a view of that row); with something waiting it goes to 'check';
   - imported cards run takePics as today.
 - Two or more rows: 'dup', with stateInfo.rows.
4. A bid that no box here holds:
 - skipped if it is in ls 'goneBids';
 - otherwise imported as today's imported card plus rid and accepted;
 - one unknown bid on 2 or more rows gives a single card in 'dup'.
5. A row with no bid:
 - it matches an existing typed card by typedKey;
 - it is hidden when its 7 cellKeys equal the sentCells of a legacy own box of that day, or the cells of an unsent box that has a sendTry, or when it is in goneFps;
 - otherwise it is imported as a typed card {imported:true, rowState:'typed', typedKey}.
 - A typed card not seen again is deleted if it holds nothing of its own (no photos shot here, no edits). Otherwise it stays, with stateInfo.why 'typed-changed'.
6. Locate:
 - a box with a rid, bound or sent before this request was made, and missing from the answer goes into a locate batch;
 - at most 20 stamps per batch;
 - each box at most once per 2 minutes if something waits, otherwise once per 10 minutes.
 Locate results:
 - 0 rows gives 'gone' (why 'deleted');
 - 1 empty row gives 'gone' (why 'emptied');
 - 1 filled row binds as in step 3, on that row's day (shown as ELSEWHERE);
 - 2 or more rows give 'dup'.
 A box whose b.tab is not S.tabLive is 'otherlog' and is never located.
7. In WAIT mode, the sheet check never changes a local box. It imports untagged rows only when they equal no local box's cells.
8. otherDay(): the due days are:
 - days with a check/dup/gone box that has something waiting (every 2 minutes);
 - days with photos waiting (every 2 minutes);
 - yesterday with own boxes (every 10 minutes).

3.5 linkPhotos (rewrite of lines 2597-2716)
- When it runs:
  - only in idMode, for a box with b.rid, rowState 'ok' and b.tab===S.tabLive;
  - otherwise it returns with no request, no error and no backoff, and the state text explains why.
- What it sends:
  - the photo set comes from today's append path (inDrive, legacySet, dropLinks);
  - with fullSave, every local photo goes, plus keep = savedIds together with driveIds (photos already deleted from the phone included);
  - the call is api('photosId', {stamp:b.rid, tab:b.tab, row:b.sheetRow, expect:b.accepted, photos, keep, drop}).
- Answers:
  - success is handled as today, plus sheetRow=row and rowLinkIds=linkIds;
  - NO_ROW or CLEARED gives 'gone';
  - TWO_ROWS gives 'dup';
  - CHECK gives 'check' with the cells;
  - OTHER_TAB gives 'otherlog';
  - MOVED re-queues the save once; a second MOVED shows the MOVED notice and sets 'check';
  - "Unknown request." or NO_IDS switches to WAIT;
  - refusals never count toward linkFails;
  - network errors keep today's backoff.
- Delete:
  - line 2600 (rowLost);
  - lines 2601-2607 (version ping, append flag);
  - line 2610 (imported && !append);
  - lines 2613-2616 (purged v10 path);
  - the non-append (whole set) path;
  - lines 2620-2626 (weakish);
  - lines 2652-2655 (the v10 pre-check by number);
  - every use of linkTry (2670-2671, 2676, 2697);
  - expectTracking and expectCells.

3.6 Update and Undo (updateRows, lines 3067-3135)
- Allowed only in idMode, for a box with rid, rowState 'ok' and its own tab. dirtyBoxes() counts only those boxes.
- Steps:
  - cur = locate([rid]), which must give exactly one filled row (anything else sets the state);
  - a client-side gate failure gives 'check' and stops;
  - merge as today, with base=sentCells and the conflict confirm;
  - send updateId {stamp, tab, expect:accepted, expectCells:cur.cells, cells:out};
  - CHANGED: one more round from a fresh locate (today's attempt loop);
  - after success, accepted = answer.cells; sentCells, row, edited and undoUpdate as today.
- Delete lines 3073-3086: the dayRows find by number, notFound, weakTrk/holdsRow, rowLost.

3.7 Mark as sent (renderPlan's adopt handler; adoptOk at lines 3441-3474 is deleted)
- No dayRows read at bar-open or at the tap. dupeInfo carries cells and bid, both read under the append's lock.
- Three cases:
 - idPart(bid) is a box on this phone: no button. Text: "#{s}: row {N} is box #{a}'s on this phone - this box is a repeat of it. Skip, or delete this card."
 - The row has a bid (another phone's box):
   - button "#{s} is row {N} ({A} - {G short}) - another phone's box - mark as that box";
   - the tap sets rid=bid, sheetRow, accepted = sentCells = info.cells, status sent, rowState 'ok';
   - an imported card with the same rid and nothing of its own is deleted;
   - queueLinks: its photos are added next to that phone's, never replacing them.
 - No bid:
   - button "#{s} is row {N} ({A} - {D} - {G short}) - mark as sent";
   - the tap sends claim attach {boxId:b.id, day:b.day, expectCells:info.cells};
   - success binds the box; a refusal shows the 3.10 text and nothing is marked.
- The existing guards stay: info.tab===S.plan.tab and info.day===b.day.
- At completion the handler reads S.plan, not the dupes/list it captured when the bar was drawn (recheck-5 low 1).

3.8 Typed cards, legacy boxes and Attach
- Typed card:
  - Print works;
  - the first write intent (a + Camera shot saved, a field edit, Update) sends claim attach {boxId:card.id, day, expectCells:card A-G} at once (owner question 3);
  - success makes it a normal imported card with rid;
  - a refusal sets why 'typed-changed', and its photos stay on the phone.
- Legacy own box:
  - shows its own record and never takes over sheet cells;
  - with something waiting it offers [This is its row...];
  - the only automatic step: a box with `wrote` and strongTrk(wrote[1]) sends claim byTracking once on entering idMode (owner question 7).
- Attach to a row... :
  - reads that day's rows fresh and lists the rows with no bid, with their cells;
  - the first line is the hint when exactly one such row equals accepted (sentCells for legacy) exactly;
  - the tap shows a confirm, then claim attach with the cells shown.

3.9 States and buttons
The amber or red panel appears only when waits(b). Otherwise the card shows one muted line.
- ok: as today, plus an ELSEWHERE line when rowDay is not the box's day.
- check:
  - [Still this box] sets accepted=stateInfo.cells and rowState 'ok', and saves and Update go again;
  - [Not this box] on an own box sends claim release {stamp, expectCells:stateInfo.cells}, then restores b.row/sentCells/proof from accepted and sets 'gone' (why 'released');
  - on an imported card it only detaches it locally (clears rid, 'gone').
- gone:
  - own box: [Send as a new row] [Attach to a row...] [Delete card];
  - imported card: [Attach to a row...] [Delete card].
- dup: [Keep row N] for each row (claim keep with that row's cells). The next sheet check rebinds.
- otherlog: no buttons; nothing is written.
- legacy: [This is its row...].
- Bar:
  - unlinked() and retryLinks count only 'ok' boxes;
  - a new mode 'check' comes after send/update and before photos, with the text "{n} box{es} need{s} checking - tap to see them", and its tap filters the list;
  - leftElsewhere counts only 'ok' boxes.

3.10 UI texts
- GONE, the box that lost its row:
  - "Its row is no longer in the sheet - deleted or emptied by hand (it was row {N}: {A} / {B} / {D} / {G short}). Nothing is written for this box. {n} photo{s} kept on this phone."
  - Removed-before-answer variant: "Its row went into the sheet but was removed before this phone got the answer. Nothing is written for this box. {n} photos kept on this phone."
  - Hint: "Row {M} holds exactly this box (moved by hand?)" with [Attach to row {M}].
- CHECK: "Row {N} was changed in the sheet: {field} {old} -> {new}; ... Its photos and changes wait until you check it." Muted variant: "Row {N} changed in the sheet ({fields})."
- DUP: "Rows {N} and {M} both carry this box's code (row copied in the sheet?). Nothing is written until you keep one." Button: "Keep row {N}: {A} / {D} / {G short}".
- ELSEWHERE: "Row {N} - now listed under {DAY} in the sheet".
- OTHER LOG: "Its row is in {TAB}; this phone now logs into {TAB2}. Nothing is written for it from here."
- LEGACY: "Sent before the sheet kept box codes (it was row {N}). Its photos and changes wait until you confirm its row."
- TYPED: badge "typed in sheet". Refusal: "Row {N} changed in the sheet since this phone read it, so nothing was attached. Check the card and try again."
- WAIT: "Photos and Update wait for the backend update (v11 with box codes). Everything stays on this phone."
- Attach confirm: "Attach box #{s} to row {N} ({A} / {B} / {D} / {G short})? Its photos and changes will go to that row."
- Claim refusals:
  - NOT_EXACT: "Row {N} changed in the sheet since it was shown. Nothing was attached - open the list again."
  - TWINS: "Two rows of {DAY} hold exactly this, so the app can't tell which is this box. Nothing was attached."
  - TAKEN: "Row {N} already belongs to another box. Nothing was attached."
- MOVED: "A row was inserted or deleted in the sheet at the moment box #{s} was written (row {N}). Check rows {N-1}-{N+1} (File -> Version history)."

3.11 Purge (purgeCandidates and driveSavedIds, lines 3947-3965)
- A photo leaves the phone only when all of these hold:
  - the box has a rid, is 'ok', is photosLinked, has no fullSave and is older than 7 days;
  - p.driveId is in savedIds (answered by a v11 save) and in rowLinkIds (the row carrying the box's stamp).
- Drive copies of imported cards (src 'drive') can still be deleted, as today.
- Nothing is deleted from legacy, typed, gone, dup or check boxes.

3.12 Deleted cards
- Deleting a card that has a rid adds that rid to ls 'goneBids' (last 500).
- goneRows numbers and goneFps are still written as today.

4. WHAT TO DELETE (3126e3b)
- index.html:
  - weakTrk (2295), hasRow (2297), rowJudge (2298-2345), holdsRow (2346-2354), triedCells/findable (2355-2357), isOwnLostRow (2358-2370);
  - sentFrom's matching of earlier tries: it becomes asSent(rowCells) plus the date (2371-2379);
  - planSend 2198-2235 and 2247-2275 (the moved/unsure holds are kept);
  - sheetEnd/nextRowSeen (2468-2476, 2501-2502);
  - the linkPhotos parts listed in 3.5;
  - syncDay 2824-2952;
  - updateRows 3073-3086;
  - adoptOk (3441-3474);
  - the card branches at 3240 (wrongRow) and 3284 (rowLost), and the rowLost conditions at 3266 and 3272;
  - the wrongRow/rowLost filters in retryLinks (2536), otherDay (2811-2812), unlinked (3066), leftElsewhere (3376), purge (3960) and resend (3559-3560);
  - backendV('save').
- Code.gs: nothing is removed. holdsCells_ and expectCells are left in place but v40 no longer uses them.

5. v10, v39, ROLLBACK
- Deploy order:
  1. v11 to all three deployments;
  2. setup();
  3. check ids:1 on each /exec;
  4. then v40.
- v39 phones on v11:
  - the same request shapes and answers;
  - their appends are stamped with their own box ids, so once such a phone updates to v40, its boxes bind by stamp straight away (no legacy taps);
  - a row-number photo save onto another device's stamped row is refused with v39's own message, which protects that phone's links from v39's whole-set replace.
- v40 on v10 (before the deploy or after a rollback): WAIT mode. It appends only, never shows 'gone', and the new ops write nothing ("Unknown request.").
- Rollback hazard: v10 appending into a hand-emptied last row keeps the stale stamp. After the re-upgrade, the gate pauses the old box (CHECK); it is never written silently.
- After a WAIT period:
  - strong boxes claim byTracking automatically;
  - weak boxes need one tap.
- App rollback to v39: v39 ignores the new fields.

6. TESTS. Use the real Code.gs via lib_g6, v10 via `git show 258f790`, and v39 via `git show 3f893b5:index.html`. Remove the fake v11 photos/update branches from lib_g4/lib_g2 (recheck-4 #12).

A. Fake and harness
- Fake sheet additions: getLastRow, getMaxColumns, insertColumnsAfter, and no-op hideColumns/protect.
- Hand-edit helpers: copyRow (all columns), moveRow (drag), cutRow (whole row), cutCells A:G (ID cell stays behind), clearCells, sortRange on columns A:H only, and a ctl.beforeWrite hook between the lock read and the write.
- Harness invariant, run on EVERY test in the suite:
  - after each append, photosId, updateId or claim, the only rows whose cells changed are the answered row, the placed rows and separator rows;
  - the answered row's ID cell is the request's stamp (or the placed stamp).

B. Backend tests (node, v40_ids_backend_*)
- append:
  - stamps the rows; a separator clears a stale stamp; a read-back mismatch throws;
  - again after an insert or delete above, after hand edits, after the cache expires (skew 7 h), and from a re-linked device;
  - gone when the stamped row was deleted, or emptied without fresh;
  - fresh clears the old stamp and appends a new row;
  - a v10-era cache entry with an exact fp gives again and stamps the row; an inexact one gives gone;
  - elsewhere across tabs, only on retry;
  - twoRows after copyRow.
- photosId:
  - follows the row after an insert or delete above, moveRow, cutRow and a date change;
  - NO_ROW, CLEARED, OTHER_TAB;
  - strong: CHECK when the tracking is edited, a pass when weight or customer is edited;
  - weak: CHECK when weight is edited;
  - a retry with the same photoIds gives no new files and no duplicate links;
  - keep (a file from another folder is listed as missing); drop; typed values kept; linkIds answered;
  - MOVED through the beforeWrite hook, with a ROWLOG entry.
- updateId: success, CHANGED, CHECK, a repeated tracking refused, MOVED, NO_ROW.
- claim:
  - attach: exact, NOT_EXACT, TWINS (also when one twin is stamped), TAKEN, again;
  - MARC separator days;
  - byTracking: strong, weak gives NOT_STRONG, TWINS, inexact;
  - keep; release.
- locate: deleted, emptied, a moved day, two rows, the 20-stamp cap.
- dayRows: bid, ids and v.
- dupes: info has cells and bid.
- v39 shapes:
  - today's answers on rows it stamped itself and on unstamped rows;
  - a refusal and no write on another device's stamped row;
  - main-access-code phones share one device tag.
- ID_READY unset: the new ops answer NO_IDS, and the g6_backend_*, v40_backend_* and v40_rows_backend_* suites pass both with ID_READY unset and set.
- The 258f790 source answers "Unknown request." to the 4 new ops and the sheet is unchanged.
- setup(): a filled BK cell leaves ID_READY unset; a narrow tab gets its columns added.

C. App tests: one per repro (v40_ids_*). Each runs on v11 with codes, and "+v10" means it also runs on 258f790 in WAIT mode. "No write" means no request names that row or stamp, and that row's A-G and AV-BJ are unchanged.
- recheck-4 #0a, weak edit plus insert (+v10): ZED HAND inserted above a, a's weight 30->32.
  - a is bound to row 101 by its stamp and goes to CHECK (weak gate);
  - after [Still this box], its photos and Update land on 101;
  - ZED (row 100) gets no write and becomes a typed card;
  - b follows to 102 and c to 103.
- #0b, numbered (z deleted, weights of a and b edited): a goes to row 100 and b to 101, both take the new weights, and the saves land on their own rows.
- #0 first box of the day, an earlier-day row inserted above: no "never went into the sheet", no second card.
- #0 numbered insert variant (TBA999... inserted at 102, c's weight 5->7): c follows to 103 and saves there.
- #1: a strong box with a hand weight edit, a 'Changed' card and a past-day box all save with no refusal.
- #2: weak customer and tracking typed over: CHECK, no second card; Still saves there; Not this box releases the stamp, the box goes GONE and the row becomes a typed card.
- #3 and recheck-5 #4: after Send as a new row, the new row gets every photo (uploads plus keep); a purge before that answer deletes nothing.
- #9: a v11->v10 swap during the session gives WAIT; v40 never sends photos or update; the other phone's links stay.
- #11 and recheck-5 #3 (+v10): no save at all, and the neighbour's AV-BJ is unchanged.
- #13: marking as sent onto another phone's linked row binds to its stamp, and links are only added.
- #18 (+v10): no box is ever gone on v10.
- #19: after setTab, OTHER LOG and no write in either tab; a retry gives elsewhere and no row in MARC.
- #20: a lost answer on a small tab after MAIN LOG gives again.
- #23: a past day's save lands by stamp with no sheet check of that day.
- #25: putBox fails after the append, then a reload and a retry give again and one row.
- #32: a lost answer gives again and exactly one label.
- #38: a v39 try that reached v11 gives again; a v10 try within 6 h gives again plus a stamp; after that, a vendor name is held for the operator and no second row is written.
- #40: goneBids works; goneRows numbers are kept, and v39 on the same storage still hides those cards.
- Lows 3 and 30, recheck-6 low 1, recheck-7 low 0: a lost answer plus rows deleted above or at the bottom gives again, one row, no duplicate card, and mark as sent is not blocked.
- Lows 27, 35 and 40: a box that is not 'ok' sends no photosId from camLinks, the online handler, the boot ping or the bar, and the bar shows "need checking".
- Low 58: a failed boot ping keeps WAIT mode and the drop lists.
- recheck-5:
  - #0: a's row deleted and phone 2 appends a similar row: a goes GONE; phone 2's row is imported with its stamp; no write; phone 2's link stays (+v10);
  - #1: a stale dayRows after a send binds nothing wrongly and marks nothing gone;
  - #2: a row deleted above between the check and the tap: a stamped hit binds by stamp; an unstamped hit gets NOT_EXACT on BETA's row and nothing is marked;
  - low 0: a v39 lost send binds by stamp, or (unstamped) gets again plus a stamp, and the typed card is dropped;
  - low 1: a double tap does not bring the first repeat back;
  - low 2: a v39 whole-set save onto a v40-stamped row is refused.
- recheck-6:
  - #0: the stamp died with the row, so the box goes GONE and the new row at its number gets nothing;
  - #1: every exit works (Attach, Send as a new row, Still, Not, Keep, Delete);
  - #2: an unanswered own save retried gives the same files, no duplicate links, no second card;
  - low 0: no wrongRow;
  - low 2: BOL pallets on a first try: a shift gives NOT_EXACT, a stamped hit binds by stamp.
- recheck-7:
  - #0: a BOL pallet row deleted and TABLES typed at 100: GONE, TABLES is a typed card, no write;
  - #1 (+v10): a numbered box's row deleted and another phone appends at its number: GONE, that row is imported, its link stays;
  - #2 and #3 (+v10): offline, and a failed save: GONE and no write;
  - low 1: marking as sent onto box a's row is refused ("box #a's");
  - low 2: the bar has no loop;
  - low 3: the repeat bar does no extra read.
- Out of scope, not row identity (unchanged): recheck-5 #5 and #6, the read/UI/platform lows, and the content half of recheck-4 #14.

D. Version mixes
- A v39 phone and a v40 phone on one v11 sheet, followed by the v39 phone upgrading on its own storage: its boxes bind by stamp.
- Deployed without setup: WAIT; running setup switches to idMode without a reload.
- v11 -> v10 -> v11 with a hand-emptied last row: CHECK, no write.
- WAIT-period boxes: strong ones auto-claim; weak ones get one tap and then save.
- App rollback to v39.

E. Hand-edit matrix
- Box kinds: strong, weak vendor name, BOL twin pallets, imported, typed, legacy.
- Operations: insert above, delete above, delete its own row, clear A:G, edit C-G, edit A, edit B, moveRow, cutRow, cutCells A:G, copyRow, sortRange A:H, Undo of a delete.
- Each combination must reach its expected state with zero writes to any other row.

F. Existing tests
- Rewrite as stamp tests, keeping their scenarios:
  - v40_rows_*: weak_shift, edit_shift, fit_new_row, lost_own_number, lost_lows, own_links_lost_answer, v10_weak_photos, v10_pallets, adopt_shift, adopt_pallets, stale_dayrows, legacy_try, offline_send, placed_save, other_day, cross_tab, tabs, gone_rollback, changed_elsewhere, edit_retry, photo_cells_app, update_race, update_undo, lows, app;
  - g4_*: row_shift, vendor_lost, window_from, same_bol, stale_plan, adopt_edit, mark_earlier_day, update_blind, update_merge, sheet_fix_kept, placeholder;
  - g6_old_day;
  - r_R14_both_fixed, r_R1_rehome, r_R3_lost_edit, r_R10_merge, r_R15_nocheck;
  - v40_photos_resend_purge, v40_photos_resend_v11, v40_photos_adopt_links;
  - g2_purge, g2_upload_race.
- Delete the tests whose subject was a removed mechanism (linkTry, rowUnseen, nextRowSeen, wrongRow, the v10 pre-check). Their scenarios are kept in C.
- Then: a full run passes, t00_smoke passes, the parse check passes, and the harness invariant holds on every test.

G. Owner checks on a COPY of the sheet
- How BK behaves on insert, delete, drag, cut-and-paste of a whole row, copying a row, Undo, and while hidden.
- Speed:
  - readIds_ on the 9,000-row MAIN LOG: 0.4 s or less;
  - photosId lock hold: 0.5 s or less above today;
  - append: 0.4 s or less above today;
  - dayRows: 0.1 s or less above today.

7. RISKS THAT REMAIN
1. Inside one backend run there is a window of roughly 50-100 ms between reading the stamp and writing. A hand insert or delete above the row in that instant sends the write one row off. This is caught afterwards (MOVED) but not prevented. My estimate is under once a year at today's volume. The same window exists in every write by row number today (v10, v11, v39). Optional later step: Design 0's metadata data-filter write.
2. Identical twins (all of A-G equal) combined with a partial-range move: no one can tell them apart. A claim refuses when both rows exist.
3. Office copying whole rows gives DUP pauses, which are safe but cost a tap. An edited or overwritten BK cell gives GONE or a typed card, which is also safe.
4. The existing append race (nextFree_ reads, then writes) is unchanged. The difference is that a row it overwrites now loses its stamp, so that box shows GONE instead of silently ending up on the wrong row.
5. On rows with no stamp, v39 phones still write by row number until they update.

Size: backend about +180 lines. App: about 350 lines removed and about 300 added. About 45 tests rewritten and about 35 new ones.

## Owner questions

1. Is column BK (column 63, right after the photo links) empty on MAIN LOG (MBS) and on MARC's LOG? Is it OK to add a hidden "APP BOX ID - do not edit" column there with warning-only protection?
   Default: setup() checks that BK is empty and refuses to turn box codes on otherwise. It hides the column and adds the warning-only protection.

2. While the backend is below "v11 with box codes" (after a rollback, or if the app ships before the backend), may v40 save photos and Updates?
   Default: no. Only Send works; photos and Updates wait on the phone.
   Alternative: allow saves for boxes this phone sent that have a unique real tracking number. v10's own risk during the upload then comes back.

3. Rows typed by hand (no box code): may + Camera or Update on such a card attach it automatically?
   Default: yes, but only when the row still holds exactly the cells the card shows and no other row of that day does.
   Alternative: Print label only, plus an explicit "Attach" tap.

4. Old phones still on v39, once backend v11 is live: should their photo saves be refused on a row another phone's box owns?
   Default: refuse photo saves, because v39 replaces every photo link in that row. Leave Update unchanged.
   Stricter option: refuse Updates too. Looser option: refuse nothing.

5. Boxes whose tracking is a vendor name or a freight BOL: should waiting photos and Updates pause for one "Still this box" tap whenever any of A-G was changed in the sheet?
   Default: yes.
   Looser option: pause only when the customer or tracking changed. This misses a row that was cleared and retyped as another delivery for the same customer and vendor.

6. Does the office ever sort the log tabs, cut and paste only part of a row, or copy whole rows as templates?
   Default assumption: no. Tell the office to insert, delete and move only whole rows, and not to sort. A copied row is safe: the app asks which row to keep.

7. Boxes this phone sent while the backend was below "v11 with box codes": should those with a real tracking number re-attach automatically (exact cells, number unique in the tab)?
   Default: yes. Vendor-name and BOL boxes need one tap.

8. Optional later hardening: close the remaining ~50-100 ms window inside the backend between finding the row and writing. That would use a temporary hidden row marker plus a Sheets data-filter write, and needs the Sheets advanced service enabled.
   Default: not now. A row that moves at that instant is detected and reported (MOVED).

9. Deploy order must be: backend v11, then setup(), then check that "ids":1 shows on all three addresses, and only then the v40 app.
   Default: written into DEPLOY.md as required steps.
