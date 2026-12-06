// Recheck-4 #41: iPhone stops or freezes QUICK CAM's camera when the app leaves the screen (lock, call, app switch).
// Back on screen the app only asked for the wake lock again: with the camera silent (muted) or the preview paused, each
// tap saved the frozen frame of the PREVIOUS box into the next box; with the camera stopped, every tap was refused
// ("take it again") and nothing restarted it. Now the camera is checked on return and at each tap: a paused preview
// plays again, a silent or stopped camera is started again, and no shot is taken of an old frame.
// The camera is a canvas per getUserMedia call that the test paints: RED = box 1's package, BLUE = the next package.
// No ImageCapture, as on iPhone Safari (every shot is the preview frame copied at the tap).
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_cam_revive';
async function run(mode) {
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend({}) });
  const out = { mode, problems: [] };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await t.page.evaluate(() => {
      window.__color = '#e00000'; window.__gum = 0; window.__cams = []; window.__hidden = false;
      navigator.mediaDevices.getUserMedia = async () => {
        window.__gum++;
        const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); let k = 0;
        const cam = { c, frozen: false }; window.__cams.push(cam);
        setInterval(() => { if (cam.frozen) return; g.fillStyle = window.__color; g.fillRect(0, 0, 640, 480); g.fillStyle = '#808080'; g.fillRect(k++ % 600, 0, 4, 4); }, 30);
        const s = c.captureStream(30); cam.track = s.getVideoTracks()[0]; return s;
      };
      delete window.ImageCapture;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__hidden ? 'hidden' : 'visible') });
    });
    await t.page.click('#camBtn');
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && document.querySelector("#camMsg").hidden', 10000);
    await t.page.waitForTimeout(300);
    await t.page.click('#shutter');                                          // box 1: RED
    await L.waitFor(t, 'S.photos.size >= 1', 10000);
    // the phone locks: iOS stops the camera in one of its ways, then the app is back on screen
    await t.page.evaluate(mode => {
      window.__hidden = true; document.dispatchEvent(new Event('visibilitychange'));
      const cam = window.__cams[window.__cams.length - 1], v = document.querySelector('#video');
      if (mode === 'mute') { cam.frozen = true; Object.defineProperty(cam.track, 'muted', { configurable: true, get: () => true }); cam.track.dispatchEvent(new Event('mute')); }
      if (mode === 'paused') v.pause();
      if (mode === 'ended') { cam.track.stop(); cam.track.dispatchEvent(new Event('ended')); }
    }, mode);
    await t.page.waitForTimeout(300);
    await t.page.evaluate(() => { window.__hidden = false; window.__color = '#0000e0'; document.dispatchEvent(new Event('visibilitychange')); });
    await t.page.waitForTimeout(300);
    await t.page.click('#newBoxBtn');                                        // NEXT BOX: the operator is at the next package
    await L.waitFor(t, 'allBoxes().length >= 1 && !S.current', 15000);
    try { await L.waitFor(t, 'typeof camDead !== "function" || (!CAM.revive && !camDead())', 6000); } catch (e) {}
    await t.page.waitForTimeout(300);
    for (let i = 0; i < 2; i++) { await t.page.click('#shutter'); await t.page.waitForTimeout(500); }
    try { await L.waitFor(t, 'S.photos.size >= 3', 8000); } catch (e) {}
    await t.page.waitForTimeout(500);
    out.colors = await t.ev(`(async () => {
      const out = [];
      for (const b of allBoxes().sort((a, c) => a.seq - c.seq)) for (const id of b.photos) {
        const bm = await createImageBitmap(S.photos.get(id).blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
        const g = c.getContext('2d'); g.drawImage(bm, 0, 0); const d = g.getImageData(bm.width >> 1, bm.height >> 1, 1, 1).data;
        out.push(b.seq + ':' + (d[0] > 150 && d[2] < 100 ? 'RED' : d[2] > 150 && d[0] < 100 ? 'BLUE' : 'OTHER'));
      }
      return out.join(',');
    })()`);
    out.gum = await t.page.evaluate(() => window.__gum);
    out.msg = await t.ev('document.querySelector("#camMsg").hidden ? "" : document.querySelector("#camMsg").textContent');
    if (out.colors !== '1:RED,2:BLUE,2:BLUE') out.problems.push(`photos (box:picture) ${out.colors}`);
    if (mode !== 'paused' && out.gum < 2) out.problems.push('the camera was not started again');
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) out.problems.push('page errors ' + errs.join(' | '));
  } catch (e) { out.problems.push('exception ' + (e && e.message)); }
  finally { await t.close(); }
  return out;
}
(async () => {
  let ok = true, why = '';
  for (const mode of ['mute', 'paused', 'ended']) {
    const r = await run(mode);
    if (r.problems.length) { ok = false; why += `[${mode}] ${r.problems.join('; ')} `; }
  }
  L.report(NAME, ok, why);
})();
