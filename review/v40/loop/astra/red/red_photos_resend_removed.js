// PHOTOS (red test, round 8 check): "Send as a new row" links a photo again that the operator REMOVED from the box.
// A box is sent with a label and two inside photos, all saved (3 links in its row). One inside photo is of another
// package: the operator opens it on the card and taps Remove photo, Tap again to remove — its link leaves the row (2
// links). Later the office deletes the box's row by mistake; the card says its row is gone, and the operator taps "Send
// as a new row".
// Expected (the viewer's rule since v37 F2 / g2_lightbox: "a removed photo must leave AV–BJ"; index.html dropLink: "the
// link of the one that left" leaves the row): the new row links the box's 2 photos, not the removed one.
// Today: the resend's "keep" list is every Drive id the box ever saved (savedIds), so the removed photo's Drive file is
// linked in the new row again (as "PHOTO 1") — with Move instead of Remove, a photo that now belongs to another box.
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'red_photos_resend_removed';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'resendbox1', _shapes: ['L1', 'A', 'B'], row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (1 TOTAL)' } }]);
    await I.settle(T);
    const photos = await T.t.ev('JSON.stringify(S.boxes.get("resendbox1").photos.map(id => ({ id, d: S.photos.get(id).driveId || "" })))').then(JSON.parse);
    if (I.linksAt(T.sh, r.resendbox1).length !== 3 || photos.some(p => !p.d)) throw new Error('setup: not saved ' + JSON.stringify(photos));
    const wrong = photos[2];                                 // the photo of another package
    // Remove photo, Tap again to remove
    await I.cardText(T.t, 'resendbox1');
    await T.t.page.click(`[data-id="resendbox1"] [data-photo="${wrong.id}"]`);
    await T.t.page.click('#lbDel'); await T.t.page.click('#lbDel');
    await T.t.page.waitForTimeout(400); await G.idle(T.t, 30000); await I.settle(T);
    const left = I.linksAt(T.sh, r.resendbox1);
    if (left.length !== 2 || left.includes(wrong.d)) throw new Error('setup: the removed photo did not leave the row ' + JSON.stringify(left));
    // the office deletes the row by mistake
    T.sh.deleteRows(r.resendbox1, 1);
    await I.settle(T);
    if ((await I.st(T.t, 'resendbox1')).state !== 'gone') throw new Error('setup: not gone ' + JSON.stringify(await I.st(T.t, 'resendbox1')));
    await I.tap(T, 'resendbox1', 'resend');
    await I.settle(T);
    const b = await I.st(T.t, 'resendbox1'), now = b.row ? I.linksAt(T.sh, b.row) : [];
    if (!b.row || !b.linked || T.sh.id(b.row) !== b.rid) throw new Error('setup: not sent as a new row ' + JSON.stringify({ row: b.row, linked: b.linked, state: b.state }));
    const own = photos.filter(p => p.id !== wrong.id).map(p => p.d);
    if (own.some(d => !now.includes(d))) fail(`the new row ${b.row} lacks the box's own photos: ${now.length} links`);
    if (now.includes(wrong.d)) fail(`the new row ${b.row} links the photo the operator removed from the box (${now.length} links for a box of ${b.photos} photos: “${Array.from({ length: 15 }, (_, i) => T.sh.disp(b.row, 48 + i)).filter(Boolean).join(', ')}”)`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
