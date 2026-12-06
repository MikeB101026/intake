// Audit of loop 1 batch 6 (weight_thousands): the thousands-comma fix must not read a decimal comma after a lone 0 as
// thousands. A label printed "0,500 kg" (half a kilo, as European labels print it) is 0.5 kg = 1 lb; read as thousands
// it would be 500 kg and auto-send would write 1102 into column D without a word (the KG flag holds nothing). The
// fixer's own decision: "'12,5' and '0,500' are decimal commas, since a thousands group never follows a lone 0".
// The same when the operator types "0,750" into Weight: 0.75 lb → 1, never 750.
// Control (the batch's fix, must stay): "1,250" on a bill of lading is 1250.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_weight_zero_comma';
(async () => {
  const ai = { hook: (kind, shapes) => {
    if (shapes[0] === 'L1') {
      if (kind === 'label') return { text: JSON.stringify({ customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight_printed: '0,500', weight_unit: 'kg', shipper: 'AMAZON', invoice: false,
        label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], flags: [], badges: [] }) };
      if (kind === 'verify') return { text: JSON.stringify({ tracking: 'TBA111111111111', weight_printed: '0,500', weight_unit: 'kg', sure: true }) };
    }
    if (shapes[0] === 'L3') {
      if (kind === 'label') return { text: JSON.stringify({ customer: 'PETER PAN', tracking: 'TBA333333333333', weight_printed: '1,250', weight_unit: 'lb', shipper: 'AMAZON', invoice: false,
        label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], flags: [], badges: [] }) };
      if (kind === 'verify') return { text: JSON.stringify({ tracking: 'TBA333333333333', weight_printed: '1,250', weight_unit: 'lb', sure: true }) };
    }
    return undefined;
  } };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'A']);       // "0,500 kg" on the label
    await R.settle(t);
    const b = await R.box(t, id), row = R.sheetRows(T).find(r => r.cells[1] === 'TBA111111111111');
    if (b.customer !== 'JOHN SMITH') throw new Error('setup: the label was not read: ' + JSON.stringify(b));
    if (b.weight !== '1') fail(`the label says 0,500 kg (0.5 kg = 1 lb); the card says ${JSON.stringify(b.weight)} lb${row ? ', and the sheet got weight ' + JSON.stringify(row.cells[3]) : ''}`);
    else if (row && String(row.cells[3]) !== '1') fail('the sheet got weight ' + JSON.stringify(row.cells[3]));
    // control: the thousands comma the batch fixed
    const id3 = await R.shootBox(t, ['L3', 'C']);
    await R.settle(t);
    const b3 = await R.box(t, id3);
    if (b3.weight !== '1250') fail(`control: "1,250" lb must be 1250, got ${JSON.stringify(b3.weight)}`);
    // the operator types a decimal comma after a lone 0
    await t.ev('S.autoSend = false, 1');
    const id2 = await R.shootBox(t, ['L2', 'B']);
    await R.settle(t, 300);
    await t.ev(`(S.expanded.add(${JSON.stringify(id2)}), render(), 1)`);
    const wt = `[data-id="${id2}"] [data-field="weight"]`;
    await t.page.fill(wt, '0,750'); await t.page.press(wt, 'Tab'); await t.page.waitForTimeout(400);
    const typed = (await R.box(t, id2)).weight;
    if (typed !== '1') fail(`"0,750" typed into Weight (0.75 lb) became ${JSON.stringify(typed)}`);
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
