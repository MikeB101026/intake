// Owner, 9 DEC 2026 (speed package, print fixes 2 and 3). Fix 2: printAddMany {name, jobs: [{piece, copies}]} queues a
// box's whole set of labels in ONE request, all or nothing: each job checked as printAdd checks one (piece cleaned, copies
// 1–5), at most 99, in the order given (the laptop prints them in that order), and when the queue can't take them all none
// goes and the error says how many fit. Its answer: {ok, ids, waiting, max, printerOnline}; doGet / ping / dayRows say
// many: 1 so the app knows it is there. printAdd is unchanged for older apps. Fix 3: printWait looks at the queue every
// 0.5 s (was 1 s), still at most 20 s. Runs the real Code.gs in node (lib_g6 fakes).
const G = require('./lib_g6.js');
const NAME = 'v40_speed_print_many_backend';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const be = G.loadBackend({ props: { ID_READY: '1', NEXT_ROW: '6' } });
  G.fillLog(be.sh, 2, [G.today()], 3);
  // the flag the app checks
  const get = JSON.parse(be.ctx.__api.doGet().s), ping = be.call({ op: 'ping' }), day = be.call({ op: 'dayRows', day: G.today() });
  if (get.many !== 1 || ping.many !== 1) fail('doGet / ping do not say many: 1: ' + JSON.stringify([get.many, ping.many]));
  if (day.many !== 1 || day.rows.length !== 3) fail('dayRows answer (it carries v too) lacks many: 1: ' + JSON.stringify(day).slice(0, 120));
  if (get.v !== 11 || get.hold !== 1 || get.ids !== 1) fail('doGet lost v / ids / hold: ' + JSON.stringify(get));

  // 1) a numbered set of 12 in one request: ids in order, the queue in that order, the answer as printAdd's
  const jobs = Array.from({ length: 12 }, (_, i) => ({ piece: `${i + 1} / 12`, copies: i === 0 ? 9 : i === 1 ? 0 : 2 }));
  const r = be.call({ op: 'printAddMany', name: '  jane   doe ', jobs });
  if (!r.ok || !Array.isArray(r.ids) || r.ids.length !== 12 || new Set(r.ids).size !== 12) fail('answer: ' + JSON.stringify(r));
  if (r.waiting !== 12 || r.max !== 200 || r.printerOnline !== false) fail('waiting / max / printerOnline: ' + JSON.stringify(r));
  const q = JSON.parse(be.cache.get('printQ') || '[]');
  if (q.map(j => j.id).join() !== r.ids.join()) fail('queue order differs from the ids answered');
  if (q.map(j => j.piece).join('|') !== jobs.map(j => j.piece).join('|')) fail('pieces out of order: ' + q.map(j => j.piece).join('|'));
  if (q[0].copies !== 5 || q[1].copies !== 1 || q[2].copies !== 2) fail('copies not kept to 1–5: ' + q.slice(0, 3).map(j => j.copies));
  if (q.some(j => j.name !== 'jane doe' || j.tag !== 'MBS')) fail('name / tag: ' + JSON.stringify(q[0]));
  const taken = be.call({ op: 'printTake' }).jobs || [];
  if (taken.map(j => j.id).join() !== r.ids.join()) fail('the helper got them in another order');
  be.call({ op: 'printDone', ids: taken.map(j => j.id) });

  // 2) each job cleaned as printAdd cleans one; a device of Marc's log tags MRK
  const marc = G.device(be, 'MARC');
  const r2 = be.call({ token: marc.token, op: 'printAddMany', name: 'X', jobs: [{ piece: '1 / 2<script>', copies: '3' }, {}, null] });
  const q2 = JSON.parse(be.cache.get('printQ') || '[]');
  if (!r2.ok || q2.map(j => j.piece + ':' + j.copies + ':' + j.tag).join() !== '1 / 2:3:MRK,1 / 1:1:MRK,1 / 1:1:MRK') fail('cleaning: ' + JSON.stringify(q2.map(j => [j.piece, j.copies, j.tag])));
  be.call({ op: 'printDone', ids: q2.map(j => j.id) });

  // 3) refusals: nothing queued for any of them
  const before = be.cache.get('printQ');
  const bad = [
    [{ op: 'printAddMany', name: '', jobs: [{ piece: '1 / 1' }] }, /No customer name/],
    [{ op: 'printAddMany', name: 'A', jobs: [] }, /No labels/],
    [{ op: 'printAddMany', name: 'A' }, /No labels/],
    [{ op: 'printAddMany', name: 'A', jobs: Array.from({ length: 100 }, (_, i) => ({ piece: `${i + 1} / 100` })) }, /at most 99/],
  ];
  for (const [body, re] of bad) { const x = be.call(body); if (!x.error || !re.test(x.error) || x.ok) fail('not refused: ' + JSON.stringify(x)); }
  if (be.cache.get('printQ') !== before) fail('a refused request changed the queue');
  const r99 = be.call({ op: 'printAddMany', name: 'NINETY NINE', jobs: Array.from({ length: 99 }, (_, i) => ({ piece: `${i + 1} / 99` })) });
  if (!r99.ok || r99.ids.length !== 99) fail('99 labels refused: ' + JSON.stringify(r99).slice(0, 200));

  // 4) all or nothing: 99 waiting + 95 more = 194; 7 more don't fit (6 do), so none of the 7 go and the error says 6
  const r95 = be.call({ op: 'printAddMany', name: 'MORE', jobs: Array.from({ length: 95 }, (_, i) => ({ piece: `${i + 1} / 95` })) });
  if (!r95.ok || r95.waiting !== 194) fail('second set: ' + JSON.stringify(r95).slice(0, 200));
  const full0 = be.cache.get('printQ');
  const r7 = be.call({ op: 'printAddMany', name: 'SEVEN', jobs: Array.from({ length: 7 }, (_, i) => ({ piece: `${i + 1} / 7` })) });
  if (!r7.error || !/queue is full/i.test(r7.error) || !/only 6 more fit/.test(r7.error) || !/none of these 7/.test(r7.error)) fail('full queue: ' + JSON.stringify(r7));
  if (be.cache.get('printQ') !== full0) fail('part of a refused set was queued');
  const r6 = be.call({ op: 'printAddMany', name: 'SIX', jobs: Array.from({ length: 6 }, (_, i) => ({ piece: `${i + 1} / 6` })) });
  if (!r6.ok || r6.waiting !== 200) fail('6 that fit were refused: ' + JSON.stringify(r6).slice(0, 200));
  // jobs handed out already make room (as for printAdd): take all 200, then 50 more go and the queue stays at 200
  const all = be.call({ op: 'printTake' }).jobs || [];
  if (all.length !== 200) fail('take after filling: ' + all.length);
  const r50 = be.call({ op: 'printAddMany', name: 'AFTER', jobs: Array.from({ length: 50 }, (_, i) => ({ piece: `${i + 1} / 50` })) });
  const q3 = JSON.parse(be.cache.get('printQ') || '[]');
  if (!r50.ok || q3.length !== 200 || q3.slice(-50).some(j => j.name !== 'AFTER')) fail('room from taken jobs: ' + JSON.stringify([r50.ok, q3.length]));
  // printAdd for older apps answers as before
  be.call({ op: 'printDone', ids: q3.map(j => j.id) });
  const one = be.call({ op: 'printAdd', name: 'OLD APP', piece: '2 / 3', copies: 2 });
  if (!one.ok || typeof one.id !== 'string' || one.waiting !== 1 || one.max !== 200 || 'ids' in one) fail('printAdd changed: ' + JSON.stringify(one));

  // 5) fix 3: printWait looks every 0.5 s
  be.call({ op: 'printDone', ids: [one.id] });
  const slept = [], sleep0 = be.ctx.Utilities.sleep;
  be.ctx.Utilities.sleep = ms => { slept.push(ms); if (slept.length === 3) be.cache.put('printQ', JSON.stringify([{ id: 'late', name: 'LATE', piece: '1 / 1', copies: 1, tag: 'MBS', at: Date.now() }]), 600); };
  const w = be.call({ op: 'printWait', wait: 20 });
  be.ctx.Utilities.sleep = sleep0;
  if (!w.jobs || w.jobs.length !== 1 || w.jobs[0].id !== 'late') fail('printWait answer: ' + JSON.stringify(w));
  if (slept.length !== 3 || slept.some(ms => ms !== 500)) fail('printWait waits ' + JSON.stringify(slept) + ' ms between looks (want 500)');
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
