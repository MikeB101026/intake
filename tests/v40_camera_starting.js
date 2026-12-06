// "+ Camera" on a Ready card counts as open from the tap (recheck-3 CAMERA low): while the camera is still starting
// (getUserMedia pending) the card is not sendable, so auto-send can't send it just before its new shots arrive.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_starting';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    const id = await t.ev('S.current');
    await t.page.click('#curFinish');
    await L.waitIdle(t);
    const q = JSON.stringify(id);
    if (!(await t.ev(`sendable().some(b => b.id === ${q})`))) throw new Error('setup: card not Ready: ' + await t.ev(`viewStatus(S.boxes.get(${q}))`));
    await t.page.evaluate(() => { const md = navigator.mediaDevices, o = md.getUserMedia.bind(md); md.getUserMedia = c => new Promise(r => setTimeout(r, 2500)).then(() => o(c)); });
    await G.expand(t, id);
    await t.page.click(`[data-id="${id}"] [data-act="cam"]`);
    await t.page.waitForTimeout(300);
    if (await t.ev('!!CAM.stream')) console.log('note: the camera started early (timing)');
    if (await t.ev(`sendable().some(b => b.id === ${q})`)) fail('the card is sendable while + Camera is starting on it');
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    if (await t.ev(`sendable().some(b => b.id === ${q})`)) fail('the card is sendable while + Camera is open on it');
    await t.page.click('#camClose');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await L.waitIdle(t);
    if (!(await t.ev(`sendable().some(b => b.id === ${q})`))) fail('the card is not sendable after Close');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
