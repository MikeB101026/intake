// ROWS (box codes, v40 fix 8): "Update sheet row", then "Undo update" within 10 minutes: both by the box's code. A row
// inserted above between the two moves the row; Undo still finds it by its code and puts back the cells it had before
// the Update — never touching the row now at the old number. The other box's row is never written.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_update_undo';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'undoboxa', row: { customer: 'ANN', tracking: 'TBA111111111111', weight: '5', contents: 'SHOES (1 TOTAL)' } },
      { id: 'undoboxb', row: { customer: 'BEN', tracking: 'TBA222222222222', weight: '6', contents: 'HATS (1 TOTAL)' } }]);
    await I.settle(T);
    const before = T.sh.row(r.undoboxa).slice(0, 7);
    await T.t.ev('patchBox("undoboxa", x => { x.row.weight = "9"; x.edited.weight = true; }).then(() => 1)');
    await I.tap(T, 'undoboxa', 'upd');
    if (T.sh.row(r.undoboxa)[3] !== '9') fail('Update: ' + JSON.stringify(T.sh.row(r.undoboxa)));
    T.sh.insertRowsBefore(r.undoboxa, 1); I.G6.boxRow(T.sh, r.undoboxa, T.day, ['HAND', 'TBA999999999999', '1', '1', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']);
    const hand = I.snap(T.sh, r.undoboxa), bRow = I.snap(T.sh, r.undoboxb + 1);
    await I.tap(T, 'undoboxa', 'upd-undo');
    const now = T.sh.row(r.undoboxa + 1).slice(0, 7);
    if (JSON.stringify(now) !== JSON.stringify(before)) fail('Undo: ' + JSON.stringify(now) + ' vs ' + JSON.stringify(before));
    if (I.snap(T.sh, r.undoboxa) !== hand || I.snap(T.sh, r.undoboxb + 1) !== bRow) fail('another row was written');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
