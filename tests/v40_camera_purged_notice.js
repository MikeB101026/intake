// The red "its photos were cleared from this phone, so it isn't read again" notice (recheck-3 NEW, low) is said once:
// not once per shot while + Camera is open on a purged card in the sheet (DONE says it once), and never for another
// phone's photos loading back from Drive.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_purged_notice';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    const own = G.sentBox({ id: 'own1', seq: 1, sheetRow: 100, photos: [], photosLinked: true, photosPurged: true, linkedBv: 10, createdAt: Date.now() - 9 * 86400000 });
    const other = G.sentBox({ id: 'oth1', seq: 2, sheetRow: 101, photos: [], photosLinked: true, photosPurged: true, imported: true, row: { customer: 'ANNA LEE', tracking: 'TBA222222222222' } });
    ctl.sheet.rows.push(G.sheetRowFor(own, 100), G.sheetRowFor(other, 101)); ctl.sheet.next = 102;
    await G.inject(t, [], [own, other]);
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.has("own1") && S.boxes.has("oth1")', 15000);
    await G.idle(t);
    await t.ev(`(() => { window.__notes = []; const o = notice; notice = (m, bad) => { window.__notes.push(String(m)); return o(m, bad); }; return 1; })()`);
    const cleared = () => t.ev('window.__notes.filter(m => /photos were cleared/.test(m)).length');
    // + Camera on the purged card: three shots, then DONE: one notice.
    await G.camOnCard(t, 'own1', 3);
    await t.page.waitForTimeout(400);
    if (await cleared() !== 0) fail(`notices while the camera was open: ${await cleared()}`);
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await t.page.waitForTimeout(400); await G.idle(t);
    if (await cleared() !== 1) fail(`notices after DONE: ${await cleared()} (expected 1)`);
    // Another phone's purged card: its Drive photos loading back say nothing.
    const b64 = (await L.jpeg(t.page, 'A')).toString('base64');
    await t.ev(`(async () => { for (let i = 0; i < 2; i++) { const u = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
      await attachToBox('oth1', [{ id: uid(), t: Date.now(), blob: new Blob([u], { type: 'image/jpeg' }), w: 1000, h: 400, split: false, kind: 'inside', src: 'drive' }]); } return 1; })()`);
    await t.page.waitForTimeout(400);
    if (await cleared() !== 1) fail(`notices for another phone's photos from Drive: ${await cleared() - 1}`);
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
