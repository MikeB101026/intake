// RED (backend box-code protocol, the read-back): the writes that only CLEAR a box code have no read-back.
// DONE-FIX-8 (P2, risk 1): "After the write it reads the code back. If it changed, the answer is MOVED and a line goes into
// ROWLOG" — a hand insert or delete in the instant between the backend finding the row and writing it "is caught
// afterwards (MOVED, ROWLOG), not prevented". That holds for photosId, updateId and claim attach. It does not hold for
//   1) claim release ([Not this box]),
//   2) claim keep ([Keep row N]),
//   3) append fresh ("Send as a new row": the old code on the emptied row is taken off):
// with a row inserted above in that instant (lib_g6's beforeWrite hook, as the existing MOVED tests use it), each of
// them wipes the code of ANOTHER box's row (the neighbour that slid into the row number), answers ok as if nothing
// happened and writes no ROWLOG line. The neighbour's phone then finds no row for its box ("Its row is no longer in the
// sheet") although the row is there, and offers "Send as a new row".
// Correct: as for every other write by code — the neighbour keeps its code, or the answer is the coded refusal MOVED
// with a ROWLOG line so the phone and the office are told which rows to look at.
const G = require('./lib_g6.js');
const NAME = 'red_backend_code_clear_race'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const world = () => {
    const be = G.idsBackend({ props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.sepRow(sh, 99, day);
    const p1 = G.device(be), p2 = G.device(be);            // two phones of the main log
    const a = be.call({ op: 'append', token: p1.token, checkDupes: true, cv: 39, rows: [{ id: 'neighbour1', day, cells: C('ANNA', '1Z0000000000000A01') }] }).placed[0];
    const b = be.call({ op: 'append', token: p2.token, checkDupes: true, cv: 39, rows: [{ id: 'otherbox1', day, cells: C('BRUNO', 'DELIVERED BY ACME') }] }).placed[0];
    if (!a || !b || a.row !== 100 || b.row !== 101 || sh.id(100) !== a.stamp || sh.id(101) !== b.stamp) throw new Error('setup: ' + JSON.stringify([a, b]));
    return { be, sh, p1, p2, a, b };
  };
  const rowsOf = (sh, stamp) => sh.findRows((x, n) => sh.id(n) === stamp);
  const rowlog = be => String(be.props.get('ROWLOG') || '');
  // What must hold after a code-clearing write raced by a row inserted above: ANNA's row still carries ANNA's code, or the
  // answer is MOVED and ROWLOG says so.
  // (the harness's own invariant line is switched off for the raced call: this test says it in its own words)
  const raced = (W, n, body) => { W.be.invariant = false; W.be.ss.beforeWrite = () => W.sh.insertRowsBefore(100, n); const r = W.be.call(body); W.be.ss.beforeWrite = null; return r; };
  const judge = (what, W, r) => {
    const annaRow = W.sh.findRows(x => x[0] === 'ANNA')[0], kept = W.sh.id(annaRow) === W.a.stamp;
    const told = r.code === 'MOVED' && /MOVED/.test(rowlog(W.be));
    if (!kept && !told) fail(`${what}: ANNA's row ${annaRow} lost its code (it is on ${rowsOf(W.sh, W.a.stamp).length} rows now), the answer was ${r.error ? 'the error ' + JSON.stringify(r.code || r.error) : r.placed ? 'placed row ' + r.placed.map(p => p.row) : JSON.stringify({ ok: r.ok, row: r.row })} and ROWLOG is ${JSON.stringify(rowlog(W.be))}`);
  };

  // 1) release: BRUNO's tracking was typed over in the sheet; its operator taps [Not this box]
  let W = world();
  W.sh.set(101, 2, 'DELIVERED BY SOMEONE ELSE');
  let shown = W.sh.row(101).slice(0, 7);
  let r = raced(W, 1, { op: 'claim', token: W.p2.token, tab: TAB, mode: 'release', stamp: W.b.stamp, expectCells: shown });   // the office inserts a row above, in that instant
  judge('1) release', W, r);

  // 2) keep: BRUNO's row was copied by hand (two rows, one code); the copy was typed over; its operator taps [Keep row 101]
  W = world();
  W.sh.copyRow(101, 102); W.sh.set(102, 4, 9);
  shown = W.sh.row(101).slice(0, 7);
  r = raced(W, 2, { op: 'claim', token: W.p2.token, tab: TAB, mode: 'keep', stamp: W.b.stamp, keepRow: 101, expectCells: shown });   // (two rows inserted: the copy's number then holds ANNA's row)
  judge('2) keep', W, r);

  // 3) append fresh: BRUNO's row was emptied by hand (its code stays); its operator taps "Send as a new row"
  W = world();
  W.sh.clearCells(101);
  r = raced(W, 1, { op: 'append', token: W.p2.token, checkDupes: true, cv: 39, rows: [{ id: 'otherbox1', day, cells: C('BRUNO', 'DELIVERED BY ACME'), retry: true, fresh: true }] });
  judge('3) Send as a new row', W, r);
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
