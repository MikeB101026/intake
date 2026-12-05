const assert = require('assert');
const { start } = require('./h.js');

(async () => {
  const t = await start();
  try {
    for (const width of [320, 375, 412]) {
      await t.page.setViewportSize({ width, height: 915 });
      await t.page.waitForTimeout(40);
      const box = await t.page.evaluate(() => {
        const send = document.querySelector('#sendBtn').getBoundingClientRect();
        const camera = document.querySelector('#phoneCamBtn').getBoundingClientRect();
        const bar = document.querySelector('.bar').getBoundingClientRect();
        return { sendX: send.x, sendY: send.y, sendW: send.width, sendH: send.height,
          cameraX: camera.x, cameraY: camera.y, cameraH: camera.height, barH: bar.height,
          gap: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-gap')),
          pageBottom: parseFloat(getComputedStyle(document.querySelector('.wrap')).paddingBottom) };
      });
      assert.strictEqual(box.sendY, box.cameraY, `${width}px: camera button should stay beside Send`);
      assert(box.cameraX >= box.sendX + box.sendW, `${width}px: camera button should follow Send`);
      assert(box.sendH >= 52 && box.sendH === box.cameraH, `${width}px: bottom actions should share a 52px+ height`);
      assert.strictEqual(box.gap, Math.ceil(box.barH), `${width}px: measured bar height should update`);
      assert(box.pageBottom >= box.gap + 20, `${width}px: last card should clear the bottom bar`);
    }
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_bar_layout');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
