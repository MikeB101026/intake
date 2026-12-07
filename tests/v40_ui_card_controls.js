const assert = require('assert');
const { start } = require('./h.js');

(async () => {
  const t = await start();
  try {
    await t.page.waitForTimeout(150);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.busy = false;
      const b = { id: 'ui-card', seq: 1, day: TODAY(), createdAt: Date.now(), status: 'read', ok: true,
        imported: true, noTotals: false, row: { customer: 'ACME', tracking: 'TRK9876', pieces: 1, weight: '1',
          shipper: 'UPS', invoice: false, contents: 'WIDGET (2 TOTAL)' }, note: '', photos: [],
        proof: [{ line: 'WIDGET (2 TOTAL)', photos: [] }], flags: [], badges: [], edited: {}, sheetRow: null };
      S.boxes.set(b.id, b); S.expanded = new Set([b.id]); b.lastPrintTotal = 8; render();
    })()`);

    const note = t.page.locator('[data-id="ui-card"] [data-field="note"]');
    await note.fill('Check corner');
    await t.page.locator('[data-id="ui-card"] [data-act="notephrase"][data-phrase="0"]').click();
    await t.page.locator('[data-id="ui-card"] [data-act="notephrase"][data-phrase="1"]').click();
    const savedNote = await t.ev("new Promise(r => setTimeout(r, 60)).then(() => S.boxes.get('ui-card').note)");
    assert.strictEqual(savedNote, 'Check corner; Damaged box; Count by colour');

    const qty = t.page.locator('[data-id="ui-card"] [data-act="lineqty-input"]');
    assert.strictEqual(await qty.getAttribute('inputmode'), 'numeric');
    await qty.fill('12'); await qty.press('Tab');
    const contents = await t.ev("new Promise(r => setTimeout(r, 100)).then(() => S.boxes.get('ui-card').row.contents)");
    assert.strictEqual(contents, 'WIDGET (12 TOTAL)');

    const primaryHeight = parseFloat(await t.page.locator('[data-id="ui-card"] .card-primary').evaluate(el => getComputedStyle(el).minHeight));
    const pairHeight = parseFloat(await t.page.locator('[data-id="ui-card"] .card-pair .btn').first().evaluate(el => getComputedStyle(el).minHeight));
    const moreHeight = parseFloat(await t.page.locator('[data-id="ui-card"] .card-more .btn').first().evaluate(el => getComputedStyle(el).minHeight));
    assert(primaryHeight >= 52); assert(pairHeight >= 48); assert(moreHeight >= 44);
    // SPEC-HOLD 4.1: Hold box ends the MORE row (after Print 1/N…, before Undo update), as big as the card's other buttons
    const moreRow = await t.page.locator('[data-id="ui-card"] .card-more .btn').allTextContents();
    assert.deepStrictEqual(moreRow.map(s => s.trim()), ['Read again', 'No (TOTAL)', '+ Camera', 'Print 1/N…', 'Hold box']);
    const holdHeight = await t.page.locator('[data-id="ui-card"] .card-more [data-act="hold"]').evaluate(el => el.getBoundingClientRect().height);
    assert(holdHeight >= 48, 'Hold box is ' + holdHeight + ' px tall');

    await t.page.locator('[data-id="ui-card"] [data-act="totals"]').click();
    await t.page.waitForTimeout(80);
    assert.strictEqual(await t.page.locator('[data-id="ui-card"] [data-act="lineqty-input"]').count(), 0);

    await t.page.locator('[data-id="ui-card"] [data-act="printn"]').click();
    assert.strictEqual(await t.page.locator('#ppN').inputValue(), '8');
    await t.page.locator('#ppN').fill('11'); await t.page.locator('#ppGo').click();
    await t.page.waitForTimeout(200);
    assert.strictEqual(await t.ev("S.boxes.get('ui-card').lastPrintTotal"), 11);
    await t.page.locator('[data-id="ui-card"] [data-act="printn"]').click();
    assert.strictEqual(await t.page.locator('#ppN').inputValue(), '11');
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_card_controls');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
