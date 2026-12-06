// ROWS (recheck 4 item 24; recheck 7 low 2; box codes, v40 fix 8): a card of yesterday in the sheet was changed (weight
// typed over) but not updated before the day moved on. The bar points to it — "1 changed row of <day> not updated — tap
// to open that day" — and a tap opens that day, where Update writes it by its code. A changed card whose row is gone
// (nothing can be written for it) never makes the bar point anywhere: there is nothing to tap there (round 7: the bar
// sent the operator round in a loop); on its own day the bar says it needs checking.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_changed_elsewhere';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const bar = async () => ({ text: (await T.t.page.textContent('#sendBtn')).trim(), mode: await T.t.ev('document.querySelector("#sendBtn").dataset.mode') });
  try {
    const y = G.daysAgo(1);
    T = await I.open({ day: y, sep: 50 });
    await T.t.ev(`(S.day = ${JSON.stringify(y)}, render(), 1)`);
    const r = await I.sendBoxes(T, [{ id: 'yestbox', day: y, row: { customer: 'YVES', tracking: '1Z0000000000000Y01', weight: '3', contents: 'Y (1 TOTAL)' } },
      { id: 'gonebox', day: y, row: { customer: 'GINA', tracking: 'DELIVERED BY ACME', weight: '5', contents: 'G (1 TOTAL)' } }]);
    await I.settle(T);
    await T.t.ev('patchBox("yestbox", x => { x.row.weight = "6"; x.edited.weight = true; }).then(() => 1)');
    await T.t.ev(`(S.day = ${JSON.stringify(G.today())}, render(), 1)`);
    let b = await bar();
    if (b.mode !== 'day' || !/^1 changed row of .+ not updated — tap to open that day$/.test(b.text)) fail('today: ' + JSON.stringify(b));
    await T.t.page.click('#sendBtn'); await G.idle(T.t, 60000);
    b = await bar();
    if (await T.t.ev('S.day') !== y || b.mode !== 'update') fail('after the tap: ' + JSON.stringify(b));
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300); await G.idle(T.t, 60000);
    if (T.sh.row(r.yestbox)[3] !== '6') fail('Update did not write: ' + JSON.stringify(T.sh.row(r.yestbox)));
    // a changed card whose row is gone: no loop
    T.sh.deleteRows(r.gonebox, 1); await I.settle(T);
    await T.t.ev('patchBox("gonebox", x => { x.row.weight = "8"; x.edited.weight = true; }).then(() => 1)');
    await T.t.ev(`(S.day = ${JSON.stringify(G.today())}, render(), 1)`);
    b = await bar();
    if (b.mode === 'day') fail('today, with only a gone card changed: ' + JSON.stringify(b));
    await T.t.ev(`(S.day = ${JSON.stringify(y)}, render(), 1)`);
    b = await bar();
    if (b.mode !== 'check' || b.text !== '1 box needs checking — tap to see them') fail('its day: ' + JSON.stringify(b));
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300);
    const shown = await T.t.ev('[...document.querySelectorAll("#boxes [data-id]")].map(e => e.dataset.id).join()');
    if (shown !== 'gonebox') fail('the check tap shows: ' + shown);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
