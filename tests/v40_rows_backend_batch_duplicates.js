const G6 = require('../review/v40/testkit/lib_g6.js');
const NAME = 'v40_rows_backend_batch_duplicates';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G6.today(), be = G6.loadBackend({ props: { NEXT_ROW: '100' } });
  const tracking = '1Z999AA10123456784';
  const box = (id, customer) => ({ id, day, cells: [customer, tracking, '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)'] });
  const r = be.call({ op: 'append', checkDupes: true, rows: [box('a', 'JOHN SMITH'), box('b', 'MARY JONES')] });
  if (!/two boxes.*same tracking/i.test(r.error || '')) fail('same tracking batch was accepted: ' + JSON.stringify(r));
  if (be.sh.writes.length) fail('the rejected batch wrote rows: ' + JSON.stringify(be.sh.writes));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
