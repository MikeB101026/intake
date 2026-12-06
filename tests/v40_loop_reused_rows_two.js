// TEST GAP (audit of loop 1 batch 1, c6ed022): appendRows_ clears the stale photo links (AV–BJ formulas) of the rows it
// takes as free, but the only tests of it (v40_loop_reused_row_links, v40_loop_emptied_row_links) send ONE box into ONE
// emptied row. A backend that cleans only the first row of a send (getRange(L + 1, pc, 1, 15) for k rows) passes them.
// Real Code.gs, v11 with box codes. Phone 1 sends ALMA and AMOS (rows 100, 101, the log's last rows) and saves 2 photos
// of each. The office empties both rows (A–G cleared; the links far right and the hidden codes stay). Phone 2 sends BRUNO
// and BELLA in one send: the backend takes rows 100 and 101 as free and writes them there. Each saves one photo.
// Correct (the batch-1 fix: a row the backend takes as free and writes a new box into carries no other box's photo links,
// as it carries no other box's code): BRUNO's row links only BRUNO's file and BELLA's row only BELLA's, in the sheet, in
// dayRows' pics (what every phone loads as that box's photos) and in the save's linkIds.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_reused_rows_two'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const be = G.idsBackend({ props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const p1 = G.device(be), p2 = G.device(be);
  const photo = (box, id, label, b) => ({ label, photoId: id, name: `intake ${box} ${id}.jpg`, b64: Buffer.from(b).toString('base64') });
  const linkIds = r => { const o = []; for (let c = 48; c <= 62; c++) { const m = String(sh.get(r, c) || '').match(/\/d\/([\w-]+)/); if (m) o.push(m[1]); } return o; };
  // phone 1: ALMA and AMOS, sent together, each saved with two photos
  const olds = [['almabox01', 'ALMA', '1Z0000000000000A01'], ['amosbox01', 'AMOS', '1Z0000000000000A02']];
  const a = be.call({ op: 'append', token: p1.token, checkDupes: true, cv: 40, rows: olds.map(([id, n, t]) => ({ id, day, cells: C(n, t) })) }).placed || [];
  if (a.length !== 2 || a[0].row !== 100 || a[1].row !== 101) throw new Error('setup: phone 1\'s send: ' + JSON.stringify(a));
  const oldFiles = [];
  olds.forEach(([id, n, t], i) => {
    const s = be.call({ op: 'photosId', token: p1.token, stamp: a[i].stamp, tab: TAB, expect: C(n, t), photos: [photo(id, 'p' + i + 'a', 'LABEL 1', n + ' label'), photo(id, 'p' + i + 'b', 'INSIDE 1', n + ' inside')] });
    const f = (s.saved || []).map(x => x.id);
    if (!s.ok || f.length !== 2 || linkIds(a[i].row).length !== 2) throw new Error('setup: ' + n + '\'s photos: ' + JSON.stringify(s));
    oldFiles.push(...f);
  });
  // the office empties both rows' cells A–G
  sh.clearCells(100); sh.clearCells(101);
  // phone 2: BRUNO and BELLA in one send go into the two emptied rows
  const news = [['brunobox1', 'BRUNO', '1Z0000000000000B01'], ['bellabox1', 'BELLA', '1Z0000000000000B02']];
  const b = be.call({ op: 'append', token: p2.token, checkDupes: true, cv: 40, rows: news.map(([id, n, t]) => ({ id, day, cells: C(n, t) })) }).placed || [];
  if (b.length !== 2 || b[0].row !== 100 || b[1].row !== 101 || sh.id(100) !== b[0].stamp || sh.id(101) !== b[1].stamp) throw new Error('setup: phone 2\'s send did not go into the two emptied rows: ' + JSON.stringify(b));
  const shown = be.call({ op: 'dayRows', token: p1.token, day }).rows || [];
  news.forEach(([id, n, t], i) => {
    const row = b[i].row, seen = ((shown.find(r => r.bid === b[i].stamp) || {}).pics || []);
    const stale0 = linkIds(row).filter(x => oldFiles.includes(x));
    if (stale0.length) fail(`right after the send, ${n}'s row ${row} links ${stale0.length} file(s) of the box emptied out of it`);
    if (seen.some(p => oldFiles.includes(p.id))) fail(`right after the send, dayRows gave ${n}'s row ${row} ${seen.length} photos — the emptied box's`);
    const s = be.call({ op: 'photosId', token: p2.token, stamp: b[i].stamp, tab: TAB, expect: C(n, t), photos: [photo(id, 'q' + i, 'LABEL 1', n + ' label')] });
    const own = (s.saved || []).map(x => x.id);
    if (!s.ok || own.length !== 1) throw new Error('setup: ' + n + '\'s photo: ' + JSON.stringify(s));
    const links = linkIds(row), stale = links.filter(x => oldFiles.includes(x));
    if (stale.length) fail(`${n}'s row ${row} links ${links.length} files: its own ${own.length} and ${stale.length} of the box emptied out of that row`);
    if ((s.linkIds || []).some(x => oldFiles.includes(x))) fail(`the save's answer lists the emptied box's files among ${n}'s row links`);
    if (!links.includes(own[0])) fail(`${n}'s own link is missing`);
  });
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
