const { start } = require('./h.js');
(async () => {
  const t = await start({ linked: false }); let ok = true;
  try {
    await t.page.waitForTimeout(250);
    await t.ev(`(async () => {
      const b = { id: 'repair-box', day: TODAY(), seq: 1, createdAt: Date.now(), photos: [], status: 'new', row: { customer: '', tracking: '', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }, proof: [], flags: [], badges: [], edited: {}, sheetRow: null, noTotals: false };
      const blob = new Blob([new Uint8Array([1,2,3])], { type: 'image/jpeg' });
      await putBox(b); await putPhoto({ id: 'repair-photo', t: Date.now(), blob, box: b.id, kind: 'item', src: 'phone' });
    })()`);
    await t.page.reload({ waitUntil: 'load' }); await t.page.waitForFunction(() => typeof window.__ev === 'function');
    await t.page.waitForFunction(() => window.__ev("S.ready && S.boxes.get('repair-box')?.photos.includes('repair-photo')"));
    const state = await t.ev("(async () => { const p = await getPhoto('repair-photo'); return JSON.stringify({ listed:S.boxes.get('repair-box').photos, box:S.photos.get('repair-photo').box, pending:pendingPhotos().length, blob:!!(p && p.blob && p.blob.size) }); })()");
    ok = JSON.stringify(JSON.parse(state)) === JSON.stringify({ listed: ['repair-photo'], box: 'repair-box', pending: 0, blob: true });
    if (t.errs.length) ok = false;
  } catch (e) { console.log(e.message); ok = false; } finally { await t.close(); }
  console.log(ok ? 'PASS v40_photos_rehome' : 'FAIL v40_photos_rehome'); process.exit(ok ? 0 : 1);
})();
