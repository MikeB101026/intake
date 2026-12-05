const assert = require('assert');
const { start } = require('./h.js');

(async () => {
  const t = await start();
  try {
    await t.page.waitForTimeout(150);
    await t.ev('openSettings()');
    assert.strictEqual(await t.page.locator('#settingsAdvanced').evaluate(el => el.open), false);
    const order = await t.page.evaluate(() => ['settingsEveryday', 'settingsPrinting', 'devicesHeading', 'settingsAdvanced']
      .map(id => [...document.querySelector('#settings .sheet-in').children].indexOf(document.getElementById(id))));
    assert(order[0] < order[1] && order[1] < order[2] && order[2] < order[3]);
    assert.deepStrictEqual(await t.page.locator('#settingsEveryday input').evaluateAll(els => els.map(x => x.id)), ['setAutoSort', 'setAutoSend', 'setTotals', 'setSharp']);
    assert.deepStrictEqual(await t.page.locator('#settingsPrinting input').evaluateAll(els => els.map(x => x.id)), ['setAutoPrint']);

    await t.ev("S.cfg.token = ''; openSettings()");
    assert.strictEqual(await t.page.locator('#settingsAdvanced').evaluate(el => el.open), true);
    const offlineOrder = await t.page.evaluate(() => ['settingsAdvanced', 'settingsEveryday']
      .map(id => [...document.querySelector('#settings .sheet-in').children].indexOf(document.getElementById(id))));
    assert(offlineOrder[0] < offlineOrder[1]);
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_settings');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
