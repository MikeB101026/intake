// F16 (box codes, v40 fix 8): "Update sheet row" never writes the phone's whole row without reading it back first — now by
// the box's code (locate). (A) The office typed a weight (31) and a shipper (WAYFAIR) into KAY MOSS's row; the card
// changes its contents and Update runs while the sheet can't be read: nothing is written, the card stays "Changed" and
// the notice says why; once the sheet can be read the update keeps 31 / WAYFAIR. (B) A row far back in the log (past
// the day's 3,000-row window) is found by its code and updated there — never written blind, never refused for being far.
// (v37 wrote all 7 cells: the weight went blank and WAYFAIR went back to AMAZON.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'g4_update_blind';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'kaymoss', row: { customer: 'KAY MOSS', tracking: 'TBA111111111111', weight: '30', shipper: 'AMAZON', contents: 'LINENS (2 TOTAL)' } }]);
    await I.settle(T);
    await I.hold(T, true);
    await T.t.ev('patchBox("kaymoss", x => { x.row.contents = "LINENS (3 TOTAL)"; x.edited.contents = true; }).then(() => 1)');
    T.sh.set(r.kaymoss, 4, 31); T.sh.set(r.kaymoss, 5, 'WAYFAIR');
    T.ctl.hook = op => (op === 'locate' ? 'ABORT' : undefined);
    await T.t.ev('updateRows("kaymoss").then(() => 1)'); await G.idle(T.t, 60000);
    let b = await I.st(T.t, 'kaymoss');
    if (b.view !== 'dirty' || T.sh.row(r.kaymoss)[6] !== 'LINENS (2 TOTAL)' || !/Couldn’t check row/.test(await G.noticeText(T.t))) fail('A, no read: ' + JSON.stringify({ view: b.view, row: T.sh.row(r.kaymoss), notice: await G.noticeText(T.t) }));
    T.ctl.hook = null;
    await T.t.ev('updateRows("kaymoss").then(() => 1)'); await G.idle(T.t, 60000);
    const row = T.sh.row(r.kaymoss);
    if (row[3] !== '31' || row[4] !== 'WAYFAIR' || row[6] !== 'LINENS (3 TOTAL)') fail('A, after: ' + JSON.stringify(row));
    // B) far back: 3,100 rows of later days below it
    const T2 = await I.open({ day: G.daysAgo(5), sep: 99 });
    try {
      await T2.t.ev(`(S.day = ${JSON.stringify(G.daysAgo(5))}, render(), 1)`);
      const r2 = await I.sendBoxes(T2, [{ id: 'farback', day: G.daysAgo(5), row: { customer: 'FAR BACK', tracking: 'TBA555555555555', weight: '8', shipper: 'AMAZON', contents: 'F (1 TOTAL)' } }]);
      I.G6.fillLog(T2.sh, r2.farback + 1, [G.daysAgo(1)], 3100);
      T2.be.props.set('NEXT_ROW', String(r2.farback + 3102));
      await T2.t.ev('patchBox("farback", x => { x.row.weight = "9"; x.edited.weight = true; }).then(() => updateRows("farback")).then(() => 1)'); await G.idle(T2.t, 60000);
      if (T2.sh.row(r2.farback)[3] !== '9') fail('B: the far row was not updated: ' + JSON.stringify(T2.sh.row(r2.farback)));
    } finally { await T2.t.close(); }
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
