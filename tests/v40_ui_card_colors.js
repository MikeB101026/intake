// Owner, Dec 7 2026: the card's Phone camera is the same yellow as the bar's PHONE CAMERA (the button a box starts
// with); Send to sheet is GREEN (on the card and on the bar while it sends) and Looks good is WHITE (black in light
// mode, the old Send look), so a fast tapper tells them apart by color. Both themes, readable text.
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
      const r = { ...JSON.parse(JSON.stringify(b)), id: 'ui-ready', seq: 2, ok: true, flags: [] };
      S.boxes.set(b.id, b); S.boxes.set(r.id, r); S.expanded = new Set([b.id, r.id]); render();
    })()`);
    const card = t.page.locator('[data-id="ui-colors"]');
    const look = el => el.evaluate(e => { const s = getComputedStyle(e); return { bg: s.backgroundColor, fg: s.color, cls: e.className }; });
    const ready = t.page.locator('[data-id="ui-ready"]');
    assert.strictEqual(await card.locator('[data-act="ok"]').count(), 1, 'the card shows Looks good');
    assert.strictEqual(await ready.locator('[data-act="send1"]').count(), 1, 'the ready card shows Send to sheet');
    assert.strictEqual(await t.page.locator('#sendBtn').getAttribute('data-mode'), 'send', 'the bar offers Send');
    const probe = cls => t.ev(`(() => { const e = document.createElement('button'); e.className = ${JSON.stringify(cls)}; document.body.append(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; })()`);
    for (const scheme of ['dark', 'light']) {
      await t.page.emulateMedia({ colorScheme: scheme });
      await t.page.waitForTimeout(50);
      const bar = await look(t.page.locator('#phoneCamBtn'));
      const cam = await look(card.locator('.card-pair [data-act="phone-cam"]'));
      const ok = await look(card.locator('[data-act="ok"]')), send = await look(ready.locator('[data-act="send1"]')), barSend = await look(t.page.locator('#sendBtn'));
      assert.strictEqual(cam.bg, bar.bg, `${scheme}: the card's Phone camera is the bar's PHONE CAMERA yellow (${cam.bg} vs ${bar.bg})`);
      assert.strictEqual(cam.fg, bar.fg, `${scheme}: same text color as the bar's PHONE CAMERA`);
      assert.strictEqual(ok.bg, await probe('btn primary'), `${scheme}: Looks good has the white/black look (${ok.bg})`);
      const [r, g, b] = rgb(send.bg);
      assert.ok(g > r + 40 && g > b + 30, `${scheme}: Send to sheet is green (${send.bg})`);
      assert.strictEqual(barSend.bg, send.bg, `${scheme}: the bar's Send is the same green as the card's (${barSend.bg})`);
      for (const [name, other] of [['Looks good', ok.bg], ['the camera yellow', bar.bg]]) assert.notStrictEqual(send.bg, other, `${scheme}: Send to sheet looks like ${name}`);
      assert.notStrictEqual(ok.bg, bar.bg, `${scheme}: Looks good is not the camera yellow`);
      for (const [name, x] of [['Looks good', ok], ['Send to sheet', send], ['the bar Send', barSend]]) assert.ok(contrast(rgb(x.fg), rgb(x.bg)) >= 4.5, `${scheme}: ${name} text is readable (${x.fg} on ${x.bg})`);
      assert.ok(contrast(rgb(cam.fg), rgb(cam.bg)) >= 4.5, `${scheme}: Phone camera text is readable (${cam.fg} on ${cam.bg})`);
    }
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_card_colors');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
