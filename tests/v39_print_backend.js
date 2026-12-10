// Fast labels (owner, 9 DEC 2026: "I NEED THE PRINTER TO PRINT FASTER ... IT NEEDS TO BE ALMOST INSTANT AFTER BEING SENT";
// "a repeat box may still get a label ... THIS NEEDS TO NOT HAPPEN. IT WASTES LABELS"): backend-v39/Code.gs, the live v10
// (git 258f790's Code.gs) with fast labels, on the lib_g6 fakes, LockService with real holders (a lock one request holds
// is refused to another: tryLock false, waitLock throws).
//  1) A Send's labels (each row's print) are queued after its repeat check found nothing and before its row is written,
//     then the box is marked (lbl:); the answer says labeled. A row without print in the same Send gets none.
//  2) A repeat never gets a label: a repeat answer (checkDupes), the error of a Send without checkDupes, a repeat in
//     another person's log, a Send whose repeat check failed (Google busy); a fine box in the same Send waits too.
//  3) A box sent again (same id) never gets a second set: its answer lost (the again path: labeled), a write that failed
//     after its labels were queued (labeled, none queued), a row written whose answer failed (a repeat answer, none), and
//     after its labels were printed and left the queue. A box first sent without labels (printing off), its answer lost,
//     then sent with them: neither labeled nor full (the app prints it the old way, once).
//  4) The print helper never waits for the script lock: printWait hands out a Send's label DURING that Send's own row
//     write (the lock held), printPeek / printTake / printWait / printDone answer while a send holds it (258f790's
//     printTake is refused then), and printWait looks every 0.25 s.
//  5) Printed jobs are never handed out again while the lock is busy (not pruned yet), not even after 2 minutes; once
//     the lock is free they leave the queue.
//  6) printAdd / printPeek / printTake / printWait / printDone answer in 258f790's shapes and values (but the id and time).
//  7) Two print requests at the same moment never both get a job: their cache steps interleaved (both look, both mark,
//     in either order, then both read back; one starting after the other marked; one before the other; printWait with
//     printTake). Not tested: one whose look, mark and read back all fall inside the other's single gap between its look
//     and its mark (Code.gs's comment: no lock, no atomic put-if-absent).
//  8) Up to 400 labels wait: four boxes of 99 + a box of 3 + one printAdd all stay (258f790 kept 100); a box that doesn't
//     fit is not labeled but answered full (none of its set queued: the app says so, never sends part of it label by
//     label) and printAdd says so; a waiting job is never dropped, the oldest handed-out jobs go first; at most 99 labels
//     a box; malformed print entries are ignored.
//  9) Rows without print: the same answers and the same cells as 258f790's backend for the same requests, nothing
//     queued, no lbl: mark. doGet says labels: 1, v 10.
// 10) The marks don't fill the cache (Apps Script keeps 1000 items, then drops those nearest their end: link numbers):
//     a pt mark lives 10 minutes; a printed job's pt / pd stay while it is in printQ and for a minute after it left, at
//     the rewrite that took it out and the next ones (a take that read printQ before the prune and its marks after it
//     never gets the printed job), then a later rewrite removes them; a busy morning (150 boxes, 3 labels each, sent,
//     printed and confirmed) leaves no more than the last round's marks.
'use strict';
const G = require('./lib_g6.js'), path = require('path'), fs = require('fs');
const NAME = 'v39_print_backend';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const NEW = fs.readFileSync(path.join(REPO, 'backend-v39', 'Code.gs'), 'utf8'), OLD = G.v10src();
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const day = G.today();
// A backend on its own sheet (the day's separator on row 99), its script lock with a real holder (be.L.held).
function mk(src, props = {}) {
  const be = G.loadBackend({ src, props: Object.assign({ NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) }, src === NEW && process.env.SHEET_FIND ? { SHEET_FIND: process.env.SHEET_FIND } : {}, props) });   // (SHEET_FIND=on: the new backend with the search on)
  G.sepRow(be.sh, 99, day);
  const L = { held: false };
  be.ctx.LockService = { getScriptLock: () => ({
    tryLock() { if (L.held) return false; L.held = true; return true; },
    waitLock() { if (L.held) throw new Error('Lock timeout: another process was holding the lock for too long.'); L.held = true; },
    releaseLock() { L.held = false; }, hasLock() { return L.held; } }), getDocumentLock: () => null };
  be.L = L; be.sleeps = [];
  be.ctx.Utilities.sleep = ms => { be.sleeps.push(ms); const t = Date.now() + 5; while (Date.now() < t); };   // (a short real pause: printWait's 1 s runs ~200 looks)
  return be;
}
const cellsOf = (name, trk, pcs = '1') => [name, trk, pcs, '2', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)'];
const row = (id, name, trk, print, pcs, d = day) => Object.assign({ id, day: d, cells: cellsOf(name, trk, pcs) }, print ? { print } : {});
const numbered = (n, each = 1) => Array.from({ length: n }, (_, i) => ({ piece: `${i + 1} / ${n}`, copies: each }));
const queue = be => JSON.parse(be.cache.get('printQ') || '[]');
const jobsOf = (be, name) => queue(be).filter(j => j.name === name).map(j => `${j.piece} x${j.copies}`);
const send = (be, rows, o = {}) => be.call(Object.assign({ op: 'append', checkDupes: true, rows }, o));   // (as app v39 sends it: no cv)
const rowsNamed = (be, name) => be.sh.findRows(r => r[0] === name);
const lbl = (be, id) => !!be.cache.get('lbl:' + id);
const J = x => JSON.stringify(x);
try {
  // 1) queued after a clean repeat check, before the write; then the mark
  {
    const be = mk(NEW), ev = [];
    const check0 = be.ctx.dupesAll_;
    be.ctx.dupesAll_ = (...a) => { const r = check0(...a); ev.push('check:' + Object.keys(r.hits).length); return r; };
    const put0 = be.cache.put;
    be.cache.put = (k, v, t) => { if (k === 'printQ') ev.push('queue@' + be.sh.writes.length); if (/^lbl:/.test(k)) ev.push('mark:' + k.slice(4)); return put0(k, v, t); };
    const w0 = be.sh.writes.length;
    const r = send(be, [row('one3', 'ann lee', '1Z0000000000000A03', numbered(3, 2), '3'), row('noprint', 'no print', '1Z0000000000000A04')]);
    if (r.error || J(r.placed.map(p => p.id)) !== J(['one3', 'noprint'])) fail('1) the Send: ' + J(r));
    if (J(ev) !== J(['check:0', 'queue@' + w0, 'mark:one3'])) fail('1) order (repeat check, queue before any sheet write, then the mark): ' + J(ev));
    if (be.sh.writes.length <= w0) fail('1) no row written');
    if (J(r.labeled) !== J(['one3']) || r.printerOnline !== false) fail('1) labeled / printerOnline: ' + J([r.labeled, r.printerOnline]));
    if (J(queue(be).map(j => [j.name, j.piece, j.copies, j.tag])) !== J([['ANN LEE', '1 / 3', 2, 'MBS'], ['ANN LEE', '2 / 3', 2, 'MBS'], ['ANN LEE', '3 / 3', 2, 'MBS']]))
      fail('1) the queue: ' + J(queue(be)));
    if (lbl(be, 'noprint')) fail('1) a row without print was marked');
  }
  // 2) a repeat never gets a label
  {
    const be = mk(NEW);
    send(be, [row('first', 'first box', '1Z0000000000000R01')]);
    const r1 = send(be, [row('rep1', 'repeat one', '1Z0000000000000R01', [{ piece: '1 / 1', copies: 2 }]), row('fine2', 'fine two', '1Z0000000000000R02', [{ piece: '1 / 1', copies: 1 }])]);
    if (!r1.dupes || r1.labeled || r1.placed.length || queue(be).length || lbl(be, 'rep1') || lbl(be, 'fine2')) fail('2) a repeat answer queued something: ' + J([r1, queue(be)]));
    const r2 = send(be, [row('rep1', 'repeat one', '1Z0000000000000R01', [{ piece: '1 / 1', copies: 2 }])], { checkDupes: false });   // "Send all anyway"
    if (!r2.error || r2.labeled || queue(be).length || lbl(be, 'rep1') || rowsNamed(be, 'REPEAT ONE').length) fail('2) a repeat without checkDupes: ' + J([r2, queue(be)]));
    const marc = be.ss.getSheetByName('MARC');
    G.sepRow(marc, 49, day); G.boxRow(marc, 50, day, ['MARC BOX', '1Z0000000000000M01', '1', '1', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], []);
    const r3 = send(be, [row('rep3', 'marc repeat', '1Z0000000000000M01', [{ piece: '1 / 1', copies: 1 }])]);
    if ((!r3.error && !r3.dupes) || r3.labeled || queue(be).length || lbl(be, 'rep3')) fail('2) a repeat in MARC\'s log: ' + J([r3, queue(be)]));
    const get0 = be.ss.getSheetByName.bind(be.ss);
    be.ss.getSheetByName = n => { if (n === 'MARC') throw new Error('Service Spreadsheets timed out while accessing document (test).'); return get0(n); };
    const r4 = send(be, [row('busy4', 'check failed', '1Z0000000000000R04', [{ piece: '1 / 1', copies: 1 }])]);
    be.ss.getSheetByName = get0;
    if (!r4.error || queue(be).length || lbl(be, 'busy4') || rowsNamed(be, 'CHECK FAILED').length) fail('2) a Send whose repeat check failed: ' + J([r4, queue(be)]));
    const r5 = send(be, [row('fine2', 'fine two', '1Z0000000000000R02', [{ piece: '1 / 1', copies: 1 }])]);   // the fine box on its own (the app's Skip it)
    if (J(r5.labeled) !== J(['fine2']) || J(jobsOf(be, 'FINE TWO')) !== J(['1 / 1 x1'])) fail('2) the fine box sent on its own: ' + J([r5, queue(be)]));
  }
  // 3) a box sent again never gets a second set
  {
    const be = mk(NEW);
    const b = row('twice', 'sent twice', '1Z0000000000000S01', numbered(2), '2');
    const r1 = send(be, [b]), r2 = send(be, [b]);                                    // r1's answer lost: the same box again
    if (r2.error || J(r2.placed) !== J(r1.placed) || J(r2.labeled) !== J(['twice']) || J(jobsOf(be, 'SENT TWICE')) !== J(['1 / 2 x1', '2 / 2 x1']) || rowsNamed(be, 'SENT TWICE').length !== 1)
      fail('3) lost answer: ' + J([r1, r2, jobsOf(be, 'SENT TWICE')]));
    be.ss.beforeWrite = () => { throw new Error('Service Spreadsheets failed while accessing document with id fake (test).'); };
    const w = row('wfail', 'write fails', '1Z0000000000000S02', numbered(3), '3');
    const e1 = send(be, [w]);
    be.ss.beforeWrite = null;
    if (!e1.error || J(jobsOf(be, 'WRITE FAILS')) !== J(['1 / 3 x1', '2 / 3 x1', '3 / 3 x1']) || !lbl(be, 'wfail') || rowsNamed(be, 'WRITE FAILS').length) fail('3) a write that failed after its labels: ' + J([e1, jobsOf(be, 'WRITE FAILS')]));
    const e2 = send(be, [w]);
    if (e2.error || J(e2.labeled) !== J(['wfail']) || jobsOf(be, 'WRITE FAILS').length !== 3 || rowsNamed(be, 'WRITE FAILS').length !== 1) fail('3) sent again after the failed write: ' + J([e2, jobsOf(be, 'WRITE FAILS')]));
    be.ss.afterFlush = () => { throw new Error('Service Spreadsheets failed after the write (test).'); };
    const f = row('ffail', 'flush fails', '1Z0000000000000S03', numbered(1));
    const f1 = send(be, [f]);
    be.ss.afterFlush = null;
    const f2 = send(be, [f]);
    if (!f1.error || !f2.dupes || f2.labeled || jobsOf(be, 'FLUSH FAILS').length !== 1 || rowsNamed(be, 'FLUSH FAILS').length !== 1) fail('3) a row written, its answer failed: ' + J([f1, f2, jobsOf(be, 'FLUSH FAILS')]));
    const t = be.call({ op: 'printWait', wait: 2 });                                 // all printed and confirmed: the queue empties
    be.call({ op: 'printDone', ids: t.jobs.map(j => j.id) });
    const r3 = send(be, [b]), r4 = send(be, [w]);
    if (queue(be).length || J(r3.labeled) !== J(['twice']) || J(r4.labeled) !== J(['wfail'])) fail('3) sent again after printing: ' + J([r3, r4, queue(be)]));
    const o = row('offfirst', 'off first', '1Z0000000000000S04', numbered(2), '2'), o1 = send(be, [Object.assign({}, o, { print: undefined })]), o2 = send(be, [o]);
    if (o1.error || o1.labeled || o2.error || J(o2.placed) !== J(o1.placed) || J(o2.labeled) !== J([]) || J(o2.full) !== J([]) || jobsOf(be, 'OFF FIRST').length || lbl(be, 'offfirst'))
      fail('3) first sent without labels, then with them: ' + J([o1, o2, jobsOf(be, 'OFF FIRST')]));
  }
  // 4) the print helper never waits for the script lock
  {
    const old = mk(OLD);
    old.call({ op: 'printAdd', name: 'OLD', piece: '1 / 1', copies: 1 }); old.L.held = true;
    if (!/busy/i.test(old.call({ op: 'printTake' }).error || '')) fail('setup: 258f790\'s printTake is not refused while a send holds the lock');
    const be = mk(NEW);
    let during = null, held = null, written = null;
    be.ss.beforeWrite = () => { held = be.L.held; written = rowsNamed(be, 'WHILE WRITING').length; during = be.call({ op: 'printWait', wait: 2 }); };
    const r = send(be, [row('wr', 'while writing', '1Z0000000000000W01', numbered(2), '2')]);
    if (r.error || held !== true || written !== 0 || !during || J((during.jobs || []).map(j => j.name + ' ' + j.piece)) !== J(['WHILE WRITING 1 / 2', 'WHILE WRITING 2 / 2']))
      fail('4) printWait during the Send\'s own write: ' + J({ held, written, during, r }));
    be.call({ op: 'printDone', ids: during.jobs.map(j => j.id) });
    be.call({ op: 'printAdd', name: 'TAKE ME', piece: '1 / 1', copies: 1 });
    be.L.held = true;                                                                  // a send is writing
    const pk = be.call({ op: 'printPeek', token: undefined }), tk = be.call({ op: 'printTake' });
    if (pk.error || pk.n !== 1 || tk.error || J(tk.jobs.map(j => j.name)) !== J(['TAKE ME'])) fail('4) printPeek / printTake with the lock held: ' + J([pk, tk]));
    be.call({ op: 'printAdd', name: 'x' });                                            // (refused: printAdd keeps the lock)
    be.L.held = false; be.call({ op: 'printAdd', name: 'WAIT ME', piece: '1 / 1', copies: 1 }); be.L.held = true;
    be.sleeps.length = 0;
    const wt = be.call({ op: 'printWait', wait: 2 }), dn = be.call({ op: 'printDone', ids: tk.jobs.concat(wt.jobs || []).map(j => j.id) });
    if (wt.error || J(wt.jobs.map(j => j.name)) !== J(['WAIT ME']) || J(dn) !== J({ ok: true })) fail('4) printWait / printDone with the lock held: ' + J([wt, dn]));
    const idle = be.call({ op: 'printWait', wait: 1 });
    if (J(idle) !== J({ jobs: [] }) || !be.sleeps.length || be.sleeps.some(ms => ms !== 250)) fail('4) printWait\'s looks: ' + J([idle, be.sleeps.slice(0, 3)]));
    be.L.held = false;
  }
  // 5) printed jobs never again, even while the lock is busy and after 2 minutes; out of the queue once it is free
  {
    const be = mk(NEW);
    send(be, [row('d1', 'done one', '1Z0000000000000D01', numbered(2), '2')]);
    const t1 = be.call({ op: 'printTake' });
    be.L.held = true;
    be.call({ op: 'printDone', ids: [t1.jobs[0].id] });                                // 1 / 2 printed; 2 / 2 taken, never confirmed
    if (queue(be).length !== 2) fail('5) setup: the busy lock should keep the printed job in the queue: ' + queue(be).length);
    for (const j of queue(be)) be.cache.put('pt:' + j.id, J({ t: Date.now() - 130000, k: 'old' }), 21600);   // taken 2 min 10 s ago
    const pk = be.call({ op: 'printPeek' }), tk = be.call({ op: 'printTake' });
    if (pk.n !== 1 || J(tk.jobs.map(j => j.piece)) !== J(['2 / 2'])) fail('5) after 2 minutes, lock busy: ' + J([pk, tk]));
    be.call({ op: 'printDone', ids: tk.jobs.map(j => j.id) });
    const wt = be.call({ op: 'printWait', wait: 1 });
    if (wt.jobs.length || queue(be).length !== 2) fail('5) printed jobs handed out again, or pruned under a busy lock: ' + J([wt, queue(be).length]));
    be.L.held = false;
    const wt2 = be.call({ op: 'printWait', wait: 1 });                               // a look that finds the lock free tidies
    if (wt2.jobs.length || queue(be).length) fail('5) once the lock is free: ' + J([wt2, queue(be)]));
    send(be, [row('d2', 'done two', '1Z0000000000000D02', numbered(1))]);
    const tk2 = be.call({ op: 'printTake' });
    be.L.held = true; be.call({ op: 'printDone', ids: tk2.jobs.map(j => j.id) }); be.L.held = false;
    be.call({ op: 'printAdd', name: 'AFTER', piece: '1 / 1', copies: 1 });              // a rewrite drops the printed job too
    if (J(queue(be).map(j => j.name)) !== J(['AFTER'])) fail('5) printAdd\'s rewrite: ' + J(queue(be).map(j => j.name)));
  }
  // 6) the print helper's and the phones' print requests answer as 258f790's
  {
    const a = mk(OLD), b = mk(NEW), steps = [
      { op: 'printAdd', name: '  ann   lee ', piece: 'x1 / 2!', copies: 9 }, { op: 'printAdd', name: 'BOB', piece: '', copies: 0 }, { op: 'printAdd', name: '' },
      { op: 'printPeek' }, { op: 'printTake' }, { op: 'printPeek' }, { op: 'printAdd', name: 'CAT', piece: '2 / 2', copies: '3' }, { op: 'printWait', wait: 1 },
      { op: 'printDone', ids: 'all' }, { op: 'printTake' }, { op: 'printWait', wait: 1 }, { op: 'printDone', ids: [] }, { op: 'printDone' }];
    const norm = o => JSON.stringify(o, (k, v) => (k === 'id' && typeof v === 'string' && /^[0-9a-f]{16}$/.test(v) ? 'ID' : k === 'at' ? 'AT' : v));
    for (const s of steps) {
      const body = s.ids === 'all' ? Object.assign({}, s, { ids: queue(a).map(j => j.id) }) : s;
      const ra = a.call(body), rb = b.call(s.ids === 'all' ? Object.assign({}, s, { ids: queue(b).map(j => j.id) }) : s);
      if (norm(ra) !== norm(rb)) fail(`6) ${s.op} answers ${norm(rb)} (258f790: ${norm(ra)})`);
    }
  }
  // 7) two print requests at the same moment never both get a job
  for (const [order, aOp, bOp] of [['both look, A marks first', 'printTake', 'printTake'], ['both look, B marks first', 'printTake', 'printTake'],
    ['B after A marked', 'printTake', 'printTake'], ['B before A', 'printTake', 'printTake'], ['both look, A marks first', 'printWait', 'printTake'],
    ['both look, B marks first', 'printTake', 'printWait']]) {
    const be = mk(NEW), c = be.cache, putAll0 = c.putAll, getAll0 = c.getAll;
    for (const p of ['1 / 2', '2 / 2']) be.call({ op: 'printAdd', name: 'RACE', piece: p, copies: 1 });
    let who = 'A', aMarks = null, aIn = false, bGot = null;
    const runB = () => { who = 'B'; try { bGot = be.call({ op: bOp, wait: 1 }); } finally { who = 'A'; } };
    const marks = o => Object.keys(o).length > 0 && Object.keys(o).every(k => /^pt:/.test(k));
    const readBack = keys => keys.length > 0 && keys.every(k => /^pt:/.test(k));
    c.putAll = (o, ttl) => {
      if (marks(o) && who === 'A' && !bGot && /marks first/.test(order)) { aMarks = [o, ttl]; runB(); if (aIn) return; }   // B looks before A marks
      if (marks(o) && who === 'B' && order === 'both look, A marks first' && aMarks && !aIn) { aIn = true; putAll0.call(c, ...aMarks); }   // A's mark lands, then B's
      return putAll0.call(c, o, ttl);
    };
    c.getAll = keys => {
      if (readBack(keys) && who === 'B' && order === 'both look, B marks first' && aMarks && !aIn) { aIn = true; putAll0.call(c, ...aMarks); }   // B marked, A's mark lands, then B reads back
      if (readBack(keys) && who === 'A' && order === 'B after A marked' && !bGot) runB();
      return getAll0.call(c, keys);
    };
    if (order === 'B before A') runB();
    const aGot = be.call({ op: aOp, wait: 1 });
    c.putAll = putAll0; c.getAll = getAll0;
    const ga = (aGot.jobs || []).map(j => j.piece), gb = ((bGot || {}).jobs || []).map(j => j.piece);
    const both = ga.filter(p => gb.includes(p)), all = ga.concat(gb).sort();
    if (both.length || J(all) !== J(['1 / 2', '2 / 2']) || (/marks first/.test(order) && !aIn)) fail(`7) ${aOp} / ${bOp}, ${order}: A got ${J(ga)}, B got ${J(gb)}`);
  }
  // 8) up to 400 labels wait; a waiting job is never dropped
  {
    const old = mk(OLD);
    for (let i = 1; i <= 101; i++) old.call({ op: 'printAdd', name: 'OLD ' + i, piece: '1 / 1', copies: 1 });
    if (queue(old).length !== 100 || queue(old)[0].name !== 'OLD 2') fail('setup: 258f790 kept ' + queue(old).length);
    const be = mk(NEW);
    const r1 = send(be, [1, 2, 3, 4].map(i => row('cap' + i, 'cap box ' + i, '1Z00000000000CAP0' + i, numbered(99), '99')).concat([row('cap5', 'cap box 5', '1Z00000000000CAP05', numbered(3), '3')]));
    const a1 = be.call({ op: 'printAdd', name: 'ONE MORE', piece: '1 / 1', copies: 1 });
    const q = queue(be);
    if (J(r1.labeled) !== J(['cap1', 'cap2', 'cap3', 'cap4', 'cap5']) || J(r1.full) !== J([]) || !a1.ok || a1.waiting !== 400 || q.length !== 400) fail('8) 4 x 99 + 3 + 1: ' + J([r1.labeled, r1.full, a1, q.length]));
    if (J(q.slice(0, 2).map(j => j.name + ' ' + j.piece)) !== J(['CAP BOX 1 1 / 99', 'CAP BOX 1 2 / 99']) || q[98].piece !== '99 / 99' || q[99].name !== 'CAP BOX 2' || q[399].name !== 'ONE MORE')
      fail('8) the queue is not in box order');
    const r2 = send(be, [row('cap6', 'cap box 6', '1Z00000000000CAP06', numbered(1))]), a2 = be.call({ op: 'printAdd', name: 'too many', piece: '1 / 1', copies: 1 });
    if (r2.error || r2.placed.length !== 1 || J(r2.labeled) !== J([]) || J(r2.full) !== J(['cap6']) || lbl(be, 'cap6') || !/Too many labels are waiting/.test(a2.error || '') || queue(be).length !== 400 || queue(be)[0].name !== 'CAP BOX 1')
      fail('8) a full queue of waiting labels: ' + J([r2, a2, queue(be).length]));
    const tk = be.call({ op: 'printWait', wait: 1 });
    const r3 = send(be, [row('cap7', 'cap box 7', '1Z00000000000CAP07', numbered(2), '2')]);
    const q3 = queue(be), pk = be.call({ op: 'printPeek' });
    if (tk.jobs.length !== 400 || J(r3.labeled) !== J(['cap7']) || J(r3.full) !== J([]) || q3.length !== 400 || J(q3.slice(0, 2).map(j => j.piece)) !== J(['3 / 99', '4 / 99']) || pk.n !== 2)
      fail('8) handed out jobs make room, oldest first: ' + J([tk.jobs.length, r3.labeled, q3.length, q3.slice(0, 2).map(j => j.piece), pk]));
    be.call({ op: 'printDone', ids: tk.jobs.slice(0, 120).map(j => j.id) });
    if (queue(be).length !== 282) fail('8) printDone with the lock free: ' + queue(be).length);
    const r4 = send(be, [row('cap8', 'cap box 8', '1Z00000000000CAP08', numbered(120)), row('cap9', '   ', '1Z00000000000CAP09', numbered(1)),
      row('cap10', 'junk', '1Z0000000000CAP010', [null, 5, 'x', [1], { piece: 'No. 2 / 2x', copies: 9 }, { copies: -1 }])]);
    if (J(r4.labeled) !== J(['cap8', 'cap10']) || J(r4.full) !== J([]) || jobsOf(be, 'CAP BOX 8').length !== 99 || J(jobsOf(be, 'JUNK')) !== J(['2 / 2 x5', '1 / 1 x1'])) fail('8) at most 99 a box, no name, malformed: ' + J([r4.labeled, jobsOf(be, 'CAP BOX 8').length, jobsOf(be, 'JUNK')]));
  }
  // 9) rows without print: as 258f790's backend, request for request
  {
    const a = mk(OLD), b = mk(NEW), dev = G.device(a, 'MARC', 'Marc phone');
    for (const x of [a, b]) G.sepRow(x.ss.getSheetByName('MARC'), 49, day);
    b.props.set('DEV_' + dev.id, a.props.get('DEV_' + dev.id));
    const y = G.daysAgo(1), steps = [
      { op: 'append', checkDupes: true, rows: [row('n1', 'nina one', '1Z0000000000000N01', null, '2'), row('n2', 'nate two', 'TBA000000000N02')] },
      { op: 'append', checkDupes: true, rows: [row('n1', 'nina one', '1Z0000000000000N01', null, '2')] },
      { op: 'append', checkDupes: true, rows: [row('n3', 'nora repeat', '1Z0000000000000N01')] },
      { op: 'append', rows: [row('n3', 'nora repeat', '1Z0000000000000N01')] },
      { op: 'append', checkDupes: true, rows: [row('n4', 'old day', '1Z0000000000000N04', null, '1', y), row('n5', 'today', 'DELIVERED BY VENDOR')] },
      { op: 'append', checkDupes: true, token: dev.token, rows: [row('n6', 'marc box', '1Z0000000000000N06')] },
      { op: 'append', checkDupes: true, rows: [] }, { op: 'printPeek' }];
    const sheets = be => J([...be.ss.sheets.values()].map(sh => [sh.name, [...sh.rows.keys()].sort((p, q) => p - q).map(r => [r, [...sh.rows.get(r).entries()].sort((p, q) => p[0] - q[0])])]));
    for (const s of steps) {
      const ra = a.call(s), rb = b.call(s);
      if (J(ra) !== J(rb)) fail(`9) ${s.op} answers ${J(rb)} (258f790: ${J(ra)})`);
    }
    if (sheets(a) !== sheets(b)) fail('9) the cells written differ from 258f790\'s');
    if (b.cache.get('printQ') !== null || [...b.cache.store.keys()].some(k => /^(lbl|pt|pd):/.test(k))) fail('9) rows without print queued or marked something');
    const g = JSON.parse(b.ctx.__api.doGet().s);
    if (g.v !== 10 || g.labels !== 1 || !g.ok) fail('9) doGet: ' + J(g));
    const t = mk(NEW), d2 = G.device(t, 'MARC', 'Marc phone');
    G.sepRow(t.ss.getSheetByName('MARC'), 49, day);
    const rm = send(t, [row('m1', 'marc label', '1Z0000000000000N07', numbered(1))], { token: d2.token });
    if (J(rm.labeled) !== J(['m1']) || J(queue(t).map(j => j.tag)) !== J(['MRK'])) fail('9) MARC\'s label tag: ' + J([rm, queue(t)]));
    t.call({ op: 'printPeek' });
    if (send(t, [row('m2', 'online now', '1Z0000000000000N08', numbered(1))]).printerOnline !== true) fail('9) printerOnline after the printer looked');
  }
  // 10) the marks don't fill the cache
  {
    const be = mk(NEW), c = be.cache, marks = () => [...c.store.keys()].filter(k => /^(pt|pd):/.test(k) && c.get(k) !== null);
    const age = () => c.put('printGone', J(JSON.parse(c.get('printGone') || '[]').map(([id, t]) => [id, t - 61000])), 21600);   // a minute goes by
    send(be, [row('g1', 'gone one', '1Z0000000000000G01', numbered(1))]);
    const t1 = be.call({ op: 'printTake' }), x = (t1.jobs[0] || {}).id;
    const left = (c.store.get('pt:' + x) || {}).exp - Date.now();
    if (!x || !(left > 590000 && left <= 600000)) fail('10) a pt mark lives ' + left + ' ms (want 10 minutes)');
    be.L.held = true; be.call({ op: 'printDone', ids: [x] });                          // printed; a send holds the lock: still in printQ
    const get0 = c.get;
    let pruned = 0;
    c.get = k => {                                                                     // this take read printQ; the prune and another rewrite land before it reads the marks
      const v = get0.call(c, k);
      if (k === 'printQ' && !pruned) { pruned = 1; be.L.held = false; be.call({ op: 'printAdd', name: 'NEXT ONE', piece: '1 / 1', copies: 1 }); be.call({ op: 'printAdd', name: 'NEXT TWO', piece: '1 / 1', copies: 1 }); }
      return v;
    };
    const t2 = be.call({ op: 'printTake' });
    c.get = get0;
    if (!pruned || queue(be).some(j => j.id === x) || t2.jobs.some(j => j.id === x)) fail('10) a take that read printQ before the prune got the printed job: ' + J([pruned, t2]));
    if (!c.get('pd:' + x) || !c.get('pt:' + x)) fail('10) the marks went at the rewrite that took the job out, or the next one');
    const t3 = be.call({ op: 'printTake' });
    age(); be.call({ op: 'printDone', ids: t3.jobs.map(j => j.id) });                   // a minute later: this rewrite takes NEXT ONE / TWO out
    if (c.get('pd:' + x) || c.get('pt:' + x) || JSON.parse(c.get('printGone') || '[]').some(g => g[0] === x)) fail('10) a minute after, the marks are still there');
    if (marks().length !== 4 || t3.jobs.length !== 2 || queue(be).length) fail('10) marks left: ' + J([marks(), t3]));   // NEXT ONE / TWO's: out of printQ just now
    // a busy morning: 50 rounds of 3 boxes of 3 labels, each sent, printed and confirmed, a minute apart
    const be2 = mk(NEW), c2 = be2.cache, seen = new Set();
    let twice = 0;
    for (let i = 0; i < 50; i++) {
      const n = String(i).padStart(2, '0');
      const r = send(be2, [0, 1, 2].map(k => row(`m${n}${k}`, `morning ${n} ${k}`, `1Z00000000000M${n}${k}`, numbered(3), '3')));
      if (r.error || (r.labeled || []).length !== 3) { fail('10) round ' + i + ': ' + J(r)); break; }
      const t = be2.call({ op: 'printWait', wait: 1 });
      t.jobs.forEach(j => { if (seen.has(j.id)) twice++; seen.add(j.id); });
      be2.call({ op: 'printDone', ids: t.jobs.map(j => j.id) });
      c2.put('printGone', J(JSON.parse(c2.get('printGone') || '[]').map(([id, tt]) => [id, tt - 61000])), 21600);
    }
    const live = [...c2.store.keys()].filter(k => c2.get(k) !== null), pm = live.filter(k => /^(pt|pd):/.test(k));
    if (seen.size !== 450 || twice || queue(be2).length || pm.length > 18 || live.length > 330) fail('10) a busy morning: ' + J({ printed: seen.size, twice, queued: queue(be2).length, marks: pm.length, items: live.length }));
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' ')); }
G.report(NAME, ok, why);
