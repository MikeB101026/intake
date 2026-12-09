// Owner, Dec 9 2026: the piece count in the old version's copy (v39/, tools/make_v39_copy.py), "same as v40": a box's
// Pieces is asked as it starts, shown and changed on its card, and is the sheet's PIECES (column C). Backend v11 (codes on).
//  1) QUICK CAM asks before the camera opens (title, 1 picked, "Box #1", fits at 360 px); Cancel opens nothing and makes
//     no box; + + OK → the box shot is 3 pieces.
//  2) The camera's NEXT BOX finishes the box at once (as v39), then asks the next box's count over the camera (on top):
//     Cancel → 1 piece; a shot while it asks starts box #2 (never box #1); 12 typed + Enter (no photo
//     taken by that Enter) → the next box shot is 12 pieces; a volume key while it asks takes no photo.
//  3) PHONE CAMERA (the main screen's) asks, OK opens the phone's camera: 3 pieces; + NEXT PHOTO while it is in progress
//     doesn't ask. Finish → read → Send: its row's C is 3.
//  4) The card's Pieces: + → 4 shows "Changed" and Update sheet row writes C = 4; typed 7 → C = 7; − is off at 1.
//  5) PHOTOS: asked, Cancel opens no gallery and makes no box; asked again, 2 typed → the gallery's box is 2 pieces.
//  6) Settings → "Ask for the piece count on each new box": on (its own setting), off → no pop-up (QUICK CAM opens the
//     camera at once, the box is 1 piece), saved as the copy's own (the current app's stays as it was), still off after
//     a restart.
//  7) A row from another phone (C = 2) comes in as a card of 2 pieces, never asked. No page errors.
const R = require('./lib_loop_oldphones.js');
const NAME = 'v40_old_copy_pieces';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 11 });
    const P = await R.phone(W, { app: 'v40', askPieces: true }), t = P.t, page = t.page, L = R.L;
    await page.route('https://script.google.com/**', r => r.abort());   // never the real backend
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(new URL('v39/', page.url()).href, { waitUntil: 'load' });
    P.app = 'v39';
    await page.waitForFunction(() => typeof window.__ev === 'function');
    await page.waitForTimeout(900); await R.idle(P);
    if (!/^OLD v39/.test(await page.title())) throw new Error('setup: not the old version\'s copy: ' + await page.title());
    const asked = () => t.ev('!document.querySelector("#pcPrompt").hidden');
    const camOpen = () => t.ev('!document.querySelector("#cam").hidden');
    const cur = () => t.ev('JSON.stringify((b => b ? { id: b.id, seq: b.seq, pieces: b.row.pieces, n: b.photos.length } : null)(S.boxes.get(S.current)))').then(JSON.parse);
    const nBoxes = () => t.ev('S.boxes.size'), nPhotos = () => t.ev('S.photos.size');
    const camReady = () => L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    const shot = async () => { const n = await nPhotos(); await page.click('#shutter'); await L.waitFor(t, `S.photos.size > ${n}`, 15000); await t.ev('CAM.queue.then(() => 1)'); await page.waitForTimeout(200); };
    const box = id => t.ev(`JSON.stringify((b => b ? { seq: b.seq, pieces: b.row.pieces, view: viewStatus(b), row: b.sheetRow || 0, imported: !!b.imported } : null)(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    const colC = r => String(W.sh.get(r, 3));
    // a tap that should open the phone's camera or gallery: the file picker it opens gets these photos (null: none opened)
    const files = async shapes => { const out = []; for (const s of shapes) out.push({ name: s + '.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(page, s) }); return out; };
    const picks = async (tap, shapes) => {
      const fc = page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null);
      await tap();
      const chooser = await fc;
      if (!chooser) return false;
      const n = await nPhotos();
      await chooser.setFiles(await files(shapes));
      await L.waitFor(t, `S.photos.size >= ${n + shapes.length} && !oldSaves`, 20000); await page.waitForTimeout(300);
      return true;
    };

    // 1) QUICK CAM
    await page.click('#camBtn'); await page.waitForTimeout(300);
    if (!await asked()) throw new Error('QUICK CAM did not ask how many pieces');
    if (await camOpen()) fail('the camera opened before the piece count was answered');
    const look = await t.ev(`(() => ({ title: document.querySelector('#pcTitle').textContent, name: document.querySelector('#pcName').textContent, n: document.querySelector('#pcN').value,
      wide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      out: ['#pcMinus', '#pcPlus', '#pcN', '#pcGo', '#pcCancel'].filter(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.width < 40 || r.height < 40; }) }))()`);
    if (look.title !== 'How many pieces?' || look.n !== '1' || look.name !== 'Box #1 · you can change it on its card later') fail('the pop-up: ' + JSON.stringify(look));
    if (look.wide || look.out.length) fail('at 360 px the pop-up does not fit: ' + JSON.stringify(look));
    await page.click('#pcCancel'); await page.waitForTimeout(300);
    if (await asked() || await camOpen() || await nBoxes()) fail(`Cancel: asked ${await asked()}, camera ${await camOpen()}, boxes ${await nBoxes()} (want nothing opened, no box)`);
    await page.click('#camBtn'); await page.waitForTimeout(300);
    await page.click('#pcPlus'); await page.click('#pcPlus'); await page.click('#pcGo');
    await camReady(); await shot();
    const b1 = await cur();
    if (!b1 || b1.seq !== 1 || b1.pieces !== 3) fail('QUICK CAM 3 pieces: the box shot is ' + JSON.stringify(b1));

    // 2) NEXT BOX
    await page.click('#newBoxBtn'); await page.waitForTimeout(400);
    if (!await asked()) fail('NEXT BOX did not ask how many pieces');
    const top = await t.ev(`(() => { const r = document.querySelector('#pcGo').getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!el && !!el.closest('#pcPrompt'); })()`);
    if (!top) fail('NEXT BOX: the pop-up is under the camera');
    if (!/^Box #2 · /.test(await page.textContent('#pcName'))) fail('NEXT BOX names ' + await page.textContent('#pcName'));
    // (NEXT BOX finishes the box at once, as v39 did; the question is only the next box's count: review, Dec 9 2026)
    if (await cur()) fail('NEXT BOX asked before box #1 was finished');
    await page.click('#pcCancel'); await page.waitForTimeout(300);
    let c = await cur();
    if (c || !await camOpen()) fail(`NEXT BOX, Cancel: the box in progress ${JSON.stringify(c)}, camera ${await camOpen()} (want box #1 finished, the camera still open)`);
    await page.click('#newBoxBtn'); await page.waitForTimeout(400);
    if (!/^Box #2 · /.test(await page.textContent('#pcName'))) fail('NEXT BOX again names ' + await page.textContent('#pcName'));
    // a shot that comes while it asks (one already on its way when NEXT BOX was tapped) starts box #2, never box #1
    await t.ev('document.querySelector("#shutter").click(), 1'); await L.waitFor(t, 'S.boxes.size === 2', 15000).catch(() => {}); await t.ev('CAM.queue.then(() => 1)');
    const in1 = await t.ev(`S.boxes.get(${JSON.stringify(b1.id)}).photos.length`);
    if (in1 !== b1.n) fail(`a shot while it asked went into box #1 (${b1.n} -> ${in1} photos)`);
    const p0 = await nPhotos();
    await page.fill('#pcN', '12'); await page.press('#pcN', 'Enter'); await page.waitForTimeout(800);
    if (await asked()) fail('Enter in the number did not answer');
    if (await nPhotos() !== p0) fail(`the Enter that answered took a photo too (photos ${p0} -> ${await nPhotos()})`);
    await shot();
    const b2 = await cur();
    if (!b2 || b2.seq !== 2 || b2.pieces !== 12) fail('NEXT BOX 12 pieces: the next box shot is ' + JSON.stringify(b2));
    await page.click('#newBoxBtn'); await page.waitForTimeout(400);
    const p1 = await nPhotos();
    await page.evaluate(() => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'AudioVolumeUp', bubbles: true, cancelable: true })));   // (Playwright has no volume keys)
    await page.waitForTimeout(600);
    if (await nPhotos() !== p1) fail('a volume key took a photo while it asked');
    await page.click('#pcGo'); await page.waitForTimeout(200);
    await page.click('#camDone'); await page.waitForTimeout(500);
    await R.idle(P);
    if (await nBoxes() !== 2) fail(`after QUICK CAM: ${await nBoxes()} boxes (want 2)`);

    // 3) PHONE CAMERA: asked; + NEXT PHOTO doesn't ask; sent: C = 3
    L.LABELS.L2 = { customer: 'PIECE THREE', tracking: '1Z0000000000000P03', weight: '6' };
    let wasAsked = null;
    const opened = await picks(async () => {
      await page.click('.start label[for="nativeCam"]'); await page.waitForTimeout(300);
      wasAsked = await asked();
      if (wasAsked) { await page.click('#pcPlus'); await page.click('#pcPlus'); await page.click('#pcGo'); }
    }, ['L2']);
    if (!wasAsked || !opened) fail(`PHONE CAMERA: asked ${wasAsked}, the phone's camera opened ${opened}`);
    const b3 = await cur();
    if (!b3 || b3.seq !== 3 || b3.pieces !== 3) fail('PHONE CAMERA 3 pieces: ' + JSON.stringify(b3));
    wasAsked = null;
    const next = await picks(async () => { await page.click('#curBar label[for="nativeCam"]'); await page.waitForTimeout(300); wasAsked = await asked(); }, ['A']);
    if (wasAsked || !next) fail(`+ NEXT PHOTO: asked ${wasAsked}, opened ${next} (want the same box, not asked)`);
    c = await cur();
    if (!c || !b3 || c.id !== b3.id || c.n !== 2) fail('+ NEXT PHOTO: ' + JSON.stringify(c));
    await L.waitFor(t, '!S.sortP.size', 20000);
    await page.click('#curFinish'); await page.waitForTimeout(300); await R.idle(P);
    if (b3) {
      let x = await box(b3.id);
      if (x.view !== 'ready') throw new Error('setup: box #3 read as ' + JSON.stringify(x));
      await R.tapCard(P, b3.id, 'send1'); await R.idle(P);
      x = await box(b3.id);
      const rows = R.rowsOfCustomer(W.sh, 'PIECE THREE');
      if (rows.length !== 1 || x.row !== rows[0] || colC(rows[0]) !== '3') fail(`sent: rows ${JSON.stringify(rows)}, C ${rows[0] && colC(rows[0])}, the box ${JSON.stringify(x)} (want C = 3)`);
      // 4) the card's Pieces
      await R.expand(P, b3.id);
      await page.click(`[data-id="${b3.id}"] [data-act="pcs"][data-d="1"]`); await page.waitForTimeout(300);
      x = await box(b3.id);
      if (x.pieces !== 4 || x.view !== 'dirty' || !/Changed/.test(await R.cardText(P, b3.id))) fail('Pieces + on the card: ' + JSON.stringify(x));
      await R.tapCard(P, b3.id, 'upd'); await R.idle(P);
      if (colC(rows[0]) !== '4' || (await box(b3.id)).view !== 'sent') fail(`Update sheet row after +: C ${colC(rows[0])}, ${JSON.stringify(await box(b3.id))}`);
      await R.expand(P, b3.id);
      await page.fill(`#pc-${b3.id}`, '7'); await page.press(`#pc-${b3.id}`, 'Tab'); await page.waitForTimeout(300);
      x = await box(b3.id);
      if (x.pieces !== 7 || x.view !== 'dirty') fail('Pieces typed 7: ' + JSON.stringify(x));
      await R.tapCard(P, b3.id, 'upd'); await R.idle(P);
      if (colC(rows[0]) !== '7') fail('Update sheet row after typing 7: C ' + colC(rows[0]));
      const minus = await t.ev(`(S.expanded.add(${JSON.stringify(b1.id)}), render(), document.querySelector('[data-id="${b1.id}"] [data-act="pcs"][data-d="-1"]').disabled)`);
      await t.ev(`(patchBox(${JSON.stringify(b1.id)}, x => { x.row.pieces = 1; }), 1)`); await page.waitForTimeout(200);
      const minus1 = await t.ev(`(render(), document.querySelector('[data-id="${b1.id}"] [data-act="pcs"][data-d="-1"]').disabled)`);
      if (minus || !minus1) fail(`the card's −: off at 3 ${minus}, at 1 ${minus1} (want on, then off)`);
    }

    // 5) PHOTOS: Cancel opens nothing; 2 typed → 2 pieces
    const boxes0 = await nBoxes();
    const none = await picks(async () => { await page.click('.start label[for="pickAll"]'); await page.waitForTimeout(300); wasAsked = await asked(); if (wasAsked) await page.click('#pcCancel'); }, ['L3']);
    if (!wasAsked || none || await nBoxes() !== boxes0) fail(`PHOTOS, Cancel: asked ${wasAsked}, gallery opened ${none}, boxes ${boxes0} -> ${await nBoxes()}`);
    const gal = await picks(async () => { await page.click('.start label[for="pickAll"]'); await page.waitForTimeout(300); wasAsked = await asked(); if (wasAsked) { await page.fill('#pcN', '2'); await page.click('#pcGo'); } }, ['L3', 'B']);
    const b5 = await cur();
    if (!wasAsked || !gal || !b5 || b5.pieces !== 2 || b5.n !== 2) fail(`PHOTOS 2 pieces: asked ${wasAsked}, opened ${gal}, the box ${JSON.stringify(b5)}`);
    await L.waitFor(t, '!S.sortP.size', 20000);
    await page.click('#curFinish'); await page.waitForTimeout(300); await R.idle(P);

    // 6) the switch
    await page.click('#gearBtn'); await page.waitForTimeout(200);
    const sw = await t.ev(`JSON.stringify({ on: document.querySelector('#setAskPieces').checked, text: document.querySelector('#setAskPieces').closest('label').textContent.trim() })`).then(JSON.parse);
    if (!sw.on || sw.text !== 'Ask for the piece count on each new box') fail('the switch: ' + JSON.stringify(sw));
    await page.click('#setAskPieces'); await page.waitForTimeout(200);
    const saved = await page.evaluate(() => [localStorage.getItem('intake-v39:askPieces'), localStorage.getItem('askPieces')]);
    if (saved[0] !== '0' || saved[1] !== '1') fail(`the switch off saved ${JSON.stringify(saved)} (want the copy's own '0', the current app's '1' as it was)`);
    await page.click('#setClose'); await page.waitForTimeout(200);
    await page.click('#camBtn'); await page.waitForTimeout(400);
    if (await asked()) fail('switch off: QUICK CAM still asks');
    await camReady(); await shot();
    const b6 = await cur();
    if (!b6 || b6.pieces !== 1) fail('switch off: the box shot is ' + JSON.stringify(b6));
    await page.click('#newBoxBtn'); await page.waitForTimeout(400);
    if (await asked()) fail('switch off: NEXT BOX still asks');
    await page.click('#camDone'); await page.waitForTimeout(500); await R.idle(P);
    await P.reload();
    if (await t.ev('S.askPieces') !== false || await t.ev('document.querySelector("#setAskPieces").checked') !== false) fail('switch off: on again after a restart');

    // 7) another phone's row comes in: 2 pieces, never asked
    const put = W.call({ op: 'append', cv: 40, rows: [{ id: 'otherphone1', day: W.day, cells: ['OTHER PHONE', '1Z0000000000000P07', '2', '5', 'UPS', 'NO INVOICE', 'X THING (1 TOTAL)'] }] });
    if (!put.placed || put.placed.length !== 1) throw new Error('setup: the other phone\'s row ' + JSON.stringify(put));
    await t.ev('(S.askPieces = true, 1)');
    await R.sync(P);
    const imp = await t.ev(`JSON.stringify(allBoxes().filter(b => b.imported).map(b => ({ c: b.row.customer, pieces: b.row.pieces })))`).then(JSON.parse);
    if (imp.length !== 1 || imp[0].c !== 'OTHER PHONE' || +imp[0].pieces !== 2) fail('the other phone\'s row came in as ' + JSON.stringify(imp));
    if (await asked()) fail('a row from another phone asked how many pieces');
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close().catch(() => {}); }
  R.report(NAME, ok, why);
})();
