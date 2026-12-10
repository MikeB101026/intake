// Faster sends (9 DEC 2026), the end of the log: findEnd_ starts at the log's stored NEXT_ROW. The common case (the hint row
// empty, the row above it filled) costs ONE read of column B (the 301-row window from the row above the hint, as before:
// a row typed by hand within it moves the end, and the end decides the 3,000-row window of the repeat check, so it is not
// made smaller). Every other case falls back to the same steps as the live backend (git 14eb498, Version 18), with the
// same end, the same rows written (never over a filled row: nextFree_), the same NEXT_ROW / LAST_SEP and the same dayRows:
// rows typed by hand after the end (a few, and more than 300), the hint row and the one above it emptied (rows deleted),
// no hint at all (MARC, searched up from the bottom), a row typed below the end within the window, a row with A–G filled
// but no tracking in B at the hint, a cell of spaces, and the hint past the watch-list stop.
'use strict';
const { G, NEW, OLD, MAIN, mk, device, sheetText, stripAns } = require('./lib_v39fast.js');
const NAME = 'v39_fast_end';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
const day = G.today();
function world(src, c) {
  const be = mk(src, Object.assign({ LAST_SEP: JSON.stringify({ row: 99, day }), WATCH_START: '3000' }, c.props || {}));
  G.sepRow(be.sh, 99, day);
  for (let r = 100; r < 100 + (c.n || 50); r++) G.boxRow(be.sh, r, day, ['CUST ' + r, '1Z' + String(r).padStart(16, '0'), '1', '2', 'UPS', 'NO INVOICE', 'X'], []);
  const m = be.ss.getSheetByName('MARC');
  G.sepRow(m, 10, day);
  for (let r = 11; r < 80; r++) G.boxRow(m, r, day, ['M ' + r, 'TBA' + String(r).padStart(12, '0'), '1', '2', 'UPS', 'NO INVOICE', 'X'], []);
  for (let r = 80; r < 300; r++) { m.set(r, 3, 1); m.set(r, 6, 'NO INVOICE'); m.set(r, 8, G.dateOf(day)); }
  if (c.hand) c.hand(be);
  be.marc = device(be, 'f6e5d4c3b2a1', 'MARC');
  return be;
}
const box = (id, trk) => ({ id, day, cells: ['NEW ' + id, trk, '1', '2', 'UPS', 'NO INVOICE', 'STUFF'], print: [{ piece: '1 / 1', copies: 1 }] });
const cases = [
  { name: 'common case', props: { NEXT_ROW: '150' } },
  { name: 'rows typed after the end', props: { NEXT_ROW: '150' }, hand: be => { for (let r = 150; r < 155; r++) G.boxRow(be.sh, r, day, ['HAND ' + r, 'HANDTRK' + r + '0000', '1', '2', 'UPS', '', ''], []); } },
  { name: 'more than 300 rows typed after the end', props: { NEXT_ROW: '150' }, hand: be => { for (let r = 150; r < 520; r++) G.boxRow(be.sh, r, day, ['HAND ' + r, 'HANDTRK' + r + '0000', '1', '2', 'UPS', '', ''], []); } },
  { name: 'hint row and the row above emptied', props: { NEXT_ROW: '150' }, hand: be => { for (let r = 120; r < 150; r++) for (let c = 1; c <= 8; c++) be.sh.set(r, c, ''); } },
  { name: 'a row typed below the end, within the window', props: { NEXT_ROW: '150' }, hand: be => { G.boxRow(be.sh, 260, day, ['LOW', 'LOWTRK12345678', '1', '2', 'UPS', '', ''], []); } },
  { name: 'A–G filled at the hint but no tracking', props: { NEXT_ROW: '150' }, hand: be => { G.boxRow(be.sh, 150, day, ['NO TRK', '', '1', '2', 'UPS', '', 'X'], []); } },
  { name: 'a cell of spaces at the hint', props: { NEXT_ROW: '150' }, hand: be => { be.sh.set(150, 2, '   '); } },
  { name: 'no hint (main: from the watch list up)', props: {} },
  { name: 'hint at row 2', props: { NEXT_ROW: '2' } },
  { name: 'MARC: no hint, then the stored one', props: { NEXT_ROW: '150' }, marc: true },
  { name: 'MARC: rows typed by hand after its hint', props: { NEXT_ROW: '150', 'NEXT_ROW:MARC': '80' }, marc: true, hand: be => { const m = be.ss.getSheetByName('MARC'); for (let r = 80; r < 84; r++) { m.set(r, 1, 'MH ' + r); m.set(r, 2, 'MHTRK' + r + '00000'); } } },
];
try {
  for (const c of cases) {
    const A = world(OLD, c), B = world(NEW, c);
    const tk = be => c.marc ? { token: be.marc.token } : {};
    const reqs = [
      be => Object.assign({ op: 'dupes', trackings: [] }, tk(be)),
      be => Object.assign({ op: 'dayRows', day }, tk(be)),
      be => Object.assign({ op: 'append', checkDupes: true, rows: [box('a1', '1ZAPPEND00000000001'), box('a2', '1ZAPPEND00000000002')] }, tk(be)),
      be => Object.assign({ op: 'append', checkDupes: true, rows: [box('a3', '1ZAPPEND00000000003')] }, tk(be)),
      be => Object.assign({ op: 'dayRows', day }, tk(be)),
    ];
    for (let i = 0; i < reqs.length; i++) {
      const oa = A.call(reqs[i](A)), ob = B.call(reqs[i](B));
      if (JSON.stringify(stripAns(oa)) !== JSON.stringify(stripAns(ob))) { fail(`${c.name} #${i}: answers differ: live ${JSON.stringify(oa).slice(0, 300)} | new ${JSON.stringify(ob).slice(0, 300)}`); break; }
      if (sheetText(A) !== sheetText(B)) { fail(`${c.name} #${i}: sheets differ`); break; }
      for (const k of ['NEXT_ROW', 'NEXT_ROW:MARC', 'LAST_SEP', 'LAST_SEP:MARC']) if (A.props.get(k) !== B.props.get(k)) fail(`${c.name} #${i}: ${k} ${A.props.get(k)} vs ${B.props.get(k)}`);
      if (i === 0 && c.name === 'common case') {
        const k = B.lastCost;                 // dupes of nothing: the sheet opened, the end found, nothing else read
        if (k.getDisplayValues !== 1 || k.cells > 301) fail('common case: the end of the log cost ' + JSON.stringify(k) + ' (want one read of at most 301 cells)');
      }
    }
    if (process.exitCode) fail(c.name + ': a write broke the sheet invariant (wrote over a filled row?)');
  }
  // after a send the stored hint is the common case again: one read
  const be = world(NEW, { props: { NEXT_ROW: '150' } });
  be.call({ op: 'append', checkDupes: true, rows: [box('b1', '1ZAPPEND00000000009')] });
  be.call({ op: 'dupes', trackings: [] });
  if (be.lastCost.getDisplayValues !== 1) fail('after a send: the end of the log cost ' + JSON.stringify(be.lastCost));
  // one sheet opened per request (it was opened again for each log): a send opens it once
  let opens = 0; const real = be.ctx.SpreadsheetApp.openById;
  be.ctx.SpreadsheetApp.openById = (...a) => { if (a.length) opens++; return real(...a); };   // (Code.gs passes the sheet's id; lib_g6's own calls pass none)
  const before = opens;
  be.call({ op: 'append', checkDupes: true, rows: [box('b2', '1ZAPPEND00000000010')] });
  be.ctx.SpreadsheetApp.openById = real;
  if (opens - before !== 1) fail('a send opened the sheet ' + (opens - before) + ' times');
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
