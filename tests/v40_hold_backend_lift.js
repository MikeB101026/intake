// SPEC-HOLD 7.2 B7 (2.8): requests that know nothing of holds (an earlier v40 build, v39, the TEST build) on a held row.
// Whatever takes the box's code off its row ends its hold right there, under the same lock: "Not this box", Keep row N
// (the copy), Attach to another row, "Send as a new row", and an older app's resend whose row now holds another delivery.
// The row it leaves goes back to its colors with a NOT HELD line, and the hold's keys are answered "released". A held row
// deleted by hand: "Send as a new row" ends its hold before the new row is written. A new day's separator never lands
// on a held row that was emptied. After each: no row without the code is red, and the harness invariant holds.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_lift'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
function held(o = {}) {
  const x = H.setup(o), b = o.last ? x.boxes.find(q => q.row === 102) : x.b, k = H.key();
  if (!H.holdCall(x.be, b.stamp, { key: k, expect: b.exp }).ok) throw new Error('setup: hold');
  return Object.assign(x, { hb: b, k });
}
function after(x, what, { ended = true } = {}) {
  for (const r of x.sh.findRows(() => true).concat([...x.sh.fmt.keys()])) if (x.sh.id(r) !== x.hb.stamp && H.anyRed(x.sh, r)) fail(`${what}: row ${r} (no code of the box) is red`);
  if (ended && H.holdRec(x.be, x.hb.stamp)) fail(`${what}: the hold record is left`);
  if (ended && !H.doneKeys(x.be).includes(x.k)) fail(`${what}: the hold's key is not in HOLDS_DONE`);
  if (x.be.violations.length) fail(`${what}: invariant ${x.be.violations.join(' | ')}`);
  const at = x.sh.findRows((q, n) => x.sh.id(n) === x.hb.stamp)[0];   // the code on a new row: the old key's retry is "released"
  if (ended && at) { const r = H.holdCall(x.be, x.hb.stamp, { key: x.k, expect: x.sh.row(at).slice(0, 7) }); if (!r.released || H.anyRed(x.sh, at)) fail(`${what}: the old key's retry ${JSON.stringify(r).slice(0, 120)}`); }
}
const notHeld = (x, r, why) => new RegExp(`\\nNOT HELD [^\\n]+ · main code — box code taken off this row \\(${why}\\)$`).test(H.noteAt(x.sh, r));
try {
  const day = G.today();
  // Not this box (claim release)
  {
    const x = held(); x.sh.set(101, 4, 55);                // the office edits it; the phone shows the row and the operator says "Not this box"
    const r = x.be.call({ op: 'claim', mode: 'release', tab: H.MAIN, stamp: x.hb.stamp, expectCells: x.sh.row(101).slice(0, 7) });
    if (!r.ok || x.sh.id(101)) fail('Not this box: ' + JSON.stringify(r));
    eq(H.bgs(x.sh, 101), H.officeBgs(), 'Not this box: colors');
    if (!notHeld(x, 101, 'not this box')) fail('Not this box: note ' + JSON.stringify(H.noteAt(x.sh, 101)));
    after(x, 'Not this box');
  }
  // Keep row 101 (a copy)
  {
    const x = held(); x.sh.copyRow(101, 102); x.sh.set(102, 4, 77);
    const r = x.be.call({ op: 'claim', mode: 'keep', tab: H.MAIN, stamp: x.hb.stamp, keepRow: 101, expectCells: x.sh.row(101).slice(0, 7) });
    if (!r.ok || r.row !== 101 || !H.allRed(x.sh, 101) || H.anyRed(x.sh, 102)) fail('Keep row 101: ' + JSON.stringify(r));
    if (!/\nNOT HELD [^\n]+ — copy of row 101; the hold stays on row 101$/.test(H.noteAt(x.sh, 102))) fail('Keep: copy note');
    if ((H.holdRec(x.be, x.hb.stamp) || {}).row !== 101) fail('Keep: the record should stay on row 101');
    after(x, 'Keep row 101', { ended: false });
  }
  // Attach to another row while its old code is on its emptied row
  {
    const x = held(), cells = x.hb.exp.slice();
    x.sh.clearCells(101, 1, 7);                            // the office empties the row (its code stays) and types the box again on 103
    G.boxRow(x.sh, 103, day, cells);
    const r = x.be.call({ op: 'claim', mode: 'attach', tab: H.MAIN, boxId: x.hb.id, day, expectCells: x.sh.row(103).slice(0, 7) });
    if (r.row !== 103 || r.stamp !== x.hb.stamp || x.sh.id(101)) fail('attach: ' + JSON.stringify(r));
    eq(H.bgs(x.sh, 101), H.officeBgs(), 'attach: the old row\'s colors');
    if (!notHeld(x, 101, 'attached to row 103')) fail('attach: note ' + JSON.stringify(H.noteAt(x.sh, 101)));
    if (H.anyRed(x.sh, 103) || H.noteAt(x.sh, 103)) fail('attach: the new row got red or a note');
    after(x, 'Attach');
  }
  // Send as a new row while its code is on its emptied row
  {
    const x = held(); x.sh.clearCells(101, 1, 7);
    const r = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: x.hb.id, day, cells: x.hb.exp, retry: true, fresh: true }] });
    const p = (r.placed || [])[0];
    if (!p || p.row === 101 || x.sh.id(101)) fail('send as a new row: ' + JSON.stringify(r).slice(0, 160));
    eq(H.bgs(x.sh, 101), H.officeBgs(), 'send as a new row: the old row\'s colors');
    if (!notHeld(x, 101, 'sent as a new row')) fail('send as a new row: note ' + JSON.stringify(H.noteAt(x.sh, 101)));
    if (p && (H.anyRed(x.sh, p.row) || H.noteAt(x.sh, p.row))) fail('send as a new row: the new row got red or a note');
    after(x, 'Send as a new row');
  }
  // an older app's resend whose row now holds another delivery
  {
    const x = held();
    ['OTHER PERSON', '1Z0000000000000Z77', '1', '9', 'FEDEX', 'NO INVOICE', 'TOYS (1 TOTAL)'].forEach((v, i) => x.sh.set(101, i + 1, v));
    const r = x.be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: x.hb.id, day, cells: x.hb.exp }] });
    const p = (r.placed || [])[0];
    if (!p || p.row === 101 || x.sh.id(101)) fail('older app resend: ' + JSON.stringify(r).slice(0, 160));
    eq(H.bgs(x.sh, 101), H.officeBgs(), 'older app resend: colors');
    if (!notHeld(x, 101, 'sent as a new row')) fail('older app resend: note ' + JSON.stringify(H.noteAt(x.sh, 101)));
    after(x, 'older app resend');
  }
  // the held row deleted, then Send as a new row
  {
    const x = held(); x.sh.deleteRows(101, 1);
    const r = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: x.hb.id, day, cells: x.hb.exp, retry: true, fresh: true }] });
    const p = (r.placed || [])[0];
    if (!p || H.anyRed(x.sh, p.row) || H.noteAt(x.sh, p.row)) fail('deleted, then sent as a new row: ' + JSON.stringify(r).slice(0, 160));
    if (H.holdProps(x.be).length) fail('a HOLD_ property is left: ' + H.holdProps(x.be).join(','));
    if (!H.doneKeys(x.be).includes(x.k)) fail('deleted: the key is not in HOLDS_DONE');
    if (x.be.violations.length) fail('deleted: invariant ' + x.be.violations.join(' | '));
  }
  // a new day's separator and a held, emptied last row
  {
    const x = held({ last: true }); x.sh.clearCells(102, 1, 7);
    const r = x.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'tomorrow1', day: G.daysAgo(-1), cells: ['LATER', '1Z0000000000000L01', '1', '2', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'] }] });
    if (!r.placed || x.sh.id(102) !== x.hb.stamp || !H.allRed(x.sh, 102)) fail('separator: the held row ' + JSON.stringify(r).slice(0, 160));
    if (x.sh.get(102, 2)) fail('separator: written on the held row 102');
    after(x, 'separator', { ended: false });
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
