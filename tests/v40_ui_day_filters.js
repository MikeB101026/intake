const assert = require('assert');
const { start } = require('./h.js');

(async () => {
  const t = await start();
  try {
    await t.page.waitForTimeout(150);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.busy = false; S.day = TODAY();
      const make = (id, seq, status, fields = {}) => ({ id, seq, day: TODAY(), createdAt: Date.now(), status,
        ok: true, imported: true, noTotals: false, row: { customer: id.toUpperCase(), tracking: '', pieces: 1,
          weight: '1', shipper: 'UPS', invoice: false, contents: 'ITEM' }, note: '', photos: [], proof: [],
        flags: [], badges: [], edited: {}, sheetRow: null, ...fields });
      S.boxes.set('ready', make('ready', 1, 'read', { row: { customer: 'ALPHA CUSTOMER', tracking: 'TRACK-9876', pieces: 1, weight: '1', shipper: 'UPS', invoice: false, contents: 'ITEM' } }));
      S.boxes.set('sent', make('sent', 2, 'read', { sheetRow: 20 }));
      S.boxes.set('dirty', make('dirty', 3, 'read', { sheetRow: 21, sentCells: ['OLD', '', '1', '1', 'UPS', 'NO INVOICE', 'ITEM'] }));
      S.boxes.set('wrong', make('wrong', 4, 'read', { sheetRow: 22, rowState: 'gone' }));   // (box codes: its row is no longer in the sheet)
      S.boxes.set('error', make('error', 5, 'error'));
      S.boxes.set('unread', make('unread', 6, 'new'));
      S.boxes.set('queued', make('queued', 7, 'new'));
      S.readQ.push({ id: 'queued' });
      S.boxes.set('other-day', { ...make('other-day', 8, 'read'), day: '2000-01-01', row: { customer: 'OTHER DAY', tracking: 'TRACK-9876', pieces: 1, weight: '1', shipper: 'UPS', invoice: false, contents: 'ITEM' } });
      S.expanded.clear(); render();
    })()`);

    const chips = await t.page.locator('#dayChips button').allTextContents();
    assert.deepStrictEqual(chips, ['All 7', '1 in sheet', '3 to check', '2 reading', '1 not in sheet']);

    await t.page.locator('#daySearch').fill('9876');
    assert.deepStrictEqual(await t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id)), ['ready']);
    await t.page.locator('#daySearch').fill('');
    await t.page.locator('[data-status-filter="missing"]').click();
    assert.deepStrictEqual(await t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id)), ['wrong']);
    await t.page.locator('[data-status-filter="missing"]').click();
    await t.page.locator('[data-status-filter="reading"]').click();
    assert.deepStrictEqual(await t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id)), ['queued', 'unread']);
    await t.page.locator('[data-status-filter="reading"]').click();
    // SPEC-HOLD 4.3: the "held" chip shows only while a card of the day is held, and filters to the held cards
    assert.strictEqual(await t.page.locator('[data-status-filter="onhold"]').count(), 0);
    await t.ev(`(S.boxes.get('sent').onHold = { k: 'k1test0001', why: ['Damaged'], txt: '', at: Date.now(), by: 'this phone', also: [], painted: 1 }, render(), 1)`);
    assert.deepStrictEqual(await t.page.locator('#dayChips button').allTextContents(), ['All 7', '1 in sheet', '3 to check', '2 reading', '1 not in sheet', '1 held']);
    await t.page.locator('[data-status-filter="onhold"]').click();
    assert.deepStrictEqual(await t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id)), ['sent']);
    assert.deepStrictEqual(t.errs, []);
  } finally { await t.close(); }
  console.log('PASS v40_ui_day_filters');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
