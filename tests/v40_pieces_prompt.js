// Owner, Dec 8 2026: "I ALSO WANT A SECTION FOR PIECE COUNT CAN BE ENTERED BEFORE HAND SO THE AMOUNT OF BOXES CAN BE
// UPDATED LIKE THAT IF NEED BE, I WOULD PREFER TO BE PROMPTED THIS." A tap that starts a new box asks "How many pieces?"
// (− 1 +, typed allowed, 1–999, 1 picked so one tap on OK goes on) and the box made next takes it as its Pieces.
//  1) QUICK CAM: asked before the camera opens (at 360 px, light and dark); + + OK → the box shot is 3 pieces.
//  2) The camera's NEXT BOX (review 4): no pop-up over the camera — PIECES − N + in its top bar is 1 again and blinks;
//     + + + → the next box is 4 pieces.
//  3) NEXT BOX, then a shot (volume key): the shot starts the box at once (1 piece); + is then that box's count at once
//     (2). 4) NEXT BOX, +, NEXT BOX again before a shot → 1 piece. DONE: every photo in its box, none lost.
//  5) PHONE CAMERA on the main screen: asked, one tap on OK opens the phone's camera (1 piece); + NEXT PHOTO and PHONE
//     CAMERA again while the box is in progress don't ask (same box). 6) The bar's PHONE CAMERA: 2 pieces.
//  7) PHOTOS: asked, Cancel (review 3: a real Cancel) opens nothing and makes no box; asked again, OK opens the gallery
//     (1 piece). No page errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_prompt';
const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
(async () => {
  const ctl = {};
  const t = await start({ backend: L.makeBackend(ctl), askPieces: true });
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const asked = () => t.ev('!document.querySelector("#pcPrompt").hidden');
  const camOpen = () => t.ev('!document.querySelector("#cam").hidden');
  const cur = () => t.ev('JSON.stringify((b => b ? { id: b.id, seq: b.seq, pieces: b.row.pieces, n: b.photos.length } : null)(S.boxes.get(S.current)))').then(JSON.parse);
  const camReady = () => L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
  const saved = () => t.ev('CAM.queue.then(() => 1)').then(() => page.waitForTimeout(200));
  const shotCam = async () => { await page.click('#shutter'); await saved(); };
  const files = async shapes => { const out = []; for (const s of shapes) out.push({ name: s + '.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(page, s) }); return out; };
  // a tap that should open the phone's camera or gallery: the file picker it opens gets these photos (null: it must not open)
  const picks = async (tap, shapes) => {
    const fc = page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null);
    await tap();
    const chooser = await fc;
    if (!chooser) return false;
    const n = await t.ev('S.photos.size');
    await chooser.setFiles(await files(shapes));
    await page.waitForFunction(([n, k]) => window.__ev('S.photos.size') >= n + k && !(window.__ev('S.saving') > 0), [n, shapes.length], { timeout: 20000, polling: 50 });
    await page.waitForTimeout(200);
    return true;
  };
  const finish = async () => { await page.click('#curFinish'); await L.waitIdle(t, 40000); };
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev('S.autoSend = false, 1');

    // 1) QUICK CAM: asked first; 3 → the box shot is 3 pieces
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (!await asked()) throw new Error('QUICK CAM did not ask how many pieces');
    if (await camOpen()) fail('the camera opened before the piece count was answered');
    const look = await t.ev(`(() => ({ title: document.querySelector('#pcTitle').textContent, name: document.querySelector('#pcName').textContent, n: document.querySelector('#pcN').value,
      focus: document.activeElement && document.activeElement.id, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      out: ['#pcMinus', '#pcPlus', '#pcN', '#pcGo', '#pcCancel'].filter(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.width < 40 || r.height < 40; }) }))()`);
    if (look.title !== 'How many pieces?' || look.n !== '1' || !/^Box #1\b/.test(look.name)) fail('the pop-up: ' + JSON.stringify(look));
    if (look.focus === 'pcN') fail('the number box has the focus (the phone keyboard would cover the pop-up)');
    if (look.wide || look.out.length) fail('at 360 px the pop-up does not fit: ' + JSON.stringify(look));
    for (const scheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(50);
      const c = await t.ev(`(() => { const n = getComputedStyle(document.querySelector('#pcN')), p = getComputedStyle(document.querySelector('#pcPrompt .pp-in')), go = getComputedStyle(document.querySelector('#pcGo'));
        return { n: [n.color, n.backgroundColor], p: [p.color, p.backgroundColor], go: [go.color, go.backgroundColor] }; })()`);
      for (const k of ['n', 'p', 'go']) if (contrast(rgb(c[k][0]), rgb(c[k][1])) < 4.5) fail(`${scheme}: the pop-up's ${k} is hard to read: ${c[k].join(' on ')}`);
    }
    await page.click('#pcPlus'); await page.click('#pcPlus');
    if (await page.inputValue('#pcN') !== '3') fail('+ + did not make 3: ' + await page.inputValue('#pcN'));
    await page.click('#pcGo');
    await camReady();
    if (await asked()) fail('the pop-up stayed up after OK');
    await shotCam(); await shotCam();
    const a = await cur();
    if (!a || a.pieces !== 3 || a.n !== 2) fail('QUICK CAM box: ' + JSON.stringify(a) + ' (want 3 pieces, 2 photos)');

    // 2) NEXT BOX: no pop-up over the camera; PIECES in its top bar is 1 again and blinks; + + + → the next box is 4 pieces
    await page.click('#newBoxBtn'); await page.waitForTimeout(100);
    if (await asked()) fail('NEXT BOX opened "How many pieces?" over the camera');
    const nx = await t.ev(`(() => ({ n: (e => e && e.textContent)(document.querySelector('#camPcN')), ask: !!document.querySelector('#camPcs.ask'), cam: !document.querySelector('#cam').hidden, box: document.querySelector('#camBox').textContent }))()`);
    if (nx.n !== '1' || !nx.ask || !nx.cam || nx.box !== 'BOX #2') fail('NEXT BOX: the camera\'s PIECES ' + JSON.stringify(nx) + ' (want 1, blinking, next to BOX #2)');
    for (let i = 0; i < 3; i++) await page.click('#camPcPlus');
    if (await t.ev('S.current')) fail('NEXT BOX: a box is still in progress before the next shot');
    await shotCam();
    const b = await cur();
    if (!b || b.id === a.id || b.pieces !== 4 || b.n !== 1) fail('box after NEXT BOX (+ + + in the camera): ' + JSON.stringify(b));

    // 3) NEXT BOX, a shot (volume key): the photo starts the box at once (1 piece); + then is that box's count at once
    await page.click('#newBoxBtn');
    await page.evaluate(() => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'AudioVolumeUp', bubbles: true, cancelable: true })));   // (Playwright has no volume keys)
    await saved();
    const c0 = await cur();
    if (!c0 || c0.id === b.id || c0.n !== 1 || c0.pieces !== 1) fail('a shot right after NEXT BOX was not saved in a new box of 1 piece: ' + JSON.stringify(c0));
    await page.click('#camPcPlus');
    await L.waitFor(t, 'S.boxes.get(S.current) && S.boxes.get(S.current).row.pieces === 2', 5000).catch(() => {});
    await shotCam();
    const c = await cur();
    if (!c || !c0 || c.id !== c0.id || c.pieces !== 2 || c.n !== 2) fail('+ on the box being shot: ' + JSON.stringify([c0, c]) + ' (want 2 pieces, 2 photos)');

    // 4) NEXT BOX, + (2), NEXT BOX again before any shot: that count goes with the box that never started → 1 piece
    await page.click('#newBoxBtn'); await page.click('#camPcPlus');
    await page.click('#newBoxBtn');
    if (await t.ev('document.querySelector("#camPcN").textContent') !== '1') fail('NEXT BOX twice: PIECES is not 1 again');
    await shotCam();
    const d = await cur();
    if (!d || d.id === c.id || d.pieces !== 1) fail('NEXT BOX, +, NEXT BOX, shot: ' + JSON.stringify(d) + ' (want 1 piece)');

    // DONE: every photo in its box
    await page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await L.waitIdle(t, 40000);
    if (await asked()) fail('DONE left the pop-up up');
    const all = await t.ev('JSON.stringify(allBoxes().sort((x, y) => x.seq - y.seq).map(x => [x.seq, x.row.pieces, x.photos.length]))').then(JSON.parse);
    if (JSON.stringify(all) !== JSON.stringify([[1, 3, 2], [2, 4, 1], [3, 2, 2], [4, 1, 1]])) fail('boxes after the camera [seq, pieces, photos]: ' + JSON.stringify(all));
    const loose = await t.ev('[...S.photos.values()].filter(p => !p.box || !S.boxes.has(p.box) || !S.boxes.get(p.box).photos.includes(p.id)).length + "/" + S.photos.size');
    if (loose !== '0/6') fail('photos not in their box / all photos: ' + loose + ' (want 0/6)');

    // 5) PHONE CAMERA on the main screen: one tap on OK (1) opens the phone's camera
    await page.click('.start label[for="nativeCam"]'); await page.waitForTimeout(300);
    if (!await asked()) fail('PHONE CAMERA did not ask how many pieces');
    if (!await picks(() => page.click('#pcGo'), ['L1'])) fail('OK did not open the phone camera');
    const e = await cur();
    if (!e || e.seq !== 5 || e.pieces !== 1 || e.n !== 1) fail('PHONE CAMERA box: ' + JSON.stringify(e));
    if (!await picks(() => page.click('#curBar label.nextphone'), ['A'])) fail('+ NEXT PHOTO did not open the phone camera');
    if (await asked()) fail('+ NEXT PHOTO asked how many pieces (same box)');
    if (!await picks(() => page.click('.start label[for="nativeCam"]'), ['B'])) fail('PHONE CAMERA (a box in progress) did not open the phone camera');
    const e2 = await cur();
    if (await asked() || !e2 || e2.id !== e.id || e2.n !== 3) fail('photos into the box in progress: asked ' + await asked() + ' ' + JSON.stringify(e2));
    await finish();

    // 6) the bar's PHONE CAMERA: 2 pieces
    await page.click('#phoneCamBtn'); await page.waitForTimeout(300);
    if (!await asked()) fail('the bar\'s PHONE CAMERA did not ask how many pieces');
    await page.click('#pcPlus');
    if (!await picks(() => page.click('#pcGo'), ['L2'])) fail('OK (bar) did not open the phone camera');
    const f = await cur();
    if (!f || f.seq !== 6 || f.pieces !== 2) fail('bar PHONE CAMERA box: ' + JSON.stringify(f));
    await finish();

    // 7) PHOTOS: Cancel opens nothing, no box; asked again, OK opens the gallery, 1 piece
    await page.click('.start label[for="pickAll"]'); await page.waitForTimeout(300);
    if (!await asked()) fail('PHOTOS did not ask how many pieces');
    await page.fill('#pcN', '9');
    const nb = await t.ev('S.boxes.size');
    if (await picks(() => page.click('#pcCancel'), ['X'])) fail('Cancel opened the gallery');
    if (await asked() || await t.ev('S.boxes.size') !== nb || await t.ev('S.current')) fail('Cancel left the pop-up up or made a box');
    await page.click('.start label[for="pickAll"]'); await page.waitForTimeout(300);
    if (!await asked()) fail('PHOTOS (again) did not ask how many pieces');
    if (await page.inputValue('#pcN') !== '1') fail('PHOTOS again: the cancelled 9 is still in the pop-up: ' + await page.inputValue('#pcN'));
    if (!await picks(() => page.click('#pcGo'), ['L3', 'C'])) fail('OK did not open the gallery');
    const g = await cur();
    if (!g || g.seq !== 7 || g.pieces !== 1 || g.n !== 2) fail('PHOTOS box (Cancel, then OK): ' + JSON.stringify(g));
    await finish();
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
