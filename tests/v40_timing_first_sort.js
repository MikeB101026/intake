// SAFE FIX a (owner, Dec 9 2026, "Measure + 3 safe fixes"): a box's FIRST photo is sorted at once, by itself (as v39
// sorted every photo), so a label shot first starts its read while the rest are shot — not 1.2 s after the last shot.
// The photos after it keep the batching (one sort request for the rest). The sort stays on the quick model; only the
// first photo's extra quick sort is added: the label is read once, at the same effort, and the box reads as before.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_timing_first_sort';
(async () => {
  const rec = [];
  const ctl = { hook: async (kind, ids, body) => { rec.push({ kind, ids, t: Date.now(), fast: !!body.fast, effort: body.effort, waiting: !!body.waiting }); } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev('S.autoSend = false, 1');
    await L.phonePhoto(t, 'L1');
    const tShot = Date.now();
    await L.phonePhoto(t, 'A'); await L.phonePhoto(t, 'B');
    await L.waitFor(t, '!S.sortP.size', 15000); await L.waitIdle(t); await t.page.waitForTimeout(500);
    const cls = rec.filter(r => r.kind === 'classify'), lab = rec.filter(r => r.kind === 'label');
    if (!cls.length || cls[0].ids.join() !== 'L1') fail('the first photo was not sorted by itself: ' + JSON.stringify(cls.map(r => r.ids)));
    else if (cls[0].t - tShot > 700) fail(`the first photo's sort waited ${cls[0].t - tShot} ms (the batch timer)`);
    if (cls.length !== 2 || (cls[1] && cls[1].ids.join() !== 'A,B')) fail('the photos after the first were not sorted together: ' + JSON.stringify(cls.map(r => r.ids)));
    if (lab.length !== 1) fail('label reads while shooting: ' + lab.length);
    else if (cls[1] && lab[0].t > cls[1].t) fail('the label read did not start before the rest were sorted');
    if (cls.some(r => !r.fast || r.effort !== 'low')) fail('a sort left the quick model: ' + JSON.stringify(cls));
    if (lab.some(r => r.effort !== 'medium' || r.fast)) fail('the label read changed: ' + JSON.stringify(lab));
    // Finish: nothing read twice; the box reads with all its photos
    const n = rec.length;
    await t.page.click('#curFinish');
    await L.waitIdle(t, 30000);
    const after = rec.slice(n);
    if (after.some(r => /^(label|verify|item|main|classify)$/.test(r.kind))) fail('Finish read or sorted again: ' + JSON.stringify(after.map(r => r.kind)));
    const bx = await L.boxes(t);
    if (bx.length !== 1 || bx[0].customer !== 'JOHN SMITH' || !/ALPHA SHOE/.test(bx[0].contents) || !/BRAVO SOCK/.test(bx[0].contents)) fail('box: ' + JSON.stringify(bx));
    // + Camera on a card / later photos of the box are never "the first": a second box's first photo is
    await L.phonePhoto(t, 'L2');
    const t2 = Date.now();
    await L.waitFor(t, '!S.sortP.size', 15000);
    const c2 = rec.filter(r => r.kind === 'classify').pop();
    if (!c2 || c2.ids.join() !== 'L2' || c2.t - t2 > 700) fail('the next box’s first photo was not sorted at once: ' + JSON.stringify(c2));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
