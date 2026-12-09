const G6 = require('./lib_g6.js');
const NAME = 'v40_rows_backend_old_duplicates';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G6.today(), props = { NEXT_ROW: '5003', 'NEXT_ROW:MARC': '5003', LAST_SEP: JSON.stringify({ row: 99, day }) };
  const be = G6.loadBackend({ props }), marc = be.ss.addSheet('MARC');
  const olderMain = '1Z999AA10123456784', olderMarc = '1Z999AA10123456791';
  G6.sepRow(be.sh, 99, day); G6.boxRow(be.sh, 2001, day, ['OLD MAIN', olderMain, '1', '3', 'UPS', 'NO INVOICE', 'OLD ITEM']);
  G6.boxRow(be.sh, 5002, day, ['NEW MAIN', '1Z999AA10123456807', '1', '3', 'UPS', 'NO INVOICE', 'NEW ITEM']);
  G6.sepRow(marc, 99, day); G6.boxRow(marc, 2001, day, ['OLD MARC', olderMarc, '1', '3', 'UPS', 'NO INVOICE', 'OLD ITEM']);
  G6.boxRow(marc, 5002, day, ['NEW MARC', '1Z999AA10123456814', '1', '3', 'UPS', 'NO INVOICE', 'NEW ITEM']);
  be.sh.reads.length = 0; marc.reads.length = 0;
  const r = be.call({ op: 'dupes', trackings: [olderMain, olderMarc, olderMain] });
  if (r.hits[olderMain] !== 2001 || r.info[olderMain].tab !== 'MAIN LOG (MBS)') fail('old main row was missed: ' + JSON.stringify(r));
  if (r.hits[olderMarc] !== 2001 || r.info[olderMarc].tab !== 'MARC') fail('old MARC row was missed: ' + JSON.stringify(r));
  // (9 DEC 2026: the column is read together with the search for the log's end, B2 to a little past it: still one read)
  const rangeReads = sh => sh.reads.filter(([row, n]) => row === 2 && n >= 5001).length;
  if (rangeReads(be.sh) !== 1 || rangeReads(marc) !== 1) fail('tracking column was not read once per log: ' + JSON.stringify({ main: be.sh.reads, marc: marc.reads }));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
