// Review 5, Dec 8 2026 — "How many pieces?" when the box before is still on its way:
//  1) Android app: QUICK CAM tapped right after its camera's DONE, while a photo of the last box is still coming in
//     (DONE not run yet), asks how many pieces (before: no pop-up, and the next box was 1 piece, unsaid). 5 → the box the
//     next photo starts has 5; the box before (started with its NEXT BOX) is still 1 and still said after DONE.
//  2) PHOTOS asked 3, the import still waiting in the photo queue (no box yet), then QUICK CAM: not asked again, and the 3
//     is kept — the camera's PIECES shows 3, the import's box gets 3 (before: 1), + changes that box.
//  3) QUICK CAM on a box of an earlier day still in progress (touched < 2 h ago: no pop-up, PIECES shows its 4). The next
//     shot comes after the 2-hour mark: that box is finished (retireOld) and a new box of today starts — PIECES is the new
//     box's (1), and + changes the new box, never the finished one (before: PIECES 4, + made the old box 5).
// At 360 px. No page errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_prompt_late';
(async () => {
  const t = await start({ backend: L.makeBackend({}), askPieces: true });
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const asked = () => t.ev('!document.querySelector("#pcPrompt").hidden');
  const box = id => t.ev(`JSON.stringify((b => b && { id: b.id, seq: b.seq, day: b.day, pieces: b.row.pieces, n: b.photos.length })(S.boxes.get(${id})))`).then(JSON.parse);
  const camPcs = () => t.ev('(e => e && !document.querySelector("#camPcs").hidden ? e.textContent : "")(document.querySelector("#camPcN"))');
  const camReady = () => L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && !document.querySelector("#camDone").disabled', 15000);
  const closeCam = async () => { await page.click('#camDone'); await L.waitFor(t, 'document.querySelector("#cam").hidden && S.ending === 0', 15000); await page.waitForTimeout(200); };
  const nextSeq = () => t.ev('1 + Math.max(0, ...allBoxes().filter(x => x.day === TODAY()).map(x => x.seq || 0))');
  const files = async shapes => { const out = []; for (const s of shapes) out.push({ name: s + '.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(page, s) }); return out; };
  let release = () => {};
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    const held = new Promise(r => { release = r; });
    await page.route('https://native.test/**', async route => {
      const [shape, how] = new URL(route.request().url()).pathname.slice(1).replace(/\.jpg$/, '').split('-');
      if (how === 'hold') await held;
      route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'image/jpeg' }, body: await L.jpeg(page, shape) });
    });
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev('(S.autoSend = false, 1)');

    // 1) Android: QUICK CAM right after DONE, a photo of the last box still coming in
    await page.evaluate(() => { window.__opened = 0; window.AndroidIntake = { openCamera() { window.__opened++; }, shotFailed() {} }; });
    const shot = name => page.evaluate(u => window.__nativeShot(u), `https://native.test/${name}.jpg`);
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (!await asked()) throw new Error('setup: QUICK CAM (Android) did not ask for the first box');
    await page.click('#pcGo');
    const seqA = await nextSeq();
    await shot('L1'); await L.waitFor(t, 'S.current && S.boxes.get(S.current).photos.length === 1 && !(S.saving > 0)', 15000);
    await page.evaluate(() => window.__nativeNextBox());
    await shot('L2-hold');                                    // box B's photo: still coming in
    await page.evaluate(() => window.__nativeDone());
    await page.waitForTimeout(300);
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (!await asked()) fail('Android: QUICK CAM right after DONE (the last box\'s photo still coming in) did not ask how many pieces');
    else { await page.fill('#pcN', '5'); await page.click('#pcGo'); }
    if (await page.evaluate(() => window.__opened) !== 2) fail('Android: the second QUICK CAM did not open the camera: ' + await page.evaluate(() => window.__opened));
    release();
    await L.waitFor(t, 'S.saving === 0 && S.ending === 0', 20000); await page.waitForTimeout(300);
    const idB = await t.ev(`(allBoxes().find(b => b.day === TODAY() && b.seq === ${seqA + 1}) || {}).id || ''`);
    const bB = idB && await box(JSON.stringify(idB));
    if (!bB || bB.pieces !== 1 || bB.n !== 1) fail('Android: box B (started with NEXT BOX) ' + JSON.stringify(bB) + ' (want 1 piece, 1 photo)');
    const said = await t.ev(`FLAG.errs.some(e => e.key === 'pcnat:' && /^Box #${seqA + 1} was started with NEXT BOX in the Android camera/.test(e.msg))`);
    if (!said) fail(`Android: after DONE, box #${seqA + 1} (NEXT BOX, 1 piece) is not said: ` + JSON.stringify(await t.ev('FLAG.errs.map(e => e.msg)')));
    await shot('L3'); await L.waitFor(t, 'S.current && S.boxes.get(S.current).photos.length === 1 && !(S.saving > 0)', 15000);
    const bC = await box('S.current');
    if (!bC || bC.seq !== seqA + 2 || bC.pieces !== 5) fail('Android: the box after DONE (5 answered at QUICK CAM) ' + JSON.stringify(bC) + ` (want #${seqA + 2}, 5 pieces)`);
    await page.evaluate(() => window.__nativeDone());
    await L.waitIdle(t, 40000);
    await page.evaluate(() => { delete window.AndroidIntake; });

    // 2) PHOTOS 3, the import still waiting in the queue, QUICK CAM: the 3 is kept
    await t.ev('(photoJob(() => new Promise(r => { window.__holdQ = r; })), 1)');   // (a photo or tap before it, still in the queue)
    await page.click('.start label[for="pickAll"]'); await page.waitForTimeout(300);
    if (!await asked()) throw new Error('setup: PHOTOS did not ask');
    await page.fill('#pcN', '3');
    const fc = page.waitForEvent('filechooser', { timeout: 4000 });
    await page.click('#pcGo');
    await (await fc).setFiles(await files(['L4', 'A']));
    await L.waitFor(t, 'S.saving > 0', 5000);
    const before = await t.ev('S.current');
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (await asked()) { fail('QUICK CAM with the import on its way asked again'); await page.click('#pcGo'); }
    await camReady();
    const p2 = await camPcs();
    if (p2 !== '3') fail('QUICK CAM with the import (3 answered) on its way: PIECES shows ' + JSON.stringify(p2) + ' (want 3)');
    await t.ev('(window.__holdQ(), 1)');
    await L.waitFor(t, `S.saving === 0 && S.current && S.current !== ${JSON.stringify(before)} && S.boxes.get(S.current).photos.length === 2`, 20000); await page.waitForTimeout(300);
    const imp = await box('S.current');
    if (!imp || imp.pieces !== 3) fail('the import\'s box (3 answered, QUICK CAM tapped while it was on its way) ' + JSON.stringify(imp) + ' (want 3 pieces)');
    await page.click('#camPcPlus'); await page.waitForTimeout(400);
    const imp2 = await box(JSON.stringify(imp && imp.id));
    if (!imp2 || imp2.pieces !== 4) fail('+ in the camera did not change the import\'s box: ' + JSON.stringify(imp2) + ' (want 4)');
    await closeCam(); await L.waitIdle(t, 40000);

    // 3) a box of an earlier day in progress, QUICK CAM, the next shot after the 2-hour mark
    const url = 'data:image/jpeg;base64,' + (await L.jpeg(page, 'B')).toString('base64');
    await t.ev(`(window.__nativeShot(${JSON.stringify(url)}), 1)`);
    await L.waitFor(t, 'S.current && S.boxes.get(S.current).photos.length === 1 && !(S.saving > 0)', 15000);
    const old = await t.ev('S.current');
    await t.ev(`patchBox(S.current, x => { x.day = dayBefore(TODAY()); x.seq = 30; x.row.pieces = 4; }).then(() => (render(), 1))`);
    await L.waitIdle(t, 40000);
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (await asked()) { fail('setup: QUICK CAM on an earlier day\'s box in progress (touched now) asked'); await page.click('#pcGo'); }
    await camReady();
    const p3 = await camPcs(), lab3 = await t.ev('document.querySelector("#camBox").textContent');
    if (p3 !== '4' || lab3 !== 'BOX #30') fail('setup: QUICK CAM on box #30 (4 pieces) shows ' + JSON.stringify({ p3, lab3 }));
    const today = await nextSeq();
    await t.ev(`(() => { const b = S.boxes.get(${JSON.stringify(old)}), at = Date.now() - 3 * 3600000; b.updatedAt = b.createdAt = at; for (const id of b.photos) if (S.photos.get(id)) S.photos.get(id).t = at; return keepOld(b) ? 0 : 1; })()`).then(v => { if (!v) fail('setup: the old box is still kept'); });
    await page.click('#shutter');
    await t.ev('CAM.queue.then(() => 1)'); await page.waitForTimeout(300);
    const nw = await box('S.current'), o3 = await box(JSON.stringify(old));
    if (!nw || nw.id === old || nw.seq !== today || nw.n !== 1) fail('setup: the shot after the 2-hour mark did not start a new box: ' + JSON.stringify(nw));
    const p3b = await camPcs(), lab3b = await t.ev('document.querySelector("#camBox").textContent');
    if (p3b !== '1' || lab3b !== 'BOX #' + today) fail(`box #30 finished by the app, new box #${today}: the camera shows ` + JSON.stringify({ pieces: p3b, label: lab3b }) + ' (want PIECES 1)');
    await page.click('#camPcPlus'); await page.waitForTimeout(400);
    const nw2 = nw && await box(JSON.stringify(nw.id)), o3b = await box(JSON.stringify(old));
    if (!nw2 || nw2.pieces !== 2) fail('+ after box #30 was finished: the new box has ' + JSON.stringify(nw2 && nw2.pieces) + ' (want 2)');
    if (!o3 || !o3b || o3b.pieces !== 4) fail('+ after box #30 was finished changed box #30: ' + JSON.stringify(o3b && o3b.pieces) + ' (want 4)');
    await closeCam();
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { release(); await t.close(); }
  L.report(NAME, ok, why);
})();
