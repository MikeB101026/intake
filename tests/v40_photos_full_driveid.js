// The phone's storage is full for photo records (box records still fit — the r_R22 model) while a sent box's photos are
// saved to Drive (backend v11, Code.gs itself). Noting a photo's Drive id on the photo rewrites its whole picture, which
// is refused; Drive has the file and the row its link all the same. The ids must still reach the phone's storage (on
// the box), so after a restart the photos count as saved to Drive and the purge (8+ days) can clear them (v40 before:
// each try noted one id in memory only and failed, a later try marked the box saved, and after a restart those photos
// were "not saved to Drive" for good: never cleared, never saved again).
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_full_driveid';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s;
    // localStorage __pf = '1': a photo record with its picture can't be written
    await t.page.context().addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, ...a) {
        let full = false; try { full = localStorage.getItem('__pf') === '1'; } catch (e) {}
        if (full && this.name === 'photos' && v && v.blob) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return put.call(this, v, ...a);
      };
    });
    const B = G.sentBox({ id: 'fb', day, seq: 1, sheetRow: 101, createdAt: Date.now() - 8 * 86400000, photos: ['f0', 'f1', 'f2'], photosLinked: false, row: { customer: 'FAY BLUM', tracking: 'TBA900000000001' } });
    P.G6.boxRow(be.sh, 101, day, B.sentCells.slice(0, 7), []); P.coded(be, B);
    await P.injectP(t, [{ id: 'f0', shape: 'L1', kind: 'label', box: 'fb' }, { id: 'f1', shape: 'A', kind: 'item', box: 'fb' }, { id: 'f2', shape: 'B', kind: 'item', box: 'fb' }], [B]);
    await t.page.evaluate(() => { localStorage.setItem('autoSend', '0'); localStorage.setItem('__pf', '1'); });
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t, 90000);
    // space is freed (the operator's purge of older boxes); a retry comes round
    await t.page.evaluate(() => localStorage.setItem('__pf', '0'));
    await t.ev('retryLinks(true), 1'); await t.page.waitForTimeout(500); await G.idle(t, 90000);
    if (P.linked(be, 101).length !== 3) fail('row 101 links ' + P.linked(be, 101).length + ' photos');
    const n0 = ctl.bodies.filter(b => b.op === 'photosId').length;
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t, 90000);
    const st = await t.ev(`JSON.stringify((b => ({ linked: !!b.photosLinked, saved: [...driveSavedIds(b)].sort(), err: b.linkError || '' }))(S.boxes.get('fb')))`).then(JSON.parse);
    if (!st.linked || st.saved.join() !== 'f0,f1,f2') fail('after a restart, photos saved to Drive: ' + JSON.stringify(st));
    const ids = await t.ev(`JSON.stringify(S.boxes.get('fb').photos.map(id => (S.photos.get(id) || {}).driveId || null))`).then(JSON.parse);
    if (ids.join() !== P.linked(be, 101).join()) fail('Drive ids on the phone ' + JSON.stringify(ids) + ' vs the row\'s links ' + P.linked(be, 101).join());
    // the purge clears all 3 (Drive confirmed each one)
    await t.ev(`$('#purgeBtn').click(), 1`); await t.page.waitForTimeout(200);
    await t.ev(`$('#purgeBtn').click(), 1`);
    await L.waitFor(t, `/Deleted/.test(document.querySelector('#storeInfo').textContent)`, 15000);
    const info = await t.ev(`document.querySelector('#storeInfo').textContent`);
    if (!/Deleted 3 photos\./.test(info) || /aren’t saved/.test(info)) fail('purge: ' + info);
    await t.page.waitForTimeout(500);
    if (ctl.bodies.filter(b => b.op === 'photosId').length !== n0) fail('photos saved again after the restart');
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
