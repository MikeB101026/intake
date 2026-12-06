// ROWS lows (recheck 3; recheck 5 low 1; box codes, v40 fix 8).
//  (1) Deleting a card hides only its own row (its code, goneBids): another phone's pallet of the same BOL still comes in
//      as a card; a card deleted by an older app (noted by row number) stays hidden when rows are inserted above it —
//      the number is turned into that row's cells at first sight, and the row now at that number shows.
//  (2) "Send as a new row" (offered only for a box whose row is gone) asks first for a tracking with no number (the
//      repeat check can't stop a second row); a numbered one doesn't ask.
//  (3) Two repeats in the bar, both marked quickly (recheck 5 low 1): each tap ends on the bar as it is then — the first
//      never comes back.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_lows';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const BOL = 'DELIVERED BY XPO BOL 98765';
    // (1)
    await G.setLs(T.t, { goneRows: JSON.stringify(['103']) });   // an older app deleted the card of row 103
    I.G6.boxRow(T.sh, 103, T.day, ['ROSA OLD', 'TBA131313131313', '1', '4', 'AMAZON', 'NO INVOICE', 'R (1 TOTAL)']); T.be.props.set('NEXT_ROW', '100');
    const o1 = I.other(T, { id: 'phonepal1', cells: ['BOB RAY', BOL, '1', '40', 'UPS', 'NO INVOICE', 'TABLE (1 TOTAL)'] });
    await I.sync(T);
    const c1 = (await I.cards(T.t, T.day)).find(x => x.rid === o1.stamp);
    if (!c1) throw new Error('setup: no card of the other phone\'s pallet');
    await T.t.ev(`deleteBox(${JSON.stringify(c1.id)}).then(() => 1)`);
    I.G6.boxRow(T.sh, o1.row + 1, T.day, ['BOB RAY', BOL, '1', '45', 'UPS', 'NO INVOICE', 'TABLE TOP (1 TOTAL)']);   // its other pallet, typed by hand
    T.sh.insertRowsBefore(100, 1); I.G6.boxRow(T.sh, 100, T.day, ['HAND TYPED', 'TBA171717171717', '1', '1', 'UPS', 'NO INVOICE', 'H (1 TOTAL)']);
    await I.sync(T);
    const cs = (await I.cards(T.t, T.day)).map(x => x.c).sort();
    if (JSON.stringify(cs) !== JSON.stringify(['BOB RAY', 'HAND TYPED'])) fail('(1) cards: ' + JSON.stringify(cs));
    // (2)
    const r = await I.sendBoxes(T, [{ id: 'vendgone', seq: 5, row: { customer: 'VERA', tracking: 'DELIVERED BY ACME', weight: '2', contents: 'V (1 TOTAL)' } },
      { id: 'numgone1', seq: 6, row: { customer: 'NINA', tracking: 'TBA191919191919', weight: '3', contents: 'N (1 TOTAL)' } }]);
    T.sh.deleteRows(r.numgone1, 1); T.sh.deleteRows(r.vendgone, 1);
    await I.settle(T);
    await T.t.ev('Promise.all(["vendgone", "numgone1"].map(id => patchBox(id, x => { x.photosLinked = false; }))).then(() => 1)');   // (a photo of each waits: the panel shows)
    const asked = [];
    T.t.page.on('dialog', d => { asked.push(d.message()); d.dismiss().catch(() => {}); });
    await I.tap(T, 'vendgone', 'resend', { answer: null });
    if (asked.length !== 1 || !/has no number/.test(asked[0]) || T.sh.findRows(x => x[0] === 'VERA').length) fail('(2) vendor: ' + JSON.stringify(asked));
    await I.tap(T, 'numgone1', 'resend', { answer: null });
    if (asked.length !== 1 || T.sh.findRows(x => x[0] === 'NINA').length !== 1) fail('(2) numbered: asked ' + asked.length + ', rows ' + T.sh.findRows(x => x[0] === 'NINA').length);
    // (3) two repeats (rows typed by hand), both marked quickly
    I.G6.boxRow(T.sh, 150, T.day, ['DUP ONE', 'TBA202020202001', '1', '1', 'UPS', 'NO INVOICE', 'D (1 TOTAL)']);
    I.G6.boxRow(T.sh, 151, T.day, ['DUP TWO', 'TBA202020202002', '1', '1', 'UPS', 'NO INVOICE', 'D (1 TOTAL)']);
    await G.seed(T.t, [G.readyBox({ id: 'dupone1', seq: 7, row: { customer: 'DUP ONE', tracking: 'TBA202020202001', weight: '1', shipper: 'UPS', contents: 'D (1 TOTAL)' } }),
      G.readyBox({ id: 'duptwo1', seq: 8, row: { customer: 'DUP TWO', tracking: 'TBA202020202002', weight: '1', shipper: 'UPS', contents: 'D (1 TOTAL)' } })]);
    await T.t.ev('planSend(["dupone1", "duptwo1"].map(id => S.boxes.get(id))).then(() => 1)'); await G.idle(T.t, 60000);
    // both taps before either is answered (two Playwright mouse clicks at once share one mouse: their down/up events
    // interleave and the first tap never reaches the page, 2 runs of 3 on 3b29244)
    await T.t.ev(`(['0', '1'].forEach(i => document.querySelector('#plan [data-adopt="' + i + '"]').click()), 1)`);
    await T.t.page.waitForTimeout(800); await G.idle(T.t, 60000);
    const d1 = await I.st(T.t, 'dupone1'), d2 = await I.st(T.t, 'duptwo1'), plan = await T.t.ev('!!S.plan');
    if (d1.row !== 150 || d2.row !== 151 || plan) fail('(3) ' + JSON.stringify({ d1: d1.row, d2: d2.row, plan }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
