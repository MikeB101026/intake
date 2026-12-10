// SPEED A1 (owner, Dec 9 2026): auto-send sends every box that is ready and waiting in ONE request, in order, up to
// AUTO_MAX (10) a request — before, one request per box. They go into the sheet in order (owner's "in order" choice),
// each box with its own answer (row, code, photos, label). A batch the backend refuses is never held as a whole: the
// boxes go again one at a time (until one goes in), so only a box that fails on its own would be held, as before.
// Runs on the real backend/Code.gs (v11, box codes on).
const I = require('./lib_ids.js'), R = require('./lib_loop_reads.js'), { G, L } = I;
const NAME = 'v40_speed_auto_batch';
const trk = n => 'TBA' + String(700000000000 + n);
const spec = n => G.readyBox({ id: 'auto' + n + 'x', seq: n, row: { customer: 'BOX ' + n, tracking: trk(n), shipper: 'UPS', contents: 'ITEM ' + n + ' (1 TOTAL)' } });
(async () => {
  const T = await I.open();
  const t = T.t;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const appends = (from = 0) => T.ctl.bodies.slice(from).filter(b => b.op === 'append').map(b => (b.rows || []).map(r => r.id));
  const order = () => T.sh.findRows(r => /^BOX \d+$/.test(String(r[0] || '').trim())).map(n => String(T.sh.row(n)[0]).trim());
  try {
    // 1) five boxes ready while auto-send was off; at most 3 a request here: [1 2 3] then [4 5]
    await G.seed(t, [1, 2, 3, 4, 5].map(spec));
    await G.setLs(t, { autoSend: '1' }); await t.ev('S.autoSend = true, 1'); await L.waitFor(t, 'Array.isArray(S.watch)', 10000);
    try { await t.ev('AUTO_MAX = 3, 1'); } catch (e) { fail('no AUTO_MAX'); }
    const m1 = I.mark(T);
    await t.ev('autoSend(), 1');
    await G.idle(t, 60000);
    const a1 = appends(m1);
    if (JSON.stringify(a1) !== JSON.stringify([['auto1x', 'auto2x', 'auto3x'], ['auto4x', 'auto5x']])) fail('auto-send requests: ' + JSON.stringify(a1));
    if (order().join(',') !== 'BOX 1,BOX 2,BOX 3,BOX 4,BOX 5') fail('sheet order: ' + order().join(','));
    for (const n of [1, 2, 3, 4, 5]) { const s = await I.st(t, 'auto' + n + 'x'); if (!s.row || s.state !== 'ok' || !s.rid) fail(`box ${n} not in the sheet by its code: ` + JSON.stringify(s)); }
    await I.save(T);
    for (const n of [1, 5]) { const s = await I.st(t, 'auto' + n + 'x'); if (!s.linked) fail(`box ${n}: photos not saved`); }
    // 2) a batch the backend refuses: nothing is held, they go one at a time until one goes in, then together
    await G.setLs(t, { autoSend: '0' });
    let refused = 0;
    T.ctl.hook = async (op, body) => { if (op === 'append' && (body.rows || []).length > 1 && !refused) { refused++; await L.sleep(30); return { error: 'The sheet refused this (test).' }; } };   // (a busy backend just goes again: v40_stuck_backend_busy)
    await G.seed(t, [6, 7, 8].map(spec));
    await G.setLs(t, { autoSend: '1' }); await t.ev('S.autoSend = true, 1'); await L.waitFor(t, 'Array.isArray(S.watch)', 10000);
    const m2 = I.mark(T);
    await t.ev('autoSend(), 1');
    await G.idle(t, 60000);
    const a2 = appends(m2);
    if (!refused) fail('setup: no batch was refused: ' + JSON.stringify(a2));
    if (JSON.stringify(a2) !== JSON.stringify([['auto6x', 'auto7x', 'auto8x'], ['auto6x'], ['auto7x', 'auto8x']])) fail('after a refused batch: ' + JSON.stringify(a2));
    if (order().join(',') !== 'BOX 1,BOX 2,BOX 3,BOX 4,BOX 5,BOX 6,BOX 7,BOX 8') fail('sheet order: ' + order().join(','));
    const held = await t.ev('JSON.stringify({ held: [...S.held], fails: S.autoSendFails || 0, paused: !!S.autoSendPaused, errs: allBoxes().filter(b => b.sendError).map(b => b.id) })').then(JSON.parse);
    if (held.held.length || held.fails || held.paused || held.errs.length) fail('a refused batch held boxes: ' + JSON.stringify(held));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  I.report(NAME, ok, why);
})();
