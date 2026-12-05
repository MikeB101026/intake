// printPeek requires the access code; link-start limits are isolated by caller name.
const G = require('./lib_g6.js');
const NAME = 'v40_backend_guards';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const be = G.loadBackend();
  be.call({ op: 'printAdd', name: 'Queue test' });
  const anon = be.call({ op: 'printPeek', token: '' });
  if (anon.error || anon.n !== 1) fail('anonymous printPeek should still report the queue: ' + JSON.stringify(anon));
  const afterAnon = be.call({ op: 'printAdd', name: 'After anonymous peek' });
  if (afterAnon.printerOnline) fail('anonymous printPeek made the printer look online');
  const auth = be.call({ op: 'printPeek' });
  if (auth.n !== 2) fail('authorized printPeek count mismatch: ' + JSON.stringify(auth));
  for (let i = 0; i < 10; i++) if (be.call({ op: 'pairStart', name: 'Caller A' }).error) fail('caller A limited before 10');
  if (!be.call({ op: 'pairStart', name: 'Caller A' }).error) fail('caller A exceeded limit');
  if (be.call({ op: 'pairStart', name: 'Caller B' }).error) fail('caller A consumed caller B limit');
  for (let i = 1; i < 40; i++) be.call({ op: 'pairStart', name: 'Caller ' + i });
  if (!be.call({ op: 'pairStart', name: 'Caller beyond global cap' }).error) fail('global pair-start cap was bypassed by changing device names');
  const marc = G.loadBackend({ props: { LOGS: 'MARC' } }), day = G.today(), marcSheet = marc.ss.getSheetByName('MARC');
  marcSheet.set(2, 2, G.shownDay(day));
  marcSheet.set(3, 1, 'MARC MANUAL ROW'); marcSheet.set(3, 2, '1Z1234567890123456');
  const marcRows = marc.ctx.dayRows_({ day }, { log: 'MARC' });
  if (!(marcRows.rows || []).some(r => r.row === 3)) fail('MARC hand-entered row did not inherit separator day');
  const fs = require('fs'), src = fs.readFileSync(require('path').join(process.env.REPO || require('path').resolve(__dirname, '..'), 'backend/Code.gs'), 'utf8');
  if (!/Math\.min\(20, Math\.max\(1, \+req\.wait \|\| 20\)\)/.test(src) || !/Utilities\.sleep\(1000\)/.test(src)) fail('printWait polling/cap regression');
} catch (e) { fail(e.stack || e.message); }
G.report(NAME, ok, why);
