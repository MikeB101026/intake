// TEST GAP (lens: tests; gapOnly — passes on the lab, fails on a planted copy). Spec P1: a box code goes onto a row only
// when the backend appends it or a claim succeeds; spec 2.3: a box written before codes (its 6-hour resend note has no
// "stamped") that is sent again gets its row back and "the stamp is written to p.row IF THAT ID CELL IS EMPTY". No test
// has that cell filled: a planted backend that writes the retried box's code over another box's code passes the suite
// (and the harness invariant: an "again" row is an answered row, and its code is then the answered one).
// Real Code.gs: backend v11 is deployed but setup() has not run yet (the app is in WAIT mode, rows get no codes). Phone A
// sends a vendor delivery; the answer is lost. setup() runs: box codes are on. On phone B that row shows as a card; the
// operator there adds a photo, so B's card is attached to the row (claim attach: exactly its cells) and saves it. Phone
// A's Send goes again (a retry, same cells): it must get its row back WITHOUT a code — the row is B's box now — and B's
// code, B's photo link and B's later saves must be untouched.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_guard_again_code'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const be = G.loadBackend({ props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }), ID_READY: '' } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const A = G.device(be, '', 'Phone A'), B = G.device(be, '', 'Phone B');
  const cells = ['ACME STORE', 'DELIVERED BY ACME', '1', '12', 'ACME', 'NO INVOICE', 'TILES (1 TOTAL)'];
  if (be.call({ op: 'ping', token: A.token }).ids !== 0) throw new Error('setup: box codes are on before setup()');
  const first = be.call({ op: 'append', token: A.token, checkDupes: true, cv: 40, rows: [{ id: 'aboxvend1', day, cells }] }).placed[0];   // (its answer is lost on the way)
  if (!first || first.stamp || sh.id(first.row)) throw new Error('setup: the row written before codes: ' + JSON.stringify(first));
  be.setup();
  if (be.call({ op: 'ping', token: B.token }).ids !== 1) throw new Error('setup: setup() did not turn box codes on');
  // phone B: the row is a typed card there; its first photo attaches it (claim) and is saved by its code
  const seen = (be.call({ op: 'dayRows', token: B.token, day }).rows || []).find(r => r.row === first.row);
  const c = be.call({ op: 'claim', token: B.token, mode: 'attach', tab: TAB, boxId: 'bcard0001', day, expectCells: seen.cells.slice(0, 7) });
  const s = be.call({ op: 'photosId', token: B.token, stamp: c.stamp, tab: TAB, expect: seen.cells.slice(0, 7), photos: [{ label: 'INSIDE 1', photoId: 'bp1', name: 'intake bcard0001 bp1.jpg', b64: 'eA==' }] });
  if (!c.stamp || !s.ok || sh.id(first.row) !== c.stamp) throw new Error('setup: phone B\'s claim and save: ' + JSON.stringify([c, s.ok]));
  // phone A: Send again (the retry of the lost send)
  const again = be.call({ op: 'append', token: A.token, checkDupes: true, cv: 40, rows: [{ id: 'aboxvend1', day, cells, retry: true }] });
  const p = (again.placed || [])[0] || {};
  if (sh.findRows(x => x[0] === 'ACME STORE').length !== 1) fail('the retry wrote a second row: ' + JSON.stringify(sh.findRows(x => x[0] === 'ACME STORE')));
  if (sh.id(first.row) !== c.stamp) fail(`row ${first.row} carried phone B's box code ${c.stamp}; after phone A's retry it carries ${sh.id(first.row) || 'none'}`);
  if (p.stamp) fail(`phone A was told row ${p.row} carries its code ${p.stamp} (the row is phone B's box)`);
  if (p.row !== first.row || !p.again) fail('phone A did not get its row back: ' + JSON.stringify(again).slice(0, 200));
  const s2 = be.call({ op: 'photosId', token: B.token, stamp: c.stamp, tab: TAB, expect: seen.cells.slice(0, 7), photos: [{ label: 'INSIDE 2', photoId: 'bp2', name: 'intake bcard0001 bp2.jpg', b64: 'eQ==' }] });
  if (!s2.ok || s2.row !== first.row) fail('phone B\'s next save after that: ' + JSON.stringify({ ok: s2.ok, code: s2.code, row: s2.row }));
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
