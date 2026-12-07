// A lost Send leaves the first try's cells on the phone. A tracking correction alone cannot confirm a row the office
// retyped while that reply was missing. Check both Send again and the sheet check after reopening on another day.
const I = require('./lib_ids.js'), R = require('./lib_loop_send.js'), { G } = I;
const NAME = 'v40_loop_retry_edited_card';
(async () => {
  let T;
  const failures = [];
  try {
    for (const via of ['retry', 'reload']) {
      const day = via === 'retry' ? G.today() : G.daysAgo(1);
      T = await I.open({ day });
      const id = 'revisedbox', own = 'TBA111111111111', other = 'TBA111111111112';
      await G.seed(T.t, [G.readyBox({ id, day, row: { customer: 'OWN BOX', tracking: own } })]);
      await R.sendLost(T, id);
      const row = T.sh.findRows(c => c[0] === 'OWN BOX')[0];
      if (!row || !T.sh.id(row) || (await I.st(T.t, id)).row) throw new Error('The first send must write and lose its reply');
      await I.cardText(T.t, id);
      await T.t.page.fill(`[data-id="${id}"] [data-field="tracking"]`, other);
      await T.t.page.focus('#daySel');
      await I.L.waitFor(T.t, `S.boxes.get("${id}").row.tracking === "${other}" && !hasPendingEdit("${id}")`, 8000);
      T.sh.clearCells(row);
      I.G6.boxRow(T.sh, row, day, I.C('OTHER DELIVERY', other));
      const before = I.snap(T.sh, row);
      if (via === 'retry') await R.send1(T, id);
      else {
        await G.reload(T.t);
        await I.cardText(T.t, id);
        await I.sync(T);
      }
      await I.settle(T);
      const b = await I.st(T.t, id);
      if (b.state !== 'check' || b.acc[1] !== own || I.snap(T.sh, row) !== before) {
        failures.push(`${via}: expected CHECK against the first send, got ${b.state} against ${b.acc?.[1]} with ${I.linksAt(T.sh, row).length} links on the retyped row`);
      }
      await T.t.close(); T = null;
    }
  } catch (e) { failures.push(e.message); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, failures.length === 0, failures.join(' | '));
})();
