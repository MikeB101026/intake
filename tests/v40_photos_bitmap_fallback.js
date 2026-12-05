const { start } = require('./h.js');
(async () => {
  const t = await start({ linked: false }); let ok = true;
  try {
    await t.page.waitForTimeout(200);
    const dim = await t.ev(`(async () => {
      const c = document.createElement('canvas'); c.width = 12; c.height = 8; c.getContext('2d').fillRect(0,0,12,8);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      window.createImageBitmap = undefined;
      const image = await bitmap(blob); return [image.width, image.height];
    })()`);
    ok = JSON.stringify(dim) === '[12,8]' && !t.errs.length;
  } catch (e) { console.log(e.message); ok = false; } finally { await t.close(); }
  console.log(ok ? 'PASS v40_photos_bitmap_fallback' : 'FAIL v40_photos_bitmap_fallback'); process.exit(ok ? 0 : 1);
})();
