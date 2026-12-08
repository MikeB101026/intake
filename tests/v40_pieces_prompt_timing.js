// Review 3, Dec 8 2026 — the piece count asked by the camera's NEXT BOX, at a worker's real speed:
//  1) Shutter, then NEXT BOX at once (the shot still being saved): "How many pieces?" is up at that tap, not seconds later
//     over the shutter. Over the camera it sits at the top: it never covers the shutter, NEXT BOX or DONE (at 360 px),
//     and for its first moment a tap on it goes to what is under it. A shutter tap while it is up takes a photo.
//  2) The answer (3, tapped while box 1's shot is still being saved) goes to box 2 (the box shot after NEXT BOX), never to
//     box 1: box 1 is 1 piece, box 2 is 3.
//  3) NEXT BOX, a volume-key shot while it is up, and OK (4) tapped while that shot is still making its box (the box being
//     saved): the box gets 4 (before: the answer was lost, 1 piece).
// No page errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_prompt_timing';
(async () => {
  const t = await start({ backend: L.makeBackend({}), askPieces: true });
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const asked = () => t.ev('!document.querySelector("#pcPrompt").hidden');
  const camReady = () => L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && !document.querySelector("#camDone").disabled', 15000);
  const saved = () => t.ev('CAM.queue.then(() => 1)').then(() => page.waitForTimeout(200));
  const all = () => t.ev('JSON.stringify(allBoxes().sort((x, y) => x.seq - y.seq).map(x => [x.seq, x.row.pieces, x.photos.length]))').then(JSON.parse);
  // what is under the middle of each camera control, and whether the pop-up's card overlaps it
  const free = () => t.ev(`(() => { const card = document.querySelector('#pcPrompt .pp-in').getBoundingClientRect(), out = {};
    for (const id of ['shutter', 'newBoxBtn', 'camDone']) { const r = document.getElementById(id).getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out[id] = { top: e && e.id, overlap: !(card.bottom <= r.top || card.top >= r.bottom || card.right <= r.left || card.left >= r.right) }; }
    out.cardTop = Math.round(card.top); out.cardBottom = Math.round(card.bottom); out.h = innerHeight; return out; })()`);
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev('S.autoSend = false, 1');
    // a shot's save, and a box's write, held on cue (the phone is busy): window.__holdShot, window.__holdBox
    await t.ev(`(scaleTo = (o => async (...a) => { if (window.__holdShot) await window.__holdShot; return o(...a); })(scaleTo),
      tx = (o => (store, mode, fn) => store === 'boxes' && mode === 'readwrite' && window.__holdBox ? window.__holdBox.then(() => o(store, mode, fn)) : o(store, mode, fn))(tx), 1)`);
    const hold = k => t.ev(`(window.${k} = new Promise(r => { window.${k}Go = r; }), 1)`);
    const release = k => t.ev(`(window.${k}Go(), window.${k} = null, 1)`);

    await page.click('#camBtn');
    await L.waitFor(t, '!document.querySelector("#pcPrompt").hidden', 5000);
    await page.click('#pcGo');
    await camReady();

    // 1) shutter, then NEXT BOX at once: box 1's shot is still being saved
    await hold('__holdShot');
    await page.click('#shutter');
    await page.click('#newBoxBtn');
    const at = await t.ev('({ asked: !document.querySelector("#pcPrompt").hidden, boxes: S.boxes.size, n: CAM.n })');
    if (!at.asked) fail('NEXT BOX right after the shutter: no "How many pieces?" at its tap (it waits for the shot to be saved)');
    if (at.boxes !== 0 || at.n !== 1) fail('setup: box 1\'s shot was already saved: ' + JSON.stringify(at));
    if (at.asked) {
      const now = await free();
      if (now.shutter.top === 'pcGo' || now.shutter.top === 'pcN' || now.newBoxBtn.top !== 'newBoxBtn') fail('at once: a tap on the shutter or NEXT BOX lands on the pop-up: ' + JSON.stringify(now));
      await page.waitForTimeout(400);
      const f = await free();
      for (const id of ['shutter', 'newBoxBtn', 'camDone']) if (f[id].overlap || f[id].top !== id) fail(`the pop-up covers ${id} over the camera: ` + JSON.stringify(f));
      if (f.cardTop > f.h / 3) fail('over the camera the pop-up is not at the top: ' + JSON.stringify(f));
      const go = await t.ev(`(() => { const r = document.querySelector('#pcGo').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && e.id; })()`);
      if (go !== 'pcGo') fail('the pop-up\'s OK can\'t be tapped after its first moment: ' + go);
      // a shutter tap while it is up: a photo (box 2's)
      await page.click('#shutter');
      if (await t.ev('CAM.n') !== 2) fail('a shutter tap while the piece count was up did not take a photo: CAM.n ' + await t.ev('CAM.n'));
      if (!await asked()) fail('the shutter tap closed the pop-up');
      // 2) 3, answered while box 1's shot is still being saved
      await page.click('#pcPlus'); await page.click('#pcPlus'); await page.click('#pcGo');
    }
    if (await t.ev('S.boxes.size') !== 0) fail('setup: box 1 was made before its shot was let through');
    await release('__holdShot');
    await saved(); await L.waitFor(t, 'S.ending === 0', 10000);
    const b2 = await all();
    if (JSON.stringify(b2) !== JSON.stringify([[1, 1, 1], [2, 3, 1]])) fail('NEXT BOX while box 1\'s shot was saving, 3 answered: [seq, pieces, photos] ' + JSON.stringify(b2) + ' (want [[1,1,1],[2,3,1]])');

    // 3) NEXT BOX, a volume-key shot while it is up, OK while that shot is still making its box
    await t.ev('(document.querySelector("#pcPrompt").hidden || pcDone(1), 1)');   // (a pop-up left from 1 when that failed: 3 on its own)
    if (JSON.stringify((await all())[1] || []) !== '[2,3,1]') { await page.click('#shutter'); await saved(); }
    await page.click('#newBoxBtn');
    await L.waitFor(t, '!document.querySelector("#pcPrompt").hidden && S.ending === 0', 10000);
    await hold('__holdBox');
    const n0 = await t.ev('S.boxes.size');
    await page.evaluate(() => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'AudioVolumeUp', bubbles: true, cancelable: true })));
    await L.waitFor(t, `S.boxes.size === ${n0 + 1}`, 10000);
    for (let i = 0; i < 3; i++) await page.click('#pcPlus');
    await page.click('#pcGo');
    await page.waitForTimeout(200);
    await release('__holdBox');
    await saved(); await page.waitForTimeout(300);
    const b3 = await all();
    if (JSON.stringify(b3[2]) !== JSON.stringify([3, 4, 1])) fail('OK (4) tapped while the volume-key shot was making box 3: ' + JSON.stringify(b3) + ' (want box 3 = 4 pieces, 1 photo)');

    await page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await L.waitIdle(t, 40000);
    const loose = await t.ev('[...S.photos.values()].filter(p => !p.box || !S.boxes.has(p.box) || !S.boxes.get(p.box).photos.includes(p.id)).length + "/" + S.photos.size');
    if (loose !== '0/3') fail('photos not in their box / all photos: ' + loose + ' (want 0/3)');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
