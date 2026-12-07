// SPEC-HOLD 7.2 B3 (and section 5): what the office does by hand to a held row. Each case holds row 101 (or the log's
// last row, 102) on a fresh backend first. Whole rows moved (inserted above, dragged, sorted) carry the red and the note:
// release finds the row by its code and puts it back exactly. A cell the office recolored meanwhile stays. A deleted row
// ends the hold with nothing written, and never says the row that moved up "may still be red" when it is another box's
// held row or a delivery the office colored red; an emptied row (A:G cleared) is released and can't be held again; a row whose A:G
// were cut away is released only where it is still red, and a row now holding another delivery waits (CHECK). A held
// row cleared as a whole keeps its red: new rows and date separators never land on it, and release cleans it by its HELD
// line (or says it may still be red). Blank rows that took the red are skipped too. A MARC separator keeps its look. A
// copied row: Keep row 101 takes the red off the copy. A copy of the cells is never touched. Old records are pruned.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_office'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const box = (day, id, n) => ({ id, day, cells: [`NEW ${n}`, '1Z00000000000009' + String(n).padStart(2, '0'), '1', '2', 'UPS', 'NO INVOICE', 'NEW THING (1 TOTAL)'] });
function held(o = {}) {
  const x = H.setup(o), b = o.last ? x.boxes.find(q => q.row === 102) : x.b, k = H.key();
  const r = H.holdCall(x.be, b.stamp, { key: k, expect: b.exp });
  if (!r.ok) throw new Error('setup: hold ' + JSON.stringify(r));
  return Object.assign(x, { hb: b, k, R: b.row });
}
const rowSnap = (sh, r) => JSON.stringify([[...sh.rowCopy(r)].map(([c, v]) => [c, v instanceof Date ? +v : v]), [...sh.fmtCopy(r)]]);
try {
  const day = G.today();
  // whole-row moves
  for (const [what, edit, at] of [['insert 2 above', sh => sh.insertRowsBefore(100, 2), 103], ['drag to 108', sh => sh.moveRow(101, 108), 108],
    ['whole-row sort', sh => sh.sortRows(100, 102, r => r[0] === 'CUSTOMER 1' ? 'A' : 'Z'), 100]]) {
    const x = held(); edit(x.sh);
    if (!H.allRed(x.sh, at) || x.sh.id(at) !== x.hb.stamp) { fail(`${what}: the held row is not at ${at}`); continue; }
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || r.row !== at) fail(`${what}: release ${JSON.stringify(r)}`);
    eq(H.bgs(x.sh, at), H.officeBgs(), `${what}: colors at ${at}`);
    if (!/\nRELEASED /.test(H.noteAt(x.sh, at))) fail(`${what}: no RELEASED line`);
    for (let r2 = 99; r2 <= 110; r2++) if (r2 !== at && H.anyRed(x.sh, r2)) fail(`${what}: row ${r2} red`);
  }
  // the office recolors a cell while held
  {
    const x = held(); x.sh.paint(101, 4, 4, '#00ff00');
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    eq([r.restored, r.kept], [61, 1], 'office recolor: restored / kept');
    eq(H.bgs(x.sh, 101), H.officeBgs().map((c, i) => i === 3 ? '#00ff00' : c), 'office recolor kept');
  }
  // deleted
  {
    const x = held(); x.sh.deleteRows(101, 1);
    const d0 = H.dump(x.be), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || r.row !== 0 || 'cleaned' in r || 'redLeft' in r) fail('deleted row: ' + JSON.stringify(r));
    if (H.dump(x.be) !== d0) fail('deleted row: release wrote something');
    if (H.holdRec(x.be, x.hb.stamp)) fail('deleted row: record left');
  }
  // deleted, and the row that moves up is another box's held row (both held, neighbours): never "may still be red" about
  // it — recoloring it would take the red off that box's live hold
  {
    const x = H.setup({ office: false }), a = x.boxes.find(q => q.row === 101), b = x.boxes.find(q => q.row === 102), ka = H.key(), kb = H.key();
    if (!H.holdCall(x.be, a.stamp, { key: ka, expect: a.exp, why: ['Wrong count'] }).ok || !H.holdCall(x.be, b.stamp, { key: kb, expect: b.exp, why: ['Wrong count'] }).ok) throw new Error('setup: two holds');
    x.sh.deleteRows(101, 1);
    const d0 = H.dump(x.be), r = H.relCall(x.be, a.stamp, { key: ka, expect: a.exp });
    if (!r.ok || !r.noRow || r.row !== 0 || 'redLeft' in r || 'cleaned' in r) fail('deleted, a held box moved up: ' + JSON.stringify(r));
    if (H.dump(x.be) !== d0) fail('deleted, a held box moved up: release wrote something');
    if (x.sh.id(101) !== b.stamp || !H.allRed(x.sh, 101) || !H.holdRec(x.be, b.stamp)) fail('deleted, a held box moved up: the other box\'s hold changed');
  }
  // deleted, and the row that moves up is a delivery typed by hand (no code) the office colored solid red on purpose
  {
    const x = held({ last: true });
    ['TYPED RED', '1Z0000000000000T01', '1', '3', 'UPS', 'NO INVOICE', 'RUG (1 TOTAL)'].forEach((v, i) => x.sh.set(103, i + 1, v));
    x.sh.paint(103, 1, 62, H.RED);
    x.sh.deleteRows(102, 1);
    const d0 = H.dump(x.be), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || 'redLeft' in r || 'cleaned' in r) fail('deleted, an office-red delivery moved up: ' + JSON.stringify(r));
    if (H.dump(x.be) !== d0 || !H.allRed(x.sh, 102)) fail('deleted, an office-red delivery moved up: release wrote something');
  }
  // A:G cleared
  {
    const x = held(); x.sh.clearCells(101, 1, 7);
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || r.row !== 101 || H.anyRed(x.sh, 101) || !/\nRELEASED /.test(H.noteAt(x.sh, 101))) fail('emptied row release: ' + JSON.stringify(r));
    const h = H.holdCall(x.be, x.hb.stamp, { expect: x.hb.exp });
    if (h.code !== 'CLEARED') fail('hold on an emptied row: ' + JSON.stringify(h));
  }
  // A:G cut away (partial move)
  {
    const x = held(); x.sh.cutCells(101, 110);
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    eq([r.ok, r.row, r.restored, r.kept], [true, 101, 55, 7], 'partial move: release');
    eq(H.bgs(x.sh, 101).slice(7), H.officeBgs().slice(7), 'partial move: H..BJ of 101 back');
    if (H.noteAt(x.sh, 101)) fail('partial move: a note line on 101: ' + JSON.stringify(H.noteAt(x.sh, 101)));
    if (!H.bgs(x.sh, 110).slice(0, 7).every(c => c === H.RED) || /RELEASED/.test(H.noteAt(x.sh, 110))) fail('partial move: A:G at 110 should stay red with its note as it was');
  }
  {
    const x = held(); x.sh.cutCells(101, 110);
    ['OTHER DELIVERY', '1Z0000000000000X01', '1', '8', 'FEDEX', 'NO INVOICE', 'BOOKS (1 TOTAL)'].forEach((v, i) => x.sh.set(101, i + 1, v));
    x.sh.handNote(101, 1, 'fragile');
    const d0 = H.dump(x.be), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (r.code !== 'CHECK' || H.dump(x.be) !== d0) fail('another delivery pasted: ' + JSON.stringify(r).slice(0, 160));
    eq(H.noteAt(x.sh, 101), 'fragile', 'the other delivery\'s note');
  }
  // the last row cleared as a whole (its code too)
  {
    const x = held({ last: true }); x.sh.clearCells(102, 1, 63);
    const a = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box(day, 'newbox01', 1)] });
    eq(((a.placed || [])[0] || {}).row, 103, 'append after the held row was cleared lands on');
    if (!H.allRed(x.sh, 102) || !H.noteAt(x.sh, 102).includes('HELD ')) fail('the cleared held row lost its red or note');
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || r.cleaned !== 102) fail('release of the cleared row: ' + JSON.stringify(r));
    if (H.anyRed(x.sh, 102) || !/\nRELEASED /.test(H.noteAt(x.sh, 102))) fail('cleared row after release');
    if (H.anyRed(x.sh, 103) || H.noteAt(x.sh, 103)) fail('the new row 103 got colors or a note');
  }
  {
    const x = held({ last: true }); x.sh.clearCells(102, 1, 63);
    const a = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box(G.daysAgo(-1), 'tomorrow1', 2)] });
    const sep = x.sh.findRows((r, n) => n > 99 && !r[0] && /\d{4}$/.test(r[1]))[0];
    if (!a.placed || sep === 102 || !sep || H.anyRed(x.sh, sep)) fail(`the next day's separator: row ${sep} ${JSON.stringify(a).slice(0, 120)}`);
    if (!H.allRed(x.sh, 102)) fail('the next day\'s separator took the held row\'s red');
  }
  {
    const x = held({ last: true }); x.sh.clearCells(102, 1, 63); x.sh.handNote(102, 1, null);
    const d0 = H.dump(x.be), r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || !r.noRow || r.redLeft !== 102 || 'cleaned' in r || H.dump(x.be) !== d0) fail('red left: ' + JSON.stringify(r));
  }
  // A:G cleared on the last row, code kept
  {
    const x = held({ last: true }); x.sh.clearCells(102, 1, 7);
    const a = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box(day, 'newbox03', 3)] });
    eq(((a.placed || [])[0] || {}).row, 103, 'append after A:G of the held row were cleared lands on');
    eq(x.sh.id(102), x.hb.stamp, 'the held row keeps its code');
  }
  // a blank row that took the red
  {
    const x = held({ last: true }); x.sh.paint(103, 1, 62, H.RED);
    const a = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box(day, 'newbox04', 4)] });
    eq(((a.placed || [])[0] || {}).row, 104, 'append below a red blank row lands on');
  }
  // MARC: its separator keeps its look
  {
    const be = G.idsBackend({ props: { LOGS: 'MARC', 'NEXT_ROW:MARC': '100' } }), marc = be.ss.getSheetByName('MARC'), dev = G.device(be, 'MARC');
    marc.set(99, 2, 'LOG');
    const a = be.call({ op: 'append', token: dev.token, checkDupes: true, cv: 40, rows: [{ id: 'marcbox1', day, cells: ['MARC ONE', '1Z0000000000000M11', '1', '5', 'UPS', 'NO INVOICE', 'LAMP (1 TOTAL)'] }] }).placed[0];
    const sep = a.row - 1;
    marc.paint(sep, 1, 8, '#cfe2f3');
    const look = () => JSON.stringify([H.bgs(marc, sep), marc.fonts.get(sep + ',2'), H.noteAt(marc, sep)]), l0 = look(), k = H.key(), exp = marc.row(a.row).slice(0, 7);
    const h = H.holdCall(be, a.stamp, { token: dev.token, tab: 'MARC', key: k, expect: exp });
    if (!h.ok || !H.allRed(marc, a.row)) fail('MARC hold: ' + JSON.stringify(h).slice(0, 160));
    if (look() !== l0) fail('MARC separator changed by the hold');
    H.relCall(be, a.stamp, { token: dev.token, tab: 'MARC', key: k, expect: exp });
    if (look() !== l0 || H.anyRed(marc, a.row)) fail('MARC separator changed by the release, or the row stayed red');
  }
  // a copied row: Keep row 101
  {
    const x = held(); x.sh.copyRow(101, 102); x.sh.set(102, 4, 77);   // the office copies the row and edits the copy
    const keep = x.be.call({ op: 'claim', mode: 'keep', tab: H.MAIN, stamp: x.hb.stamp, keepRow: 101, expectCells: x.sh.row(101).slice(0, 7) });
    if (!keep.ok || keep.row !== 101) fail('keep row 101: ' + JSON.stringify(keep));
    eq(H.bgs(x.sh, 102), H.officeBgs(), 'the copy\'s colors after Keep');
    if (!/\nNOT HELD [^\n]+ — copy of row 101; the hold stays on row 101$/.test(H.noteAt(x.sh, 102))) fail('the copy\'s note: ' + JSON.stringify(H.noteAt(x.sh, 102)));
    if (!H.allRed(x.sh, 101) || /NOT HELD/.test(H.noteAt(x.sh, 101))) fail('row 101 after Keep');
    const rec = H.holdRec(x.be, x.hb.stamp);
    if (!rec || rec.row !== 101) fail('the record after Keep: ' + JSON.stringify(rec && rec.row));
    const r = H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (!r.ok || r.row !== 101 || H.anyRed(x.sh, 101)) fail('release after Keep: ' + JSON.stringify(r));
  }
  // a copy of the cells (not the row: no code)
  {
    const x = held(); x.sh.copyCells(101, 120, 1, 62);
    const s0 = rowSnap(x.sh, 120);
    if (!H.allRed(x.sh, 120) || !H.noteAt(x.sh, 120).includes('HELD ') || x.sh.id(120)) fail('setup: the cell copy');
    x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box(day, 'newbox05', 5)] });
    H.relCall(x.be, x.hb.stamp, { key: x.k, expect: x.hb.exp });
    if (rowSnap(x.sh, 120) !== s0) fail('the cell copy on row 120 was touched');
  }
  // prune
  {
    const x = H.setup(), old = Date.now() - 31 * 86400000;
    const rec = (k, row) => JSON.stringify({ k, at: old, tap: old, when: 'OLD', by: 'x', hdr: 'HELD OLD · x · y', why: ['Damaged'], txt: '', c: H.RED, bg: [['#ffffff', 62]], row, painted: 1, also: [] });
    for (let i = 0; i < 21; i++) x.be.props.set(H.holdKey(`gone${String(i).padStart(4, '0')}.abcd`), rec('oldkey' + String(i).padStart(4, '0'), 500 + i));
    x.be.props.set(H.holdKey(x.boxes[0].stamp), rec('keptkey0001', 100));
    const r = H.holdCall(x.be, x.b.stamp, { expect: x.b.exp });
    if (!r.ok) fail('hold with old records: ' + JSON.stringify(r).slice(0, 160));
    const left = H.holdProps(x.be), pruned = H.doneList(x.be).filter(e => e.by === 'pruned').flatMap(e => e.ks);
    eq(left.sort(), [H.holdKey(x.boxes[0].stamp), H.holdKey(x.b.stamp)].sort(), 'records left after pruning');
    eq(pruned.length, 21, 'pruned keys');
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
