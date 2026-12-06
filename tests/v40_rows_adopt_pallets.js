// ROWS (recheck 6 low 2; box codes, v40 fix 8): two pallets of one BOL and customer typed in by hand (400 lb, 380 lb), no
// links. Box P with that BOL — its first try — opens the repeat bar on the latest one (380 lb). Before the tap a row is
// inserted above them. The claim attaches the row holding exactly what the repeat check read (the 380-lb pallet,
// wherever it is now), never the 400-lb pallet now at that number. If the 380-lb pallet was typed over meanwhile, nothing
// is marked (NOT_EXACT). Two pallets typed exactly alike: nothing is marked (TWINS). Pallets carrying another phone's
// codes: P becomes the one the bar named, by its code.
// (v40 round 6: a first try compared only the BOL and the customer — P took the 400-lb pallet and its photos went there.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_adopt_pallets';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const BOL = 'DELIVERED BY ESTES BOL: 55512345', pal = w => ['ACME CORP', BOL, '1', String(w), 'ESTES', 'NO INVOICE', 'CHAIRS (1 TOTAL)'];
    for (const k of ['shift', 'typed', 'twins', 'coded']) {
      T.sh.rows = new Map(); I.G6.sepRow(T.sh, 99, T.day);
      I.G6.boxRow(T.sh, 120, T.day, pal(400)); I.G6.boxRow(T.sh, 121, T.day, pal(k === 'twins' ? 400 : 380)); T.be.props.set('NEXT_ROW', '122');
      if (k === 'coded') { T.sh.set(120, 63, 'phonetwopal1.beef'); T.sh.set(121, 63, 'phonetwopal2.beef'); }
      const id = 'pal' + k;
      await G.seed(T.t, [G.readyBox({ id, row: { customer: 'ACME CORP', tracking: BOL, weight: '380', shipper: 'ESTES', contents: 'CHAIRS (1 TOTAL)' } })]);
      await T.t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]).then(() => 1)`); await G.idle(T.t, 60000);
      T.sh.insertRowsBefore(120, 1); I.G6.boxRow(T.sh, 120, T.day, ['ZED', 'TBA999999999999', '1', '1', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']);   // 400 at 121, 380 at 122
      if (k === 'typed') T.sh.set(122, 4, 385);
      const s121 = I.snap(T.sh, 121);
      await T.t.page.click('#plan [data-adopt="0"]'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);
      await I.settle(T);
      const b = await I.st(T.t, id), note = await G.noticeText(T.t);
      if (I.snap(T.sh, 121) !== s121) fail(`${k}: the 400-lb pallet's row was written`);
      if (k === 'shift' && (b.row !== 122 || T.sh.id(122) !== b.rid || b.state !== 'ok')) fail('shift: ' + JSON.stringify({ row: b.row, rid: b.rid }));
      if (k === 'typed' && (b.row || T.sh.id(122) || !/changed in the sheet since it was shown/.test(note))) fail('typed: ' + JSON.stringify({ row: b.row, note }));
      if (k === 'twins' && (b.row || T.sh.id(121) || T.sh.id(122) || !/hold exactly this, so the app can’t tell which is this box/.test(note))) fail('twins: ' + JSON.stringify({ row: b.row, note }));
      if (k === 'coded' && (b.row !== 122 || b.rid !== 'phonetwopal2.beef')) fail('coded: ' + JSON.stringify({ row: b.row, rid: b.rid }));
      await T.t.page.click('#planCancel').catch(() => {});
    }
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
