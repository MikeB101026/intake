// printPeek requires the access code; link-start limits are isolated by caller name.
const G = require('./lib_g6.js');
const NAME = 'v40_backend_guards';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const be = G.loadBackend();
  be.call({ op: 'printAdd', name: 'Queue test' });
  const anon = be.call({ op: 'printPeek', token: '' });
  const afterAnon = be.call({ op: 'printAdd', name: 'After anonymous peek' });
  if (afterAnon.printerOnline) fail('anonymous printPeek made the printer look online');
  const auth = be.call({ op: 'printPeek' });
  if (!anon.error || anon.n != null || auth.n !== 2) fail('printPeek auth/count mismatch: ' + JSON.stringify({ anon, auth }));
  for (let i = 0; i < 10; i++) if (be.call({ op: 'pairStart', name: 'Caller A' }).error) fail('caller A limited before 10');
  if (!be.call({ op: 'pairStart', name: 'Caller A' }).error) fail('caller A exceeded limit');
  if (be.call({ op: 'pairStart', name: 'Caller B' }).error) fail('caller A consumed caller B limit');
  const fs = require('fs'), src = fs.readFileSync(require('path').join(process.env.REPO || require('path').resolve(__dirname, '..'), 'backend/Code.gs'), 'utf8');
  if (!/Math\.min\(20, Math\.max\(1, \+req\.wait \|\| 20\)\)/.test(src) || !/Utilities\.sleep\(1000\)/.test(src)) fail('printWait polling/cap regression');
} catch (e) { fail(e.stack || e.message); }
G.report(NAME, ok, why);
