// SAFE FIX d (owner, Dec 9 2026, "Measure + 3 safe fixes"): a photo save (photosId) doesn't START while a send is about
// to go — here a box Ready whose send waits out "the backend is busy" — so the photo save's locked part never comes just
// before the next append. The photos go right after it; none is lost. A box that looks about to go but never goes (held
// up by something else) stops holding the photos after SOON_MS. Runs on the real backend/Code.gs (v11, box codes on).
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_timing_photo_soon';
const spec = (id, n) => G.readyBox({ id, seq: n, row: { customer: 'BOX ' + n, tracking: 'TBA' + String(810000000000 + n), shipper: 'UPS', contents: 'ITEM ' + n + ' (1 TOTAL)' } });
(async () => {
  const T = await I.open();
  const t = T.t;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const seen = [];
  try {
    await G.seed(t, [spec('soona', 1), spec('soonb', 2), spec('soonc', 3), spec('soond', 4)]);
    T.ctl.hook = async (op, body) => { seen.push({ op, at: Date.now(), ids: (body.rows || []).map(r => r.id), stamp: String(body.stamp || '').split('.')[0] }); };
    await t.ev(`(S.held.add('soonc'), S.held.add('soond'), 1)`);   // (part 2's boxes wait meanwhile)
    // 1) box A is sent; its photos wait in the queue (the photo saver is held for a moment by the test)
    await t.ev('LINK.running = true, 1');
    await t.ev(`planSend([S.boxes.get('soona')]).then(() => 1)`);
    if (!(await t.ev(`LINK.q.includes('soona')`))) throw new Error('setup: box A’s photos are not queued');
    // box B is Ready and auto-send sends it next, after the backend's busy wait (as busySend leaves it)
    await t.ev(`(S.watch = Array.isArray(S.watch) ? S.watch : [], S.autoSend = true, S.busyUntil = Date.now() + 2500, clearTimeout(S.busySendT), S.busySendT = setTimeout(autoSend, 2600), 1)`);
    const next = await t.ev(`JSON.stringify(autoReady().map(x => x.id))`);
    if (next !== '["soonb"]') throw new Error('setup: auto-send would send ' + next);
    await t.ev('(LINK.running = false, runLinks(), 1)');
    await G.idle(t, 60000);
    const apB = seen.find(x => x.op === 'append' && x.ids.includes('soonb')), phA = seen.find(x => x.op === 'photosId' && x.stamp === 'soona');
    if (!apB) fail('box B was never sent');
    if (!phA) fail('box A’s photos never went');
    if (apB && phA && phA.at < apB.at) fail(`box A’s photo save started ${apB.at - phA.at} ms before box B’s send (it was about to go)`);
    // 2) a box that looks about to go but never goes (its send held up by something else) holds the photos SOON_MS at most
    await t.ev('LINK.running = true, 1');
    await t.ev(`(S.held.delete('soonc'), planSend([S.boxes.get('soonc')]).then(() => 1))`);
    await L.waitFor(t, `!!(S.boxes.get('soonc') || {}).sheetRow && !S.busy`, 20000);
    if (!(await t.ev(`LINK.q.includes('soonc') || !!(S.boxes.get('soonc') || {}).photosLinked`))) throw new Error('setup: box C’s photos are not queued');
    await t.ev(`(window.__ps = planSend, planSend = async () => {}, SOON_MS = 1500, S.held.delete('soond'), 1)`);
    const t1 = Date.now();
    await t.ev('(LINK.running = false, runLinks(), 1)');
    await L.waitFor(t, `!!(S.boxes.get('soonc') || {}).photosLinked`, 20000).catch(() => {});
    const phC = seen.find(x => x.op === 'photosId' && x.stamp === 'soonc');
    if (!phC) fail('box C’s photos never went while box D looked about to go');
    else if (phC.at - t1 > 8000) fail(`box C’s photos waited ${phC.at - t1} ms for a send that never came`);
    else if (phC.at - t1 < 1200) fail(`box C’s photos went ${phC.at - t1} ms after box D was Ready to go (no wait)`);
    await t.ev('(planSend = window.__ps, autoSend(), 1)');
    await G.idle(t, 60000);
    await I.save(T);
    for (const id of ['soona', 'soonb', 'soonc', 'soond']) {
      const s = await I.st(t, id);
      if (!s.row || !s.linked || s.savedIds.length !== s.photos || I.linksAt(T.sh, s.row).length !== s.photos) fail(`box ${id}: photos not all saved and linked: ` + JSON.stringify({ row: s.row, linked: s.linked, saved: s.savedIds.length, photos: s.photos }));
    }
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  I.report(NAME, ok, why);
})();
