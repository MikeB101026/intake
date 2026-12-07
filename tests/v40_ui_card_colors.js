// Owner, Dec 7 2026: the card's Phone camera is the same yellow as the bar's PHONE CAMERA (the button a box starts
// with), and "Looks good" stops using that yellow: it is green, so the two never look alike. Both themes, readable text.
const assert = require('assert');
const { start } = require('./h.js');

const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

(async () => {
  const t = await start();
  try {
    await t.page.waitForTimeout(150);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.busy = false;
      const b = { id: 'ui-colors', seq: 1, day: TODAY(), createdAt: Date.now(), status: 'read', ok: false,
        imported: true, noTotals: false, row: { customer: 'ACME', tracking: 'TRK9876', pieces: 1, weight: '1',
          shipper: 'UPS', invoice: false, contents: 'WIDGET (2 TOTAL)' }, note: '', photos: [],
        proof: [{ line: 'WIDGET (2 TOTAL)', photos: [] }], flags: ['COUNT UNSURE'], badges: [], edited: {}, sheetRow: null };
      S.boxes.set(b.id, b); S.expanded = new Set([b.id]); render();
    })()`);
    const card = t.page.locator('[data-id="ui-colors"]');
    const look = el => el.evaluate(e => { const s = getComputedStyle(e); return { bg: s.backgroundColor, fg: s.color, cls: e.className }; });
    assert.strictEqual(await card.locator('[data-act="ok"]').count(), 1, 'the card shows Looks good');
    for (const scheme of ['dark', 'light']) {
      await t.page.emulateMedia({ colorScheme: scheme });
      await t.page.waitForTimeout(50);
      const bar = await look(t.page.locator('#phoneCamBtn'));
      const cam = await look(card.locator('.card-pair [data-act="phone-cam"]'));
      const ok = await look(card.locator('[data-act="ok"]'));
      assert.strictEqual(cam.bg, bar.bg, `${scheme}: the card's Phone camera is the bar's PHONE CAMERA yellow (${cam.bg} vs ${bar.bg})`);
      assert.strictEqual(cam.fg, bar.fg, `${scheme}: same text color as the bar's PHONE CAMERA`);
      assert.notStrictEqual(ok.bg, bar.bg, `${scheme}: Looks good is not the camera yellow`);
      const [r, g, b] = rgb(ok.bg);
      assert.ok(g > r + 40 && g > b + 30, `${scheme}: Looks good is green (${ok.bg})`);
      assert.ok(contrast(rgb(ok.fg), rgb(ok.bg)) >= 4.5, `${scheme}: Looks good text is readable (${ok.fg} on ${ok.bg})`);
      assert.ok(contrast(rgb(cam.fg), rgb(cam.bg)) >= 4.5, `${scheme}: Phone camera text is readable (${cam.fg} on ${cam.bg})`);
    }
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_card_colors');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
