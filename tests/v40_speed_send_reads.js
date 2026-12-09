// Owner, 9 DEC 2026 (speed package, SEND): a v40 send took ~8.5 s a box against v39's ~4.5 s. Inside one append the
// backend read the same things again and again: the watch list's place 3 times, the spreadsheet opened 5 times, column B
// twice (the end of the log, then the repeat check), the rows around the free rows twice (finding them, then the snapshot
// before the write), the rows written twice (A–H, then the box codes). Now each is read once per request, and every check
// is still made: the repeat check over the whole column of every log, the watch-list stop, the free-row checks (photo
// links, A–G, holds), the snapshot, the read-back. A batch of 3 boxes costs what 1 box costs. Counts the Sheets calls
// of the real Code.gs in node (lib_g6 fakes), and checks that what was written is right.
const G = require('./lib_g6.js');
const NAME = 'v40_speed_send_reads';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
let cnt = null, armed = false, last = null;
const bump = k => { if (cnt) cnt[k] = (cnt[k] || 0) + 1; };
function instrument(be) {
  const R = be.sh.getRange(1, 1).constructor.prototype, S = be.sh.constructor.prototype, SS = be.ss.constructor.prototype;
  const wrap = (proto, name) => { const f = proto[name]; if (!f || f.__w) return; proto[name] = function (...a) { bump(name); return f.apply(this, a); }; proto[name].__w = 1; };
  ['getDisplayValues', 'getValues', 'getValue', 'getFormulas', 'getBackgrounds', 'getNotes', 'getNote'].forEach(n => wrap(R, n));
  ['getMaxRows', 'getLastRow'].forEach(n => wrap(S, n));
  ['getSheetByName', 'getRangeByName'].forEach(n => wrap(SS, n));
  const app = be.ctx.SpreadsheetApp, o = app.openById, fl = app.flush;
  app.openById = (...a) => { bump('openById'); return o(...a); };
  app.flush = (...a) => { const c = cnt; cnt = null; try { return fl.apply(app, a); } finally { cnt = c; } };   // (the fake's own hooks)
  const dp = be.ctx.__api.doPost;                                 // counted inside Code.gs only (not the harness's checks)
  be.ctx.__api.doPost = e => { cnt = armed ? {} : null; try { return dp(e); } finally { last = cnt; cnt = null; } };
}
const READS = ['getDisplayValues', 'getValues', 'getValue', 'getFormulas', 'getBackgrounds', 'getNotes', 'getNote'];
const reads = c => READS.reduce((n, k) => n + (c[k] || 0), 0);
function world() {
  const be = G.loadBackend({ props: { ID_READY: '1', LOGS: 'MARC' } }), sh = be.sh, day = G.today();
  G.fillLog(sh, 2, [G.daysAgo(2), G.daysAgo(1), day], 233);
  sh.set(1500, 2, 'WATCH NAME'); be.ss.setNamedRange('WATCH_LIST', sh.getRange('B1500:B1510'));
  be.props.set('NEXT_ROW', '702');
  const marc = be.ss.getSheetByName('MARC');
  G.fillLog(marc, 2, [G.daysAgo(1)], 300);
  G.boxRow(marc, 150, G.daysAgo(1), ['MARC OLD', '1Z00000000MARC0150', '1', '3', 'UPS', 'NO INVOICE', 'X']);
  be.props.set('NEXT_ROW:MARC', '303');
  instrument(be);
  return { be, day };
}
const box = (id, day, n) => ({ id, day, cells: ['CUST ' + n, '1Z' + String(900000 + n).padStart(16, '7'), '1', '2', 'UPS', 'NO INVOICE', 'STUFF'] });
function send(be, rows) { armed = true; last = null; const out = be.call({ op: 'append', checkDupes: true, cv: 40, rows }); armed = false; return { out, c: last }; }
try {
  const runs = {};
  for (const k of [1, 3]) {
    const { be, day } = world();
    const w = send(be, [box('warmbox' + k, day, 50)]).out, at = w.placed[0].row;   // (the first send also names the watch list's range)
    const rows = Array.from({ length: k }, (_, i) => box('speedbox' + k + 'n' + i, day, i));
    const { out, c } = send(be, rows);
    runs[k] = c;
    if (out.error || !out.placed || out.placed.length !== k) { fail(`${k} box(es): ` + JSON.stringify(out).slice(0, 200)); continue; }
    out.placed.forEach((p, i) => {
      const row = be.sh.row(p.row);
      if (row[0] !== 'CUST ' + i || row[1] !== rows[i].cells[1] || be.sh.id(p.row) !== p.stamp || p.stamp !== G.stampOf(rows[i].id, '')) fail(`${k} box(es): row ${p.row} holds ${JSON.stringify(row)} ${be.sh.id(p.row)}`);
    });
    if (out.placed.map(p => p.row).join() !== Array.from({ length: k }, (_, i) => at + 1 + i).join()) fail(`${k} box(es) placed at ${out.placed.map(p => p.row)} (want right after row ${at})`);
    const r = reads(c);
    if (r > 9) fail(`${k} box(es): ${r} sheet reads in one send (was 13; want 9 or fewer): ${JSON.stringify(c)}`);
    if ((c.openById || 0) > 1 || (c.getRangeByName || 0) > 1) fail(`${k} box(es): spreadsheet opened ${c.openById}x, watch list looked up ${c.getRangeByName}x (want once each)`);
    if ((c.getSheetByName || 0) > 2) fail(`${k} box(es): tabs opened ${c.getSheetByName}x (want once per log)`);
  }
  if (runs[1] && runs[3] && reads(runs[3]) !== reads(runs[1])) fail(`a batch of 3 read ${reads(runs[3])}x, 1 box ${reads(runs[1])}x (want the same)`);

  // every check is still made: a repeat in another log, a repeat inside the batch, the watch-list stop
  {
    const { be, day } = world();
    const rep = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box('repbox1', day, 1), Object.assign(box('repbox2', day, 2), { cells: ['REPEAT', '1Z00000000MARC0150', '1', '2', 'UPS', 'NO INVOICE', 'X'] })] });
    if (!rep.dupes || rep.dupes['1Z00000000MARC0150'] !== 150 || rep.dupeInfo['1Z00000000MARC0150'].tab !== 'MARC' || (rep.placed || []).length) fail('repeat in MARC not found: ' + JSON.stringify(rep).slice(0, 200));
    const old = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [Object.assign(box('repbox3', day, 3), { cells: ['REPEAT', be.sh.row(5)[1], '1', '2', 'UPS', 'NO INVOICE', 'X'] })] });
    if (!old.dupes || old.dupes[be.sh.row(5)[1]] !== 5) fail('repeat at row 5 of the main log (the top of column B) not found: ' + JSON.stringify(old).slice(0, 200));
    be.props.set('NEXT_ROW', '1498');                               // the watch list starts at 1500: 2 free rows left
    for (let r = 703; r <= 1497; r++) be.sh.set(r, 2, 'FILLED ' + r);
    const full = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box('fullbox1', day, 7), box('fullbox2', day, 8), box('fullbox3', day, 9)] });
    if (!full.error || !/watch list/.test(full.error) || be.sh.row(1500)[1] !== 'WATCH NAME') fail('the watch-list stop: ' + JSON.stringify(full).slice(0, 200));
  }
  {
    const { be, day } = world();
    // a send again with its answer lost gets its row back, not a second row (the code column is still read)
    const first = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box('againbox', day, 11)] });
    be.cache.removeAll(['sent:againbox']);
    const again = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [Object.assign(box('againbox', day, 11), { retry: true })] });
    if (!again.placed || again.placed.length !== 1 || !again.placed[0].again || again.placed[0].row !== first.placed[0].row) fail('a resent box did not get its row back: ' + JSON.stringify(again).slice(0, 200));
    if (be.sh.findRows(r => r[0] === 'CUST 11').length !== 1) fail('a resent box was written twice');
    // the next free row skips a held (red) row, a row with photo links and a filled row, and the rows written are right
    const L = first.placed[0].row;
    be.sh.paint(L + 1, 1, 62, '#ff0000');
    be.sh.set(L + 2, 48, '=HYPERLINK("https://drive.google.com/file/d/abcdefghijklmnopqrstuv/view","LABEL 1")');
    be.sh.set(L + 3, 1, 'TYPED BY HAND');
    const skip = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box('skipbox1', day, 21), box('skipbox2', day, 22)] });
    if (skip.error || skip.placed.map(p => p.row).join() !== [L + 4, L + 5].join()) fail(`rows skipped wrongly: ${JSON.stringify(skip).slice(0, 200)} (want ${L + 4}, ${L + 5})`);
  }
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
