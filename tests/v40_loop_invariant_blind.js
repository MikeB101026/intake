// HARNESS (lens: tests, question 4): is the invariant of tests/lib_g6.js blind? ("a write op changes no row but the one
// it answers, the rows it placed and separator rows; the answered row carries the request's box code" — DONE-FIX-8 says
// it runs on every test that uses Code.gs.) Each case below runs backend/Code.gs with ONE wrong write planted in memory
// (a text replace of the source handed to lib_g6.loadBackend — nothing on disk changes), does what a phone and the
// office really do, shows that the wrong write really happened, and then asks one thing: did the invariant say so
// (be.violations)? It must, in every case. Today it is silent in all five:
//  A. a photo save written by a row number read BEFORE the upload, a row inserted above meanwhile: the links land on
//     another phone's row and the answer is MOVED naming that row — a row named by a refusal may change, and a request
//     during which the sheet was edited by hand is not judged at all;
//  B. a sheet check (dayRows) that takes a box code off a row: only the six write ops are watched;
//  C. a v39 photo save by row number from a phone linked to MARC's log landing in the MAIN log: a v39 answer names no
//     tab, so that row number may change in any tab;
//  D. "Send as a new row" leaving the box's old code on the emptied row: one code on two rows is never counted;
//  E. a photo save that also rewrites A–G of its own row: any cell of an answered row may change.
const fs = require('fs'), path = require('path');
const G = require('./lib_g6.js');
const NAME = 'v40_loop_invariant_blind'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const SRC = fs.readFileSync(path.join(process.env.REPO || path.resolve(__dirname, '..'), 'backend/Code.gs'), 'utf8');
const plant = (...pairs) => { let s = SRC; for (const [a, b] of pairs) { if (s.split(a).length !== 2) throw new Error('setup: Code.gs no longer has ' + JSON.stringify(a.slice(0, 60))); s = s.replace(a, () => b); } return s; };
const quiet = fn => { const log = console.log; console.log = () => {}; try { return fn(); } finally { console.log = log; process.exitCode = 0; } };   // (the invariant's own FAIL lines are counted, not printed)
const day = G.today(), TAB = 'MAIN LOG (MBS)';
const mk = (src, props = {}) => { const be = G.loadBackend({ src, props: Object.assign({ ID_READY: '1', NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) }, props) }); G.sepRow(be.sh, 99, day); return be; };
const links = (sh, r) => { const o = []; for (let c = 48; c < 63; c++) { const v = sh.get(r, c); if (v) o.push(String(v)); } return o; };
const photo = (box, i) => ({ label: 'LABEL ' + i, photoId: box + 'p' + i, name: `intake ${box} ${box}p${i}.jpg`, b64: Buffer.from(box + i).toString('base64') });
const twin = ['ACME STORE', 'DELIVERED BY ACME', '1', '12', 'ACME', 'NO INVOICE', 'CARTON OF TILES (1 TOTAL)'];
const num = n => ['JOHN SMITH', '1Z000000000000' + n, '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)'];
try {
  quiet(() => {
    // A. the row found before the upload is the row written
    {
      const be = mk(plant(["  oneRow_(sh, tab, stamp);     ", "  const R_pre = oneRow_(sh, tab, stamp);     "], ["    const R = oneRow_(sh, tab, stamp), live = sh.getRange(R, 1, 1, 8).getDisplayValues()[0];\n    tick_('check');\n    if (empty_(live, tab)) refuse_('CLEARED'", "    const R = (oneRow_(sh, tab, stamp), R_pre), live = sh.getRange(R, 1, 1, 8).getDisplayValues()[0];\n    tick_('check');\n    if (empty_(live, tab)) refuse_('CLEARED'"].map(x => x.replace(/\n/g, SRC.includes('\r\n') ? '\r\n' : '\n'))));
      const sh = be.sh, other = G.device(be);
      const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 39, rows: [{ id: 'otherbox1', day, cells: twin }] }).placed[0];
      const m = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox01', day, cells: twin }] }).placed[0];
      let armed = true; const getFolder = be.drive.getFolderById;
      be.ctx.DriveApp.getFolderById = id => { const f = getFolder(id), cf = f.createFile; f.createFile = b => { const h = cf(b); if (armed) { armed = false; sh.insertRowsBefore(100, 1); } return h; }; return f; };
      const n0 = be.violations.length;
      const r = be.call({ op: 'photosId', stamp: m.stamp, tab: TAB, row: m.row, expect: twin, photos: [photo('minebox01', 1)] });
      const otherRow = sh.findRows((x, n) => sh.id(n) === o.stamp)[0];
      if (!links(sh, otherRow).length) throw new Error('setup A: the planted save did not land on the other phone\'s row: ' + JSON.stringify(r));
      if (be.violations.length === n0) fail(`A: a photo save put its links on another phone's row ${otherRow} (answer: ${r.code || 'ok'} row ${r.row}) and the invariant said nothing`);
    }
    // B. a sheet check that writes
    {
      const be = mk(plant(["function dayRows_(req, who) {", "function dayRows_(req, who) {\n  if (ids_()) { const t0 = tabOf_(who), s0 = sheetOf_(t0); readIds_(s0, t0).forEach((v, i) => { if (v && empty_(s0.getRange(i + 2, 1, 1, 8).getDisplayValues()[0], t0)) s0.getRange(i + 2, idCol_()).setValue(''); }); }"]));
      const sh = be.sh, a = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox02', day, cells: num('0A01') }] }).placed[0];
      for (let c = 1; c <= 7; c++) sh.set(a.row, c, '');           // the office empties A:G (its code stays: Undo brings the row back)
      const n0 = be.violations.length;
      be.call({ op: 'dayRows', day });
      if (sh.id(a.row)) throw new Error('setup B: the planted sheet check wrote nothing');
      if (be.violations.length === n0) fail(`B: a sheet check (dayRows) took the box code off row ${a.row} and the invariant said nothing`);
    }
    // C. a v39 save from MARC's phone lands in the main log
    {
      const be = mk(plant(["  const sh = sheetOf_(tabOf_(who));\n".replace(/\n/g, SRC.includes('\r\n') ? '\r\n' : '\n'), "  const sh = sheet_();\n"]), { LOGS: 'MARC', 'NEXT_ROW:MARC': '100' });
      const sh = be.sh, marc = be.ss.getSheetByName('MARC'), dev = G.device(be, 'MARC');
      G.sepRow(marc, 99, day);
      const a = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'mainbox03', day, cells: num('0C01') }] }).placed[0];        // the main log's row 100
      const b = be.call({ op: 'append', token: dev.token, checkDupes: true, cv: 39, rows: [{ id: 'marcbox03', day, cells: num('0C01').map((v, i) => i === 1 ? '1Z0000000000000C02' : v) }] }).placed[0];
      if (a.row !== b.row) throw new Error('setup C: rows ' + a.row + ' / ' + b.row);
      sh.set(a.row, 2, '1Z0000000000000C02'); sh.set(a.row, 63, '');   // (the main log's row at that number: same tracking typed by hand, no code)
      const n0 = be.violations.length;
      const r = be.call({ op: 'photos', token: dev.token, row: b.row, expectTracking: '1Z0000000000000C02', photos: [{ label: 'LABEL 1', name: 'x.jpg', b64: 'eA==' }] });
      if (!links(sh, a.row).length || links(marc, b.row).length) throw new Error('setup C: the planted v39 save did not land in the main log: ' + JSON.stringify(r));
      if (be.violations.length === n0) fail(`C: a v39 photo save from a phone of MARC's log wrote row ${a.row} of ${TAB} and the invariant said nothing`);
    }
    // D. one code on two rows
    {
      // The fresh path now shares its code clear with other retry paths. Bypass only that clear for a fresh send.
      const freshClear = "if (!r.fresh && !old && !(mine && p.pend)) { gone.push(id); return false; }\n      sh.getRange(n, col).setValue('');";
      const be = mk(plant([freshClear.replace(/\n/g, SRC.includes('\r\n') ? '\r\n' : '\n'), freshClear.replace("sh.getRange(n, col).setValue('');", "if (r.fresh) return true;\n      sh.getRange(n, col).setValue('');")]));
      const sh = be.sh, a = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox04', day, cells: num('0D01') }] }).placed[0];
      be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'laterbox4', day, cells: num('0D02') }] });
      for (let c = 1; c <= 7; c++) sh.set(a.row, c, '');
      const n0 = be.violations.length;
      be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox04', day, cells: num('0D01'), retry: true, fresh: true }] });
      const rows = sh.findRows((x, n) => sh.id(n) === a.stamp);
      if (rows.length !== 2) throw new Error('setup D: the code is on rows ' + JSON.stringify(rows));
      if (be.violations.length === n0) fail(`D: an append left one box code on two rows (${rows.join(', ')}) and the invariant said nothing`);
    }
    // E. a photo save that rewrites A–G of its own row
    {
      const be = mk(plant(["    changed.forEach(i => sh.getRange(R, col + i).setValue(cells[i]));\n    SpreadsheetApp.flush();\n    tick_('write');\n    moved_(sh, R, stamp, 'written');\n    const linkIds".replace(/\n/g, SRC.includes('\r\n') ? '\r\n' : '\n'), "    changed.forEach(i => sh.getRange(R, col + i).setValue(cells[i]));\n    sh.getRange(R, 1, 1, 7).setValues([expect]);\n    SpreadsheetApp.flush();\n    tick_('write');\n    moved_(sh, R, stamp, 'written');\n    const linkIds"]));
      const sh = be.sh, a = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox05', day, cells: num('0E01') }] }).placed[0];
      sh.set(a.row, 4, 9); sh.set(a.row, 1, 'JOHN SMYTHE');          // the office fixes the weight and the name by hand
      const n0 = be.violations.length;
      const r = be.call({ op: 'photosId', stamp: a.stamp, tab: TAB, row: a.row, expect: num('0E01'), photos: [photo('minebox05', 1)] });
      if (!r.ok || sh.row(a.row)[0] !== 'JOHN SMITH') throw new Error('setup E: the planted save did not rewrite A–G: ' + JSON.stringify(sh.row(a.row)));
      if (be.violations.length === n0) fail(`E: a photo save wrote over the office's fix in A–G of row ${a.row} and the invariant said nothing`);
    }
  });
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
