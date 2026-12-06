// F21 (box codes, v40 fix 8): the operator corrects the weight (20 → 22) of a box in the sheet and taps "Update sheet
// row"; while the update is on its way they change the count of "PAINT (2 TOTAL)" to 3. The change made meanwhile stays on
// the card (it shows "Changed") and goes out with the next Update; the first Update wrote 22 with PAINT (2 TOTAL).
// (v37 put the card back to the cells taken before the tap, and the line lost its photo.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'g4_update_merge';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'paintbox', row: { customer: 'PAM', tracking: 'TBA121212121212', weight: '20', contents: 'PAINT (2 TOTAL)' } }]);
    await I.settle(T);
    await T.t.ev('patchBox("paintbox", x => { x.row.weight = "22"; x.edited.weight = true; }).then(() => 1)');
    let open; const gate = new Promise(res => { open = res; });
    T.ctl.hook = async op => { if (op === 'updateId') { T.ctl.hook = null; await gate; } };
    const upd = T.t.ev('updateRows("paintbox").then(() => 1)');
    await I.L.waitFor(T.t, 'S.busy', 10000); await T.t.page.waitForTimeout(400);
    await T.t.ev('patchBox("paintbox", x => { x.row.contents = "PAINT (3 TOTAL)"; x.edited.contents = true; }).then(() => 1)');
    open(); await upd; await G.idle(T.t, 60000);
    let b = await I.st(T.t, 'paintbox');
    const row = T.sh.row(r.paintbox);
    if (row[3] !== '22' || row[6] !== 'PAINT (2 TOTAL)') fail('the first Update wrote ' + JSON.stringify(row));
    if (b.view !== 'dirty' || !/PAINT \(3 TOTAL\)/.test(await T.t.ev('S.boxes.get("paintbox").row.contents'))) fail('the change made meanwhile: ' + JSON.stringify({ view: b.view }));
    await T.t.ev('updateRows("paintbox").then(() => 1)'); await G.idle(T.t, 60000);
    b = await I.st(T.t, 'paintbox');
    if (T.sh.row(r.paintbox)[6] !== 'PAINT (3 TOTAL)' || b.view !== 'sent') fail('the next Update: ' + JSON.stringify({ row: T.sh.row(r.paintbox), view: b.view }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
