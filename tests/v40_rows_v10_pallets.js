// ROWS (recheck 5 item 3, variants; box codes, v40 fix 8): two pallets of one customer and carrier ("DELIVERED BY XPO", no
// number): b3 (this phone's, photos waiting) and pallet B (its card here, typed by hand; its weight then fixed by hand).
// A row above is deleted, so B's row is at b3's old number. On v11 b3's photos go by its code to its own row; B's row
// gets nothing. 'both': b3's own row is typed over too — its writes wait (CHECK) until the operator says it is still
// this box; then they go to its own row. On the live v10 nothing is saved at all (WAIT), B's row untouched either way.
// (v40 round 5: the save's likeness check passed on B's row, and B's links were replaced by b3's photos.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_v10_pallets';
(async () => {
  let ok = true, why = '';
  for (const [v, mode] of [[11, 'edit'], [11, 'both'], [10, 'edit']]) {
    const fail = m => { ok = false; why += `v${v} ${mode}: ${m}; `; };
    let T;
    try {
      T = await I.open({ v });
      I.G6.boxRow(T.sh, 100, T.day, ['GONE ROW', 'TBA666666666666', '1', '1', 'AMAZON', 'NO INVOICE', 'X (1 TOTAL)']);
      T.be.props.set('NEXT_ROW', '101');
      const r = await I.sendBoxes(T, [{ id: 'boxb3', row: { customer: 'ACME', tracking: 'DELIVERED BY XPO', weight: '300', contents: 'DESKS (1 TOTAL)' } }], { holdPhotos: true });
      if (r.boxb3 !== 101) throw new Error('setup: b3 at ' + r.boxb3);
      T.sh.insertRowsBefore(101, 1);
      I.G6.boxRow(T.sh, 101, T.day, ['ACME', 'DELIVERED BY XPO', '1', '250', 'UPS', 'NO INVOICE', 'TABLES (1 TOTAL)'], [{ id: 'PALLETBLINKxxxxxxxxxxxx', label: 'LABEL 1' }]);
      await I.hold(T, true); await I.sync(T); await I.hold(T, false);   // B comes in as a card here (b3's photos still wait)
      T.sh.set(101, 4, 255);                                    // B's weight fixed by hand
      if (mode === 'both') T.sh.set(102, 4, 310);              // and b3's own row typed over too
      T.sh.deleteRows(100, 1);                                  // B at 100, b3 at 101
      const bSnap = I.snap(T.sh, 100), m0 = I.mark(T);
      await I.settle(T); await I.settle(T);
      let b3 = await I.st(T.t, 'boxb3');
      if (I.snap(T.sh, 100) !== bSnap) fail('B\'s row was written');
      if (v === 10) { if (I.writes(T, m0).length || b3.linked) fail('a write on v10: ' + JSON.stringify(I.writes(T, m0).map(x => x.op))); }
      else if (mode === 'edit') { if (!b3.linked || b3.row !== 101 || I.linksAt(T.sh, 101).length !== 2) fail('b3: ' + JSON.stringify({ linked: b3.linked, row: b3.row })); }
      else {
        if (b3.state !== 'check' || b3.linked || I.linksAt(T.sh, 101).length) fail('both, before Still: ' + JSON.stringify({ state: b3.state, linked: b3.linked }));
        await I.tap(T, 'boxb3', 'still'); await I.save(T);
        b3 = await I.st(T.t, 'boxb3');
        if (!b3.linked || I.linksAt(T.sh, 101).length !== 2 || I.snap(T.sh, 100) !== bSnap) fail('both, after Still: ' + JSON.stringify({ linked: b3.linked, links: I.linksAt(T.sh, 101) }));
      }
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
