// A sheet check must keep the original send's baseline when its first sight of the code is on copied, retyped rows.
const assert = require('node:assert/strict');
const I = require('./lib_ids.js');
const NAME = 'v40_loop_review_lost_send_copied_retyped_row';

(async () => {
  let T, failure;
  try {
    T = await I.open({ port: 19792 });
    const id = 'copiedlost01';
    const own = { customer: 'ADA OWN', tracking: 'TBA111111111111', weight: '8', contents: 'DESK (1 TOTAL)', shipper: 'AMAZON' };
    await I.G.seed(T.t, [I.G.readyBox({ id, row: own })]);
    T.ctl.lose = { append: 1 };
    await I.tap(T, id, 'send1', { answer: null });
    const [row] = T.sh.findRows(c => c[0] === own.customer);
    assert.ok(row && T.sh.id(row), 'setup: the send reached the sheet and wrote its code');
    assert.ok(!(await I.st(T.t, id)).row, 'setup: the phone lost the append reply');

    T.sh.clearCells(row);
    I.G6.boxRow(T.sh, row, T.day, I.C('BEA OTHER', 'TBA222222222222', '9', 'LAMP'));
    T.sh.copyRow(row, row + 1);
    await I.sync(T);
    assert.equal((await I.st(T.t, id)).state, 'dup', 'setup: the sheet check saw both copies of the code');

    T.sh.deleteRows(row, 1);
    const remaining = I.snap(T.sh, row);
    await I.sync(T);
    assert.equal(I.snap(T.sh, row), remaining,
      `the remaining retyped row must be untouched, got ${I.linksAt(T.sh, row).length} links from the lost send`);
    assert.equal((await I.st(T.t, id)).state, 'check', 'the remaining row holds a different delivery and needs confirmation');
  } catch (error) { failure = error.message; }
  finally { if (T) await T.t.close(); }
  I.report(NAME, !failure, failure);
})();
