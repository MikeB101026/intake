// ROWS (recheck 5 item 0; box codes, v40 fix 8): a vendor-name box (ACME / DELIVERED BY XPO, no number) loses its row
// (the office deletes it). Then another phone sends a pallet of the same customer and carrier that differs in two
// fields (weight, contents), with its own photo link; then one that differs in one field. Those rows are that phone's:
// they carry its codes. The box is gone (its code went with its row): its card keeps its own fields, no photo save and
// no Update goes anywhere, the other rows come in as that phone's cards, and their links stay.
// (v40 round 5: the box moved onto the new row by likeness, took its cells, and saved its photos there — on the live v10
// they replaced the other phone's link; an Update wrote the box's weight into that row.)
// The live v10 (258f790): WAIT — the box is never gone there, and nothing is written after the send.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_fit_new_row';
(async () => {
  let ok = true, why = '';
  for (const v of [11, 10]) {
    const fail = m => { ok = false; why += `v${v}: ${m}; `; };
    let T;
    try {
      T = await I.open({ v });
      const XPO = 'DELIVERED BY XPO';
      const rows = await I.sendBoxes(T, [{ id: 'boxa', row: { customer: 'ACME', tracking: XPO, weight: '300', contents: 'DESKS (1 TOTAL)' } },
        { id: 'boxk', row: { customer: 'KAY', tracking: '1Z0000000000000K01', weight: '3', contents: 'MUG (1 TOTAL)' } }]);
      await I.settle(T);
      T.sh.deleteRows(rows.boxa, 1);                          // a's row deleted (k moves up)
      await I.sync(T);
      const o1 = I.other(T, { id: 'phone2one', cells: ['ACME', XPO, '1', '280', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'] });
      const o2 = I.other(T, { id: 'phone2two', cells: ['ACME', XPO, '1', '300', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'] });
      const s1 = I.snap(T.sh, o1.row), s2 = I.snap(T.sh, o2.row), m0 = I.mark(T);
      await T.t.ev('patchBox("boxa", x => { x.row.weight = "305"; x.edited.weight = true; x.photosLinked = false; x.savedIds = []; }).then(() => 1)');   // something of a waits
      await I.settle(T);
      await T.t.ev('updateRows("boxa").then(() => 1)'); await G.idle(T.t, 60000);
      await I.settle(T);
      const a = await I.st(T.t, 'boxa');
      if (I.snap(T.sh, o1.row) !== s1 || I.snap(T.sh, o2.row) !== s2) fail('the other phone\'s rows were written');
      if (I.writes(T, m0).some(x => x.op === 'photos' || x.op === 'update' || (x.stamp || '').startsWith('boxa.'))) fail('writes for a: ' + JSON.stringify(I.writes(T, m0).map(x => x.op)));
      if (a.w !== '305' || a.c !== 'ACME') fail('a\'s card: ' + JSON.stringify(a));
      if (v === 11) {
        if (a.state !== 'gone') fail('a: ' + a.state);
        const cs = (await I.cards(T.t, T.day)).filter(x => x.row === o1.row || x.row === o2.row);
        if (cs.length !== 2 || cs.some(x => x.state !== 'ok' || ![o1.stamp, o2.stamp].includes(x.rid))) fail('the other phone\'s cards: ' + JSON.stringify(cs));
        if (!I.linksAt(T.sh, o1.row).includes(o1.link) || !I.linksAt(T.sh, o2.row).includes(o2.link)) fail('the other phone\'s links');
      } else if (a.state === 'gone') fail('a is gone on v10');
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
      if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
