// Recheck-4 #44: a photo on its way in lives only in the page's memory — while the phone's camera app is open, and
// while QUICK CAM shots wait to be saved. When iPhone reloaded the page then, those photos were gone with no notice and
// no mark on the box, which looked complete (and could go to the sheet without them). Now each one is noted first and
// cleared once stored; after such a reload the app says how many were lost and holds their box on Check for a retake.
// Closing the camera without a photo, and photos that were saved, leave nothing behind.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_lost_shots';
const noticeText = t => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent');
async function reload(t) {
  await t.page.reload({ waitUntil: 'load' });
  await t.page.waitForFunction(() => typeof window.__ev === 'function');
  await L.waitFor(t, 'S.ready', 15000);
  await t.page.waitForTimeout(400);
}
const boxInfo = (t, id) => t.ev(`JSON.stringify((b => b ? { n: b.photos.length, lost: b.lostShots || 0, reasons: reasons(b) } : null)(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
(async () => {
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend({}) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  let chooser = null;
  t.page.on('filechooser', fc => { chooser = fc; });
  const openPhoneCam = async () => { chooser = null; await t.page.locator('label[for=nativeCam]:visible').first().click(); for (let i = 0; i < 40 && !chooser; i++) await t.page.waitForTimeout(50); return chooser; };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await L.phonePhoto(t, 'L1');                                  // box 1 in progress, its label saved
    const box1 = await t.ev('S.current');
    // 0) photos that were saved leave nothing behind: a restart says nothing
    await reload(t);
    let msg = await noticeText(t), b = await boxInfo(t, box1);
    if (/NOT saved/.test(msg) || !b || b.lost) fail('false alarm after a normal photo: ' + JSON.stringify({ msg, b }));
    // 1) the phone's camera is closed without a photo: nothing is lost
    const fc = await openPhoneCam();
    if (!fc) throw new Error('setup: the camera (file chooser) did not open');
    await fc.setFiles([]);
    await t.page.waitForTimeout(300);
    await reload(t);
    msg = await noticeText(t); b = await boxInfo(t, box1);
    if (/NOT saved/.test(msg) || b.lost) fail('false alarm after the camera closed without a photo: ' + JSON.stringify({ msg, b }));
    // 2) iPhone drops the page while its camera app is open (the photo comes back into a reloaded page)
    if (!await openPhoneCam()) throw new Error('setup: camera did not open again');
    await t.page.waitForTimeout(300);
    await reload(t);
    msg = await noticeText(t); b = await boxInfo(t, box1);
    if (!/NOT saved/.test(msg) || !/#1/.test(msg)) fail('no notice for the photo lost with the camera open: "' + msg + '"');
    if (!b || b.lost !== 1 || !b.reasons.some(r => /didn’t arrive/.test(r))) fail('box not held for the lost photo: ' + JSON.stringify(b));
    // ...and only once: the next start says nothing more
    await reload(t);
    msg = await noticeText(t); b = await boxInfo(t, box1);
    if (/NOT saved/.test(msg) || b.lost !== 1) fail('the lost photo was reported again: ' + JSON.stringify({ msg, b }));
    // 3) QUICK CAM: three shots still waiting to be saved when the page reloads
    await t.page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); let k = 0;
      setInterval(() => { g.fillStyle = '#c08040'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#808080'; g.fillRect(k++ % 600, 0, 4, 4); }, 30);
      navigator.mediaDevices.getUserMedia = async () => c.captureStream(30);
      delete window.ImageCapture;
    });
    await L.slowSaves(t); await L.setSlow(t, 4000);
    await t.page.click('#camBtn');
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && document.querySelector("#camMsg").hidden', 10000);
    await t.page.waitForTimeout(300);
    for (let i = 0; i < 3; i++) { await t.page.click('#shutter'); await t.page.waitForTimeout(150); }
    const n0 = await t.ev('S.photos.size');
    await reload(t);
    msg = await noticeText(t); b = await boxInfo(t, box1);
    if (!/3 photos were/.test(msg)) fail('no notice for 3 QUICK CAM shots lost in the reload: "' + msg + '"');
    if (!b || b.lost !== 4) fail('QUICK CAM shots lost: box not marked (expected 4 lost in all): ' + JSON.stringify(b));
    if (b && b.n !== n0) fail('setup: photos changed ' + n0 + ' → ' + b.n);
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
