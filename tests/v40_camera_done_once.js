// Camera DONE/Close count once (recheck-3 CAMERA): + Camera on a Ready card then DONE with no new shot must not pay for a
// read (nor undo "Looks good"); a double tap on DONE while a slow save drains reads the box once; a shot tapped after
// DONE is not taken (it would land after the read, or in a new box in QUICK CAM).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_done_once';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await t.ev(`(() => { window.__reads = []; const o = readBox; readBox = (id, opts) => { window.__reads.push(id); return o(id, opts); }; return 1; })()`);
    await L.slowSaves(t);
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A'); await L.phonePhoto(t, 'B');
    const id = await t.ev('S.current');
    await t.page.click('#curFinish');
    await L.waitIdle(t);
    const reads = () => t.ev(`window.__reads.filter(x => x === ${JSON.stringify(id)}).length`);
    if (await reads() !== 1) throw new Error('setup: reads ' + await reads());
    await t.ev(`patchBox(${JSON.stringify(id)}, x => { x.ok = true; }).then(() => 1)`);   // "Looks good"
    // 1) + Camera, no shot, DONE: no read, "Looks good" kept.
    await G.expand(t, id);
    await t.page.click(`[data-id="${id}"] [data-act="cam"]`);
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await L.waitIdle(t);
    if (await reads() !== 1) fail('DONE with no new shot read the card again');
    if (!(await t.ev(`S.boxes.get(${JSON.stringify(id)}).ok`))) fail('DONE with no new shot undid Looks good');
    // 2) + Camera, one slow shot, DONE tapped twice, then the shutter: one read, with the shot; the late tap is no photo.
    await L.setSlow(t, 1500);
    await t.page.click(`[data-id="${id}"] [data-act="cam"]`);
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    await t.page.click('#shutter');
    await t.page.waitForTimeout(100);
    await t.page.click('#camDone'); await t.page.waitForTimeout(80); await t.page.click('#camDone');
    await t.page.click('#shutter');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await L.setSlow(t, 0);
    await t.ev('CAM.queue.then(() => 1)'); await t.page.waitForTimeout(300);   // a late shot would still be saving
    await L.waitIdle(t);
    const n = await t.ev(`S.boxes.get(${JSON.stringify(id)}).photos.length`);
    if (await reads() !== 2) fail(`double DONE: ${await reads() - 1} reads after the shot (expected 1)`);
    if (n !== 4) fail(`photos on the card after one shot + a tap after DONE: ${n} (expected 4)`);
    if (await t.ev('S.photos.size') !== 4) fail('a photo was saved outside the card');
    // 3) QUICK CAM: a shot, DONE, then a shutter tap while the save drains: no second box.
    await t.page.click('#camBtn');
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    await L.setSlow(t, 1500);
    await t.page.click('#shutter'); await t.page.waitForTimeout(100);
    await t.page.click('#camDone'); await t.page.waitForTimeout(80); await t.page.click('#shutter'); await t.page.click('#video');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await L.setSlow(t, 0);
    await t.ev('CAM.queue.then(() => 1)'); await t.page.waitForTimeout(300);   // a late shot would still be saving
    await L.waitIdle(t);
    const bx = await L.boxes(t);
    if (bx.length !== 2) fail('quick cam: a tap after DONE made a box of its own: ' + JSON.stringify(bx.map(b => [b.seq, b.n])));
    if (await t.ev('S.current') != null && await t.ev('S.current') !== '') fail('quick cam: a box is left in progress: ' + await t.ev('S.current'));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
