// Review of b08cb8a (Dec 8 2026; owner: a changed box must stay where it is). A worker is on the "to check" chip; the
// office changes box E's row, so the bar says "1 box needs checking — tap to see them". The tap shows that box (afresh);
// the worker taps [Still this box]. Nothing needs checking now: the list is the whole day (no chip, no search left
// behind the bar's filter), so box E stays on screen. b08cb8a went back to "to check", where box E isn't: it vanished.
// A second bar tap while the "need checking" list is on shows only the boxes that still need checking.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_ui_needs_tap_keeps';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t;
    const specs = [];
    for (let i = 1; i <= 6; i++) specs.push({ id: 'box' + 'abcdef'[i - 1] + '0001', row: { customer: 'C' + i, tracking: 'TBA10000000000' + i, weight: String(i) } });
    await I.sendBoxes(T, specs);
    await G.idle(t, 60000);
    const shown = () => t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id));
    const changed = id => t.ev(`patchBox('${id}', x => { x.rowState = 'check'; x.stateInfo = { why: 'changed', row: x.sheetRow, cells: ['CX','TBA100000000009','1','9','UPS','NO INVOICE','THING (1 TOTAL)'] }; x.photosLinked = false; }).then(() => (render(), 1))`);
    await t.ev("patchBox('boxf0001', x => { x.rowState = 'gone'; x.photosLinked = true; }).then(() => (render(), 1))");
    await t.page.click('#dayChips [data-status-filter="check"]'); await t.page.waitForTimeout(300);
    if ((await shown()).join() !== 'boxf0001') throw new Error('setup: "to check" shows ' + (await shown()).join());
    await changed('boxe0001');
    if ((await t.page.textContent('#sendBtn')).trim() !== '1 box needs checking — tap to see them') throw new Error('setup: bar ' + await t.page.textContent('#sendBtn'));
    await t.page.click('#sendBtn'); await t.page.waitForTimeout(400);
    if ((await shown()).join() !== 'boxe0001') fail('the bar tap shows ' + (await shown()).join());
    // a second box needs checking; box E is fixed meanwhile (stays: the same list); a second bar tap shows afresh
    await changed('boxd0001');
    await t.ev("(S.expanded.add('boxe0001'), render(), 1)");
    await t.page.click('[data-id="boxe0001"] [data-act="still"]'); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    if (!(await shown()).includes('boxe0001')) fail('box E left the list when it was fixed: ' + (await shown()).join());
    await t.page.click('#sendBtn'); await t.page.waitForTimeout(400);
    if ((await shown()).join() !== 'boxd0001') fail('a second bar tap shows ' + (await shown()).join());
    // box D fixed: nothing needs checking — the whole day, box D still there
    await t.ev("(S.expanded.add('boxd0001'), render(), 1)");
    await t.page.click('[data-id="boxd0001"] [data-act="still"]'); await t.page.waitForTimeout(800); await G.idle(t, 60000);
    const s = await shown(), act = await t.page.locator('#dayChips .active').allTextContents();
    if (!s.includes('boxd0001') || !s.includes('boxe0001') || s.length !== 6) fail('after the last check: ' + s.join() + ' (active ' + act.join() + ')');
    if (act.length !== 1 || !/^All /.test(act[0])) fail('active chip ' + JSON.stringify(act));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
