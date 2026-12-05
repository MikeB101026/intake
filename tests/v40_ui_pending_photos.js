const assert = require('assert');
const { start } = require('./h.js');

(async () => {
  const t = await start();
  try {
    await t.page.waitForTimeout(150);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.current = null; S.autoSend = false;
      for (let i = 0; i < 35; i++) S.photos.set('pending-' + i, { id: 'pending-' + i, t: i, box: null,
        split: false, blob: new Blob(['photo'], { type: 'image/png' }) });
      render();
    })()`);
    assert.match(await t.page.locator('#pendCount').textContent(), /^35 photos waiting/);
    assert.strictEqual(await t.page.locator('#pendThumbs button[data-photo]').count(), 30);
    assert.strictEqual((await t.page.locator('#pendThumbs .muted').textContent()).trim(), '+5 more');
    await t.page.locator('#pendThumbs button[data-photo]').first().click();
    assert.strictEqual(await t.page.locator('#lb').isVisible(), true);
    assert.strictEqual(await t.page.locator('#lbTools').isHidden(), true);
    assert.strictEqual((await t.page.locator('#lbCap').textContent()).trim(), 'Tap to zoom');
    await t.page.locator('#lbImg').click();
    assert.match(await t.page.locator('#lbScroll').getAttribute('class'), /zoom/);
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_pending_photos');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
