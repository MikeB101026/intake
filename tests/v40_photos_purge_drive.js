// Settings → "Delete photos of boxes already in the sheet (older than 7 days)": a photo leaves the phone exactly when
// Drive confirmed THAT photo, whenever it was shot (backend v11, Code.gs itself):
//  - another phone's photos loaded here from Drive (stored after the box was sent): deleted; the card loads them from
//    Drive again when it is opened (v40 before: never deleted, the phone filled up);
//  - a + Camera shot added to a sent box after the send, saved with its own Drive id: deleted (v40 before: kept for good);
//  - a shot Drive hasn't confirmed: kept, and said; photos the previous app saved (no Drive id): kept, and said so
//    truthfully (not "aren't saved to Drive"); a box under 7 days old: kept, and not counted as unsaved.
// Box codes (v40 fix 8): "confirmed" means answered by a v11 save of the box's code AND linked in the row carrying it
// (rowLinkIds); a box with a photo still to save keeps all of them.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_purge_drive';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const day = G.daysAgo(8), old = Date.now() - 8 * 86400000, sent = old + 60000, later = Date.now() - 86400000;
    const s = await P.boot({ day }); t = s.t; const { be } = s;
    s.ctl.hook = (op, body) => (op === 'photosId' && body.stamp === G.ridFor('boxw') ? 'ABORT' : undefined);   // boxw's save never gets through
    const K1 = 'OTHERL4xxxxxxxxxxxxxxxx', K2 = 'OTHERCxxxxxxxxxxxxxxxxx';
    await P.driveFile(t, be, K1, 'L4'); await P.driveFile(t, be, K2, 'C');
    const base = { day, createdAt: old, sentAt: sent, photosLinked: true, linkedBv: 11 };
    const K = G.sentBox(Object.assign({}, base, { id: 'K', seq: 1, sheetRow: 100, photos: ['k1', 'k2'], imported: true, pics: [P.link(K1, 'LABEL 1'), P.link(K2, 'INSIDE 1')], picsDone: [K1, K2], row: { customer: 'ANNA LEE', tracking: 'TBA444444444444' } }));
    const DD = ['DRIVED1xxxxxxxxxxxxxxxx', 'DRIVED2xxxxxxxxxxxxxxxx'];
    const D = G.sentBox(Object.assign({}, base, { id: 'boxd', seq: 2, sheetRow: 101, photos: ['d1', 'd2'], photosLinked: true, linkedBv: 11, savedIds: DD, rowLinkIds: DD }));
    const W = G.sentBox(Object.assign({}, base, { id: 'boxw', seq: 5, sheetRow: 104, photos: ['w1'], photosLinked: false, linkError: 'No connection', linkErrAt: Date.now(), row: { customer: 'WALT WEST', tracking: 'TBA555555555555' } }));
    const Lg = G.sentBox(Object.assign({}, base, { id: 'Lg', coded: false, seq: 3, sheetRow: 102, photos: ['g1', 'g2', 'g3'], linkedBv: undefined, row: { customer: 'MARY JONES', tracking: 'TBA222222222222' } }));
    const Y = G.sentBox(Object.assign({}, base, { id: 'Y', seq: 4, sheetRow: 103, photos: ['y1', 'y2'], createdAt: Date.now(), sentAt: Date.now(), day: G.today(), row: { customer: 'PETER PAN', tracking: 'TBA333333333333' } }));
    for (const b of [K, D, Lg, W]) P.G6.boxRow(be.sh, b.sheetRow, day, b.sentCells.slice(0, 7), b === K ? K.pics : b === D ? DD.map((id, i) => P.link(id, i ? 'INSIDE 1' : 'LABEL 1')) : []);
    P.G6.boxRow(be.sh, 103, G.today(), Y.sentCells.slice(0, 7));
    for (const b of [K, D, Y, W]) P.coded(be, b);           // (box codes: Lg was saved by the old app, before codes)
    await P.injectP(t, [
      { id: 'k1', shape: 'L4', kind: 'label', box: 'K', src: 'drive', t: later }, { id: 'k2', shape: 'C', kind: 'item', box: 'K', src: 'drive', t: later },
      { id: 'd1', shape: 'L1', kind: 'label', box: 'boxd', t: old }, { id: 'd2', shape: 'A', kind: 'item', box: 'boxd', t: sent + 3600000 }, { id: 'w1', shape: 'B', kind: 'item', box: 'boxw', t: sent + 7200000 },
      { id: 'g1', shape: 'L2', kind: 'label', box: 'Lg', t: old }, { id: 'g2', shape: 'D', kind: 'item', box: 'Lg', t: old }, { id: 'g3', shape: 'E', kind: 'item', box: 'Lg', t: old },
      { id: 'y1', shape: 'L3', kind: 'label', box: 'Y' }, { id: 'y2', shape: 'F', kind: 'item', box: 'Y' }], [K, D, Lg, Y, W],
      { k1: { driveId: K1 }, k2: { driveId: K2 }, d1: { driveId: 'DRIVED1xxxxxxxxxxxxxxxx' }, d2: { driveId: 'DRIVED2xxxxxxxxxxxxxxxx' }, y1: { driveId: 'DRIVEY1xxxxxxxxxxxxxxxx' }, y2: { driveId: 'DRIVEY2xxxxxxxxxxxxxxxx' } });
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11 && S.boxes.get("Lg").legacyPhotoLinks', 15000); await G.idle(t);
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = (await t.page.textContent('#storeInfo')).trim();
    const left = await t.ev('JSON.stringify(Object.fromEntries(allBoxes().map(b => [b.id, b.photos.filter(id => S.photos.has(id))])))').then(JSON.parse);
    const want = { K: [], boxd: [], Lg: ['g1', 'g2', 'g3'], Y: ['y1', 'y2'], boxw: ['w1'] };
    for (const k of Object.keys(want)) if (JSON.stringify(left[k]) !== JSON.stringify(want[k])) fail(`box ${k} kept ${JSON.stringify(left[k])}, expected ${JSON.stringify(want[k])}`);
    if (info !== 'Deleted 4 photos. Kept 1 that aren’t saved to Drive. Kept 3 older photos saved by the previous app version: Drive can’t confirm them one by one.') fail('message: ' + info);
    for (const id of ['k1', 'k2', 'd1', 'd2']) if (await P.stored(t, 'photos', id)) fail(id + ' still stored on the phone');
    const kb = await P.stored(t, 'boxes', 'K'), db = await P.stored(t, 'boxes', 'boxd');
    if (!kb || kb.photos.length || (kb.picsDone || []).length || kb.photosPurged) fail('K as stored: ' + JSON.stringify(kb && { photos: kb.photos, picsDone: kb.picsDone, purged: kb.photosPurged }));
    if (!db || !db.photosPurged || db.photos.length) fail('D as stored: ' + JSON.stringify(db && { photos: db.photos, purged: db.photosPurged }));
    // the other phone's card, opened: its photos load from Drive again
    await t.page.click('#setBack');
    await t.page.selectOption('#daySel', day);
    await G.expand(t, 'K');
    await L.waitFor(t, 'S.boxes.get("K").photos.filter(id => S.photos.has(id)).length === 2 && !picsLoading.size', 15000).catch(() => {});
    const k2 = await t.ev('JSON.stringify(S.boxes.get("K").photos.map(id => (S.photos.get(id) || {}).driveId).sort())');
    if (k2 !== JSON.stringify([K1, K2].sort())) fail('K after opening its card: ' + k2);
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
