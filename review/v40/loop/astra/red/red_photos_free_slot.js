// PHOTOS (red test, round 8 check): a box of 16 photos — 15 are linked in its row, the 16th is in the Drive folder only.
// The operator removes one of the linked photos in the viewer (Remove photo, Tap again to remove): its link leaves the
// row, which now has a free link cell — but the 16th photo is never linked, and the card says "photos linked in AV–BJ"
// with no word about the one that isn't.
// Expected (DECISIONS.md: "Boxes with more than 15 photos → upload every photo to Drive and link them all"; the card's
// own count "N more in the Drive photo folder" must agree with the row): once the box holds 15 photos and its row has
// room for 15, every photo of the box is linked in its row.
// Today: a save sends only photos Drive doesn't have yet (plus the links to drop), so a photo already in Drive that
// found no free cell at its first save never gets one; it also can never be cleared from the phone (purge: not in the
// row's links), while the card counts it as linked.
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'red_photos_free_slot';
const SHAPES = ['L1', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'A', 'B', 'C', 'D', 'E', 'F'];
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'sixteenbox', _shapes: SHAPES, row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL)' } }]);
    await I.settle(T);
    const photos = await T.t.ev('JSON.stringify(S.boxes.get("sixteenbox").photos.map(id => ({ id, d: S.photos.get(id).driveId || "" })))').then(JSON.parse);
    const linked0 = I.linksAt(T.sh, r.sixteenbox);
    if (photos.length !== 16 || photos.some(p => !p.d) || linked0.length !== 15) throw new Error('setup: ' + JSON.stringify({ n: photos.length, links: linked0.length }));
    const extra = photos.filter(p => !linked0.includes(p.d));    // in the Drive folder only
    if (extra.length !== 1) throw new Error('setup: extra ' + JSON.stringify(extra));
    const gone = photos.find(p => linked0.includes(p.d) && p.id !== photos[0].id);   // a linked inside photo
    await I.cardText(T.t, 'sixteenbox');
    await T.t.page.click(`[data-id="sixteenbox"] [data-photo="${gone.id}"]`);
    await T.t.page.click('#lbDel'); await T.t.page.click('#lbDel');
    await T.t.page.waitForTimeout(400); await G.idle(T.t, 30000); await I.settle(T);
    const b = await I.st(T.t, 'sixteenbox'), now = I.linksAt(T.sh, b.row), card = await I.cardText(T.t, 'sixteenbox');
    if (now.includes(gone.d) || b.photos !== 15 || !b.linked) throw new Error('setup: the removed photo ' + JSON.stringify({ links: now.length, photos: b.photos, linked: b.linked }));
    const said = (card.match(/✓ In the sheet at row[^.]*\./) || [''])[0];
    if (!now.includes(extra[0].d)) fail(`the box holds 15 photos and its row ${b.row} has room for 15, but only ${now.length} are linked — the 16th photo (in Drive since the first save) never got the freed cell; the card says “${said}”`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
