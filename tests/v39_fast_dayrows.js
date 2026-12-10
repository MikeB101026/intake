// Faster sends (9 DEC 2026), lighter list refresh: every phone asks dayRows every 30 s. The answer is kept DAY_CACHE
// seconds per log and day (OFF unless DAY_CACHE is set: review, 9 DEC 2026; these tests set 15), shared by every phone of that log, and dropped at once by this backend's own
// writes to that log (append, a separator, update, photos), even a write cut off. A row typed by hand shows once the kept
// answer is older than DAY_CACHE. The answer is always the live backend's (git 14eb498) for the same sheet, with fewer cells
// read (photo links only of the rows handed out). DAY_CACHE 0: never kept. A cache that fails: read from the sheet.
'use strict';
const { G, NEW, OLD, MAIN, mk, device, stripAns } = require('./lib_v39fast.js');
const NAME = 'v39_fast_dayrows';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
const day = G.today(), y = G.daysAgo(1);
function world(src, props = {}) {
  const be = mk(src, Object.assign({ NEXT_ROW: '160', LAST_SEP: JSON.stringify({ row: 130, day }) }, props));
  G.sepRow(be.sh, 99, y);
  for (let r = 100; r < 130; r++) G.boxRow(be.sh, r, y, ['Y ' + r, '1ZY' + String(r).padStart(15, '0'), '1', '2', 'UPS', 'NO INVOICE', 'X'], r % 3 ? [] : [{ id: 'yfile' + r + 'xxxxxxxxxxxxxxxx', label: 'LABEL 1' }]);
  G.sepRow(be.sh, 130, day);
  for (let r = 131; r < 160; r++) G.boxRow(be.sh, r, day, ['T ' + r, '1ZT' + String(r).padStart(15, '0'), '1', '2', 'UPS', 'NO INVOICE', 'X'], r % 2 ? [{ id: 'tfile' + r + 'xxxxxxxxxxxxxxxx', label: 'LABEL 1' }, { id: 'tfile' + r + 'yyyyyyyyyyyyyyyy', label: 'INSIDE 1' }] : []);
  const m = be.ss.getSheetByName('MARC');
  G.sepRow(m, 10, day);
  for (let r = 11; r < 40; r++) G.boxRow(m, r, day, ['M ' + r, 'TBA' + String(r).padStart(12, '0'), '1', '2', 'UPS', 'NO INVOICE', 'X'], []);
  for (let r = 40; r < 200; r++) { m.set(r, 3, 1); m.set(r, 6, 'NO INVOICE'); m.set(r, 8, G.dateOf(y)); }
  be.marc = device(be, 'f6e5d4c3b2a1', 'MARC');
  be.other = device(be, 'a1b2c3d4e5f6', '');
  return be;
}
const box = (id, trk, d = day) => ({ id, day: d, cells: ['NEW ' + id, trk, '1', '2', 'UPS', 'NO INVOICE', 'STUFF'] });
const later = (be, s) => { be.cache.skew += s * 1000; };           // time goes by (the cache's clock)
const rowsOf = o => (o.rows || []).map(r => r.row + ':' + r.cells.join('|') + ':' + r.pics.map(p => p.id).join(','));
try {
  // 1) same answers as the live backend, for every day and both logs, with fewer cells read
  {
    const A = world(OLD), B = world(NEW, { DAY_CACHE: '0' });
    for (const [d, tk] of [[day, null], [y, null], [G.daysAgo(2), null], [day, 'marc'], [y, 'marc']]) {
      const q = Object.assign({ op: 'dayRows', day: d }, tk ? { token: A[tk].token } : {});
      const oa = A.call(q), ob = B.call(Object.assign({}, q, tk ? { token: B[tk].token } : {}));
      if (JSON.stringify(oa) !== JSON.stringify(ob)) fail('1) ' + d + ' ' + (tk || 'main') + ': the answer differs from the live backend');
      if (ob.rows.length && !(B.lastCost.cells < A.lastCost.cells)) fail('1) not fewer cells read: ' + A.lastCost.cells + ' vs ' + B.lastCost.cells);
    }
    if (!B.call({ op: 'dayRows', day }).rows.some(r => r.pics.length === 2)) fail('1) photo links missing');
  }
  // 2) kept: a second phone within 15 s reads nothing from the sheet; the same answer
  const B = world(NEW, { DAY_CACHE: '15' });
  const a1 = B.call({ op: 'dayRows', day });
  const a2 = B.call({ op: 'dayRows', day, token: B.other.token });
  if (B.lastCost.calls !== 0) fail('2) a kept answer still read the sheet: ' + JSON.stringify(B.lastCost));
  if (JSON.stringify(a1) !== JSON.stringify(a2)) fail('2) the kept answer differs');
  const steps = JSON.parse(B.cache.get('STEPS') || '[]');
  if (!(steps.length && steps[steps.length - 1].x && steps[steps.length - 1].x.hit === 1)) fail('2) the step times do not note the kept answer');
  // other days and other logs are kept apart
  if (JSON.stringify(B.call({ op: 'dayRows', day: y }).rows) === JSON.stringify(a1.rows)) fail('2) another day got this day\'s answer');
  const mm = B.call({ op: 'dayRows', day, token: B.marc.token });
  if (mm.tab !== 'MARC' || mm.rows.some(r => /^T /.test(r.cells[0]))) fail('2) MARC got the main log\'s answer');
  // 3) a hand edit: invisible while kept, seen once the kept answer is older than 15 s
  B.sh.set(140, 1, 'EDITED BY HAND');
  if (rowsOf(B.call({ op: 'dayRows', day })).some(s => /EDITED/.test(s))) fail('3) (setup) the hand edit was seen at once');
  later(B, 16);
  if (!rowsOf(B.call({ op: 'dayRows', day })).some(s => /EDITED BY HAND/.test(s))) fail('3) a hand edit was still not seen after 16 s');
  // 4) own writes drop it at once: append (with a new day's separator too), update, photos; in their own log only
  B.call({ op: 'dayRows', day }); B.call({ op: 'dayRows', day, token: B.marc.token });
  const ap = B.call({ op: 'append', checkDupes: true, rows: [box('n1', '1ZNEW000000000000001')] });
  const after = B.call({ op: 'dayRows', day, token: B.other.token });
  if (!after.rows.some(r => r.row === ap.placed[0].row)) fail('4) the row just sent is missing from dayRows');
  B.call({ op: 'dayRows', day, token: B.marc.token });
  if (B.lastCost.calls !== 0) fail('4) a send to the main log dropped MARC\'s kept answer');
  const r0 = ap.placed[0].row;
  B.call({ op: 'update', row: r0, expectTracking: '1ZNEW000000000000001', cells: ['RENAMED', '1ZNEW000000000000001', '1', '2', 'UPS', 'NO INVOICE', 'STUFF'] });
  if (!B.call({ op: 'dayRows', day }).rows.some(r => r.row === r0 && r.cells[0] === 'RENAMED')) fail('4) an update is not seen at once');
  B.call({ op: 'photos', row: r0, expectTracking: '1ZNEW000000000000001', photos: [{ label: 'LABEL 1', name: 'x.jpg', b64: 'aGVsbG8=' }] });
  if (!B.call({ op: 'dayRows', day }).rows.some(r => r.row === r0 && r.pics.length === 1)) fail('4) a photo save is not seen at once');
  const mp = B.call({ op: 'append', token: B.marc.token, checkDupes: true, rows: [box('m1', 'TBA999999999991')] });
  if (!B.call({ op: 'dayRows', day, token: B.marc.token }).rows.some(r => r.row === mp.placed[0].row)) fail('4) MARC: its own send is not seen at once');
  // a send of yesterday's box (its own separator) and of two days at once
  B.call({ op: 'dayRows', day: y });
  const ay = B.call({ op: 'append', checkDupes: true, rows: [box('n2', '1ZNEW000000000000002', y), box('n3', '1ZNEW000000000000003')] });
  const ry = B.call({ op: 'dayRows', day: y }).rows.map(r => r.row);
  if (!ay.placed.every(p => ry.includes(p.row) || B.call({ op: 'dayRows', day }).rows.some(r => r.row === p.row))) fail('4) a two-day send is not seen at once');
  // a write cut off after its first rows (the read back fails): the rows written are still seen at once
  B.call({ op: 'dayRows', day });
  B.ss.afterFlush = () => { B.sh.set(B.sh.getLastRow(), 1, 'CHANGED UNDER IT'); };
  const cut = B.call({ op: 'append', checkDupes: true, rows: [box('n4', '1ZNEW000000000000004')] });
  if (!cut.error) fail('4) (setup) the cut-off write did not fail');
  if (!B.call({ op: 'dayRows', day }).rows.some(r => r.cells[0] === 'CHANGED UNDER IT')) fail('4) a write cut off: dayRows still served the answer from before it');
  // a repeat (nothing written) keeps the answer
  B.call({ op: 'dayRows', day });
  B.call({ op: 'append', checkDupes: true, rows: [box('n5', '1ZT' + String(140).padStart(15, '0'))] });
  B.call({ op: 'dayRows', day });
  if (B.lastCost.calls !== 0) fail('4) a repeat (nothing written) dropped the kept answer');
  // 5) DAY_CACHE 0: never kept; a failing cache: read from the sheet
  const C = world(NEW, { DAY_CACHE: '0' });
  C.call({ op: 'dayRows', day }); C.call({ op: 'dayRows', day });
  if (C.lastCost.calls === 0) fail('5) DAY_CACHE 0 still kept the answer');
  // review (9 DEC 2026): OFF unless DAY_CACHE is set (app v39's Update sheet row writes back the cells dayRows gave it)
  const U = world(NEW);
  U.call({ op: 'dayRows', day }); U.sh.set(140, 1, 'HAND EDIT'); 
  const u2 = U.call({ op: 'dayRows', day });
  if (U.lastCost.calls === 0 || !u2.rows.some(r => r.cells[0] === 'HAND EDIT')) fail('5) DAY_CACHE unset kept the answer (the default must be off)');
  if ([...U.cache.store.keys()].some(k => /^dr:/.test(k))) fail('5) DAY_CACHE unset still stored an answer');
  const D = world(NEW, { DAY_CACHE: '15' });
  const d1 = D.call({ op: 'dayRows', day });
  D.cache.fail = true;
  const d2 = D.call({ op: 'dayRows', day });
  D.cache.fail = false;
  if (d2.error || JSON.stringify(d1) !== JSON.stringify(d2)) fail('5) a failing cache broke dayRows: ' + JSON.stringify(d2).slice(0, 200));
  // 6) an answer too big for the cache (100 KB) is not kept, still answered
  const E = world(NEW, { DAY_CACHE: '15' });
  for (let r = 160; r < 600; r++) G.boxRow(E.sh, r, day, ['BIG ' + r + ' ' + 'X'.repeat(150), '1ZB' + String(r).padStart(15, '0'), '1', '2', 'UPS', 'NO INVOICE', 'Y'.repeat(200)], []);
  E.props.set('NEXT_ROW', '600');
  const e1 = E.call({ op: 'dayRows', day });
  E.call({ op: 'dayRows', day });
  if (e1.rows.length < 400 || E.lastCost.calls === 0) fail('6) a big answer: ' + e1.rows.length + ' rows, kept: ' + (E.lastCost.calls === 0));
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
