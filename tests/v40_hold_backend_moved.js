// SPEC-HOLD 7.2 B6: a hold whose write was cut off is finished by its retry with the same key — never answered
// "released", never writing its HELD block twice, and never saving its own red as the row's "original" colors.
// A row inserted by hand at the instant of the paint: MOVED (said in ROWLOG), the record not painted yet; the retry paints
// the real row. A row inserted right after the paint and the note reached the real row (at the flush, before the code
// check): MOVED; the retry writes no second block and the release leaves no red anywhere. A transient Sheets error after
// the paint: the row is red, every phone sees the hold "not red yet", and the retry finishes it. A row inserted at the
// release's first color write: MOVED, the record stays, the retry restores the real row.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_moved'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const heldBlocks = n => (n.match(/(^|\n)HELD /g) || []).length;
try {
  // 1. a row inserted at the paint
  {
    const x = H.setup(), { be, sh } = x, s = x.b.stamp, k = H.key();
    be.ss.beforeWrite = () => sh.insertRowsBefore(101, 1);
    const r = H.holdCall(be, s, { key: k, expect: x.b.exp });
    if (r.code !== 'MOVED' || r.row !== 101) fail('insert at the paint: ' + JSON.stringify(r).slice(0, 160));
    if (!new RegExp(`MOVED ${s.replace('.', '\\.')} 101 .*\\(hold\\)`).test(be.props.get('ROWLOG') || '')) fail('ROWLOG: ' + be.props.get('ROWLOG'));
    if ((H.holdRec(be, s) || {}).painted !== 0) fail('record after MOVED: ' + JSON.stringify(H.holdRec(be, s)));
    const r2 = H.holdCall(be, s, { key: k, expect: x.b.exp });
    if (!r2.ok || r2.released || r2.row !== 102 || !H.allRed(sh, 102)) fail('retry after MOVED: ' + JSON.stringify(r2).slice(0, 160));
    eq(heldBlocks(H.noteAt(sh, 102)), 1, 'HELD blocks on 102');
    const q = H.relCall(be, s, { key: k, expect: x.b.exp });
    if (!q.ok || q.row !== 102) fail('release: ' + JSON.stringify(q));
    eq(H.bgs(sh, 102), H.officeBgs(), 'row 102 after release');
  }
  // 2. a row inserted after the paint and the note (at the flush, before the check)
  {
    const x = H.setup(), { be, sh } = x, s = x.b.stamp, k = H.key();
    be.ss.afterFlush = () => sh.insertRowsBefore(101, 1);
    const r = H.holdCall(be, s, { key: k, expect: x.b.exp });
    if (r.code !== 'MOVED') fail('insert after the note: ' + JSON.stringify(r).slice(0, 160));
    if (!H.allRed(sh, 102) || heldBlocks(H.noteAt(sh, 102)) !== 1) fail('the write reached the real row 102');
    const r2 = H.holdCall(be, s, { key: k, expect: x.b.exp });
    if (!r2.ok || r2.released || r2.row !== 102) fail('retry: ' + JSON.stringify(r2).slice(0, 160));
    eq(heldBlocks(H.noteAt(sh, 102)), 1, 'HELD blocks after the retry');
    eq((H.holdRec(be, s) || {}).bg, [['#ffffff', 2], ['#fff2cc', 1], ['#ffffff', 44], ['#d9ead3', 1], ['#ffffff', 14]], 'saved originals after the retry');
    H.relCall(be, s, { key: k, expect: x.b.exp });
    eq(H.bgs(sh, 102), H.officeBgs(), 'row 102 after release');
    for (let r3 = 99; r3 <= 110; r3++) if (H.anyRed(sh, r3)) fail(`row ${r3} still red`);
  }
  // 3. a transient Sheets error after the paint
  {
    const x = H.setup(), { be, sh } = x, s = x.b.stamp, k = H.key();
    be.ss.failOnce = 'note';
    const r = H.holdCall(be, s, { key: k, expect: x.b.exp });
    if (!r.error || r.ok) fail('transient error: ' + JSON.stringify(r).slice(0, 160));
    if (!H.allRed(sh, 101) || (H.holdRec(be, s) || {}).painted !== 0) fail('after the error: red ' + H.allRed(sh, 101) + ' record ' + JSON.stringify(H.holdRec(be, s)).slice(0, 80));
    const dr = (be.call({ op: 'dayRows', day: x.day }).rows || []).find(q => q.row === 101);
    if (!dr || !dr.hold || dr.hold.painted !== 0 || dr.hold.k !== k) fail('dayRows after the error: ' + JSON.stringify(dr && dr.hold));
    const r2 = H.holdCall(be, s, { key: k, expect: x.b.exp });
    if (!r2.ok || r2.released || (r2.hold || {}).painted !== 1) fail('retry after the error: ' + JSON.stringify(r2).slice(0, 160));
    eq(heldBlocks(H.noteAt(sh, 101)), 1, 'HELD blocks after the retry');
    H.relCall(be, s, { key: k, expect: x.b.exp });
    eq(H.bgs(sh, 101), H.officeBgs(), 'row 101 after release');
  }
  // 4. a row inserted at the release's first color write
  {
    const x = H.setup(), { be, sh } = x, s = x.b.stamp, k = H.key();
    if (!H.holdCall(be, s, { key: k, expect: x.b.exp }).ok) throw new Error('setup: hold');
    be.ss.beforeWrite = () => sh.insertRowsBefore(101, 1);
    const q = H.relCall(be, s, { key: k, expect: x.b.exp });
    if (q.code !== 'MOVED' || !H.holdRec(be, s)) fail('insert at the restore: ' + JSON.stringify(q).slice(0, 160));
    const q2 = H.relCall(be, s, { key: k, expect: x.b.exp });
    if (!q2.ok || q2.row !== 102 || H.holdRec(be, s)) fail('release retry: ' + JSON.stringify(q2));
    eq(H.bgs(sh, 102), H.officeBgs(), 'row 102 after the release retry');
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
