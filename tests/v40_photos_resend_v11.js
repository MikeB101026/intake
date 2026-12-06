// "Send as a new row" on backend v11 (links are ADDED, only photos Drive hasn't confirmed are sent). A box whose photos
// were already saved to its old row (their Drive ids, or the old app's legacy marks) is sent as a new row: the new row
// must get every one of its photos (v40 before: the Drive ids of the OLD row's links counted as "saved", nothing was sent,
// the card said "photos linked" while the new row had no links, and the purge could then erase the phone copies).
//  1) a v40 box whose 2 photos were saved to row C (Drive ids), its tracking has no number (DELIVERED BY VENDOR);
//  2) a v39 box (no Drive ids: the old app's marks) at row L.
// Each: the sync finds its row is an earlier day's (wrongRow), "Send as a new row" + OK: a new row is written and BOTH
// photos are saved to it, linked there; the box is marked saved only then.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_photos_resend_v11';
(async () => {
  const ctl = {};
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G.makeBackend11(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const old = Date.now() - 8 * 86400000;
    const rowC = ctl.sheet.next++, rowL = ctl.sheet.next++;
    const v = G.sentBox({ id: 'vend', seq: 9, sheetRow: rowC, createdAt: old, row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', contents: 'LINENS (2 TOTAL)' }, photos: ['vend-l', 'vend-i'], photosLinked: false });
    const lg = G.sentBox({ id: 'leg', seq: 10, sheetRow: rowL, createdAt: old, sentAt: Date.now() - 600000, row: { customer: 'LEO GRANT', tracking: 'DELIVERED BY ACME', weight: '20', contents: 'RUG (1 TOTAL)' }, photos: ['leg-l', 'leg-i'], photosLinked: true });
    ctl.sheet.rows.push({ row: rowC, day: v.day, cells: v.sentCells.slice(0, 7), pics: [] });
    ctl.sheet.rows.push({ row: rowL, day: lg.day, cells: lg.sentCells.slice(0, 7), pics: [{ id: 'OLDAPPLABELxxxxxxxxxxxxxx', label: 'LABEL 1' }, { id: 'OLDAPPINSIDExxxxxxxxxxxxx', label: 'INSIDE 1' }] });
    const t0 = Date.now() - 900000;
    await G.inject(t, [{ id: 'vend-l', shape: 'L3', kind: 'label', box: 'vend' }, { id: 'vend-i', shape: 'D', kind: 'item', box: 'vend' },
      { id: 'leg-l', shape: 'L2', kind: 'label', box: 'leg', t: t0 }, { id: 'leg-i', shape: 'C', kind: 'item', box: 'leg', t: t0 }], [v, lg]);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(500); await G.idle(t, 60000);
    // setup: vend saved to row C (Drive ids); leg noted as the old app's save (legacy marks), nothing sent for it
    const s0 = await t.ev(`JSON.stringify({ v: (b => ({ linked: !!b.photosLinked, ids: b.photos.map(id => (S.photos.get(id) || {}).driveId || null) }))(S.boxes.get('vend')),
      l: (b => ({ linked: !!b.photosLinked, legacy: b.legacyIds || null }))(S.boxes.get('leg')) })`).then(JSON.parse);
    if (!s0.v.linked || s0.v.ids.some(x => !x) || !ctl.uploads.some(u => u.row === rowC && u.n === 2)) throw new Error('setup: vend not saved to row ' + rowC + ': ' + JSON.stringify([s0, ctl.uploads]));
    if (!s0.l.linked || !s0.l.legacy || s0.l.legacy.length !== 2) throw new Error('setup: leg not noted as the old app\'s save: ' + JSON.stringify(s0.l));
    // the sync finds both rows are an earlier day's boxes (wrongRow); no sync in between that would clear it
    await t.ev('syncBusy = true, 1');
    for (const [id, row] of [['vend', rowC], ['leg', rowL]]) {
      await t.ev(`patchBox(${JSON.stringify(id)}, x => { x.wrongRow = true; }).then(() => 1)`);
      await G.expand(t, id);
      t.page.once('dialog', d => d.accept().catch(() => {}));       // its tracking has no number: OK sends it as a new row
      await t.page.click(`[data-id="${id}"] [data-act="resend"]`);
      await L.waitFor(t, `S.boxes.get(${JSON.stringify(id)}).sheetRow && S.boxes.get(${JSON.stringify(id)}).sheetRow !== ${row}`, 15000);
      await G.idle(t, 60000);
      const nb = await G.box(t, id), nr = nb.sheetRow;
      const up = ctl.uploads.filter(u => u.row === nr), links = (ctl.avbj.get(nr) || []);
      if (!up.length || up.reduce((n, u) => n + u.n, 0) !== 2) fail(`${id}: photos sent to the new row ${nr}: ` + JSON.stringify(ctl.uploads.map(u => [u.row, u.n])));
      if (links.length !== 2) fail(`${id}: the new row ${nr} links ${links.length} photos: ` + JSON.stringify(links));
      if (!nb.linked || nb.linkError) fail(`${id}: box after "Send as a new row": ` + JSON.stringify(nb));
      const st = await t.ev(`JSON.stringify((b => ({ full: !!b.fullSave, legacy: !!b.legacyPhotoLinks, ids: b.photos.map(x => (S.photos.get(x) || {}).driveId || null) }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
      const newIds = new Set(links.map(l => l.id));
      if (st.full || st.legacy || st.ids.some(x => !newIds.has(x))) fail(`${id}: its photos' Drive ids are not the new row's links: ` + JSON.stringify([st, links]));
    }
    await t.ev('syncBusy = false, 1');
    // what the purge would clear now is exactly what the new rows link
    const purge = await t.ev('JSON.stringify(purgeCandidates().map(c => c.id).sort())').then(JSON.parse);
    if (purge.join() !== 'leg-i,leg-l,vend-i,vend-l') fail('purge candidates: ' + purge.join());
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
