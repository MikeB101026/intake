// TEST GAP (lens: tests; gapOnly — passes on the lab, fails on a planted copy). Owner decision (DECISIONS.md): old photos
// are cleared by hand in Settings; spec 3.11 / the rubric: a photo leaves the phone only when Drive confirmed THAT
// photo. For another phone's box the purge has a second branch (index.html purgeSafe): the copies this phone loaded
// from Drive (src 'drive') may go whether or not the box is saved. Every purge test seeds such a card either with Drive
// copies only or with shots that are all saved, so a planted purgeSafe that takes EVERY photo of another phone's card
// passes the whole suite — and then deletes a shot this phone took that Drive never got.
// The real app on the real Code.gs (v11, box codes): another phone sent a box and saved one photo. This phone shows it
// as a card and loads that photo from Drive. Eight days later the operator adds a shot to that card (+ Camera) where
// the upload doesn't get through, then taps Settings → "Delete photos of boxes already in the sheet" twice.
// The shot Drive hasn't got must stay on the phone (and go to Drive once the signal is back); the Drive copy may go.
const I = require('./lib_ids.js'), { G, L, G2, G6 } = I;
const NAME = 'red_tests_purge_imported_shot';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, dev2 = G6.device(T.be), cells = I.C('MARY JONES', '1Z0000000000000M01', '7', 'HATS');
    const a = T.be.call({ op: 'append', token: dev2.token, checkDupes: true, cv: 39, rows: [{ id: 'otherbox9', day: T.day, cells }] }).placed[0];
    const s = T.be.call({ op: 'photosId', token: dev2.token, stamp: a.stamp, tab: I.MAIN, expect: cells, photos: [{ label: 'LABEL 1', photoId: 'op1', name: 'intake otherbox9 op1.jpg', b64: (await L.jpeg(t.page, 'L2')).toString('base64') }] });
    if (!a.stamp || !s.ok) throw new Error('setup: the other phone\'s box: ' + JSON.stringify([a, s.ok]));
    await I.sync(T);
    const id = ((await I.cards(t, T.day)).find(c => c.rid === a.stamp) || {}).id;
    if (!id) throw new Error('setup: no card of the other phone\'s box');
    await G2.expand(t, id);                                 // the card opened: its photo loads from Drive
    await L.waitFor(t, `(b => b && b.photos.length === 1 && (S.photos.get(b.photos[0]) || {}).src === 'drive')(S.boxes.get(${JSON.stringify(id)}))`, 20000);
    await G.idle(t, 60000);
    // eight days later (the app's clock)
    await t.ev('(() => { const real = Date.now; Date.now = () => real() + 8 * 86400000; return 1; })()');
    // + Camera on that card, where the upload doesn't get through
    T.ctl.hook = op => (op === 'photosId' ? 'ABORT' : undefined);
    await G2.camOnCard(t, id, 1);
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await t.page.waitForTimeout(800); await G.idle(t, 60000);
    const before = await t.ev(`JSON.stringify((b => b.photos.map(p => ({ id: p, src: (S.photos.get(p) || {}).src, drive: !!(S.photos.get(p) || {}).driveId })))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    const shot = before.find(p => p.src !== 'drive');
    if (before.length !== 2 || !shot || shot.drive || (await I.st(t, id)).linked) throw new Error('setup: the card\'s photos: ' + JSON.stringify(before));
    // Settings → delete photos (tap, tap again)
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = (await t.page.textContent('#storeInfo')).trim();
    await t.page.click('#setBack');
    const inMemory = await t.ev(`S.photos.has(${JSON.stringify(shot.id)}) && S.boxes.get(${JSON.stringify(id)}).photos.includes(${JSON.stringify(shot.id)})`);
    const stored = await t.page.evaluate(pid => new Promise(res => { const r = indexedDB.open('intake', 1); r.onsuccess = () => { const q = r.result.transaction('photos').objectStore('photos').get(pid); q.onsuccess = () => { res(!!(q.result && q.result.blob)); r.result.close(); }; q.onerror = () => { res(false); r.result.close(); }; }; r.onerror = () => res(false); }), shot.id);
    if (!inMemory || !stored) fail(`the purge deleted a shot Drive never got (another phone's box, + Camera here; the save had not gone through): on the card ${inMemory}, in the phone's storage ${stored}; Settings said: ${info}`);
    // the signal is back: it goes to Drive and into the row
    T.ctl.hook = null;
    await I.save(T); await I.sync(T);
    const links = I.linksAt(T.sh, a.row);
    if (links.length !== 2) fail(`row ${a.row} links ${links.length} photos once the signal was back (the other phone's and the new shot: 2)`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
