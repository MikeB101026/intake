const G6 = require('../review/v40/testkit/lib_g6.js');
const NAME = 'v40_rows_backend_watch_range';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const be = G6.loadBackend({ props: { WATCH_RANGE: 'B9070:B9110' } });
  ['JOHN SMITH (CALL FIRST)', 'MARIA LOPEZ (CHECK ID)'].forEach((n, i) => be.sh.set(9070 + i, 2, n));
  const first = be.call({ op: 'watch' });
  if (JSON.stringify(first.names) !== JSON.stringify(['JOHN SMITH (CALL FIRST)', 'MARIA LOPEZ (CHECK ID)'])) fail('watch list did not load: ' + JSON.stringify(first));
  be.sh.insertRowsBefore(9070, 100);
  const second = be.call({ op: 'watch' }), range = be.ss.getRangeByName('WATCH_LIST');
  if (JSON.stringify(second.names) !== JSON.stringify(first.names) || !range || range.getRow() !== 9170) fail('watch list did not follow inserted rows: ' + JSON.stringify({ second, row: range && range.getRow() }));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
