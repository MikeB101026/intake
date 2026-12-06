// RED (backend, append into a row emptied by hand): the new box inherits the old box's photo links.
// Phone 1 sends ALMA: row 100, the log's last row; its two photos are saved (links in AV, AW). The office decides the row
// should not be there and clears its cells A–G (the links far to the right, AV–BJ, and the hidden code stay). Phone 2
// sends BRUNO: the backend takes row 100 as free and writes BRUNO there (it replaces the stale box code in BK — but leaves
// ALMA's links). BRUNO's photo is then saved by its code: its link is added BESIDE ALMA's.
// Today: BRUNO's row shows ALMA's label and inside photos next to its own — in the sheet, in dayRows' pics (so every other
// phone's card of BRUNO loads ALMA's photos as BRUNO's) and in the linkIds the phone is told are "its row's links".
// With app v39 on the live v10 the box's own save replaced the row's links, so they never stayed.
// Correct: a row the backend takes as free and writes a new box into carries no other box's photo links (as it carries
// no other box's code): after BRUNO is appended and saved, its row links only BRUNO's files.
const G = require('./lib_g6.js');
const NAME = 'red_backend_reused_row_links'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const be = G.idsBackend({ props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const p1 = G.device(be), p2 = G.device(be);
  const photo = (box, id, label, b) => ({ label, photoId: id, name: `intake ${box} ${id}.jpg`, b64: Buffer.from(b).toString('base64') });
  const linkIds = r => { const o = []; for (let c = 48; c <= 62; c++) { const m = String(sh.get(r, c) || '').match(/\/d\/([\w-]+)/); if (m) o.push(m[1]); } return o; };
  // phone 1: ALMA, sent and saved
  const a = be.call({ op: 'append', token: p1.token, checkDupes: true, cv: 39, rows: [{ id: 'almabox01', day, cells: C('ALMA', '1Z0000000000000A01') }] }).placed[0];
  const sa = be.call({ op: 'photosId', token: p1.token, stamp: a.stamp, tab: TAB, expect: C('ALMA', '1Z0000000000000A01'), photos: [photo('almabox01', 'pa1', 'LABEL 1', 'alma label'), photo('almabox01', 'pa2', 'INSIDE 1', 'alma inside')] });
  const almaFiles = (sa.saved || []).map(x => x.id);
  if (!a || a.row !== 100 || almaFiles.length !== 2 || linkIds(100).length !== 2) throw new Error('setup: ALMA: ' + JSON.stringify([a, sa]));
  // the office empties the row's cells A–G
  sh.clearCells(100);
  // phone 2: BRUNO goes into the emptied row
  const b = be.call({ op: 'append', token: p2.token, checkDupes: true, cv: 39, rows: [{ id: 'brunobox1', day, cells: C('BRUNO', '1Z0000000000000B01') }] }).placed[0];
  if (!b || b.row !== 100 || sh.id(100) !== b.stamp) throw new Error('setup: BRUNO was not written into the emptied row: ' + JSON.stringify(b));
  const seen = ((be.call({ op: 'dayRows', token: p1.token, day }).rows || []).find(r => r.bid === b.stamp) || {}).pics || [];
  const sb = be.call({ op: 'photosId', token: p2.token, stamp: b.stamp, tab: TAB, expect: C('BRUNO', '1Z0000000000000B01'), photos: [photo('brunobox1', 'pb1', 'LABEL 1', 'bruno label')] });
  const brunoFiles = (sb.saved || []).map(x => x.id);
  if (!sb.ok || brunoFiles.length !== 1) throw new Error('setup: BRUNO\'s photo: ' + JSON.stringify(sb));
  const stale = linkIds(100).filter(id => almaFiles.includes(id));
  if (stale.length) fail(`BRUNO's row 100 links ${linkIds(100).length} files: its own ${brunoFiles.length} and ${stale.length} of ALMA's (the box emptied out of that row)`);
  if (seen.some(p => almaFiles.includes(p.id))) fail(`right after BRUNO was appended, dayRows gave its row ${seen.length} photos — ALMA's`);
  if ((sb.linkIds || []).some(id => almaFiles.includes(id))) fail('the save\'s answer lists ALMA\'s files among BRUNO\'s row links');
  if (!linkIds(100).includes(brunoFiles[0])) fail('BRUNO\'s own link is missing');
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
