// PHOTOS (recheck 5, item 4): "Send as a new row" for a box older than 7 days whose photos were saved to its OLD row
// (their Drive ids are that row's links). The new row is written, but the save of every photo to it fails (no signal,
// Drive busy) and waits for its retry. Meanwhile the operator taps the purge in Settings twice. Those photos are not
// saved to the box's row yet: the purge must keep them (v40 round 5: it counted the old row's Drive ids as saved, deleted
// the phone copies, and the retry then marked the box saved with nothing sent — the new row never got its photos). Once
// the retry has saved them to the new row, the purge may clear them. Backend v11 (lib_g2 makeBackend11).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_photos_resend_purge';
(async () => {
  const ctl = {};
  const inner = G.makeBackend11(ctl);
  let failPhotos = false;
  const backend = async (op, body, calls) => (op === 'photos' && failPhotos ? { error: 'Drive is busy. Try again.' } : inner(op, body, calls));
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const old = Date.now() - 8 * 86400000;
    const rowC = ctl.sheet.next++;
    const v = G.sentBox({ id: 'vend', seq: 9, sheetRow: rowC, createdAt: old, row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', contents: 'LINENS (2 TOTAL)' }, photos: ['vend-l', 'vend-i'], photosLinked: false });
    ctl.sheet.rows.push({ row: rowC, day: v.day, cells: v.sentCells.slice(0, 7), pics: [] });
    await G.inject(t, [{ id: 'vend-l', shape: 'L3', kind: 'label', box: 'vend' }, { id: 'vend-i', shape: 'D', kind: 'item', box: 'vend' }], [v]);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(500); await G.idle(t, 60000);
    const s0 = await t.ev(`JSON.stringify((b => ({ linked: !!b.photosLinked, ids: b.photos.map(id => (S.photos.get(id) || {}).driveId || null) }))(S.boxes.get('vend')))`).then(JSON.parse);
    if (!s0.linked || s0.ids.some(x => !x)) throw new Error('setup: vend not saved to row ' + rowC + ': ' + JSON.stringify(s0));
    // its row turns out to be an earlier day's (wrongRow); "Send as a new row" + OK; the save to the new row fails
    await t.ev('syncBusy = true, 1');
    await t.ev(`patchBox('vend', x => { x.wrongRow = true; }).then(() => 1)`);
    await G.expand(t, 'vend');
    failPhotos = true;
    t.page.once('dialog', d => d.accept().catch(() => {}));
    await t.page.click(`[data-id="vend"] [data-act="resend"]`);
    await L.waitFor(t, `S.boxes.get('vend').sheetRow && S.boxes.get('vend').sheetRow !== ${rowC}`, 15000);
    await G.idle(t, 90000);
    const s1 = await t.ev(`JSON.stringify((b => ({ row: b.sheetRow, full: !!b.fullSave, linked: !!b.photosLinked }))(S.boxes.get('vend')))`).then(JSON.parse);
    if (!s1.full || s1.linked) throw new Error('setup: the save to the new row did not fail: ' + JSON.stringify(s1));
    const cand = await t.ev('JSON.stringify(purgeCandidates().map(c => c.id).sort())').then(JSON.parse);
    if (cand.length) fail('purge lists photos not saved to the new row yet: ' + cand.join());
    // the operator taps the purge twice
    await t.ev(`document.querySelector('#purgeBtn').click(), 1`); await t.page.waitForTimeout(200);
    await t.ev(`document.querySelector('#purgeBtn').click(), 1`); await t.page.waitForTimeout(1500);
    const s2 = await t.ev(`JSON.stringify((b => ({ n: b.photos.length, purged: !!b.photosPurged }))(S.boxes.get('vend')))`).then(JSON.parse);
    if (s2.n !== 2) fail(`the purge deleted ${2 - s2.n} of its photos before the new row had them`);
    // the retry saves both photos to the new row; only then may the purge clear them
    failPhotos = false;
    await t.ev('syncBusy = false, 1');
    await t.ev(`patchBox('vend', x => { linkFresh(x); }).then(() => { retryLinks(true); return 1; })`);
    await L.waitFor(t, `S.boxes.get('vend').photosLinked`, 20000).catch(() => {}); await G.idle(t, 60000);
    const links = ctl.avbj.get(s1.row) || [];
    if (links.length !== 2) fail(`the new row ${s1.row} links ${links.length} photos: ` + JSON.stringify(links));
    const after = await t.ev('JSON.stringify(purgeCandidates().map(c => c.id).sort())').then(JSON.parse);
    if (after.join() !== 'vend-i,vend-l') fail('purge candidates once saved to the new row: ' + after.join());
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
