// Review 3, Dec 8 2026 — "How many pieces?" at its edges:
//  1) Cancel on a start button is a real Cancel: QUICK CAM, 5 typed, Cancel → the camera doesn't open, no box is made;
//     Escape on PHONE CAMERA the same (nothing opens).
//  2) An empty box of today left in progress (its photos removed, or its shot not saved): QUICK CAM asks for it (before:
//     not asked, 1 piece), names its number, and that same box gets the count (the camera's PIECES shows it) and the
//     next photo.
//  3) An empty box of an EARLIER day left in progress: PHOTOS asks for today's next box (not the old box's number) and
//     the new box gets the count (before: the old, invisible box got it and the new one was 1 piece).
//  4) The Android app's camera: boxes started with its NEXT BOX can't be asked — after its DONE the app says which ones
//     are 1 piece (the first box was asked by QUICK CAM). Settings → FEATURES says so too. Review 4: that message is a kept
//     red one — a later ✓ and 8 s don't take it away; it goes once each of those boxes' Pieces is changed on its card.
//     No page errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_prompt_edges';
(async () => {
  const t = await start({ backend: L.makeBackend({}), askPieces: true });
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const asked = () => t.ev('!document.querySelector("#pcPrompt").hidden');
  const camOpen = () => t.ev('!document.querySelector("#cam").hidden');
  const box = id => t.ev(`JSON.stringify((b => b && { id: b.id, seq: b.seq, day: b.day, pieces: b.row.pieces, n: b.photos.length })(S.boxes.get(${id})))`).then(JSON.parse);
  const saved = () => t.ev('CAM.queue.then(() => 1)').then(() => page.waitForTimeout(200));
  const files = async shapes => { const out = []; for (const s of shapes) out.push({ name: s + '.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(page, s) }); return out; };
  const closeCam = async () => { await page.click('#camDone'); await L.waitFor(t, 'document.querySelector("#cam").hidden && S.ending === 0', 15000); await page.waitForTimeout(200); };
  // an empty box left in progress (day: today, or the day before)
  const emptyCur = (earlier, seq) => t.ev(`newBox(1).then(b => patchBox(b.id, x => { ${earlier ? `x.day = dayBefore(TODAY()); x.seq = ${seq};` : ''} })
    .then(() => { S.current = b.id; ls.set('curBox', b.id); render(); return b.id; }))`);
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev('S.autoSend = false, 1');

    // 1) QUICK CAM, 5, Cancel: nothing; PHONE CAMERA, Escape: nothing
    await page.click('#camBtn');
    await L.waitFor(t, '!document.querySelector("#pcPrompt").hidden', 5000);
    await page.fill('#pcN', '5'); await page.click('#pcCancel'); await page.waitForTimeout(600);
    if (await camOpen()) fail('Cancel on QUICK CAM\'s "How many pieces?" opened the camera');
    if (await asked()) fail('Cancel left the pop-up up');
    if (await t.ev('S.boxes.size')) fail('Cancel made a box');
    if (await camOpen()) await closeCam();
    await page.click('.start label[for="nativeCam"]');
    await L.waitFor(t, '!document.querySelector("#pcPrompt").hidden', 5000);
    const fc = page.waitForEvent('filechooser', { timeout: 2000 }).catch(() => null);
    await page.keyboard.press('Escape');
    if (await fc) fail('Escape on PHONE CAMERA\'s "How many pieces?" opened the phone camera');
    if (await asked()) fail('Escape left the pop-up up');

    // 2) an empty box of today in progress: QUICK CAM asks for it; it gets 3 and the photo
    const e1 = await emptyCur(false);
    const s1 = (await box(JSON.stringify(e1))).seq;
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (!await asked()) fail('an empty box in progress: QUICK CAM did not ask how many pieces');
    else {
      const name = await t.ev('document.querySelector("#pcName").textContent');
      if (!name.startsWith(`Box #${s1} `)) fail(`an empty box in progress (#${s1}): the pop-up names ` + name);
      await page.click('#pcPlus'); await page.click('#pcPlus'); await page.click('#pcGo');
    }
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && !document.querySelector("#camDone").disabled', 15000);
    const pcs1 = await t.ev('(e => e && !document.querySelector("#camPcs").hidden ? e.textContent : "")(document.querySelector("#camPcN"))');
    if (pcs1 !== '3') fail('the empty box of today (3 asked): the camera\'s PIECES shows ' + JSON.stringify(pcs1));
    await page.click('#shutter'); await saved();
    const a1 = await box(JSON.stringify(e1)), cur1 = await t.ev('S.current');
    if (!a1 || a1.pieces !== 3 || a1.n !== 1 || cur1 !== e1) fail('the empty box of today after QUICK CAM (3): ' + JSON.stringify({ a1, same: cur1 === e1 }) + ' (want 3 pieces, 1 photo, still the box in progress)');
    await closeCam();

    // 3) an empty box of the day before in progress: PHOTOS asks for today's next box, which gets 2
    const next = await t.ev('1 + Math.max(0, ...allBoxes().filter(x => x.day === TODAY()).map(x => x.seq || 0))');
    const e2 = await emptyCur(true, 23);
    await page.click('.start label[for="pickAll"]'); await page.waitForTimeout(300);
    if (!await asked()) throw new Error('an empty box of the day before in progress: PHOTOS did not ask');
    const name2 = await t.ev('document.querySelector("#pcName").textContent');
    if (!name2.startsWith(`Box #${next} `)) fail(`an empty box of the day before (#23): the pop-up names "${name2}" (want today's #${next})`);
    await page.click('#pcPlus');
    const fc2 = page.waitForEvent('filechooser', { timeout: 4000 });
    await page.click('#pcGo');
    const n0 = await t.ev('S.photos.size');
    await (await fc2).setFiles(await files(['L1', 'A']));
    await L.waitFor(t, `S.photos.size >= ${n0 + 2} && !(S.saving > 0)`, 20000); await page.waitForTimeout(300);
    const nb = await box('S.current'), old = await box(JSON.stringify(e2));
    if (!nb || nb.id === e2 || nb.seq !== next || nb.pieces !== 2 || nb.n !== 2) fail('the new box (2 answered) after an empty box of the day before: ' + JSON.stringify(nb));
    if (!old || old.pieces !== 1) fail('the old empty box of the day before took the answer: ' + JSON.stringify(old));
    await page.click('#curFinish'); await L.waitIdle(t, 40000);

    // 4) the Android app's camera: QUICK CAM asked for the first box; its NEXT BOX can't ask — said after DONE
    const url = 'data:image/jpeg;base64,' + (await L.jpeg(page, 'B')).toString('base64');
    const start0 = await t.ev('1 + Math.max(0, ...allBoxes().filter(x => x.day === TODAY()).map(x => x.seq || 0))');
    await t.ev(`(notice(null), window.__nativeShot(${JSON.stringify(url)}), window.__nativeNextBox(), window.__nativeShot(${JSON.stringify(url)}),
      window.__nativeNextBox(), window.__nativeShot(${JSON.stringify(url)}), window.__nativeShot(${JSON.stringify(url)}), window.__nativeDone(), 1)`);
    await L.waitFor(t, 'S.saving === 0', 20000); await t.ev('new Promise(r => setTimeout(r, 300)).then(() => 1)');
    const said = await t.ev('FLAG.info ? FLAG.info.msg : FLAG.errs.map(e => e.msg).join(" | ")');
    const want = `Boxes #${start0 + 1}, #${start0 + 2} were started with NEXT BOX in the Android camera`;
    if (!said.startsWith(want) || /#\d+, #\d+, #/.test(said)) fail('after the Android camera\'s DONE: ' + JSON.stringify(said) + ' (want "' + want + '…")');
    // kept: a later ✓ (the last box going into the sheet) and 8 s don't take it away
    const kept = () => t.ev('FLAG.errs.some(e => /started with NEXT BOX in the Android camera/.test(e.msg))');
    await t.ev(`(notice('✓ Box #${start0 + 2} is in the sheet (row 12).'), 1)`);
    await page.waitForTimeout(8600);
    if (!await kept()) fail('the Android camera\'s "1 piece" message went with a later ✓ message or after 8 s (want it kept until those boxes are changed)');
    // it goes once each of those boxes' Pieces is changed on its card
    const ids = await t.ev(`JSON.stringify(allBoxes().filter(b => b.day === TODAY() && (b.seq === ${start0 + 1} || b.seq === ${start0 + 2})).sort((a, b) => a.seq - b.seq).map(b => b.id))`).then(JSON.parse);
    const plus = async id => { await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`); await page.locator(`[data-id="${id}"] [data-act="pcs"][data-d="1"]`).click(); await page.waitForTimeout(300); };
    if (ids.length === 2) {
      await plus(ids[0]);
      if (!await kept()) fail('the "1 piece" message went when only the first of its two boxes was changed');
      await plus(ids[1]);
      if (await kept()) fail('both boxes now have 2 pieces, and the Android camera\'s "1 piece" message is still up');
    } else fail('setup: the Android camera\'s boxes ' + JSON.stringify(ids));
    const note = await t.ev('(e => e ? e.textContent : "")(document.querySelector("#askPiecesNote"))');
    if (!/Android app/.test(note) || !/1 piece/.test(note)) fail('Settings → FEATURES does not say the Android camera\'s NEXT BOX can\'t ask: ' + JSON.stringify(note));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
