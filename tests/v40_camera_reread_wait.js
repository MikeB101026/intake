// "Read again" on the box in progress while a photo of it is still saving (recheck-3 CAMERA): like Finish, it waits for
// that photo, so the photo stays in this box and is in its read (it made a box of its own before).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_reread_wait';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await t.ev(`(() => { window.__reads = []; const o = readBox; readBox = (id, opts) => { window.__reads.push([id, S.boxes.get(id).photos.length]); return o(id, opts); }; return 1; })()`);
    await L.slowSaves(t);
    await L.phonePhoto(t, 'L1');
    const id = await t.ev('S.current');
    await G.expand(t, id);
    await L.setSlow(t, 2000);
    await L.phonePhoto(t, 'A', false);                // still saving
    await L.waitFor(t, 'S.saving > 0', 5000);
    await t.page.click(`[data-id="${id}"] [data-act="reread"]`);
    await t.page.waitForTimeout(2500);
    await L.setSlow(t, 0);
    await L.waitIdle(t);
    const bx = await L.boxes(t), reads = await t.ev('JSON.stringify(window.__reads)').then(JSON.parse);
    if (bx.length !== 1) fail('the photo saving at Read again made a box of its own: ' + JSON.stringify(bx.map(b => [b.seq, b.n])));
    if (!bx[0] || bx[0].n !== 2) fail('photos in the box: ' + (bx[0] && bx[0].n));
    if (!reads.length || reads.some(r => r[0] === id && r[1] !== 2)) fail('the read did not have both photos: ' + JSON.stringify(reads));
    if (await t.ev('S.current') === id) fail('Read again did not finish the box in progress');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
