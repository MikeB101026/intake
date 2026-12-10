// Review 4, Dec 8 2026 — the piece count in QUICK CAM is PIECES − N + in the camera's top bar, never a pop-up over it
// (the pop-up over the camera kept making tap and timing bugs):
//  1) It fits next to BOX #n at 360x780, 360x640 and in landscape 844x340 / 780x304 (Light shown, a red camera message
//     up): it never overlaps the shutter, NEXT BOX, DONE, the photo strip or the message, a tap at the middle of each of
//     those reaches it, and a tap on − / + reaches them. No sideways scroll.
//  2) At a worker's real speed, shots held while saving: shutter (box 4), NEXT BOX straight after it, + + while box 4's
//     shot is still saving, shutter, NEXT BOX, shutter, DONE → box 4 = 1, box 5 = 3, box 6 = 1. While box 4's shot is
//     saving, the camera does not call the next box "BOX #4". NEXT BOX puts PIECES back to 1 and it blinks (~1.5 s).
//  3) Once the box has its first photo, + changes its Pieces at once (nothing to confirm); − back to 1.
//  4) After a tap on + or −, Enter and the volume key still take a photo (the buttons never take the focus) and the count
//     doesn't change. No page errors; every photo in its box.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_prompt_timing';
(async () => {
  const t = await start({ backend: L.makeBackend({}), askPieces: true });
  const page = t.page;
  page.setDefaultTimeout(8000);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const camReady = () => L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && !document.querySelector("#camDone").disabled', 15000);
  const saved = () => t.ev('CAM.queue.then(() => 1)').then(() => page.waitForTimeout(200));
  const all = () => t.ev('JSON.stringify(allBoxes().sort((x, y) => x.seq - y.seq).map(x => [x.seq, x.row.pieces, x.photos.length]))').then(JSON.parse);
  const shown = () => t.ev('document.querySelector("#camPcN") ? document.querySelector("#camPcN").textContent : "(no PIECES in the camera)"');
  const cur = () => t.ev('JSON.stringify((b => b ? { seq: b.seq, pieces: b.row.pieces, n: b.photos.length, ed: !!(b.edited || {}).pieces } : null)(S.boxes.get(S.current)))').then(JSON.parse);
  // the PIECES control against the camera's own controls: overlaps, and what a tap at each one's middle reaches
  const layout = () => t.ev(`(() => { const R = id => { const e = document.getElementById(id); return e && !e.hidden && e.getClientRects().length ? e.getBoundingClientRect() : null; };
    const hit = (a, b) => !!a && !!b && !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right);
    const at = r => { const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && (e.id || e.className); };
    const p = R('camPcs'), out = { pcs: !!p, bad: [] };
    if (!p) return out;
    if (p.left < 0 || p.right > innerWidth || p.top < 0) out.bad.push('PIECES off screen ' + JSON.stringify([p.left, p.top, p.right, p.bottom]));
    for (const id of ['shutter', 'newBoxBtn', 'camDone', 'camStrip', 'camMsg', 'camClose', 'camBox', 'torchBtn']) { const r = R(id); if (!r) { if (id !== 'camMsg' && id !== 'torchBtn') out.bad.push(id + ' not shown'); continue; } if (hit(p, r)) out.bad.push('PIECES overlaps ' + id); }
    for (const id of ['shutter', 'newBoxBtn', 'camDone']) { const r = R(id), e = at(r); if (e !== id) out.bad.push('a tap on ' + id + ' reaches ' + e); }
    for (const id of ['camPcMinus', 'camPcPlus']) { const r = R(id), e = r && at(r); if (e !== id) out.bad.push('a tap on ' + id + ' reaches ' + e); if (r && (r.width < 36 || r.height < 36)) out.bad.push(id + ' too small'); }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.bad.push('the page scrolls sideways');
    return out; })()`);
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev('S.autoSend = false, 1');
    // a shot's save held on cue (the phone is busy): window.__holdShot
    await t.ev(`(scaleTo = (o => async (...a) => { if (window.__holdShot) await window.__holdShot; return o(...a); })(scaleTo), 1)`);
    const hold = k => t.ev(`(window.${k} = new Promise(r => { window.${k}Go = r; }), 1)`);
    const release = k => t.ev(`(window.${k}Go(), window.${k} = null, 1)`);

    await page.click('#camBtn');
    await L.waitFor(t, '!document.querySelector("#pcPrompt").hidden', 5000);
    await page.click('#pcGo');
    await camReady();
    if (await shown() !== '1') fail('QUICK CAM (1 picked): PIECES in the camera shows ' + await shown());

    // 1) the layout, worst case: Light shown, a red camera message up, a 3-digit photo count
    await t.ev(`(document.querySelector('#torchBtn').hidden = false, (m => { m.hidden = false; m.textContent = 'That photo was NOT saved — take it again'; })(document.querySelector('#camMsg')), document.querySelector('#camCount').textContent = '123', 1)`);
    for (const [w, h] of [[360, 780], [360, 640], [844, 340], [780, 304]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
      const l = await layout();
      if (!l.pcs) { fail(`${w}x${h}: no PIECES in the camera's top bar`); break; }
      if (l.bad.length) fail(`${w}x${h}: ` + l.bad.join(', '));
    }
    await t.ev(`(document.querySelector('#torchBtn').hidden = true, document.querySelector('#camMsg').hidden = true, document.querySelector('#camCount').textContent = String(CAM.n), 1)`);
    await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(100);

    // boxes 1-3 at a worker's speed (no waiting), then box 4's shot
    for (let i = 0; i < 3; i++) { await page.click('#shutter'); await page.click('#newBoxBtn'); }
    await saved(); await L.waitFor(t, 'S.ending === 0', 10000);

    // 2) shutter (box 4, still saving), NEXT BOX at once, + + for box 5, shutter, NEXT BOX, shutter, DONE
    await hold('__holdShot');
    await page.click('#shutter');
    await page.click('#newBoxBtn');
    const at = await t.ev('({ boxes: S.boxes.size, label: document.querySelector("#camBox").textContent, ask: !!document.querySelector("#camPcs.ask"), pop: !document.querySelector("#pcPrompt").hidden })');
    if (at.boxes !== 3) fail('setup: box 4\'s shot was already saved: ' + JSON.stringify(at));
    if (at.pop) fail('NEXT BOX opened a pop-up over the camera');
    if (/^BOX #4$/.test(at.label)) fail('NEXT BOX while box 4\'s shot is saving: the camera calls the next box ' + at.label);
    if (!at.ask) fail('NEXT BOX: PIECES does not blink to ask for the next box\'s count');
    if (await shown() !== '1') fail('NEXT BOX: PIECES shows ' + await shown() + ' (want 1)');
    if (await shown() === '1') { await page.click('#camPcPlus'); await page.click('#camPcPlus'); }
    if (await shown() !== '3') fail('+ + in the camera shows ' + await shown() + ' (want 3)');
    await page.click('#shutter');
    if (await t.ev('S.boxes.size') !== 3) fail('setup: box 4 was made before its shot was let through');
    await page.click('#newBoxBtn');
    if (await shown() !== '1') fail('the second NEXT BOX: PIECES shows ' + await shown() + ' (want 1)');
    await page.click('#shutter');
    await release('__holdShot');
    await saved(); await L.waitFor(t, 'S.ending === 0', 10000);
    const label = await t.ev('document.querySelector("#camBox").textContent');
    if (label !== 'BOX #6') fail('the box being shot is box 6, the camera says ' + label);
    const b2 = await all();
    if (JSON.stringify(b2.slice(3)) !== JSON.stringify([[4, 1, 1], [5, 3, 1], [6, 1, 1]])) fail('shutter, NEXT BOX, + +, shutter, NEXT BOX, shutter: [seq, pieces, photos] ' + JSON.stringify(b2) + ' (want box 4 = 1, box 5 = 3, box 6 = 1)');
    await page.waitForTimeout(1700);
    if (await t.ev('!!document.querySelector("#camPcs.ask")')) fail('PIECES still blinks 1.7 s after NEXT BOX');

    // 3) box 6 has its photo: + is its Pieces at once, − back to 1
    await page.click('#camPcPlus'); await page.waitForTimeout(300);
    const c1 = await cur();
    if (!c1 || c1.seq !== 6 || c1.pieces !== 2 || c1.ed) fail('+ on box 6 (has its photo) did not make it 2 pieces at once (and not a hand fix): ' + JSON.stringify(c1));
    await page.click('#camPcMinus'); await page.waitForTimeout(300);
    const c2 = await cur();
    if (!c2 || c2.pieces !== 1 || await shown() !== '1') fail('− on box 6: ' + JSON.stringify(c2) + ' shows ' + await shown());

    // 4) + tapped, then Enter, then the volume key: two photos, the count unchanged
    await page.click('#camPcPlus'); await page.waitForTimeout(200);
    const f = await t.ev('document.activeElement && document.activeElement.id');
    if (f === 'camPcPlus' || f === 'camPcMinus') fail('a tap on PIECES + gave it the focus');
    const n0 = await t.ev('CAM.n');
    await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    if (await t.ev('CAM.n') !== n0 + 1) fail('Enter after a tap on PIECES + took no photo');
    await page.evaluate(() => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'AudioVolumeUp', bubbles: true, cancelable: true })));   // (Playwright has no volume keys)
    await page.waitForTimeout(150);
    if (await t.ev('CAM.n') !== n0 + 2) fail('the volume key after a tap on PIECES + took no photo');
    await saved();
    const c3 = await cur();
    if (!c3 || c3.seq !== 6 || c3.pieces !== 2 || c3.n !== 3 || await shown() !== '2') fail('after +, Enter and the volume key: box 6 ' + JSON.stringify(c3) + ', shows ' + await shown() + ' (want 2 pieces, 3 photos)');
    await page.click('#camPcMinus'); await page.waitForTimeout(200);

    await page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await L.waitIdle(t, 40000);
    const fin = await all();
    if (JSON.stringify(fin) !== JSON.stringify([[1, 1, 1], [2, 1, 1], [3, 1, 1], [4, 1, 1], [5, 3, 1], [6, 1, 3]])) fail('after DONE [seq, pieces, photos]: ' + JSON.stringify(fin));
    const loose = await t.ev('[...S.photos.values()].filter(p => !p.box || !S.boxes.has(p.box) || !S.boxes.get(p.box).photos.includes(p.id)).length + "/" + S.photos.size');
    if (loose !== '0/8') fail('photos not in their box / all photos: ' + loose + ' (want 0/8)');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
