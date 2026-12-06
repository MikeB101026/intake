// ROWS (recheck 3; recheck 4 item 0b, the numbered-insert and first-box variants; box codes, v40 fix 8): rows inserted
// and deleted by hand above boxes, and boxes' own rows typed over or deleted. Every box finds its row by its code:
//  1) numbered boxes z, a, b, c (rows 100-103): z's row deleted, a's and b's weights fixed, a hand row "TBA999…"
//     inserted above c and c's weight 5 → 7: a is 100, b 101, c 103; each takes its new weight (a real tracking number:
//     a weight fixed by hand never pauses it) and saves its photos at its own row; the hand row is a typed card; z is gone.
//  2) two pallets of one BOL and a vendor-name box (no number) follow a row inserted and one deleted above; then pallet
//     2's own row is deleted: it is gone (keeps its own fields), and the row now at its number gets nothing.
//  3) the day's first box with an earlier day's row inserted right above it: it is still in the sheet (never "never went
//     into the sheet"), and no second card comes.
// (v40 before: boxes bound by number or by likeness; a box at its old number took the neighbour's row and cells.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_weak_shift';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const rows = await I.sendBoxes(T, [
      { id: 'boxz', row: { customer: 'ZOE', tracking: '1Z0000000000000Z01', weight: '9', contents: 'ZIP (1 TOTAL)' } },
      { id: 'boxa', row: { customer: 'ANN', tracking: '1Z0000000000000A01', weight: '30', contents: 'DESK (1 TOTAL)' } },
      { id: 'boxb', row: { customer: 'BEN', tracking: '1Z0000000000000B01', weight: '12', contents: 'CHAIR (1 TOTAL)' } },
      { id: 'boxc', row: { customer: 'CAL', tracking: '1Z0000000000000C01', weight: '5', contents: 'LAMP (1 TOTAL)' } }], { holdPhotos: true });
    if (JSON.stringify(Object.values(rows)) !== '[100,101,102,103]') throw new Error('setup: rows ' + JSON.stringify(rows));
    // 1) by hand
    T.sh.deleteRows(100, 1);                                  // z: a 100, b 101, c 102
    T.sh.set(100, 4, 31); T.sh.set(101, 4, 13);
    T.sh.insertRowsBefore(102, 1); I.G6.boxRow(T.sh, 102, T.day, ['HAND ROW', 'TBA999999999999', '1', '2', 'AMAZON', 'NO INVOICE', 'STUFF (1 TOTAL)']);
    T.sh.set(103, 4, 7);
    const hand = I.snap(T.sh, 102), m0 = I.mark(T);
    await I.settle(T);
    const want = { boxa: [100, '31'], boxb: [101, '13'], boxc: [103, '7'] };
    for (const [id, [row, w]] of Object.entries(want)) {
      const b = await I.st(T.t, id);
      if (b.row !== row || b.state !== 'ok' || b.w !== w || !b.linked || I.linksAt(T.sh, row).length !== 2) fail(`1) ${id}: ${JSON.stringify({ row: b.row, state: b.state, w: b.w, linked: b.linked, links: I.linksAt(T.sh, row).length })}`);
    }
    if (I.snap(T.sh, 102) !== hand) fail('1) the hand row 102 was written');
    const z = await I.st(T.t, 'boxz');
    if (z.state !== 'gone' || z.why !== 'deleted' || z.w !== '9') fail('1) z: ' + JSON.stringify({ state: z.state, why: z.why, w: z.w }));
    const typed = (await I.cards(T.t, T.day)).filter(x => x.state === 'typed');
    if (typed.length !== 1 || typed[0].c !== 'HAND ROW' || typed[0].row !== 102) fail('1) typed cards: ' + JSON.stringify(typed));
    // 2) a pallet sent here and its twin typed by hand (one BOL: the backend never writes a repeat), and a vendor-name box
    // follow a row inserted and one deleted above; then the pallet's own row is deleted
    const BOL = 'DELIVERED BY XPO BOL 55443322';
    const r2 = await I.sendBoxes(T, [{ id: 'pal1', seq: 11, row: { customer: 'ACME', tracking: BOL, weight: '400', contents: 'DESKS (1 TOTAL)' } },
      { id: 'vend', seq: 13, row: { customer: 'ACME', tracking: 'DELIVERED BY ACME FURNITURE', weight: '50', contents: 'SOFA (1 TOTAL)' } }], { holdPhotos: true });
    if (!r2.pal1 || r2.vend !== r2.pal1 + 1) throw new Error('setup 2: rows ' + JSON.stringify(r2));
    const p1 = r2.pal1;
    T.sh.insertRowsBefore(p1 + 1, 1); I.G6.boxRow(T.sh, p1 + 1, T.day, ['ACME', BOL, '1', '380', 'UPS', 'NO INVOICE', 'DESKS (1 TOTAL)']);   // its twin, by hand
    await I.sync(T);
    T.sh.insertRowsBefore(p1, 1); I.G6.boxRow(T.sh, p1, T.day, ['OTHER', 'TBA888888888888', '1', '1', 'AMAZON', 'NO INVOICE', 'X (1 TOTAL)']);
    T.sh.deleteRows(100, 1);                                  // a's row: every row below moves up one
    const m1 = I.mark(T);
    await I.settle(T);
    for (const [id, row] of [['pal1', p1], ['vend', p1 + 2]]) {
      const b = await I.st(T.t, id);
      if (b.row !== row || b.state !== 'ok' || !b.linked || I.linksAt(T.sh, row).length !== 2) fail(`2) ${id}: ${JSON.stringify({ row: b.row, want: row, state: b.state, linked: b.linked })}`);
    }
    if (I.linksAt(T.sh, p1 + 1).length) fail('2) the hand-typed pallet got links');
    const twin = (await I.cards(T.t, T.day)).filter(x => x.w === '380');
    if (twin.length !== 1 || twin[0].state !== 'typed' || twin[0].row !== p1 + 1) fail('2) the hand pallet\'s card: ' + JSON.stringify(twin));
    if ((await I.st(T.t, 'boxa')).state !== 'gone') fail('2) a (its row deleted) is not gone');
    // the pallet's own row deleted: its twin moves to its number; nothing of the pallet goes there
    const at = p1;
    await T.t.ev('patchBox("pal1", x => { x.row.weight = "405"; x.edited.weight = true; }).then(() => 1)');   // a change of its own waits too
    T.sh.deleteRows(at, 1);
    const there = I.snap(T.sh, at), m2 = I.mark(T);
    await I.settle(T);
    await T.t.ev('updateRows("pal1").then(() => 1)'); await G.idle(T.t, 60000);
    const pb = await I.st(T.t, 'pal1');
    if (pb.state !== 'gone' || pb.w !== '405') fail('2) the pallet after its row was deleted: ' + JSON.stringify({ state: pb.state, w: pb.w }));
    if (I.snap(T.sh, at) !== there || I.writes(T, m2).some(x => x.op !== 'append')) fail('2) a write after the pallet\'s row was deleted: ' + JSON.stringify(I.writes(T, m2).map(x => [x.op, x.stamp])));
    // 3) the day's first box, an earlier day's row inserted right above it
    const T3 = await I.open({ day: G.daysAgo(1), sep: 50 });
    try {
      await T3.t.ev(`(S.day = ${JSON.stringify(G.daysAgo(1))}, render(), 1)`);
      const r3 = await I.sendBoxes(T3, [{ id: 'first', day: G.daysAgo(1), row: { customer: 'FIRST', tracking: 'DELIVERED BY VENDOR', weight: '3', contents: 'BOX (1 TOTAL)' } }]);
      T3.sh.insertRowsBefore(r3.first, 1); I.G6.boxRow(T3.sh, r3.first, G.daysAgo(2), ['OLD DAY', 'DELIVERED BY VENDOR', '1', '3', 'UPS', 'NO INVOICE', 'BOX (1 TOTAL)']);
      await I.settle(T3);
      const f = await I.st(T3.t, 'first'), cs = await I.cards(T3.t, G.daysAgo(1));
      if (f.row !== r3.first + 1 || f.state !== 'ok' || f.view === 'wrong') fail('3) the first box: ' + JSON.stringify({ row: f.row, state: f.state, view: f.view }));
      if (cs.length !== 1) fail('3) cards: ' + JSON.stringify(cs));
    } finally { await T3.t.close(); }
    for (const be of [T.be]) if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
