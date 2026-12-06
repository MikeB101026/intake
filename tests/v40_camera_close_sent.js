// + Camera on a card already in the sheet, then Close (not DONE): the new photos go to Drive AND are read (recheck-3
// CAMERA: Close only linked them, so the row's contents never showed what they add). While the camera is open on the
// card nothing is read; the read comes once, at Close.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_close_sent';
(async () => {
  const ctl = { v: 11 };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`(() => { window.__reads = []; const o = readBox; readBox = (id, opts) => { window.__reads.push(id); return o(id, opts); }; return 1; })()`);
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    await L.waitFor(t, '!S.sortP.size');
    const id = await t.ev('S.current');
    await t.page.click('#curFinish');
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(id)}).photosLinked === true`, 20000);
    await G.idle(t);
    const reads = () => t.ev(`window.__reads.filter(x => x === ${JSON.stringify(id)}).length`);
    const r0 = await reads();
    await G.camOnCard(t, id, 2);
    await t.page.waitForTimeout(500);
    if (await reads() !== r0) fail('read while the camera was still open on the card');
    await t.page.click('#camClose');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await t.page.waitForTimeout(300);
    await G.idle(t);
    const b = await G.box(t, id);
    if (await reads() !== r0 + 1) fail(`reads after Close: ${await reads() - r0} (expected 1)`);
    if (!b.linked || b.n !== 4) fail('photos not linked after Close: ' + JSON.stringify(b));
    const contents = await t.ev(`S.boxes.get(${JSON.stringify(id)}).read && S.boxes.get(${JSON.stringify(id)}).read.at`);
    if (!contents) fail('no read recorded');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
