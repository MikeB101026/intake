// The round-7 build keeps sending before setup turns on codes. v11 gives it a clean row when an emptied row still
// has links. Its incremental photo save must neither inherit nor erase the previous delivery's links.
const assert = require('node:assert/strict');
const G = require('./lib_g6.js');
const NAME = 'v40_loop_links_codes_off'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today();
  const C = (name, trk) => [name, trk, '1', '4', 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const be = G.loadBackend({ props: { ID_READY: '0', NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  if (JSON.parse(be.ctx.__api.doGet().s).ids) throw new Error('setup: box codes are on');
  const p1 = G.device(be), p2 = G.device(be);
  const photo = (box, id, label, b) => ({ label, photoId: id, name: `intake ${box} ${id}.jpg`, b64: Buffer.from(b).toString('base64') });
  const linkIds = r => { const o = []; for (let c = 48; c <= 62; c++) { const m = String(sh.get(r, c) || '').match(/\/d\/([\w-]+)/); if (m) o.push(m[1]); } return o; };
  // phone 1 (round-7 build): ALMA, the log's last row, saved with two photos
  const a = (be.call({ op: 'append', token: p1.token, checkDupes: true, cv: 39, rows: [{ id: 'almabox01', day, cells: C('ALMA', '1Z0000000000000A01') }] }).placed || [])[0];
  if (!a || a.row !== 100) throw new Error('setup: ALMA: ' + JSON.stringify(a));
  const s1 = be.call({ op: 'photos', token: p1.token, row: 100, expectTracking: '1Z0000000000000A01', photos: [photo('almabox01', 'pa', 'LABEL 1', 'alma label'), photo('almabox01', 'pb', 'INSIDE 1', 'alma inside')] });
  const almaFiles = linkIds(100);
  if (s1.error || almaFiles.length !== 2) throw new Error('setup: ALMA\'s photos: ' + JSON.stringify(s1).slice(0, 200));
  sh.clearCells(100);                                                 // the office empties A–G of that row; AV–BJ stay
  const emptied = sh.rowCopy(100);
  // phone 2 (round-7 build): BRUNO uses the next clean row and saves one photo
  const b = (be.call({ op: 'append', token: p2.token, checkDupes: true, cv: 39, rows: [{ id: 'brunobox1', day, cells: C('BRUNO', '1Z0000000000000B01') }] }).placed || [])[0];
  if (!b || b.row !== 101) throw new Error('setup: BRUNO did not get the next clean row: ' + JSON.stringify(b));
  const stale0 = linkIds(b.row).filter(x => almaFiles.includes(x));
  if (stale0.length) fail(`right after BRUNO was appended, its row ${b.row} links ${stale0.length} of ALMA's files (the box emptied out of that row)`);
  const s2 = be.call({ op: 'photos', token: p2.token, row: b.row, expectTracking: '1Z0000000000000B01', photos: [photo('brunobox1', 'qa', 'LABEL 1', 'bruno label')] });
  if (s2.error) throw new Error('setup: BRUNO\'s photo: ' + s2.error);
  const links = linkIds(b.row), stale = links.filter(x => almaFiles.includes(x));
  if (stale.length) fail(`BRUNO's row ${b.row} links ${links.length} files: its own and ${stale.length} of ALMA's`);
  const pics = ((be.call({ op: 'dayRows', token: p1.token, day }).rows || []).find(r => r.row === b.row) || {}).pics || [];
  if (pics.length !== 1) fail(`dayRows gives BRUNO's row ${pics.length} photos (every phone loads them as BRUNO's)`);
  assert.deepEqual(sh.rowCopy(100), emptied, 'the codes-off send leaves both of ALMA’s links alone');
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
