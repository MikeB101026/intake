// Owner, 10 DEC 2026: "WHEN STARTING THE NEW DAY. MAKE SURE THE FONT SIZE IS SET TO 45" (MC: the date in column B only).
// backend-v39/Code.gs: the day's date row it writes has the date in B at font size 45; H and the box rows are left alone.
// Main log and another person's log. Runs on the lib_g6 fakes (from tests/v40_backend_sep_font.js, which wanted 41).
'use strict';
const G = require('./lib_g6.js'), path = require('path'), fs = require('fs');
const NAME = 'v39_backend_sep_font'; let ok = true, why = '';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(REPO, 'backend-v39', 'Code.gs'), 'utf8');
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), y = G.daysAgo(1), cells = n => [n, '1Z00000000000000' + n.slice(0, 2), '1', '3', 'UPS', 'NO INVOICE', 'LAMP (1 TOTAL)'];
  const check = (label, be, sh, extra) => {
    const r = be.call(Object.assign({ op: 'append', checkDupes: true, rows: [{ id: 'sepfont' + label.slice(0, 1) + '01', day, cells: cells('AB ' + label.toUpperCase()) }] }, extra || {}));
    if (r.error || !r.placed || !r.placed.length) return fail(`${label}: append failed ${JSON.stringify(r).slice(0, 200)}`);
    const sep = r.placed[0].row - 1, b = sh.get(sep, 2);
    if (Object.prototype.toString.call(b) !== '[object Date]') return fail(`${label}: row ${sep} above the box is not the date row (${b})`);
    if (sh.fonts.get(sep + ',2') !== 45) fail(`${label}: the date in B${sep} has font size ${sh.fonts.get(sep + ',2')}, expected 45`);
    if (sh.fonts.get(sep + ',8') != null) fail(`${label}: H${sep}'s font was changed`);
    if (sh.fonts.get(r.placed[0].row + ',2') != null) fail(`${label}: the box row's font was changed`);
    // a second box the same day: no new date row, no font change
    const r2 = be.call(Object.assign({ op: 'append', checkDupes: true, rows: [{ id: 'sepfont' + label.slice(0, 1) + '02', day, cells: cells('CD ' + label.toUpperCase()) }] }, extra || {}));
    if (r2.error || !r2.placed || r2.placed[0].row !== r.placed[0].row + 1) fail(`${label}: the second box ${JSON.stringify(r2).slice(0, 200)}`);
    else if (sh.fonts.get(r2.placed[0].row + ',2') != null) fail(`${label}: the second box's font was changed`);
  };
  // Each log ends with yesterday's rows, so today's first box gets a new date row.
  const a = G.loadBackend({ src, props: { NEXT_ROW: '102' } }); G.fillLog(a.sh, 99, [y], 2); check('main', a, a.sh);
  const c = G.loadBackend({ src, props: { NEXT_ROW: '102', 'NEXT_ROW:MARC': '12' } }), marc = c.ss.getSheetByName('MARC');
  G.fillLog(c.sh, 99, [y], 2); G.fillLog(marc, 10, [y], 1);
  check('marc', c, marc, { token: G.device(c, 'MARC').token });
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
console.log(`${ok ? 'PASS' : 'FAIL'} ${NAME}${ok ? '' : ' ' + why}`);
process.exit(ok ? 0 : 1);
