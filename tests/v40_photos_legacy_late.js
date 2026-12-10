// A v39 box with photos added AFTER its send (v39's "+ Camera" on the sent card: v39 saved photos only at the send and
// never again, so those shots never reached Drive). At the first start of v40 against backend v11 (Code.gs itself) only
// the photos v39 saved (taken before the send) are the old app's; the later shots go to Drive now and are linked beside
// v39's links (v40 before: every photo of a box of 15 or fewer was marked "saved by the previous app version", so the
// later shots never went anywhere and the card said they were saved).
//  1) first start against v11: the 2 later shots are sent (only those), v39's 5 links stay;
//  2) first start against the live v10, then v11 arrives (the next start): the same.
// Box codes (v40 fix 8): a v39 box sent before codes is 'legacy' — nothing goes until its row is confirmed ("This is its
// row…": a claim on exactly the cells shown). Until then its card says so; then only the 2 later shots go.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_legacy_late';
const v10ping = ctl => { ctl.hook = async (op, body) => op === 'ping' ? Object.assign(ctl.be.call(body), { v: 10 }) : undefined; };
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s; ctl.be = be;
    const sentAt = Date.now() - 600000, before = sentAt - 300000, after = sentAt + 120000;
    const mk = (box, row, seq, customer, trk) => {
      const ids = Array.from({ length: 7 }, (_, i) => box + i);
      const photos = ids.map((id, i) => ({ id, shape: i === 0 ? 'L2' : ['A', 'B', 'C', 'D', 'E', 'F'][i - 1], kind: i === 0 ? 'label' : 'item', box, t: i < 5 ? before + i : after + i }));
      const b = G.sentBox({ id: box, coded: false, day, seq, sheetRow: row, photos: ids, photosLinked: true, sentAt, row: { customer, tracking: trk } });
      const links = ids.slice(0, 5).map((id, i) => P.link(`OLD${box.toUpperCase()}FILE${i}xxxxxxxxxxxxx`, i ? 'INSIDE ' + i : 'LABEL 1'));
      P.G6.boxRow(be.sh, row, day, b.sentCells.slice(0, 7), links);
      return { photos, b, links };
    };
    const sends = row => ctl.bodies.filter(x => x.op === 'photosId' && +x.row === row).flatMap(x => (x.photos || []).map(p => p.photoId));
    const confirmRow = async (box, row) => {             // nothing goes before its row is confirmed; then the operator does
      if (sends(row).length) fail(`${box}: photos sent before its row was confirmed: ${sends(row).join()}`);
      await G.expand(t, box);
      if (!/Sent before the sheet kept box codes \(it was row \d+\)/.test(await G.cardText(t, box))) fail(`${box}: the card doesn't say it waits: ` + (await G.cardText(t, box)).slice(0, 300));
      t.page.once('dialog', d => d.accept());
      await t.ev(`openAttach(${JSON.stringify(box)}).then(() => attachTo(${JSON.stringify(box)}, ${row})).then(() => 1)`);
      await t.page.waitForTimeout(500); await G.idle(t, 60000);
    };
    const check = async (tag, box, row, links) => {
      const sent = sends(row).sort().join();
      if (sent !== `${box}5,${box}6`) fail(`${tag}) photos sent for row ${row}: ${sent || 'none'} (expected the 2 shots taken after the send)`);
      const st = await P.stored(t, 'boxes', box);
      if (!st || !st.photosLinked || st.linkedBv !== 11 || (st.legacyIds || []).slice().sort().join() !== [0, 1, 2, 3, 4].map(i => box + i).join()) fail(`${tag}) ${box} as stored: ` + JSON.stringify(st && { linked: st.photosLinked, bv: st.linkedBv, legacy: st.legacyIds }));
      const now = P.linked(be, row);
      if (now.length !== 7 || now.slice(0, 5).join() !== links.map(l => l.id).join()) fail(`${tag}) row ${row} links: ` + P.rowLinks(be, row).join(','));
      for (const id of [box + '5', box + '6']) { const p = await P.stored(t, 'photos', id); if (!p || !p.driveId) fail(`${tag}) ${id} has no Drive id`); }
    };
    // 1) v11 at the first start
    const a = mk('boxva', 100, 7, 'ANNA LEE', 'TBA700000000001');
    await P.injectP(t, a.photos, [a.b]);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    await confirmRow('boxva', 100);
    await check('1', 'boxva', 100, a.links);
    const card = await G.cardText(t, 'boxva');
    if (/7 photos saved by the previous app version/.test(card)) fail('1) the card says all 7 were saved by the old app: ' + card);
    // 2) v10 at the first start, then v11
    const b = mk('boxvb', 101, 8, 'BEN COLE', 'TBA700000000002');
    await P.injectP(t, b.photos, [b.b]);
    v10ping(ctl);
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv === 10', 15000); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    if (sends(101).length) fail('2) photos sent to the live v10: ' + sends(101).join());
    ctl.hook = null;
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    await confirmRow('boxvb', 101);
    await check('2', 'boxvb', 101, b.links);
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
