// Boxes saved by an older app or backend, at the first starts of v40 against backend v11 (Code.gs itself), deployed
// before the app (the order DEPLOY.md asks for):
//  1) A v39 box with 17 photos (v39 saved the first 15, labels first; a label is the 17th photo on the phone): the 2
//     photos v39 never saved go to Drive now, and only those (v40 before: none ever went, or by b.photos position the
//     label went twice and an inside photo never).
//  2) Boxes with nothing to save (another phone's card whose photos came from Drive; a box saved by backend v10 whose
//     photos all have Drive ids) are noted once: no save at this start or the next (v40 before: reset and saved again at
//     every start, linkedBv never noted).
//  3) The start's version check runs while a photo is being added to a v39 box: the photo stays in the box as stored on
//     the phone (v40 before: the check wrote its old copy of the box back over it).
// Box codes (v40 fix 8): a v39 box (sent before codes) is 'legacy': its photos go only once its row is confirmed ("This
// is its row…", a claim on exactly the cells shown); then exactly the photos above go.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_legacy_boot';
const SH = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s;
    const photos = [], extra = {}, T0 = Date.now() - 3600000;   // (v39 saved the photos a box had when it was sent: they were taken before)
    // 1) V: v39 box, photos v00..v16; v16 is its label
    const vids = Array.from({ length: 17 }, (_, i) => 'v' + String(i).padStart(2, '0'));
    vids.forEach((id, i) => photos.push({ id, shape: i === 16 ? 'L3' : SH[i % 9], kind: i === 16 ? 'label' : 'item', box: 'boxv', t: T0 + i }));
    const V = G.sentBox({ id: 'boxv', coded: false, day, seq: 1, sheetRow: 100, photos: vids, photosLinked: true });
    const old15 = Array.from({ length: 15 }, (_, i) => P.link('OLDV39FILE' + String(i).padStart(2, '0') + 'xxxxxxxxxx', i ? 'INSIDE ' + i : 'LABEL 1'));
    P.G6.boxRow(be.sh, 100, day, V.sentCells.slice(0, 7), old15);
    // 2) I: another phone's card, its photo loaded from Drive; W: saved by backend v10, every photo has its Drive id
    const K1 = 'OTHERL4xxxxxxxxxxxxxxxx', W1 = 'DRIVEW1xxxxxxxxxxxxxxxx', W2 = 'DRIVEW2xxxxxxxxxxxxxxxx';
    const I = G.sentBox({ id: 'I', day, seq: 2, sheetRow: 101, photos: ['i1'], photosLinked: true, imported: true, pics: [P.link(K1, 'LABEL 1')], picsDone: [K1], row: { customer: 'ANNA LEE', tracking: 'TBA444444444444' } });
    const W = G.sentBox({ id: 'W', coded: false, day, seq: 3, sheetRow: 102, photos: ['w1', 'w2'], photosLinked: true, linkedBv: 10, row: { customer: 'MARY JONES', tracking: 'TBA222222222222' } });
    P.G6.boxRow(be.sh, 101, day, I.sentCells.slice(0, 7), [P.link(K1, 'LABEL 1')]);
    P.G6.boxRow(be.sh, 102, day, W.sentCells.slice(0, 7), [P.link(W1, 'LABEL 1'), P.link(W2, 'INSIDE 1')]);
    photos.push({ id: 'i1', shape: 'L4', kind: 'label', box: 'I', src: 'drive' }, { id: 'w1', shape: 'L2', kind: 'label', box: 'W' }, { id: 'w2', shape: 'A', kind: 'item', box: 'W' });
    Object.assign(extra, { i1: { driveId: K1 }, w1: { driveId: W1 }, w2: { driveId: W2 } });
    await P.injectP(t, photos, [V, I, W], extra);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    const sends = () => ctl.bodies.filter(b => b.op === 'photosId');
    const confirmRow = async (box, row) => {             // its row confirmed by the operator (nothing went before)
      t.page.once('dialog', d => d.accept());
      await t.ev(`openAttach(${JSON.stringify(box)}).then(() => attachTo(${JSON.stringify(box)}, ${row})).then(() => 1)`);
      await t.page.waitForTimeout(500); await G.idle(t, 60000);
    };
    if (sends().length) fail('1) photos sent before the v39 box\'s row was confirmed: ' + sends().map(b => b.row).join(','));
    await confirmRow('boxv', 100);
    const sent1 = sends().flatMap(b => (b.photos || []).map(p => p.photoId));
    if (sent1.slice().sort().join() !== 'v14,v15') fail('1) photos sent for the v39 box: ' + (sent1.join(',') || 'none') + ' (expected v14,v15)');
    const v = await P.stored(t, 'boxes', 'boxv');
    if (!v || !v.photosLinked || v.linkedBv !== 11 || (v.legacyIds || []).length !== 15 || !(v.legacyIds || []).includes('v16')) fail('1) V as stored: ' + JSON.stringify(v && { linked: v.photosLinked, bv: v.linkedBv, legacy: v.legacyIds }));
    if (P.linked(be, 100).join() !== old15.map(l => l.id).join()) fail('1) the v39 links of row 100 changed: ' + P.rowLinks(be, 100).join(','));
    for (const id of ['v14', 'v15']) { const p = await P.stored(t, 'photos', id); if (!p || !p.driveId) fail(`1) ${id} has no Drive id`); }
    if (sends().some(b => +b.row === 101 || +b.row === 102)) fail('2) a box with nothing to save was saved: rows ' + sends().map(b => b.row).join(','));
    for (const id of ['I', 'W']) { const b = await P.stored(t, 'boxes', id); if (!b || !b.photosLinked || b.linkedBv !== 11) fail(`2) ${id} as stored: ` + JSON.stringify(b && { linked: b.photosLinked, bv: b.linkedBv })); }
    // the next start: nothing at all to save, nothing reset
    const n1 = sends().length;
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    const reset = await t.ev('JSON.stringify(allBoxes().filter(b => !b.photosLinked).map(b => b.id))');
    if (sends().length !== n1 || reset !== '[]') fail('2) second start: ' + (sends().length - n1) + ' saves, not linked: ' + reset);

    // 3) the version check of the next start overlaps a photo added to a v39 box
    const Y = G.sentBox({ id: 'a-first', coded: false, day, seq: 4, sheetRow: 103, photos: ['y1', 'y2'], photosLinked: true, row: { customer: 'PETER PAN', tracking: 'TBA333333333333' } });
    const Z = G.sentBox({ id: 'bsecond', coded: false, day, seq: 5, sheetRow: 104, photos: ['z1', 'z2'], photosLinked: true, row: { customer: 'WENDY DARLING', tracking: 'TBA555555555555' } });
    P.G6.boxRow(be.sh, 103, day, Y.sentCells.slice(0, 7), [P.link('OLDY1xxxxxxxxxxxxxxxxxx', 'LABEL 1')]);
    P.G6.boxRow(be.sh, 104, day, Z.sentCells.slice(0, 7), [P.link('OLDZ1xxxxxxxxxxxxxxxxxx', 'LABEL 1')]);
    await P.injectP(t, [{ id: 'y1', shape: 'L1', kind: 'label', box: 'a-first', t: T0 }, { id: 'y2', shape: 'B', kind: 'item', box: 'a-first', t: T0 },
      { id: 'z1', shape: 'L2', kind: 'label', box: 'bsecond', t: T0 }, { id: 'z2', shape: 'C', kind: 'item', box: 'bsecond', t: T0 }], [Y, Z]);
    const ping = P.hold(ctl, 'ping');
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.has("bsecond")', 15000); await t.page.waitForTimeout(300);
    // the check's write of the first box is slow (held here); the photo is added to the second box meanwhile
    await t.ev(`(() => { const o = tx; window.__txHold = new Promise(r => { window.__txOpen = r; });
      tx = async (store, mode, fn) => {
        if (store === 'boxes' && mode === 'readwrite' && window.__txHold) { let hit = false; try { fn({ put: b => { hit = hit || (b.id === 'a-first' && !!b.linkedBv); }, delete() {} }); } catch (e) {}
          if (hit) { const h = window.__txHold; window.__txHold = null; await h; } }   // (the check's write: it notes the version)
        return o(store, mode, fn);
      }; return 1; })()`);
    const up = P.hold(ctl, 'photosId'), rd = P.hold(ctl, 'claude');   // its save and its read wait: nothing heals the stored box meanwhile
    ping.open();
    await L.waitFor(t, '!window.__txHold', 10000);                 // the check is writing the first box
    const z3 = await P.newPhoto(t, 'z3', 'D');
    await t.ev(`attachToBox('bsecond', [${z3}]).then(() => 1)`);
    await t.ev('(window.__txOpen(), 1)'); await t.page.waitForTimeout(800);
    const zs = await P.stored(t, 'boxes', 'bsecond');
    if (!zs || !zs.photos.includes('z3')) fail('3) the stored box lost the added photo: ' + JSON.stringify(zs && zs.photos));
    up.open(); rd.open(); await t.page.waitForTimeout(300); await G.idle(t, 60000);
    if (sends().some(b => +b.row === 104)) fail('3) photos sent before its row was confirmed');
    await confirmRow('bsecond', 104);
    const zSent = sends().filter(b => +b.row === 104).flatMap(b => b.photos.map(p => p.photoId));
    if (zSent.join() !== 'z3') fail('3) photos sent for row 104: ' + zSent.join(','));
    const ys = await P.stored(t, 'boxes', 'a-first');
    if (!ys || ys.linkedBv !== 11 || !ys.legacyPhotoLinks) fail('3) first box as stored: ' + JSON.stringify(ys && { bv: ys.linkedBv, legacy: ys.legacyPhotoLinks }));
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
