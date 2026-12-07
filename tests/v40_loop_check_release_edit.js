// SPEC-8 3.9 restores the accepted delivery when a CHECK row is released. A change to one field while the card shows
// the office's replacement row must not make the rest of that delivery part of the box we then send as a new row.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_check_release_edit';
(async () => {
  let T;
  const failures = [];
  try {
    for (const lose of [false, true]) {
      T = await I.open();
      const id = 'checkedbox';
      const row = (await I.sendBoxes(T, [{
        id, row: { customer: 'OWN BOX', tracking: 'DELIVERED BY ACME', weight: '4', contents: 'DESK (1 TOTAL)' }
      }], { holdPhotos: true }))[id];
      if (!row) throw new Error('Setup did not send the box');
      await I.hold(T, true);
      T.sh.clearCells(row);
      I.G6.boxRow(T.sh, row, T.day, I.C('OTHER DELIVERY', 'DELIVERED BY BETA', '9', 'CHAIR'));
      await I.sync(T);
      const checked = await I.st(T.t, id);
      if (checked.state !== 'check' || checked.c !== 'OTHER DELIVERY') throw new Error('Setup did not show the retyped row in CHECK');
      await I.cardText(T.t, id);
      await T.t.page.fill(`[data-id="${id}"] [data-field="weight"]`, '5');
      await T.t.page.focus('#daySel');
      await I.L.waitFor(T.t, `S.boxes.get("${id}").row.weight === '5' && !hasPendingEdit("${id}")`, 8000);
      if (lose) T.ctl.lose.claim = 1;
      await I.tap(T, id, 'notthis');
      await I.sync(T);
      const gone = await I.st(T.t, id);
      if (gone.state !== 'gone' || T.sh.id(row)) throw new Error('Setup did not release the code');
      const other = I.snap(T.sh, row);
      await I.hold(T, false);
      await I.tap(T, id, 'resend');
      await I.settle(T);
      const mine = T.sh.findRows(c => c[0] === 'OWN BOX');
      if (mine.length !== 1 || T.sh.disp(mine[0], 4) !== '5' || I.linksAt(T.sh, mine[0]).length !== 2 || I.snap(T.sh, row) !== other) {
        failures.push(`${lose ? 'lost' : 'answered'} release: expected original delivery and photos with weight 5, got ${gone.c} / ${gone.trk} / ${gone.w}`);
      }
      await T.t.close(); T = null;
    }
  } catch (e) { failures.push(e.message); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, failures.length === 0, failures.join(' | '));
})();
