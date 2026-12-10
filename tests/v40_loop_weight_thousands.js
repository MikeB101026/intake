// A weight printed with a thousands comma is logged 1,000 times too small, without a word. Freight comes on a bill of
// lading ("weight: the weight on the BOL", the app's own rules), and a pallet's weight is printed "1,250 LBS". The
// label read answers the weight as printed ("1,250"); roundWeight() turns the first comma into a decimal point
// (meant for "12,5 kg") and logs 1.25 → "1". No flag (the "ROUNDED" flag only looks for a point), the box reads
// Ready and auto-send writes weight 1 into column D. The same when the operator types the weight on the card:
// "2,400" becomes 2.
// Expected (plain data safety: the row must carry the weight the label shows / the operator typed; the office bills
// by it): "1,250" is 1250 and "2,400" is 2400. Control (must stay): a decimal comma, "12,5", is still 12.5 → 13.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_weight_thousands';
(async () => {
  const BOL = 'DELIVERED BY R+L CARRIERS BOL: 778812345';
  const ai = { hook: (kind, shapes) => {
    if (shapes[0] !== 'L1') return undefined;
    if (kind === 'label') return { text: JSON.stringify({ customer: 'ISLAND HARDWARE', tracking: BOL, weight_printed: '1,250', weight_unit: 'lb', shipper: 'ACME TILE, 1 MAIN ST, DALTON, GA 30720', invoice: false,
      label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], flags: ['FREIGHT — PALLET'], badges: [] }) };
    if (kind === 'verify') return { text: JSON.stringify({ tracking: '778812345', weight_printed: '1,250', weight_unit: 'lb', sure: true }) };
  } };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'A']);       // the pallet: its bill of lading, one photo of the goods
    await R.settle(t);
    const b = await R.box(t, id), row = R.sheetRows(T).find(r => r.cells[1] === BOL);
    if (b.customer !== 'ISLAND HARDWARE') throw new Error('setup: the bill of lading was not read: ' + JSON.stringify(b));
    if (b.weight !== '1250') fail(`the bill of lading says 1,250 lb; the card says ${JSON.stringify(b.weight)} lb (${b.view}, flags ${JSON.stringify(b.flags)})${row ? ', and the sheet got weight ' + JSON.stringify(row.cells[3]) : ''}`);
    // the operator types a pallet's weight on a card
    await t.ev('S.autoSend = false, 1');
    const id2 = await R.shootBox(t, ['L2', 'B']);
    await R.settle(t, 300);
    await t.ev(`(S.expanded.add(${JSON.stringify(id2)}), render(), 1)`);
    const wt = `[data-id="${id2}"] [data-field="weight"]`;
    const type = async v => { await t.page.fill(wt, v); await t.page.press(wt, 'Tab'); await t.page.waitForTimeout(400); return (await R.box(t, id2)).weight; };
    const typed = await type('2,400');
    if (typed !== '2400') fail(`"2,400" typed into Weight became ${JSON.stringify(typed)}`);
    const dec = await type('12,5');
    if (dec !== '13') fail(`control: a decimal comma "12,5" must stay 12.5 → 13, got ${JSON.stringify(dec)}`);
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
