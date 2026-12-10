// Box codes (v11), claim and locate: a stamp goes onto a row the app didn't write only when that row of the day holds
// exactly what the operator was shown and no other row of the day does (attach), or a real tracking finds one exact,
// unstamped row (byTracking); keep and release take a code off rows. locate says where each code is, writing nothing.
const G = require('./lib_g6.js');
const NAME = 'v40_ids_backend_claim'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), y = G.daysAgo(1), TAB = 'MAIN LOG (MBS)';
  const be = G.idsBackend({ props: { NEXT_ROW: '106' } }), sh = be.sh;
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' (1 TOTAL)'];
  G.sepRow(sh, 99, day);
  G.boxRow(sh, 100, day, C('TYPED ONE', 'DELIVERED BY VENDOR'));
  G.boxRow(sh, 101, day, C('TWIN', 'DELIVERED BY XPO BOL 5544', '250'));
  G.boxRow(sh, 102, day, C('TWIN', 'DELIVERED BY XPO BOL 5544', '250'));
  G.boxRow(sh, 103, day, C('STRONG TYPED', '1Z0000000000000T01'));
  G.boxRow(sh, 104, day, C('STAMPED', 'DELIVERED BY OTHER')); sh.set(104, 63, 'zzzzother.abcd');
  G.boxRow(sh, 105, day, C('STAMPED', 'DELIVERED BY OTHER'));
  const shown = r => sh.row(r).slice(0, 7);
  const claim = (body, token) => be.call(Object.assign({ op: 'claim', tab: TAB }, token ? { token } : {}, body));
  const me = G.stampOf('boxmine01', '');

  // attach: exact → stamped; the same again → again
  let r = claim({ mode: 'attach', boxId: 'boxmine01', day, expectCells: shown(100) });
  if (r.row !== 100 || r.stamp !== me || sh.id(100) !== me) fail('attach did not stamp the exact row: ' + JSON.stringify(r));
  r = claim({ mode: 'attach', boxId: 'boxmine01', day, expectCells: shown(100) });
  if (!r.again || r.row !== 100) fail('attach again did not give the row back: ' + JSON.stringify(r));
  // NOT_EXACT (the row changed since it was shown), TWINS (two rows exactly so; also when one twin is stamped), TAKEN
  r = claim({ mode: 'attach', boxId: 'boxmine02', day, expectCells: Object.assign(shown(103), { 3: '99' }) });
  if (r.code !== 'NOT_EXACT' || sh.id(103)) fail('attach to a changed row was not refused: ' + JSON.stringify(r));
  r = claim({ mode: 'attach', boxId: 'boxmine02', day, expectCells: shown(101) });
  if (r.code !== 'TWINS' || sh.id(101) || sh.id(102)) fail('twin rows were not refused: ' + JSON.stringify(r));
  r = claim({ mode: 'attach', boxId: 'boxmine02', day, expectCells: shown(105) });
  if (r.code !== 'TWINS' || sh.id(105)) fail('twins with one stamped were not refused: ' + JSON.stringify(r));
  sh.set(105, 4, 5);
  r = claim({ mode: 'attach', boxId: 'boxmine02', day, expectCells: shown(104) });
  if (r.code !== 'TAKEN' || r.bid !== 'zzzzother.abcd' || sh.id(104) !== 'zzzzother.abcd') fail('another box\'s row was not refused: ' + JSON.stringify(r));
  r = claim({ mode: 'attach', boxId: 'boxmine02', day: y, expectCells: shown(105) });
  if (r.code !== 'NOT_EXACT') fail('attach on another day was not refused: ' + JSON.stringify(r));

  // byTracking: a real number finds its one exact unstamped row; a weak one is refused; twins; inexact
  r = claim({ mode: 'byTracking', boxId: 'boxtrk001', expectCells: shown(103) });
  if (r.row !== 103 || sh.id(103) !== G.stampOf('boxtrk001', '')) fail('byTracking did not stamp: ' + JSON.stringify(r));
  r = claim({ mode: 'byTracking', boxId: 'boxtrk002', expectCells: shown(100) });
  if (r.code !== 'NOT_STRONG') fail('a weak tracking was not refused: ' + JSON.stringify(r));
  G.boxRow(sh, 106, day, C('DOUBLE', '1Z0000000000000D02')); G.boxRow(sh, 107, day, C('DOUBLE', '1Z0000000000000D02'));
  be.props.set('NEXT_ROW', '108');
  r = claim({ mode: 'byTracking', boxId: 'boxtrk003', expectCells: shown(106) });
  if (r.code !== 'TWINS' || sh.id(106) || sh.id(107)) fail('byTracking twins were not refused: ' + JSON.stringify(r));
  r = claim({ mode: 'byTracking', boxId: 'boxtrk003', expectCells: Object.assign(shown(106), { 0: 'SOMEONE' }) });
  if (r.code !== 'NOT_EXACT') fail('byTracking inexact was not refused: ' + JSON.stringify(r));
  r = claim({ mode: 'byTracking', boxId: 'boxtrk003', expectCells: C('NOBODY', '1Z0000000000000N01') });
  if (r.code !== 'NOT_FOUND') fail('byTracking with no such row: ' + JSON.stringify(r));

  // keep: a copied row gives two rows with one code; the one shown keeps it
  sh.copyRow(100, 101); sh.set(101, 4, 7);               // rows below move down one
  const two = sh.findRows((x, n) => sh.id(n) === me);
  if (two.length !== 2) fail('copyRow did not copy the code: ' + two);
  r = claim({ mode: 'keep', stamp: me, keepRow: 100, expectCells: shown(100) });
  if (!r.ok || r.row !== 100 || sh.id(100) !== me || sh.id(101)) fail('keep did not keep only the shown row: ' + JSON.stringify(r));
  // release: its one row, exact
  r = claim({ mode: 'release', stamp: me, expectCells: Object.assign(shown(100), { 0: 'X' }) });
  if (r.code !== 'NOT_EXACT' || sh.id(100) !== me) fail('release of a changed row was not refused: ' + JSON.stringify(r));
  r = claim({ mode: 'release', stamp: me, expectCells: shown(100) });
  if (!r.ok || sh.id(100)) fail('release did not take the code off: ' + JSON.stringify(r));

  // MARC: a row's day is the separator above it
  const be2 = G.idsBackend({ props: { NEXT_ROW: '101', 'NEXT_ROW:MARC': '16' } }), marc = be2.ss.getSheetByName('MARC'), dev = G.device(be2, 'MARC');
  G.sepRow(marc, 10, y); G.boxRow(marc, 11, y, C('MARC BOX', 'DELIVERED BY MARC'));
  G.sepRow(marc, 12, day); G.boxRow(marc, 13, y, C('MARC BOX', 'DELIVERED BY MARC'));   // its H says yesterday, its separator today
  G.boxRow(marc, 14, y, ['', '', '1', '', '', 'NO INVOICE', '']);
  r = be2.call({ op: 'claim', token: dev.token, tab: 'MARC', mode: 'attach', boxId: 'boxmarc01', day, expectCells: marc.row(13).slice(0, 7) });
  if (r.row !== 13 || marc.id(13) !== G.stampOf('boxmarc01', dev.id) || marc.id(11)) fail('MARC attach by separator day: ' + JSON.stringify(r));
  r = be2.call({ op: 'claim', token: dev.token, tab: TAB, mode: 'attach', boxId: 'boxmarc02', day, expectCells: marc.row(13).slice(0, 7) });
  if (r.code !== 'OTHER_TAB') fail('a claim on another tab was not refused: ' + JSON.stringify(r));

  // locate: deleted, emptied, a moved day, two rows, the 20 cap
  const be3 = G.idsBackend({ props: { NEXT_ROW: '101' } }), s3 = be3.sh;
  G.fillLog(s3, 99, [day], 1);
  const p = be3.call({ op: 'append', checkDupes: true, cv: 39, rows: ['boxloc001', 'boxloc002', 'boxloc003', 'boxloc004'].map((id, i) => ({ id, day, cells: C('LOC ' + i, 'DELIVERED BY L' + i) })) }).placed;
  s3.clearCells(p[1].row); s3.set(p[2].row, 8, G.dateOf(y)); s3.copyRow(p[3].row, p[3].row + 1); s3.deleteRows(p[0].row, 1);
  const stamps = p.map(x => x.stamp).concat(Array.from({ length: 20 }, (_, i) => 'boxpad' + String(i).padStart(3, '0') + '.0000'));
  r = be3.call({ op: 'locate', tab: TAB, stamps });
  const at = r.at || {};
  if (Object.keys(at).length !== 20) fail('locate answered more than 20 codes: ' + Object.keys(at).length);
  if ((at[p[0].stamp] || [1]).length !== 0) fail('a deleted row was located: ' + JSON.stringify(at[p[0].stamp]));
  if (!(at[p[1].stamp] || [])[0] || !at[p[1].stamp][0].empty) fail('an emptied row was not said empty: ' + JSON.stringify(at[p[1].stamp]));
  if (((at[p[2].stamp] || [])[0] || {}).day !== y) fail('a moved day was not said: ' + JSON.stringify(at[p[2].stamp]));
  if ((at[p[3].stamp] || []).length !== 2) fail('two rows were not both located: ' + JSON.stringify(at[p[3].stamp]));
  r = be3.call({ op: 'locate', tab: 'MARC', stamps });
  if (r.code !== 'OTHER_TAB') fail('locate on another tab: ' + JSON.stringify(r));

  // dayRows: bid, v, ids; dupes: cells and bid
  r = be3.call({ op: 'dayRows', day });
  const withBid = (r.rows || []).filter(x => x.bid);
  if (r.v !== 11 || r.ids !== 1 || withBid.length !== 2 || !(r.rows || []).every(x => 'bid' in x)) fail('dayRows lacks bid / v / ids: ' + JSON.stringify(r));
  be3.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'boxdup001', day, cells: C('DUP', '1Z0000000000000U01') }] });
  r = be3.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'boxdup002', day, cells: C('DUP 2', '1Z0000000000000U01') }] });
  const info = ((r.dupeInfo || {})['1Z0000000000000U01']) || {};
  if (info.bid !== G.stampOf('boxdup001', '') || (info.cells || [])[0] !== 'DUP') fail('dupeInfo lacks cells / bid: ' + JSON.stringify(r));
  for (const b of [be, be2, be3]) if (b.violations.length) fail('harness invariant: ' + b.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
