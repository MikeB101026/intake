// Box codes (v11), append: every row written carries its box's code; a box sent again gets its row back by that code
// (again) wherever the row went and whatever was typed into it; one whose row is gone or emptied is gone (nothing
// written); "Send as a new row" (fresh) writes a new row; a row copied by hand gives twoRows; a retry finds a row in
// another log (elsewhere). A send from before codes (v10's cache) still gets its row back and then its code.
const G = require('./lib_g6.js');
const NAME = 'v40_ids_backend_append'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), y = G.daysAgo(1);
  const be = G.idsBackend({ props: { NEXT_ROW: '101' } }), sh = be.sh;
  G.fillLog(sh, 99, [day], 2);                           // 99 separator, 100-101 typed rows
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const send = (rows, extra = {}, token) => be.call(Object.assign({ op: 'append', checkDupes: true, cv: 40, rows }, token ? { token } : {}, extra));
  const rowsWith = trk => sh.findRows(r => r[1] === trk);

  // 1. stamped
  const a = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01') }]);
  const ra = a.placed && a.placed[0] && a.placed[0].row, sa = G.stampOf('boxaaaa1', '');
  if (!ra || a.placed[0].stamp !== sa || sh.id(ra) !== sa || a.ids !== 1) fail('append did not stamp its row: ' + JSON.stringify(a));
  if (!/"stamped":true/.test(be.cache.get('sent:boxaaaa1') || '')) fail('cache entry is not marked stamped');
  const b = send([{ id: 'boxbbbb1', day, cells: C('BRAVO VENDOR', 'DELIVERED BY VENDOR') }, { id: 'boxcccc1', day, cells: C('CHARLIE', '1Z0000000000000C01') }]);
  if ((b.placed || []).length !== 2 || b.placed.some(p => sh.id(p.row) !== p.stamp)) fail('two boxes not both stamped: ' + JSON.stringify(b));
  const rb = b.placed[0].row;

  // 2. again: after an insert above, a delete above, hand edits, the cache gone, a re-linked device
  sh.insertRowsBefore(100, 1);
  let r = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01'), retry: true }]);
  if (!r.placed || r.placed.length !== 1 || r.placed[0].row !== ra + 1 || !r.placed[0].again || r.placed[0].stamp !== sa) fail('no again after an insert above: ' + JSON.stringify(r));
  sh.deleteRows(100, 2);                                 // the inserted blank row and typed row 100
  r = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01'), retry: true }]);
  if (!r.placed || r.placed[0].row !== ra - 1 || !r.placed[0].again) fail('no again after a delete above: ' + JSON.stringify(r));
  const RA = ra - 1;
  sh.set(RA, 4, 9); sh.set(RA, 1, 'ALPHA FIXED');
  r = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01'), retry: true }]);
  if (!r.placed || r.placed[0].row !== RA || r.placed[0].cells[0] !== 'ALPHA FIXED' || r.placed[0].cells[3] !== '9') fail('again after hand edits lacks the row as it is: ' + JSON.stringify(r));
  be.cache.skew = 7 * 3600000;
  r = send([{ id: 'boxbbbb1', day, cells: C('BRAVO VENDOR', 'DELIVERED BY VENDOR'), retry: true }]);
  if (!r.placed || r.placed[0].row !== rb - 1 || !r.placed[0].again) fail('no again once the cache expired (a vendor name): ' + JSON.stringify(r));
  const dev = G.device(be);
  r = send([{ id: 'boxbbbb1', day, cells: C('BRAVO VENDOR', 'DELIVERED BY VENDOR'), retry: true }], {}, dev.token);
  if (!r.placed || r.placed[0].row !== rb - 1 || r.placed[0].stamp !== G.stampOf('boxbbbb1', '')) fail('a re-linked device did not get its box back: ' + JSON.stringify(r));
  if (rowsWith('DELIVERED BY VENDOR').length !== 1 || rowsWith('1Z0000000000000A01').length !== 1) fail('a box was written twice');
  be.cache.skew = 0;                                     // (the other boxes' cache entries, within their 6 hours again)

  // 3. gone: its row deleted; its row emptied (no fresh)
  const rc = b.placed[1].row - 1;
  sh.deleteRows(rc, 1);
  r = send([{ id: 'boxcccc1', day, cells: C('CHARLIE', '1Z0000000000000C01'), retry: true }]);
  if (!(r.gone || []).includes('boxcccc1') || r.placed.length) fail('a deleted row was not gone: ' + JSON.stringify(r));
  if (rowsWith('1Z0000000000000C01').length) fail('a gone box was written');
  sh.clearCells(RA);                                     // ALPHA emptied by hand; its code stays in BK
  const before = sh.getLastRow();
  r = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01'), retry: true }]);
  if (!(r.gone || []).includes('boxaaaa1') || sh.getLastRow() !== before) fail('an emptied row was not gone: ' + JSON.stringify(r));

  // 4. fresh: the old code leaves the emptied row; a new row with the code
  r = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01'), retry: true, fresh: true }]);
  const nr = r.placed && r.placed[0] && r.placed[0].row;
  if (!nr || r.placed[0].again || sh.id(nr) !== sa) fail('fresh did not write a new stamped row: ' + JSON.stringify(r));
  if (nr !== RA && sh.id(RA)) fail('fresh left the old code on the emptied row');
  if (sh.findRows((x, n) => sh.id(n) === sa).length !== 1) fail('the box code is on more than one row after fresh');

  // 5. a copied row: twoRows; nothing written
  sh.copyRow(nr, nr + 1);
  r = send([{ id: 'boxaaaa1', day, cells: C('ALPHA', '1Z0000000000000A01'), retry: true }]);
  if (!r.twoRows || !r.twoRows.boxaaaa1 || r.twoRows.boxaaaa1.length !== 2 || r.placed.length) fail('a copied row did not give twoRows: ' + JSON.stringify(r));
  sh.deleteRows(nr + 1, 1);

  // 6. a separator written over an emptied row clears its stale code
  const last = sh.getLastRow(), stale = last + 1;
  sh.set(stale, 63, 'zzzz9999.abcd');                   // an emptied last row with a code left in BK
  be.props.set('LAST_SEP', JSON.stringify({ row: 99, day: y }));
  be.props.set('NEXT_ROW', String(stale));
  r = send([{ id: 'boxdddd1', day: G.daysAgo(-1), cells: C('DELTA', '1Z0000000000000D01') }]);
  const dr = r.placed && r.placed[0] && r.placed[0].row;
  if (!dr || sh.id(stale) || sh.row(stale)[0] !== '' || !sh.row(stale)[1]) fail('the separator row kept a stale code: ' + JSON.stringify(r) + ' ' + JSON.stringify(sh.row(stale)) + ' ' + sh.id(stale));

  // 7. read-back mismatch: the row's code didn't read back
  be.ss.afterFlush = () => { const n = sh.getLastRow(); sh.set(n, 63, 'yyyy0000.0000'); };
  be.invariant = false;                                  // (that written row is answered by nothing, on purpose)
  r = send([{ id: 'boxeeee1', day: G.daysAgo(-1), cells: C('ECHO', '1Z0000000000000E01') }]);
  be.invariant = true;
  if (!/didn’t read back/.test(r.error || '')) fail('a code read back wrong did not stop the send: ' + JSON.stringify(r));

  // 8. a send from before codes (v10 cache): exact → again plus its code; inexact → gone
  const be2 = G.loadBackend({ props: { NEXT_ROW: '101' } }), s2 = be2.sh;
  G.fillLog(s2, 99, [day], 2);
  const v = be2.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'boxffff1', day, cells: C('FOX', 'DELIVERED BY ACME') }, { id: 'boxgggg1', day, cells: C('GOLF', 'DELIVERED BY ACME CO') }] });
  const [rf, rg] = v.placed.map(p => p.row);
  if (s2.id(rf) || v.ids) fail('codes off: a code was written: ' + JSON.stringify(v));
  be2.props.set('ID_READY', '1');
  s2.set(rg, 4, 77);                                      // GOLF's row typed over since
  r = be2.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'boxffff1', day, cells: C('FOX', 'DELIVERED BY ACME'), retry: true }, { id: 'boxgggg1', day, cells: C('GOLF', 'DELIVERED BY ACME CO'), retry: true }] });
  const pf = (r.placed || []).find(p => p.id === 'boxffff1');
  if (!pf || pf.row !== rf || !pf.again || pf.stamp !== G.stampOf('boxffff1', '') || s2.id(rf) !== pf.stamp) fail('a v10-era send was not given back with its code: ' + JSON.stringify(r));
  if (!(r.gone || []).includes('boxgggg1') || s2.id(rg)) fail('an inexact v10-era row was not gone: ' + JSON.stringify(r));

  // 9. elsewhere: tried in MARC, the device moved to the main log since — only a retry looks there
  const be3 = G.idsBackend({ props: { NEXT_ROW: '101', 'NEXT_ROW:MARC': '11' } }), marc = be3.ss.getSheetByName('MARC');
  G.fillLog(be3.sh, 99, [day], 2); G.fillLog(marc, 10, [day], 1);
  const m = G.device(be3, 'MARC');
  const mr = be3.call({ op: 'append', token: m.token, checkDupes: true, cv: 40, rows: [{ id: 'boxhhhh1', day, cells: C('HOTEL', 'DELIVERED BY HOTEL') }] });
  const hr = mr.placed && mr.placed[0] && mr.placed[0].row;
  if (!hr || marc.id(hr) !== G.stampOf('boxhhhh1', m.id)) fail('a MARC device did not stamp its row: ' + JSON.stringify(mr));
  be3.call({ op: 'setTab', id: m.id, tab: 'MAIN LOG (MBS)' });
  r = be3.call({ op: 'append', token: m.token, checkDupes: true, cv: 40, rows: [{ id: 'boxhhhh1', day, cells: C('HOTEL', 'DELIVERED BY HOTEL'), retry: true }] });
  if (!r.elsewhere || !r.elsewhere.boxhhhh1 || r.elsewhere.boxhhhh1.tab !== 'MARC' || r.elsewhere.boxhhhh1.row !== hr || r.placed.length) fail('a retry did not find its row in MARC: ' + JSON.stringify(r));
  if (be3.sh.findRows(x => x[1] === 'DELIVERED BY HOTEL').length) fail('elsewhere still wrote a row in the main log');
  r = be3.call({ op: 'append', token: m.token, checkDupes: true, cv: 40, rows: [{ id: 'boxiiii1', day, cells: C('INDIA', 'DELIVERED BY INDIA') }] });
  if (r.elsewhere) fail('a first try looked in other logs: ' + JSON.stringify(r));
  if (be.violations.length || be2.violations.length || be3.violations.length) fail('harness invariant: ' + [...be.violations, ...be2.violations, ...be3.violations].join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
