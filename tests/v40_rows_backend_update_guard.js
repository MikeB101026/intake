const G6 = require('../review/v40/testkit/lib_g6.js');
const NAME = 'v40_rows_backend_update_guard';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G6.today(), be = G6.loadBackend(), tracking = '1Z999AA10123456784';
  const sent = ['JOHN SMITH', tracking, '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)'];
  G6.boxRow(be.sh, 101, day, sent); be.sh.set(101, 4, '31');
  const next = [...sent]; next[6] = 'SHOES (2 TOTAL)';
  const stale = be.call({ op: 'update', row: 101, expectTracking: tracking, expectCells: sent, cells: next });
  if (!/changed while it was being checked/i.test(stale.error || '')) fail('a stale review was allowed to write: ' + JSON.stringify(stale));
  if (be.sh.getRange(101, 4).getDisplayValue() !== '31' || be.sh.getRange(101, 7).getDisplayValue() !== sent[6]) fail('the rejected update changed the live row');
  const live = be.sh.getRange(101, 1, 1, 7).getDisplayValues()[0]; next[3] = live[3];
  const fresh = be.call({ op: 'update', row: 101, expectTracking: tracking, expectCells: live, cells: next });
  if (!fresh.ok || be.sh.getRange(101, 4).getDisplayValue() !== '31' || be.sh.getRange(101, 7).getDisplayValue() !== next[6]) fail('a checked update did not preserve the hand edit: ' + JSON.stringify(fresh));
  G6.boxRow(be.sh, 102, day, sent);
  const legacy = be.call({ op: 'update', row: 102, expectTracking: tracking, cells: next });
  if (!legacy.ok || be.sh.getRange(102, 7).getDisplayValue() !== next[6]) fail('old request shape changed: ' + JSON.stringify(legacy));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
