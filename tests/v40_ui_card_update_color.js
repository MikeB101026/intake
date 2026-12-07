// Owner, Dec 7 2026: each main card button has its own color, so a fast tapper knows what he presses without reading:
// Send to sheet green, Looks good white/black, Phone camera the camera yellow, Update sheet row BLUE (the bar's button
// too while it offers the update).
const R = require('./lib_loop_reads.js');
const NAME = 'v40_ui_card_update_color';
const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
(async () => {
  const { t } = await R.open({});
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'A']);
    await R.settle(t);
    const b = await R.box(t, id);
    if (!b.sheetRow) throw new Error('setup: the box is not in the sheet');
    await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
    const card = t.page.locator(`[data-id="${id}"]`);
    await card.locator('[data-field="weight"]').fill('45');
    await card.locator('[data-field="weight"]').press('Tab');
    await t.page.waitForTimeout(300);
    const upd = card.locator('[data-act="upd"]');
    if (!(await upd.count())) throw new Error('setup: no Update sheet row after editing the weight');
    const look = el => el.evaluate(e => { const s = getComputedStyle(e); return { bg: s.backgroundColor, fg: s.color }; });
    for (const scheme of ['dark', 'light']) {
      await t.page.emulateMedia({ colorScheme: scheme });
      await t.page.waitForTimeout(50);
      const u = await look(upd), cam = await look(t.page.locator('#phoneCamBtn')), bar = await look(t.page.locator('#sendBtn'));
      const probe = cls => t.ev(`(() => { const e = document.createElement('button'); e.className = ${JSON.stringify(cls)}; document.body.append(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; })()`);
      const go = await probe('btn go'), white = await probe('btn primary');
      const [r, g, bl] = rgb(u.bg);
      if (!(bl > r + 60 && bl > g + 20)) fail(`${scheme}: Update sheet row is not blue (${u.bg})`);
      for (const [name, other] of [['the camera yellow', cam.bg], ['Send to sheet green', go], ['Looks good white/black', white]]) if (u.bg === other) fail(`${scheme}: Update sheet row has the same color as ${name}`);
      if (await t.page.locator('#sendBtn').getAttribute('data-mode') !== 'update') fail(`${scheme}: the bar does not offer the update`);
      else if (bar.bg !== u.bg) fail(`${scheme}: the bar's Update is not the card's blue (${bar.bg} vs ${u.bg})`);
      if (contrast(rgb(u.fg), rgb(u.bg)) < 4.5) fail(`${scheme}: Update sheet row text is hard to read (${u.fg} on ${u.bg})`);
    }
  } catch (e) { fail('exception: ' + String(e.stack).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
