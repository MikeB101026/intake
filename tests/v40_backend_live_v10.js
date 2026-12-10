// Live v10 contract: MARC writes stay on MARC, cross-tab repeats include dupeInfo, and labels carry log tags.
const G = require('./lib_g6.js'), crypto = require('crypto');
const NAME = 'v40_backend_live_v10';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const day = G.today(), be = G.loadBackend({ props: { LOGS: 'MARC', 'NEXT_ROW:MARC': '101', 'LAST_SEP:MARC': JSON.stringify({ row: 100, day }), NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 100, day }) } });
  G.sepRow(be.sh, 100, day); G.sepRow(be.ss.getSheetByName('MARC'), 100, day);
  const id = '0123456789ab', secret = 'a'.repeat(64);
  be.props.set('DEV_' + id, JSON.stringify({ h: crypto.createHash('sha256').update(secret).digest('hex'), name: 'MARC phone', log: 'MARC' }));
  const linked = 'dev_' + id + '_' + secret;
  const item = { id: 'marc-box', day, cells: ['MARC CUSTOMER', '1Z999AA10123456784', '1', '4', 'UPS', 'NO INVOICE', 'TABLE (1 TOTAL)'] };
  const sent = be.call({ token: linked, op: 'append', rows: [item], checkDupes: true, cv: 39 });
  if (sent.error || sent.tab !== 'MARC' || sent.placed?.length !== 1 || !be.ss.getSheetByName('MARC').findRows(r => r[1] === item.cells[1]).length) fail('linked device did not write into MARC: ' + JSON.stringify(sent));
  if (be.sh.findRows(r => r[1] === item.cells[1]).length) fail('MARC row leaked into main tab');

  const repeat = { id: 'main-repeat', day, cells: ['MAIN CUSTOMER', item.cells[1], '1', '3', 'UPS', 'NO INVOICE', 'TABLE (1 TOTAL)'] };
  const blocked = be.call({ op: 'append', rows: [repeat], checkDupes: true, cv: 39 });
  if (!blocked.dupes || !blocked.dupeInfo || blocked.dupeInfo[item.cells[1]]?.tab !== 'MARC' || blocked.placed?.length) fail('cross-tab repeat did not return dupeInfo and refuse write: ' + JSON.stringify(blocked));

  const queuedM = be.call({ token: linked, op: 'printAdd', name: 'MARC CUSTOMER', piece: '1 / 1' });
  const queuedB = be.call({ op: 'printAdd', name: 'MAIN CUSTOMER', piece: '1 / 1' });
  const jobs = be.call({ op: 'printTake' }).jobs || [];
  if (queuedM.error || queuedB.error || jobs.find(j => j.name === 'MARC CUSTOMER')?.tag !== 'MRK' || jobs.find(j => j.name === 'MAIN CUSTOMER')?.tag !== 'MBS') fail('print tags missing: ' + JSON.stringify(jobs));
} catch (e) { fail(e.stack || e.message); }
G.report(NAME, ok, why);
