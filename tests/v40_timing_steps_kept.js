// Step times kept in the backend (owner, Dec 9 2026: "use live to keep track"): each request's step times (op, how many
// rows/jobs, ms, t, Claude tries) are kept for 6 hours in the script cache (the last STEPS_KEEP, the printer's waits left
// out), readable with showSteps() from the editor. Times and request kinds only: no customer names, tracking numbers or codes.
const G = require('./lib_g6.js');
const NAME = 'v40_timing_steps_kept';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const day = G.today();
  const be = G.idsBackend({ props: { NEXT_ROW: '101' } }), sh = be.sh;
  G.fillLog(sh, 99, [day], 2);
  const C = (name, trk) => [name, trk, '1', '4', 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const ap = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'boxkeep01', day, cells: C('SECRETNAME', '1Z0000000000000K01') }, { id: 'boxkeep02', day, cells: C('OTHERNAME', '1Z0000000000000K02') }] });
  if (!ap.placed || ap.placed.length !== 2) fail('setup: append ' + JSON.stringify(ap).slice(0, 200));
  be.call({ op: 'printWait', wait: 1 });
  be.call({ op: 'printAdd', name: 'SECRETNAME', piece: '1 / 1', copies: 1 });
  const raw = be.ctx.CacheService.getScriptCache().get('STEPS') || '';
  let kept = [];
  try { kept = JSON.parse(raw); } catch (e) { fail('STEPS is not JSON: ' + raw.slice(0, 100)); }
  const a = kept.find(s => s.op === 'append');
  if (!a) fail('no append kept: ' + raw.slice(0, 200));
  else if (a.n !== 2 || !(a.ms >= 0) || !a.t || typeof a.at !== 'string') fail('append entry ' + JSON.stringify(a));
  if (!kept.some(s => s.op === 'printAdd')) fail('printAdd not kept');
  if (kept.some(s => /^print(Wait|Peek|Take|Done)$/.test(s.op))) fail('the printer\'s waits are kept');
  if (/SECRETNAME|OTHERNAME|1Z0000000000000K0|boxkeep/.test(raw)) fail('a name, number or box id is kept');
  for (let i = 0; i < 200; i++) be.call({ op: 'printAdd', name: 'X', piece: '1 / 1', copies: 1 });
  const n = JSON.parse(be.ctx.CacheService.getScriptCache().get('STEPS')).length;
  if (n !== be.ctx.STEPS_KEEP && n !== 150) fail('kept ' + n + ' entries, want the last 150');
  if (typeof be.ctx.showSteps !== 'function') fail('no showSteps()');
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${why}`);
process.exit(ok ? 0 : 1);
