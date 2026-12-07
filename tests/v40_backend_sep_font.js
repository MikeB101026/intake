// Owner, Dec 6 2026: the day's date row the backend writes must show the date in font size 41, like the separators the
// office types by hand (the app's 6 Dec row came out at 14). Main log and another person's log, codes on and off.
// Runs backend/Code.gs in node.
const G = require('./lib_g6.js');
const NAME = 'v40_backend_sep_font'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), y = G.daysAgo(1), cells = n => [n, '1Z00000000000000' + n.slice(0, 2), '1', '3', 'UPS', 'NO INVOICE', 'LAMP (1 TOTAL)'];
  const check = (label, be, sh, extra) => {
    const r = be.call(Object.assign({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'sepfont' + label.slice(0, 1) + '01', day, cells: cells('AB ' + label.toUpperCase()) }] }, extra || {}));
    if (r.error || !r.placed || !r.placed.length) return fail(`${label}: append failed ${JSON.stringify(r).slice(0, 200)}`);
    const sep = r.placed[0].row - 1, b = sh.get(sep, 2);
    if (Object.prototype.toString.call(b) !== '[object Date]') return fail(`${label}: row ${sep} above the box is not the date row (${b})`);
    const size = sh.fonts.get(sep + ',2');
    if (size !== 41) fail(`${label}: the date in B${sep} has font size ${size}, expected 41`);
    if (sh.fonts.get(r.placed[0].row + ',2') != null) fail(`${label}: the box row's font was changed`);
  };
  // Each log ends with yesterday's rows, so today's first box gets a new date row.
  const a = G.idsBackend({ props: { NEXT_ROW: '102' } }); G.fillLog(a.sh, 99, [y], 2); check('main codes on', a, a.sh);
  const b = G.loadBackend({ props: { NEXT_ROW: '102' } }); G.fillLog(b.sh, 99, [y], 2); check('main codes off', b, b.sh);
  const c = G.idsBackend({ props: { NEXT_ROW: '102', 'NEXT_ROW:MARC': '12' } }), marc = c.ss.getSheetByName('MARC');
  G.fillLog(c.sh, 99, [y], 2); G.fillLog(marc, 10, [y], 1);
  check('marc', c, marc, { token: G.device(c, 'MARC').token });
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
console.log(`${ok ? 'PASS' : 'FAIL'} ${NAME}${ok ? '' : ' ' + why}`);
process.exit(ok ? 0 : 1);
