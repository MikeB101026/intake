// Recheck-4 #33: backend/Code.gs printAdd_ kept the label queue at 100 jobs with q.slice(-100), which cut the OLDEST
// jobs whether or not the laptop's print helper had taken them, and still answered ok. With the laptop off, a big
// numbered set after a morning of auto-printed boxes silently lost labels the phone said would print. Now a job the
// helper hasn't taken is never cut: past the limit only jobs already handed out go, and when every job is still
// waiting a new one is refused with an error (the phone shows it). Runs the real Code.gs in node (lib_g6 fakes).
const G = require('./lib_g6.js');
const NAME = 'v40_platform_print_queue';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const be = G.loadBackend();
  // 1) laptop off: 10 auto-printed boxes, then a numbered set of 99, then another 99 — more than the old 100
  const accepted = [], refused = [];
  const add = (name, piece) => { const r = be.call({ op: 'printAdd', name, piece }); (r.ok ? accepted : refused).push({ name, piece, r }); return r; };
  for (let i = 1; i <= 10; i++) add('AUTO BOX ' + i, '1 / 1');
  for (let i = 1; i <= 99; i++) add('PALLET', `${i} / 99`);
  for (let i = 1; i <= 99; i++) add('SECOND', `${i} / 99`);
  for (let i = 1; i <= 5; i++) add('LATE ' + i, '1 / 1');
  if (accepted.length < 101) fail('the queue still holds only ' + accepted.length + ' jobs');
  if (accepted.some(a => a.r.printerOnline)) fail('printer reported online although the helper never asked');
  const taken = be.call({ op: 'printTake' }).jobs || [];
  const key = j => j.name + '|' + j.piece, got = new Set(taken.map(key));
  const lost = accepted.filter(a => !got.has(key(a)));
  if (lost.length) fail(`${lost.length} labels answered ok but never reached the print helper (first: ${key(lost[0])})`);
  if (taken.length !== accepted.length) fail(`helper got ${taken.length} jobs for ${accepted.length} accepted`);
  // a job that couldn't be kept is refused with an error the phone shows, never answered ok
  for (const x of refused) if (!x.r.error || !/queue is full/i.test(x.r.error)) fail('refused job without a clear error: ' + JSON.stringify(x.r));
  if (accepted.length + refused.length !== 213) fail('setup');
  const last = accepted[accepted.length - 1];
  if (last && !(last.r.max >= 100 && last.r.waiting <= last.r.max)) fail('answer does not tell the phone the limit: ' + JSON.stringify(last.r));
  // 2) the helper has everything now (taken, not yet confirmed): new jobs make room by cutting those, oldest first
  const more = [];
  for (let i = 1; i <= 60; i++) more.push(be.call({ op: 'printAdd', name: 'AFTER', piece: `${i} / 60` }));
  if (more.some(r => !r.ok)) fail('new jobs refused although every waiting job was already handed out: ' + JSON.stringify(more.find(r => !r.ok)));
  const next = be.call({ op: 'printTake' }).jobs || [];
  if (next.length !== 60 || next.some(j => j.name !== 'AFTER')) fail('second take: ' + next.length + ' ' + JSON.stringify(next.slice(0, 2)));
  const q = JSON.parse(be.cache.get('printQ') || '[]');
  if (q.length > (last ? last.r.max : 200)) fail('queue grew past its limit: ' + q.length);
  // 3) the stored queue fits a cache value (100 KB) even with long names at the limit
  const be2 = G.loadBackend(), long = 'É'.repeat(80);
  for (let i = 0; i < 400; i++) be2.call({ op: 'printAdd', name: long, piece: `${(i % 99) + 1} / 99`, copies: 5 });
  const bytes = Buffer.byteLength(be2.cache.get('printQ') || '', 'utf8');
  if (bytes > 100 * 1024) fail('queue too big for one cache value: ' + bytes + ' bytes');
  // 4) the print helper's calls are unchanged: printDone removes confirmed jobs, printPeek counts waiting ones
  be.call({ op: 'printDone', ids: next.map(j => j.id) });
  const peek = be.call({ op: 'printPeek' });
  if (peek.n !== 0) fail('printPeek after everything was taken: ' + JSON.stringify(peek));
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
