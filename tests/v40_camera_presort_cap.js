// preSort (recheck-3 CAMERA, SPEED low): the 1.2 s sort timer restarted on every shot, so during a long burst nothing
// was sorted or read ahead until the shooting paused. Now a burst sorts every 8 photos, and photos that keep coming less
// than 1.2 s apart are still sorted 3 s after the first of them.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_presort_cap';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    const sorts = () => ctl.log.filter(x => x.kind === 'classify');
    // 1) a fast burst of 10: the first sort has 8 photos and starts before the burst ends.
    const shapes = ['L1', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    for (const s of shapes) await L.phonePhoto(t, s);
    const lastAt = Date.now();
    await L.waitFor(t, '!S.sortP.size', 15000);
    const s1 = sorts();
    if (!s1.length || s1[0].ids.length > 8) fail('burst: first sort had ' + (s1[0] && s1[0].ids.length) + ' photos');
    else if (s1[0].t > lastAt) fail('burst: nothing was sorted until the burst ended');
    if (s1.reduce((n, x) => n + x.ids.length, 0) !== 10) fail('burst: photos sorted ' + s1.map(x => x.ids.length));
    await t.page.click('#curFinish');
    await L.waitIdle(t);
    // 2) one photo every 0.9 s (never a 1.2 s pause): sorted about 3 s after the first, while still shooting.
    const n0 = sorts().length;
    for (const s of ['L2', 'A', 'B', 'C', 'D']) { await L.phonePhoto(t, s); await t.page.waitForTimeout(900); }
    const last2 = Date.now() - 900;
    await L.waitFor(t, '!S.sortP.size', 15000);
    const s2 = sorts().slice(n0);
    if (!s2.length || s2[0].t > last2) fail('slow burst: nothing was sorted until the shooting paused');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
