const { start } = require('./h.js');
(async () => {
  const t = await start({ linked: false }); let ok = true;
  try {
    await t.page.waitForTimeout(250);
    await t.ev(`(async () => {
      const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.getContext('2d').fillRect(0,0,8,8);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      const b = { id: 'purge-box', day: TODAY(), seq: 1, createdAt: Date.now() - 8 * 86400000, photos: [], status: 'sent', row: { customer: 'TEST', tracking: 'TBA123456789012', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }, proof: [], flags: [], badges: [], edited: {}, sheetRow: 9, photosLinked: false, noTotals: false };
      await saveBox(b);
      await attachToBox(b.id, [{ id:'saved-photo', t:Date.now(), blob, box:b.id, kind:'label', src:'camera', driveId:'drive-1' }]);
      await attachToBox(b.id, [{ id:'local-photo', t:Date.now()+1, blob, box:b.id, kind:'item', src:'camera' }]);
    })()`);
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn');
    const prompt = await t.page.textContent('#purgeBtn');
    const before = await t.ev("S.photos.size");
    if (!/Tap again to delete 1 photo/.test(prompt) || before !== 2) ok = false;
    await t.page.click('#purgeBtn');
    const after = await t.ev("JSON.stringify({ids:S.boxes.get('purge-box').photos, saved:S.photos.has('saved-photo'), local:S.photos.has('local-photo')})");
    ok = ok && JSON.stringify(JSON.parse(after)) === JSON.stringify({ ids:['local-photo'], saved:false, local:true });
    if (t.errs.length) ok = false;
  } catch (e) { console.log(e.message); ok = false; } finally { await t.close(); }
  console.log(ok ? 'PASS v40_photos_purge_confirm' : 'FAIL v40_photos_purge_confirm'); process.exit(ok ? 0 : 1);
})();
