// SPEED (batched sort), checked through the app (it was a grep of index.html): photos shot one after another are sorted
// in ONE classify request, not one per photo — except a box's first photo, sorted at once by itself so its label read
// starts while the rest are shot (owner, Dec 9 2026); reads done ahead while the worker keeps shooting go at fast speed too
// (waiting: true — owner, Dec 9 2026; before, normal speed); "Finish this box" does not wait for the sort batch's timer:
// the last photo's sort goes at once, and its read follows that sort and is marked as the worker waiting.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_speed_batch';
(async () => {
  const T0 = Date.now(), rec = [];
  const ctl = { hook: async (kind, ids, body) => { rec.push({ kind, n: ids.length, waiting: !!body.waiting, t: Date.now() - T0 }); } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const reads = r => !/^(classify|merge|sortOne)$/.test(r.kind);
  try {
    await t.page.waitForTimeout(500);
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A'); await L.phonePhoto(t, 'B');
    await L.waitFor(t, '!S.sortP.size', 15000); await L.waitIdle(t); await t.page.waitForTimeout(500);
    const ahead = rec.slice();
    const cls = ahead.filter(r => r.kind === 'classify');
    if (cls.length !== 2 || cls[0].n !== 1 || cls[1].n !== 2) fail('3 photos shot one after another (the first at once, the other 2 together): classify requests ' + JSON.stringify(cls.map(r => r.n)));
    if (ahead.filter(reads).some(r => !r.waiting)) fail('a read done ahead while shooting did not go at fast speed: ' + JSON.stringify(ahead.filter(reads)));
    // one more photo, then Finish at once
    await L.phonePhoto(t, 'C');
    const tFinish = Date.now() - T0;
    await t.page.click('#curFinish');
    await L.waitIdle(t, 30000);
    const after = rec.filter(r => r.t >= tFinish), c2 = after.find(r => r.kind === 'classify');
    if (!c2 || c2.n !== 1) fail('the last photo was not sorted after Finish: ' + JSON.stringify(after));
    else {
      if (c2.t - tFinish > 900) fail(`Finish waited ${c2.t - tFinish} ms for the sort batch's timer`);
      const r2 = after.filter(reads);
      if (!r2.length || r2.some(r => r.t < c2.t)) fail('the read after Finish did not follow the sort: ' + JSON.stringify(after));
      if (!r2.some(r => r.waiting)) fail('the read after Finish was not marked as the worker waiting: ' + JSON.stringify(r2));
    }
    const row = (ctl.sheet.rows[0] || { cells: [] }).cells;
    if (!/CHARLIE LAMP/.test(row[6] || '') || !/ALPHA SHOE/.test(row[6] || '')) fail('the box was not read with all its photos: ' + JSON.stringify(row));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
