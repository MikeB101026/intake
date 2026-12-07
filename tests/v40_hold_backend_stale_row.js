// SPEC-HOLD 7.2 B3b (2.4 a, fix round 2): a held row the office MOVED (a row inserted or deleted above it, the row dragged)
// and then cleared as a whole (A..BK: its code goes, its red and HELD note stay). The hold's record still names the row
// number it was last written on, which now holds something else. Release, "Send as a new row" (the append's endNoRow_)
// and pruning (an old hold whose code is on no row) all find the cleared row by its own HELD block: it goes back to its
// colors with a RELEASED line, nothing else is touched (the row at the old number, a copy of the cells that still holds a
// delivery), and new rows never land on a red row left behind. Two cleared rows with the hold's block (the row and a
// copy of its cells, both emptied): nothing is written and the answer says one may still be red. A cleared row whose
// note was deleted too can't be told from others: nothing is written. After each: the harness invariant holds.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_stale_row'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const nb = (day, id, n) => ({ id, day, cells: ['NEW ' + n, '1Z00000000000009' + String(n).padStart(2, '0'), '1', '2', 'UPS', 'NO INVOICE', 'NEW THING (1 TOTAL)'] });
// boxes on 100, 101, 102 (no office colors); 101 held
function held(o = {}) {
  const x = H.setup(Object.assign({ office: false }, o)), b = o.last ? x.boxes.find(q => q.row === 102) : x.b, k = H.key();
  const r = H.holdCall(x.be, b.stamp, { key: k, expect: b.exp });
  if (!r.ok || !H.allRed(x.sh, b.row)) throw new Error('setup: hold ' + JSON.stringify(r));
  return Object.assign(x, { hb: b, k });
}
const redRows = x => [...new Set([...x.sh.fmt.keys()])].sort((a, b) => a - b).filter(r => H.anyRed(x.sh, r));
const released = (x, r) => /^HELD [^\n]+\nDamaged\nRELEASED [^\n]+ · [^\n]+$/.test(H.noteAt(x.sh, r));
const rowSnap = (sh, r) => JSON.stringify([[...sh.rowCopy(r)].map(([c, v]) => [c, v instanceof Date ? +v : v]), [...sh.fmtCopy(r)]]);
function clean(x, what) {
  if (x.be.violations.length) fail(`${what}: invariant ${x.be.violations.join(' | ')}`);
}
try {
  const day = G.today();
  // (a) a row inserted above (a late delivery typed by hand), then the held row (now 102) cleared as a whole: release
  {
    const x = held(); x.sh.insertRowsBefore(100, 1);
    ['LATE ONE', '1Z0000000000000777', '1', '3', 'UPS', 'NO INVOICE', 'LATE (1 TOTAL)'].forEach((v, i) => x.sh.set(100, i + 1, v));
    x.sh.clearCells(102, 1, 63);
    const s101 = rowSnap(x.sh, 101), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || r.cleaned !== 102 || 'redLeft' in r) fail('(a) insert above: release ' + JSON.stringify(r));
    if (H.anyRed(x.sh, 102) || !released(x, 102)) fail('(a) insert above: row 102 red ' + H.anyRed(x.sh, 102) + ' note ' + JSON.stringify(H.noteAt(x.sh, 102)));
    if (rowSnap(x.sh, 101) !== s101) fail('(a) insert above: row 101 (the hold\'s old row number, another box) was touched');
    if (H.holdRec(x.be, x.hb.stamp)) fail('(a) insert above: record left');
    eq(redRows(x), [], '(a) insert above: red rows');
    clean(x, '(a)');
  }
  // (b) a row deleted above (the held row is now 100), the row cleared as a whole, then "Send as a new row": the old row
  // goes back to its colors with a RELEASED line, and after the phone holds the new row there is one red row only
  {
    const x = held(); x.sh.deleteRows(100, 1); x.sh.clearCells(100, 1, 63);
    const ap = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: x.hb.id, day, fresh: true, retry: true, cells: x.hb.exp }] });
    const p = (ap.placed || [])[0];
    if (!p || p.row === 100) fail('(b) Send as a new row: ' + JSON.stringify(ap).slice(0, 160));
    if (H.anyRed(x.sh, 100) || !released(x, 100)) fail('(b) Send as a new row: old row 100 red ' + H.anyRed(x.sh, 100) + ' note ' + JSON.stringify(H.noteAt(x.sh, 100)));
    if (p) {
      const h2 = H.holdCall(x.be, p.stamp, { expect: x.sh.row(p.row).slice(0, 7) });
      if (!h2.ok) fail('(b) the hold on the new row: ' + JSON.stringify(h2));
      eq(redRows(x), [p.row], '(b) red rows after the new row is held');
    }
    clean(x, '(b)');
  }
  // (c) dragged down (to 108), then cleared there: release
  {
    const x = held(); x.sh.moveRow(101, 108); x.sh.clearCells(108, 1, 63);
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || r.cleaned !== 108) fail('(c) dragged: release ' + JSON.stringify(r));
    if (H.anyRed(x.sh, 108) || !released(x, 108)) fail('(c) dragged: row 108');
    eq(redRows(x), [], '(c) dragged: red rows');
    clean(x, '(c)');
  }
  // (d) a copy of the cells (A..BJ, a delivery on it: no code) on 120, and the held row moved and cleared: only the
  // cleared row is cleaned; the copy is never touched
  {
    const x = held(); x.sh.copyCells(101, 120, 1, 62); x.sh.insertRowsBefore(100, 2); x.sh.clearCells(103, 1, 63);
    const s122 = rowSnap(x.sh, 122), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || r.cleaned !== 103) fail('(d) a cell copy too: release ' + JSON.stringify(r));
    if (rowSnap(x.sh, 122) !== s122) fail('(d) the cell copy (now 122) was touched');
    if (H.anyRed(x.sh, 103)) fail('(d) row 103 still red');
    clean(x, '(d)');
  }
  // (e) the copy emptied too: two cleared rows with the hold's block, so neither can be shown to be the hold's own:
  // nothing is written, and the answer says one may still be red
  {
    const x = held(); x.sh.copyCells(101, 120, 1, 62); x.sh.clearCells(120, 1, 63); x.sh.insertRowsBefore(100, 1); x.sh.clearCells(102, 1, 63);
    const d0 = H.dump(x.be), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || 'cleaned' in r || r.redLeft !== 102) fail('(e) two cleared rows: ' + JSON.stringify(r));
    if (H.dump(x.be) !== d0) fail('(e) two cleared rows: release wrote something');
    clean(x, '(e)');
  }
  // (f) moved, cleared, and its note deleted by hand: nothing shows it is the hold's: nothing written, nothing said
  {
    const x = held(); x.sh.insertRowsBefore(100, 1); x.sh.clearCells(102, 1, 63); x.sh.handNote(102, 1, null);
    const d0 = H.dump(x.be), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || 'cleaned' in r || 'redLeft' in r || H.dump(x.be) !== d0) fail('(f) note deleted: ' + JSON.stringify(r));
    clean(x, '(f)');
  }
  // (g) the last row (102) held, a row inserted above, cleared as a whole on 103; then HOLD_COLOR is changed and two
  // boxes are sent: neither lands under the un-ended HELD note — the release cleaned it first
  {
    const x = held({ last: true }); x.sh.insertRowsBefore(100, 1); x.sh.clearCells(103, 1, 63);
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (r.cleaned !== 103 || H.anyRed(x.sh, 103) || !released(x, 103)) fail('(g) last row moved and cleared: ' + JSON.stringify(r));
    x.be.props.set('HOLD_COLOR', '#ff6666');
    x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [nb(day, 'newbox01', 1), nb(day, 'newbox02', 2)] });
    for (const n of x.sh.findRows((q, n) => n > 99 && /^NEW /.test(q[0]))) if (/^HELD /.test(H.noteAt(x.sh, n)) && !/\nRELEASED /.test(H.noteAt(x.sh, n))) fail(`(g) new box on row ${n} under an un-ended HELD note`);
    clean(x, '(g)');
  }
  // (h) pruning: an old hold (31 days) whose row was cleared as a whole (not moved), 20 other boxes on hold: any hold
  // request prunes it, and its row goes back to its colors with a RELEASED line (by "pruned"); new rows go on it no more
  // as a red row; the same after a row inserted above it first
  for (const moved of [false, true]) {
    const x = held({ last: true }), what = moved ? '(h) prune, moved' : '(h) prune';
    if (moved) x.sh.insertRowsBefore(100, 1);
    const at = moved ? 103 : 102;
    x.sh.clearCells(at, 1, 63);
    const rec = H.holdRec(x.be, x.hb.stamp); rec.at = Date.now() - 31 * 86400000; x.be.props.set(H.holdKey(x.hb.stamp), JSON.stringify(rec));
    const fresh = (kk, row) => JSON.stringify({ k: kk, at: Date.now(), tap: Date.now(), when: 'NOW', by: 'x', hdr: 'HELD NOW · x · y', why: ['Damaged'], txt: '', c: H.RED, bg: [['#ffffff', 62]], row, painted: 1, also: [] });
    for (let i = 0; i < 20; i++) x.be.props.set(H.holdKey(`other${String(i).padStart(4, '0')}.abcd`), fresh('otherkey' + String(i).padStart(4, '0'), 500 + i));
    const a = x.boxes.find(q => q.row === 101), arow = moved ? 102 : 101;
    const h = H.holdCall(x.be, a.stamp, { expect: x.sh.row(arow).slice(0, 7) });
    if (!h.ok) fail(`${what}: the hold that prunes ${JSON.stringify(h).slice(0, 160)}`);
    if (H.holdRec(x.be, x.hb.stamp)) fail(`${what}: not pruned`);
    if (H.anyRed(x.sh, at) || !/\nRELEASED [^\n]+ · pruned$/.test(H.noteAt(x.sh, at))) fail(`${what}: row ${at} red ${H.anyRed(x.sh, at)} note ${JSON.stringify(H.noteAt(x.sh, at))}`);
    if (!H.allRed(x.sh, arow)) fail(`${what}: the new hold's row ${arow} is not red`);
    eq(redRows(x), [arow], `${what}: red rows`);
    clean(x, what);
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
