// R25: boxes whose photos were saved to Drive by an older app (v37–v39: marked linked, no record of which photos went,
// no Drive id on any photo), 8 days old. Box "leg": its last PHONE CAMERA photo was still being stored on the phone when
// the old app took the box's photos for Drive, so AV–BJ links only 2 of its 3 — that photo's shot time is before the
// send, but it was stored after it (its id says when). Box "norm": an ordinary old box, all 3 photos stored before the
// send. Settings → "Delete photos of boxes already in the sheet": only a photo Drive confirmed may leave the phone
// (owner rule), and Drive confirmed none of these one by one, so "leg" keeps all 3 (v38 deleted the third photo's only
// copy) and so does "norm"; the message says why, truthfully (not "aren't saved to Drive"). Box "exact", saved by v40
// on backend v11 by its box code (each photo's Drive id answered, and linked in the row carrying its code), is cleared.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'r_R25_legacy_purge';
const PORT = +process.env.PORT || 10230;
(async () => {
  const ctl = { v: 11 };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), port: PORT, backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const day = G.daysAgo(8), shot = Date.now() - 8 * 86400000, sent = shot + 20000;
    const pid = (ms, k) => ms.toString(36) + 'abcde' + k;   // the app's photo ids: when the photo was stored, then a random part
    const L1 = pid(shot - 30000, 1), A1 = pid(shot - 20000, 2), B1 = pid(sent + 1500, 3);   // B1: stored 1.5 s after the send
    const N1 = pid(shot - 30000, 4), N2 = pid(shot - 20000, 5), N3 = pid(shot - 10000, 6);
    const leg = G.sentBox({ id: 'leg', coded: false, day, seq: 1, sheetRow: 120, photos: [L1, A1, B1], createdAt: shot - 60000, sentAt: sent, photosLinked: true });
    const norm = G.sentBox({ id: 'norm', coded: false, day, seq: 2, sheetRow: 121, photos: [N1, N2, N3], createdAt: shot - 60000, sentAt: sent, photosLinked: true, row: { customer: 'MARY JONES', tracking: 'TBA222222222222' } });
    const E1 = pid(shot - 30000, 7), E2 = pid(shot - 20000, 8);
    const D67 = ['D6xxxxxxxxxxxxxxxxxxxxxx', 'D7xxxxxxxxxxxxxxxxxxxxxx'];
    const exact = G.sentBox({ id: 'exact', day, seq: 3, sheetRow: 122, photos: [E1, E2], createdAt: shot - 60000, sentAt: sent, photosLinked: true, linkedBv: 11, savedIds: D67, rowLinkIds: D67, row: { customer: 'PETER PAN', tracking: 'TBA333333333333' } });
    await G.inject(t, [{ id: L1, shape: 'L1', kind: 'label', box: 'leg', t: shot - 30000 }, { id: A1, shape: 'A', kind: 'item', box: 'leg', t: shot - 20000 },
      { id: B1, shape: 'B', kind: 'item', box: 'leg', src: 'phone', t: shot },          // its shot time (EXIF): before Finish
      { id: N1, shape: 'L2', kind: 'label', box: 'norm', t: shot - 30000 }, { id: N2, shape: 'C', kind: 'item', box: 'norm', t: shot - 20000 },
      { id: N3, shape: 'D', kind: 'item', box: 'norm', t: shot - 10000 },
      { id: E1, shape: 'L3', kind: 'label', box: 'exact', t: shot - 30000 }, { id: E2, shape: 'E', kind: 'item', box: 'exact', t: shot - 20000 }], [leg, norm, exact]);
    await t.page.evaluate(async ids => {                // the v40 box's photos carry their exact Drive ids (lib_g2's inject() leaves them out)
      const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      await new Promise((res, rej) => {
        const tx = d.transaction('photos', 'readwrite'), s = tx.objectStore('photos');
        for (const [id, driveId] of ids) { const r = s.get(id); r.onsuccess = () => s.put(Object.assign(r.result, { driveId })); }
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
      d.close();
    }, [[E1, 'D6xxxxxxxxxxxxxxxxxxxxxx'], [E2, 'D7xxxxxxxxxxxxxxxxxxxxxx']]);
    ctl.sheet.rows.push({ row: 120, day, cells: leg.sentCells.slice(0, 7), pics: [{ id: 'D1xxxxxxxxxxxxxxxxxxxxxx', label: 'LABEL 1' }, { id: 'D2xxxxxxxxxxxxxxxxxxxxxx', label: 'INSIDE 1' }] },
      { row: 121, day, cells: norm.sentCells.slice(0, 7), pics: [{ id: 'D3xxxxxxxxxxxxxxxxxxxxxx', label: 'LABEL 1' }, { id: 'D4xxxxxxxxxxxxxxxxxxxxxx', label: 'INSIDE 1' }, { id: 'D5xxxxxxxxxxxxxxxxxxxxxx', label: 'INSIDE 2' }] },
      { row: 122, day, cells: exact.sentCells.slice(0, 7), bid: exact.rid, pics: [{ id: 'D6xxxxxxxxxxxxxxxxxxxxxx', label: 'LABEL 1' }, { id: 'D7xxxxxxxxxxxxxxxxxxxxxx', label: 'INSIDE 1' }] });
    await G.reload(t);
    await L.waitFor(t, 'S.boxes.size === 3', 10000); await t.page.waitForTimeout(800); await G.idle(t);
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = await t.page.textContent('#storeInfo');
    const left = await t.ev(`JSON.stringify(Object.fromEntries(allBoxes().map(b => [b.id, b.photos.filter(id => S.photos.has(id)).length])))`).then(JSON.parse);
    if (left.leg !== 3) fail(`box leg: ${left.leg} photos left on the phone (expected all 3: Drive confirmed none of them)`);
    if (left.norm !== 3) fail(`box norm: ${left.norm} photos left (expected all 3: no exact Drive confirmation)`);
    if (left.exact !== 0) fail(`box exact: ${left.exact} photos left (expected cleared: each has its Drive id)`);
    if (info.trim() !== 'Deleted 2 photos. Kept 6 older photos saved by the previous app version: Drive can’t confirm them one by one.') fail('message: ' + info);
    // the old boxes are never sent to Drive again for this (backend v9/v10 would rewrite AV–BJ)
    if (ctl.uploads.length) fail('photos were sent again: ' + JSON.stringify(ctl.uploads.map(u => [u.row, u.who])));
    if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
