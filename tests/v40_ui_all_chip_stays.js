// Owner, Dec 8 2026: "I need an all section like how there is a check section, in sheet section and need checking
// section ... when I change something it is immediately moved to a different section which will confuse users."
// (a) An "All N" chip comes first and is on when no other chip is; a tap on it shows the whole day again.
// (b) A card shown under a chip stays there when a change moves it to another chip (it shows its new status), until the
//     chip, the day or the search changes; then the list is filtered again.
const assert = require('assert');
const { start } = require('./h.js');

(async () => {
  const t = await start();
  const shown = () => t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id));
  const chips = () => t.page.locator('#dayChips button').allTextContents();
  const active = () => t.page.locator('#dayChips .active').allTextContents();
  try {
    await t.page.waitForTimeout(150);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.busy = false; S.day = TODAY();
      const make = (id, seq, fields = {}) => ({ id, seq, day: TODAY(), createdAt: Date.now(), status: 'read',
        ok: true, imported: true, noTotals: false, row: { customer: id.toUpperCase(), tracking: '', pieces: 1,
          weight: '1', shipper: 'UPS', invoice: false, contents: 'ITEM' }, note: '', photos: [], proof: [],
        flags: [], badges: [], edited: {}, sheetRow: null, ...fields });
      S.boxes.set('sent1', make('sent1', 1, { sheetRow: 20 }));
      S.boxes.set('sent2', make('sent2', 2, { sheetRow: 21 }));
      S.boxes.set('chk', make('chk', 3, { sheetRow: 22, sentCells: ['OLD', '', '1', '1', 'UPS', 'NO INVOICE', 'ITEM'] }));
      S.boxes.set('other-day', { ...make('other-day', 4, { sheetRow: 19 }), day: '2000-01-01' });
      statusFilter = ''; cardSearch = ''; S.expanded.clear(); render();
    })()`);
    const v = await t.ev(`['sent1', 'sent2', 'chk'].map(id => viewStatus(S.boxes.get(id))).join()`);
    if (v !== 'sent,sent,dirty') throw new Error('setup: ' + v);

    // (a) "All 3" first, on
    assert.deepStrictEqual(await chips(), ['All 3', '2 in sheet', '1 to check']);
    assert.deepStrictEqual(await active(), ['All 3']);
    await t.page.click('#dayChips [data-status-filter="sent"]');
    assert.deepStrictEqual(await shown(), ['sent2', 'sent1']);
    assert.deepStrictEqual(await active(), ['2 in sheet']);
    await t.page.click('#dayChips [data-status-filter=""]');
    assert.deepStrictEqual(await shown(), ['chk', 'sent2', 'sent1']);
    assert.deepStrictEqual(await active(), ['All 3']);

    // (b) under "in sheet", sent1 is changed: it stays, showing Changed; the counts move at once
    await t.page.click('#dayChips [data-status-filter="sent"]');
    await t.ev(`patchBox('sent1', x => { x.sentCells = ['OLD', '', '1', '1', 'UPS', 'NO INVOICE', 'ITEM']; }).then(() => (render(), 1))`);
    if (await t.ev(`viewStatus(S.boxes.get('sent1'))`) !== 'dirty') throw new Error('setup: sent1 not changed');
    assert.deepStrictEqual(await shown(), ['sent2', 'sent1'], 'a changed card left the "in sheet" list');
    assert.deepStrictEqual(await chips(), ['All 3', '1 in sheet', '2 to check']);
    // a box that comes to match the chip shows too
    await t.ev(`patchBox('chk', x => { x.sentCells = null; }).then(() => (render(), 1))`);
    assert.deepStrictEqual(await shown(), ['chk', 'sent2', 'sent1']);
    // the chip tapped again (off: All), then on again: filtered afresh
    await t.page.click('#dayChips [data-status-filter="sent"]');
    assert.deepStrictEqual(await active(), ['All 3']);
    await t.page.click('#dayChips [data-status-filter="sent"]');
    assert.deepStrictEqual(await shown(), ['chk', 'sent2']);
    // a search keeps what it showed too, until it changes
    await t.page.click('#dayChips [data-status-filter=""]');
    await t.page.fill('#daySearch', 'sent2');
    assert.deepStrictEqual(await shown(), ['sent2']);
    await t.ev(`patchBox('sent2', x => { x.row.customer = 'NEW NAME'; }).then(() => (render(), 1))`);
    assert.deepStrictEqual(await shown(), ['sent2'], 'a card whose name changed left the search');
    await t.page.fill('#daySearch', 'sent');
    assert.deepStrictEqual(await shown(), ['sent1']);
    // another day and back: filtered afresh
    await t.page.fill('#daySearch', '');
    await t.page.click('#dayChips [data-status-filter="check"]');
    assert.deepStrictEqual(await shown(), ['sent1']);
    await t.ev(`patchBox('sent1', x => { x.sentCells = null; }).then(() => (render(), 1))`);
    assert.deepStrictEqual(await shown(), ['sent1']);
    await t.ev(`(S.day = '2000-01-01', render(), S.day = TODAY(), render(), 1)`);
    assert.deepStrictEqual(await shown(), []);
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_all_chip_stays');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
