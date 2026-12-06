// ROWS (recheck 4 item 0a; box codes, v40 fix 8): the office types over a box's row AND inserts a hand-typed row above
// it in one sync window. Boxes a, b, c of one customer and vendor ("DELIVERED BY ACME FURNITURE", no number) are rows
// 100-102; a's photos wait. By hand: a's weight 30 → 32, and "ZED HAND" (same vendor) typed into a new row 100.
// Each box finds its row by its code: a is row 101 (its code moved with it), and its weight change pauses its writes
// (CHECK: a vendor's name can't tell rows apart, so every one of A–G must be what it was accepted with); ZED's row gets
// no write and comes in as a typed card; b follows to 102, c to 103. After [Still this box] a's photos and its Update go
// to 101 — and only there. (v40 before: a stayed on 100, took ZED's cells, and its photos and Update went into ZED's row;
// later rounds patched that with likeness rules, each with a new hole.)
// The live v10 (258f790): WAIT mode — nothing at all is written after the send; the cards never change.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_edit_shift';
(async () => {
  let ok = true, why = '';
  for (const v of [11, 10]) {
    const fail = m => { ok = false; why += `v${v}: ${m}; `; };
    let T;
    try {
      T = await I.open({ v });
      const V = 'DELIVERED BY ACME FURNITURE';
      const rows = await I.sendBoxes(T, [
        { id: 'boxa', row: { customer: 'ACME', tracking: V, weight: '30', contents: 'DESK (1 TOTAL)' } },
        { id: 'boxb', row: { customer: 'ACME', tracking: V, weight: '12', contents: 'CHAIR (1 TOTAL)' } },
        { id: 'boxc', row: { customer: 'ACME', tracking: V, weight: '5', contents: 'LAMP (1 TOTAL)' } }], { holdPhotos: true });
      if (rows.boxa !== 100 || rows.boxb !== 101 || rows.boxc !== 102) throw new Error('setup: rows ' + JSON.stringify(rows));
      // by hand: a's weight, then a hand row inserted above a
      T.sh.set(100, 4, 32);
      T.sh.insertRowsBefore(100, 1); I.G6.boxRow(T.sh, 100, T.day, ['ZED HAND', V, '1', '7', 'UPS', 'NO INVOICE', 'ZED THING (1 TOTAL)']);
      const zed = I.snap(T.sh, 100), m0 = I.mark(T);
      await I.settle(T);
      const a = await I.st(T.t, 'boxa'), b = await I.st(T.t, 'boxb'), c = await I.st(T.t, 'boxc');
      const toZed = I.writes(T, m0).filter(x => x.op !== 'append' && (+x.row === 100 || (x.stamp && I.rowOf(T.sh, x.stamp)[0] === 100)));
      if (toZed.length || I.snap(T.sh, 100) !== zed) fail('ZED\'s row 100 was written: ' + JSON.stringify(toZed.map(x => x.op)));
      if (v === 11) {
        if (a.row !== 101 || a.state !== 'check' || (a.info.cells || [])[3] !== '32') fail('a: ' + JSON.stringify({ row: a.row, state: a.state, info: a.info }));
        if (b.row !== 102 || b.state !== 'ok' || c.row !== 103 || c.state !== 'ok') fail('b / c did not follow: ' + JSON.stringify([b.row, b.state, c.row, c.state]));
        if (b.linked !== true || c.linked !== true) fail('b / c photos not saved at their rows');
        const cs = await I.cards(T.t, T.day), z = cs.filter(x => x.c === 'ZED HAND');
        if (z.length !== 1 || z[0].state !== 'typed' || z[0].row !== 100 || cs.length !== 4) fail('cards: ' + JSON.stringify(cs));
        if (!/Row 101 was changed in the sheet: weight 30 → 32/.test(await I.cardText(T.t, 'boxa'))) fail('a\'s card: ' + (await I.cardText(T.t, 'boxa')).slice(0, 300));
        if (I.linksAt(T.sh, 101).length) fail('a\'s photos went before [Still this box]');
        // the operator: [Still this box] — then a's photos and an Update land on 101, by its code
        await I.tap(T, 'boxa', 'still');
        await I.save(T);
        await T.t.ev('patchBox("boxa", x => { x.row.contents = "DESK (2 TOTAL)"; x.edited.contents = true; }).then(() => 1)');
        await T.t.ev('updateRows("boxa").then(() => 1)'); await G.idle(T.t, 60000);
        const a2 = await I.st(T.t, 'boxa');
        if (!a2.linked || I.linksAt(T.sh, 101).length !== 2) fail('a\'s photos not at 101: ' + JSON.stringify(I.linksAt(T.sh, 101)));
        if (T.sh.row(101)[6] !== 'DESK (2 TOTAL)' || T.sh.row(101)[3] !== '32') fail('a\'s Update: row 101 ' + JSON.stringify(T.sh.row(101)));
        if (I.snap(T.sh, 100) !== zed) fail('ZED\'s row 100 changed in the end');
      } else {
        // WAIT: no write after the send, no box changed by the sheet check
        if (I.writes(T, m0).length) fail('writes on v10: ' + JSON.stringify(I.writes(T, m0).map(x => x.op)));
        if (a.row !== 100 || a.w !== '30' || a.state !== 'legacy' || a.linked) fail('a changed on v10: ' + JSON.stringify(a));
        if (I.linksAt(T.sh, 101).length || I.linksAt(T.sh, 100).length) fail('links written on v10');
      }
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
      if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
