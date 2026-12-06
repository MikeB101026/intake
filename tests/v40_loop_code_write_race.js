// The other writes by row number that only change a box code (loop 1 batch 1; the critic's note on code_clear_race: "the
// old-code clear in claim attach and the stamp in againIds_", not in that test). A row inserted above in the instant
// between the backend finding the row and writing it (lib_g6's beforeWrite hook, as v40_loop_code_clear_race uses it):
//  a) Attach: box XENA's old code sits on its row the office emptied; its operator attaches it to the row typed again
//     by hand. The old code's clear lands on the neighbour's row (NINA, a box of another phone).
//  b) A box sent before codes (backend v10, its cache entry has no stamp) is sent again after setup: its row gets its
//     code. That write lands on the neighbour's row (NINA).
// Correct (DONE-FIX-8 P2 and risk 1: a write by code is read back, and a row moved in that instant is caught: MOVED and a
// ROWLOG line; the severity rubric: a write to a row that is not the box's own): the neighbour keeps its code, or the
// answer is MOVED with a ROWLOG line; and never an answer that gives the box a row that doesn't hold it, nor the box's
// code left on another box's row.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_code_write_race'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const world = () => {
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);                         // 99 separator, 100 a typed row
    const other = G.device(be);
    const n = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'ninabox001', day, cells: C('NINA NEXT', 'DELIVERED BY NINCO') }] }).placed[0];
    if (!n || n.row !== 101 || sh.id(101) !== n.stamp) throw new Error('setup: ' + JSON.stringify(n));
    return { be, sh, n };
  };
  const raced = (W, body) => { W.be.invariant = false; W.be.ss.beforeWrite = () => W.sh.insertRowsBefore(50, 1); const r = W.be.call(body); W.be.ss.beforeWrite = null; W.be.invariant = true; return r; };
  const judge = (what, W, r, id, cells0) => {
    const nina = W.sh.findRows(x => x[0] === 'NINA NEXT')[0], kept = W.sh.id(nina) === W.n.stamp;
    const told = r.code === 'MOVED' && /MOVED/.test(String(W.be.props.get('ROWLOG') || ''));
    if (!kept && !told) fail(`${what}: NINA's row ${nina} carries ${W.sh.id(nina) || 'no code'}, the answer was ${JSON.stringify(r).slice(0, 200)}, ROWLOG ${JSON.stringify(W.be.props.get('ROWLOG') || '')}`);
    const st = G.stampOf(id, ''), coded = W.sh.findRows((x, n) => W.sh.id(n) === st);
    for (const n of coded) if (W.sh.row(n)[0] && W.sh.row(n)[0] !== cells0) fail(`${what}: the box's code is on row ${n}, which holds ${W.sh.row(n)[0]}`);   // (its own emptied row, as before: no harm)
    const p = r.row != null && !r.error ? { row: r.row } : (r.placed || []).find(x => x.id === id);
    if (p && W.sh.row(p.row)[0] !== cells0) fail(`${what}: the answer gives the box row ${p.row}, which holds ${W.sh.row(p.row)[0] || 'nothing'}`);
  };

  // a) attach after its row was emptied: the old code's clear raced
  let W = world();
  const x = W.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'xenabox001', day, cells: C('XENA', 'DELIVERED BY XECO') }] }).placed[0];
  if (!x || x.row !== 102) throw new Error('setup a: ' + JSON.stringify(x));
  W.sh.clearCells(102);                                  // emptied by hand; its code stays
  G.boxRow(W.sh, 103, day, C('XENA', 'DELIVERED BY XECO'));   // typed again by hand below
  const shown = W.sh.row(103).slice(0, 7);
  let r = raced(W, { op: 'claim', mode: 'attach', tab: TAB, boxId: 'xenabox001', day, expectCells: shown });
  judge('a) attach', W, r, 'xenabox001', 'XENA');

  // b) a box sent before codes gets its code: that write raced
  W = world();
  W.be.props.set('ID_READY', '0');
  const v = W.be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'veraboxv10', day, cells: C('VERA', 'DELIVERED BY VECO') }] }).placed[0];
  W.be.props.set('ID_READY', '1');
  if (!v || v.row !== 102 || W.sh.id(102)) throw new Error('setup b: ' + JSON.stringify(v));
  r = raced(W, { op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'veraboxv10', day, cells: C('VERA', 'DELIVERED BY VECO'), retry: true }] });
  judge('b) a pre-codes row gets its code', W, r, 'veraboxv10', 'VERA');
  if (W.sh.findRows(y => y[0] === 'VERA').length !== 1) fail('b) VERA was written twice');
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
