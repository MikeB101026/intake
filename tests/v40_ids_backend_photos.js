// Box codes (v11), photosId and updateId: the write goes to the row that carries the box's code, found inside the lock
// right before the write — after rows inserted, deleted, dragged or cut and pasted above it, or its date changed. No row
// (NO_ROW), an emptied row (CLEARED), another log (OTHER_TAB), two rows (TWO_ROWS) or a row changed past the gate (CHECK)
// writes nothing; a row moved by hand in the instant between the read and the write is said (MOVED, ROWLOG).
const G = require('./lib_g6.js');
const NAME = 'v40_ids_backend_photos'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), y = G.daysAgo(1);
  const be = G.idsBackend({ props: { NEXT_ROW: '101' } }), sh = be.sh, TAB = 'MAIN LOG (MBS)';
  G.fillLog(sh, 99, [day], 2);
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const ap = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [
    { id: 'boxstrong', day, cells: C('STRONG', '1Z0000000000000S01') }, { id: 'boxweak01', day, cells: C('WEAKLING', 'DELIVERED BY VENDOR') }] });
  const [S, W] = ap.placed;
  const expS = C('STRONG', '1Z0000000000000S01'), expW = C('WEAKLING', 'DELIVERED BY VENDOR');
  let n = 0;
  const ph = (label, id) => ({ label, photoId: id || 'p' + (++n), name: `intake boxstrong ${id || 'p' + n}.jpg`, b64: Buffer.from('jpeg' + n).toString('base64') });
  const save = (stamp, expect, extra = {}) => be.call(Object.assign({ op: 'photosId', stamp, tab: TAB, row: 0, expect, photos: [] }, extra));
  const linksAt = r => { const o = []; for (let c = 48; c < 63; c++) { const v = sh.get(r, c); if (v) o.push(String(v)); } return o; };
  const where = st => sh.findRows((x, r) => sh.id(r) === st);

  // follows its row: insert above, delete above, drag, cut and paste, date changed
  sh.insertRowsBefore(100, 2);
  let r = save(S.stamp, expS, { photos: [ph('LABEL 1', 'pa')] });
  if (!r.ok || r.row !== S.row + 2 || linksAt(S.row + 2).length !== 1) fail('did not follow an insert above: ' + JSON.stringify(r));
  sh.deleteRows(100, 3);
  const at1 = S.row - 1;
  r = save(S.stamp, expS, { photos: [ph('INSIDE 1', 'pb')] });
  if (!r.ok || r.row !== at1 || linksAt(at1).length !== 2 || (r.linkIds || []).length !== 2) fail('did not follow a delete above: ' + JSON.stringify(r));
  sh.moveRow(at1, 99);                                   // dragged above the separator
  r = save(S.stamp, expS, { photos: [ph('INSIDE 2', 'pc')] });
  if (!r.ok || r.row !== 99 || where(S.stamp)[0] !== 99) fail('did not follow a dragged row: ' + JSON.stringify(r));
  const free = sh.getLastRow() + 3;
  sh.cutRow(99, free);
  r = save(S.stamp, expS, { photos: [ph('INSIDE 3', 'pd')] });
  if (!r.ok || r.row !== free || linksAt(free).length !== 4) fail('did not follow a row cut and pasted: ' + JSON.stringify(r));
  sh.set(free, 8, G.dateOf(y));
  r = save(S.stamp, expS, { photos: [ph('INSIDE 4', 'pe')] });
  if (!r.ok || r.row !== free) fail('did not follow a date change: ' + JSON.stringify(r));

  // retry with the same photo ids: no new file, no second link
  const files = be.drive.files.size, links = linksAt(free).length;
  r = save(S.stamp, expS, { photos: [ph('INSIDE 4', 'pe')] });
  if (!r.ok || be.drive.files.size !== files || linksAt(free).length !== links) fail('a retry made a new file or a second link');

  // strong: a weight or customer typed over passes; the tracking typed over: CHECK
  sh.set(free, 4, 12); sh.set(free, 1, 'STRONG FIXED');
  r = save(S.stamp, expS, { photos: [ph('INSIDE 5', 'pf')] });
  if (!r.ok) fail('a strong box was paused by a weight / customer fix: ' + JSON.stringify(r));
  sh.set(free, 2, '1Z0000000000000X99');
  r = save(S.stamp, expS, { photos: [ph('INSIDE 6', 'pg')] });
  if (r.code !== 'CHECK' || r.row !== free || (r.cells || [])[1] !== '1Z0000000000000X99') fail('a changed tracking did not give CHECK: ' + JSON.stringify(r));
  sh.set(free, 2, '1Z0000000000000S01');

  // weak: any of A–G typed over: CHECK
  const WR = where(W.stamp)[0];
  sh.set(WR, 4, 30);
  r = save(W.stamp, expW, { photos: [ph('LABEL 1', 'w1')] });
  if (r.code !== 'CHECK' || linksAt(WR).length) fail('a weak box\'s weight fix did not give CHECK: ' + JSON.stringify(r));
  r = save(W.stamp, Object.assign([], expW, { 3: '30' }), { photos: [ph('LABEL 1', 'w1')] });
  if (!r.ok) fail('a weak box accepted with the new weight did not save: ' + JSON.stringify(r));

  // keep (a file outside the photo folder: missing), drop, a value typed into AV–BJ stays
  be.drive.files.set('NOTINFOLDER000000000001', { name: 'x.jpg', bytes: [1], folder: 'elsewhere' });
  const wl = linksAt(WR);
  sh.set(WR, 49, 'typed by hand');
  const firstId = (r.linkIds || [])[0];
  r = save(W.stamp, Object.assign([], expW, { 3: '30' }), { keep: [{ id: firstId, label: 'LABEL 1' }, { id: 'NOTINFOLDER000000000001', label: 'INSIDE 9' }], drop: [], photos: [ph('INSIDE 1', 'w2')] });
  if (!r.ok || JSON.stringify(r.missing) !== '["NOTINFOLDER000000000001"]' || sh.get(WR, 49) !== 'typed by hand' || linksAt(WR).length !== wl.length + 2) fail('keep / typed value: ' + JSON.stringify(r) + ' ' + JSON.stringify(linksAt(WR)));
  r = save(W.stamp, Object.assign([], expW, { 3: '30' }), { drop: [firstId] });
  if (!r.ok || linksAt(WR).some(f => f.includes(firstId)) || r.linkIds.includes(firstId)) fail('drop did not take the link off: ' + JSON.stringify(r));

  // refusals: OTHER_TAB, BAD_STAMP, TWO_ROWS, CLEARED, NO_ROW
  r = be.call({ op: 'photosId', stamp: W.stamp, tab: 'MARC', expect: expW, photos: [ph('X', 'x1')] });
  if (r.code !== 'OTHER_TAB') fail('another tab was not refused: ' + JSON.stringify(r));
  r = save('nope', expW, { photos: [ph('X', 'x1')] });
  if (r.code !== 'BAD_STAMP') fail('a bad code was not refused');
  sh.copyRow(WR, WR + 1);
  const files2 = be.drive.files.size;
  r = save(W.stamp, Object.assign([], expW, { 3: '30' }), { photos: [ph('X', 'x2')] });
  if (r.code !== 'TWO_ROWS' || (r.rows || []).length !== 2 || be.drive.files.size !== files2) fail('a copied row did not give TWO_ROWS before the upload: ' + JSON.stringify(r));
  sh.deleteRows(WR + 1, 1);
  sh.clearCells(WR);
  r = save(W.stamp, Object.assign([], expW, { 3: '30' }), { photos: [ph('X', 'x3')] });
  if (r.code !== 'CLEARED') fail('an emptied row did not give CLEARED: ' + JSON.stringify(r));
  sh.deleteRows(WR, 1);
  r = save(W.stamp, expW, { photos: [ph('X', 'x4')] });
  if (r.code !== 'NO_ROW') fail('a deleted row did not give NO_ROW: ' + JSON.stringify(r));

  // MOVED: a row inserted above in the instant between the lock's read and the write
  const now = where(S.stamp)[0];
  sh.set(now, 2, '1Z0000000000000S01');
  be.ss.beforeWrite = () => sh.insertRowsBefore(now, 1);
  be.invariant = false;                                  // (the write lands one row off: that is what MOVED says)
  r = save(S.stamp, expS, { photos: [ph('INSIDE 7', 'ph')] });
  be.invariant = true;
  if (r.code !== 'MOVED' || r.row !== now || !/MOVED boxstrong\.\w{4} /.test(be.props.get('ROWLOG') || '')) fail('MOVED was not said and logged: ' + JSON.stringify(r) + ' ' + be.props.get('ROWLOG'));

  // updateId: success, CHANGED, CHECK, a repeated tracking refused, MOVED, NO_ROW
  const S2 = where(S.stamp)[0], cur = () => sh.row(S2).slice(0, 7);
  const upd = (cells, expectCells, expect = expS) => be.call({ op: 'updateId', stamp: S.stamp, tab: TAB, expect, expectCells, cells });
  r = upd(Object.assign(cur(), { 3: '15' }), cur());
  if (!r.ok || r.row !== S2 || sh.row(S2)[3] !== '15' || r.cells[3] !== '15') fail('updateId did not write: ' + JSON.stringify(r));
  const seen = cur(); sh.set(S2, 5, 'FEDEX');
  r = upd(Object.assign(seen.slice(), { 3: '16' }), seen);
  if (r.code !== 'CHANGED' || (r.cells || [])[4] !== 'FEDEX' || sh.row(S2)[3] !== '15') fail('a row changed since its read did not give CHANGED: ' + JSON.stringify(r));
  r = upd(Object.assign(cur(), { 3: '16' }), cur(), C('OTHER', '1Z0000000000000Q01'));
  if (r.code !== 'CHECK') fail('updateId past the gate did not give CHECK: ' + JSON.stringify(r));
  be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'boxrepeat', day, cells: C('REPEAT', '1Z0000000000000R01') }] });
  r = upd(Object.assign(cur(), { 1: '1Z0000000000000R01' }), cur());
  if (!r.error || !r.dupes || sh.row(S2)[1] !== '1Z0000000000000S01') fail('a repeated tracking was not refused: ' + JSON.stringify(r));
  be.ss.beforeWrite = () => sh.deleteRows(S2 - 1, 1);
  be.invariant = false;
  r = upd(Object.assign(cur(), { 3: '17' }), cur());
  be.invariant = true;
  if (r.code !== 'MOVED') fail('updateId MOVED was not said: ' + JSON.stringify(r));
  sh.deleteRows(where(S.stamp)[0], 1);
  r = upd(C('STRONG', '1Z0000000000000S01'), C('STRONG', '1Z0000000000000S01'));
  if (r.code !== 'NO_ROW') fail('updateId on a deleted row did not give NO_ROW: ' + JSON.stringify(r));
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
