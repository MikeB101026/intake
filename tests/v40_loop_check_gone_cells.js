// LOOP 1 BATCH 2 (extra gap, the critic's: [Not this box] with a lost answer was never run). A vendor-name box is in the
// sheet, its photos still waiting. The office empties its row and types another delivery into it: the sheet check
// pauses the box (ROW CHANGED — CHECK IT) and, as every check does, shows the row's cells on the card (SPEC-8 3.4).
// [Not this box] puts the box's own cells back on the card (3.9) — but only when it is answered:
//  1) the operator taps [Not this box]; the backend takes the code off, but the answer is lost ("No connection"). The
//     next sheet check finds the code nowhere: GONE.
//  2) the office deletes the retyped row: GONE.
// Either way the card still showed the other delivery's cells, and [Send as a new row] wrote THEM as this box's row,
// with this box's photos; the box's own delivery was never written.
// Expected (SPEC-8 3.9: a box that is not that row shows what it was accepted with; GATE / section 5; rubric: a box
// never sent, or another delivery written twice, without the operator being told): the new row holds the box's own
// cells and photos, and the other delivery's row is not written.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_check_gone_cells';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    for (const how of ['release lost', 'row deleted']) {
      T = await I.open();
      const id = how === 'release lost' ? 'chkgone1' : 'chkgone2';
      const r = await I.sendBoxes(T, [{ id, row: { customer: 'MINA OWN', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' } }], { holdPhotos: true });
      const n = r[id];
      await I.hold(T, true);                                               // (its photos have not gone yet)
      T.sh.clearCells(n); I.G6.boxRow(T.sh, n, T.day, ['OTTO OTHER', 'DELIVERED BY ZETA CO', '1', '9', 'ZETA', 'NO INVOICE', 'Z THINGS (2 TOTAL)']);   // the office reuses the row
      await I.sync(T);
      const c = await I.st(T.t, id);
      if (c.state !== 'check' || !/Not this box/.test(await I.cardText(T.t, id))) throw new Error(`setup ${how}: the check: ` + JSON.stringify({ state: c.state, card: c.c }));
      if (how === 'release lost') {
        T.ctl.lose.claim = 1;
        await I.tap(T, id, 'notthis');                                       // the code comes off; the answer is lost
        if (T.sh.id(n)) throw new Error('setup: the release did not reach the sheet');
      } else T.sh.deleteRows(n, 1);                                          // the office deletes the retyped row
      await I.sync(T);
      const g = await I.st(T.t, id);
      if (g.state !== 'gone') throw new Error(`setup ${how}: not gone: ` + JSON.stringify({ state: g.state, why: g.why }));
      await I.hold(T, false);
      await I.tap(T, id, 'resend');                                          // [Send as a new row] (its question answered OK)
      await I.settle(T);
      const b = await I.st(T.t, id), mine = T.sh.findRows(x => x[0] === 'MINA OWN'), others = T.sh.findRows(x => x[0] === 'OTTO OTHER');
      if (mine.length !== 1 || b.row !== mine[0] || b.state !== 'ok' || I.linksAt(T.sh, mine[0]).length !== 2)
        fail(`${how}: Send as a new row did not write the box's own delivery: ` + JSON.stringify({ mineRows: mine, otherRows: others, box: { state: b.state, row: b.row, card: b.c }, newRow: b.row ? T.sh.row(b.row).slice(0, 2) : null }));
      if (others.length !== (how === 'release lost' ? 1 : 0)) fail(`${how}: the other delivery is in the sheet ${others.length} times`);
      if (T.be.violations.length) fail(`${how}: harness invariant: ` + T.be.violations.join(' | '));
      if (G.pageErrors(T.t).length) fail(`${how}: page errors ` + JSON.stringify(G.pageErrors(T.t)));
      await T.t.close(); T = null;
    }
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
