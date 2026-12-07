// Resending a CHECK box whose row was deleted must keep the phone's weight correction and restore the box's other fields.
const assert = require('node:assert/strict');
const I = require('./lib_ids.js');
const NAME = 'v40_loop_review_check_gone_with_edit';

(async () => {
  let T, failure;
  try {
    T = await I.open({ port: 19791 });
    const id = 'checkgoneedit01';
    const original = { customer: 'MINA OWN', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' };
    const sent = await I.sendBoxes(T, [{ id, row: original }]);
    assert.ok(sent[id], 'setup: the original send must reach the sheet');
    T.sh.clearCells(sent[id]);
    I.G6.boxRow(T.sh, sent[id], T.day, ['OTTO OTHER', 'DELIVERED BY ZETA', '1', '9', 'ZETA', 'NO INVOICE', 'CHAIR (1 TOTAL)']);
    await I.sync(T);
    assert.equal((await I.st(T.t, id)).state, 'check', 'setup: the retyped delivery must put the original box on CHECK');

    await I.cardText(T.t, id);
    const weight = T.t.page.locator(`[data-id="${id}"] [data-field="weight"]`);
    await weight.fill('32');
    await weight.press('Tab');
    await I.L.waitFor(T.t, `S.boxes.get('${id}').row.weight === '32'`, 5000);

    T.sh.deleteRows(sent[id], 1);
    await I.sync(T);
    assert.equal((await I.st(T.t, id)).state, 'gone', 'setup: the office deleted the row');
    await I.tap(T, id, 'resend');

    const rows = T.sh.findRows(c => c[0] === original.customer || c[0] === 'OTTO OTHER');
    assert.equal(rows.length, 1, 'only the new delivery belongs in the sheet');
    const row = T.sh.row(rows[0]);
    assert.deepEqual([row[0], row[1], row[3], row[6]], [original.customer, original.tracking, '32', original.contents],
      `the resend must restore the original delivery and preserve only the edited weight, got ${JSON.stringify(row.slice(0, 7))}`);
    assert.equal(I.linksAt(T.sh, rows[0]).length, 2, 'the new row must link both original photos');
  } catch (error) { failure = error.message; }
  finally { if (T) await T.t.close(); }
  I.report(NAME, !failure, failure);
})();
