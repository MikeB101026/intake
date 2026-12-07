const I = require('./lib_ids.js');
(async () => {
  const T = await I.open(), { t } = T; let ok = true;
  try {
    const code = 'purgebox1.0d6e', drive = 'DRIVE1xxxxxxxxxxxxxxxx';
    I.G6.boxRow(T.sh, 100, T.day, ['TEST', 'TBA123456789012', '1', '', '', 'NO INVOICE', ''], [{ id: drive, label: 'LABEL 1' }]);
    T.sh.set(100, 63, code);
    await t.ev(`(async () => {
      const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.getContext('2d').fillRect(0,0,8,8);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      // (box codes: a photo leaves only from a box bound by its code, all its photos saved — Drive answered this one and
      // its row links it — and a box with a photo still to save keeps everything)
      const row = { customer: 'TEST', tracking: 'TBA123456789012', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' };
      const b = { id: 'purge-box', day: TODAY(), seq: 1, createdAt: Date.now() - 8 * 86400000, photos: [], status: 'sent', row, proof: [], flags: [], badges: [], edited: {}, sheetRow: 100, photosLinked: false, noTotals: false };
      const k = { id: 'keep-box', day: TODAY(), seq: 2, createdAt: Date.now() - 8 * 86400000, photos: [], status: 'sent', row: Object.assign({}, row, { tracking: 'TBA123456789013' }), proof: [], flags: [], badges: [], edited: {}, sheetRow: 10, photosLinked: false, noTotals: false };
      await saveBox(b); await saveBox(k);
      await attachToBox(b.id, [{ id:'saved-photo', t:Date.now(), blob, box:b.id, kind:'label', src:'camera', driveId: ${JSON.stringify(drive)} }]);
      await patchBox(b.id, x => Object.assign(x, { rid: ${JSON.stringify(code)}, rowState: 'ok', tab: 'MAIN LOG (MBS)', accepted: cells(x).slice(0, 7), photosLinked: true, savedIds: [${JSON.stringify(drive)}], rowLinkIds: [${JSON.stringify(drive)}] }));
      await attachToBox(k.id, [{ id:'local-photo', t:Date.now()+1, blob, box:k.id, kind:'item', src:'camera' }]);
      await patchBox(k.id, x => Object.assign(x, { rid: 'keepbox1.0d6e', rowState: 'ok', tab: 'T' }));
    })()`);
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn');
    const prompt = await t.page.textContent('#purgeBtn');
    const before = await t.ev("S.photos.size");
    if (!/Tap again to delete 1 photo/.test(prompt) || before !== 2) ok = false;
    await t.page.click('#purgeBtn');
    await t.page.waitForFunction(() => /^Deleted 1 photo\./.test(document.querySelector('#storeInfo').textContent), null, { timeout: 5000 });
    const after = await t.ev("JSON.stringify({ids:S.boxes.get('purge-box').photos, saved:S.photos.has('saved-photo'), local:S.photos.has('local-photo')})");
    ok = ok && JSON.stringify(JSON.parse(after)) === JSON.stringify({ ids:[], saved:false, local:true });
    if (t.errs.length) ok = false;
  } catch (e) { console.log(e.message); ok = false; } finally { await t.close(); }
  console.log(ok ? 'PASS v40_photos_purge_confirm' : 'FAIL v40_photos_purge_confirm'); process.exit(ok ? 0 : 1);
})();
