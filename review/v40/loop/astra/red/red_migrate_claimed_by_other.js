// Upgrade of a v39 phone whose box has a photo that never went to Drive, when ANOTHER phone touches that box first
// (found by running v39, then this app on its storage, against Code.gs itself).
// Phone A (v39, backend v10) sends a box (row 100, its 2 photos saved) and then adds a photo with "+ Camera" on the sent
// card — v39 never uploads such a photo. Backend v11 with box codes is deployed, then the app update arrives: on phone A
// the box is "sent before the sheet kept box codes" (legacy), its photo waits, and its card says CONFIRM ITS ROW with
// [This is its row…]. Before the operator gets to it, phone B (already updated) — whose card of that row is a "typed in
// sheet" card, since the row carries no code — takes a "+ Camera" photo on its card: the app attaches that card to the row
// by itself (owner question 3, the default) and saves B's photo. The row now carries phone B's code.
// Expected (SPEC-8 3.8/3.9: a box sent before codes with something waiting offers "This is its row…" and its photos go
// once its row is confirmed; plain data safety: a photo that only this phone holds must have a way to Drive): phone A's
// operator can still confirm row 100 as this box's row, and the waiting photo is then saved beside the other links.
// Today: "This is its row…" lists only rows without a code — "No row of that day is without a box code." — so the box
// can never be confirmed, its photo and its change never leave the phone, the bar says "1 box needs checking" for good,
// and a second card of the same row appears.
const M = require('./redlib_migrate.js'), { G2, L, G6 } = M;
const NAME = 'red_migrate_claimed_by_other';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await M.open({ app: 'v39', v: 10 });
    const { W } = T;
    const a = await M.shoot(T, ['L1', 'A'], { customer: 'ANNA ONE', tracking: '1Z0000000000000A01' });
    await M.send(T);
    await G2.camOnCard(T.t, a, 1);                                   // "+ Camera" on the sent card: one more photo
    await T.t.page.click('#camDone'); await T.t.page.waitForTimeout(500); await M.idle(T);
    const b0 = await M.box(T, a), row = b0.sheetRow, v39links = M.linksAt(W.sh, row);
    if (row !== 100 || b0.photos.length !== 3 || v39links.length !== 2) throw new Error('setup: v39 box: ' + JSON.stringify({ row, photos: b0.photos.length, links: v39links.length }));
    W.deploy(11);                                                   // backend v11, setup(): box codes on
    await M.load(T, 'v40');                                         // phone A takes the app update
    await L.waitFor(T.t, `S.boxes.get(${JSON.stringify(a)}).photosLinked === false`, 15000).catch(() => {});
    await M.idle(T);
    const b1 = await M.box(T, a);
    if (b1.rowState !== 'legacy' || b1.photosLinked || b1.rid) throw new Error('setup: phone A after the update: ' + JSON.stringify({ state: b1.rowState, linked: b1.photosLinked, rid: b1.rid }));
    const waiting = JSON.parse(await M.ev(T, `JSON.stringify(S.boxes.get(${JSON.stringify(a)}).photos.filter(id => !legacySet(S.boxes.get(${JSON.stringify(a)})).has(id)))`));
    if (waiting.length !== 1) throw new Error('setup: photos waiting on phone A: ' + waiting.length);
    // phone B (another linked device, on this app): "+ Camera" on its typed card of row 100 — the card's claim, then its photo
    const B = G6.device(W.be), cells7 = W.sh.row(row).slice(0, 7);
    const claim = W.be.call({ op: 'claim', token: B.token, mode: 'attach', tab: M.MAIN, boxId: 'mxb9zz00cardofrowb', day: W.day, expectCells: cells7 });
    if (!claim.stamp || claim.row !== row) throw new Error('setup: phone B’s claim: ' + JSON.stringify(claim));
    const shot = W.be.call({ op: 'photosId', token: B.token, stamp: claim.stamp, tab: M.MAIN, row, expect: cells7, photos: [{ label: 'INSIDE 2', photoId: 'bshot1', name: 'intake mxb9zz00cardofrowb bshot1.jpg', b64: (await L.jpeg(T.t.page, 'B')).toString('base64') }] });
    const bLink = ((shot.saved || [])[0] || {}).id;
    if (!bLink) throw new Error('setup: phone B’s photo: ' + JSON.stringify(shot));
    // phone A: the next sheet check, then the operator does what the card offers for its row
    await M.ev(T, 'syncDay().then(() => 1)'); await M.idle(T);
    await M.cardText(T, a);                                          // (its card opened)
    if (await T.t.page.$(`[data-id="${a}"] [data-act="attach"]`)) await M.tap(T, a, 'attach');   // "This is its row…"
    await T.t.page.waitForTimeout(500); await M.idle(T);
    const offer = await T.t.page.$(`[data-id="${a}"] [data-row="${row}"]`), listed = (await M.cardText(T, a)).match(/Rows of [^:]*:.*?Cancel|No row of that day[^.]*\./);
    if (offer) {
      T.t.page.once('dialog', d => d.accept().catch(() => {}));
      await offer.click(); await T.t.page.waitForTimeout(500); await M.idle(T, 60000);
      await M.ev(T, 'retryLinks(true), 1'); await M.idle(T, 60000);
    }
    const b2 = await M.box(T, a), links = M.linksAt(W.sh, row);
    const mine = await M.ev(T, `(S.photos.get(${JSON.stringify(waiting[0])}) || {}).driveId || ''`);
    if (!mine || !links.includes(mine) || !b2.photosLinked)
      fail(`phone A’s box can’t be confirmed on its row ${row} any more (${offer ? 'the row was offered, but the photo did not save: ' + JSON.stringify({ state: b2.rowState, linked: !!b2.photosLinked }) : '“This is its row…” shows: ' + (listed ? listed[0] : 'nothing for row ' + row)}): its photo taken with + Camera stays on the phone only, row ${row} has ${links.length} links`);
    if (!links.includes(bLink) || v39links.some(id => !links.includes(id))) fail('links of the row were lost: ' + JSON.stringify({ before: [...v39links, bLink], now: links }));
    if (W.be.violations.length) fail('harness invariant: ' + W.be.violations.join(' | '));
    if (M.pageErrors(T).length) fail('page errors ' + JSON.stringify(M.pageErrors(T)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  M.report(NAME, ok, why);
})();
