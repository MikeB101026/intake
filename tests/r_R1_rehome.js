// R1 (box codes, v40 fix 8): two pallets on one bill of lading are two rows with one number: KAY MOSS pallet 1 (sent by
// this phone) and pallet 2 (typed by hand, attached to its box here — a repeat is never written twice); LIAM NOLAN:
// another phone's pallet (its card deleted here) and this phone's (typed, attached). The office adds the carrier's PRO
// to KAY's pallet 2 row and to LIAM's own row. Each card stays on its own row (its code) and no row comes back as an
// extra card. A freight BOL can't tell its rows apart, so a changed tracking pauses those two (CHECK) until [Still this
// box]; then the weights fixed on the cards and Update go to those rows, and their photos too; the other rows and their
// AV–BJ stay as they are.
// (v38 moved a card onto the other pallet's row, the only one left with the old number, and brought its own back.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'r_R1_rehome';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const K = 'DELIVERED BY ESTES BOL: 55512345', LN = 'DELIVERED BY ESTES BOL: 66612345';
    const r1 = await I.sendBoxes(T, [{ id: 'kaypal1', row: { customer: 'KAY MOSS', tracking: K, weight: '400', shipper: 'ESTES', contents: 'DESKS (1 TOTAL)' } }], { holdPhotos: true });
    const p2 = r1.kaypal1 + 1;
    I.G6.boxRow(T.sh, p2, T.day, ['KAY MOSS', K, '1', '350', 'ESTES', 'NO INVOICE', 'DESKS (1 TOTAL)']);
    const o = I.other(T, { id: 'liamother', cells: ['LIAM NOLAN', LN, '1', '500', 'ESTES', 'NO INVOICE', 'BEDS (1 TOTAL)'] });
    const l2 = o.row + 1;
    I.G6.boxRow(T.sh, l2, T.day, ['LIAM NOLAN', LN, '1', '450', 'ESTES', 'NO INVOICE', 'BEDS (1 TOTAL)']); T.be.props.set('NEXT_ROW', String(l2 + 1));
    await I.hold(T, true);
    for (const [id, row, c] of [['kaypal2', p2, ['KAY MOSS', K, '350', 'DESKS (1 TOTAL)']], ['liampal2', l2, ['LIAM NOLAN', LN, '450', 'BEDS (1 TOTAL)']]]) {
      await G.seed(T.t, [G.readyBox({ id, seq: 5, row: { customer: c[0], tracking: c[1], weight: c[2], shipper: 'ESTES', contents: c[3] } })]);
      await I.hold(T, true);
      T.t.page.once('dialog', d => d.accept().catch(() => {}));
      await T.t.ev(`openAttach(${JSON.stringify(id)}).then(() => attachTo(${JSON.stringify(id)}, ${row})).then(() => 1)`); await G.idle(T.t, 60000);
      if ((await I.st(T.t, id)).row !== row) throw new Error('setup: attach ' + id);
    }
    await I.sync(T);
    const theirs = (await I.cards(T.t, T.day)).find(x => x.rid === o.stamp);
    if (theirs) await T.t.ev(`deleteBox(${JSON.stringify(theirs.id)}).then(() => 1)`);
    const s1 = I.snap(T.sh, r1.kaypal1), so = I.snap(T.sh, o.row);
    T.sh.set(p2, 2, K + ' PRO 7770001'); T.sh.set(l2, 2, LN + ' PRO 7770002');
    await T.t.ev('Promise.all(["kaypal2", "liampal2"].map(id => patchBox(id, x => { x.photosLinked = false; }))).then(() => 1)');   // (a photo of each waits)
    await I.sync(T); await I.hold(T, false);
    const cs = await I.cards(T.t, T.day);
    if (cs.length !== 3) fail('cards: ' + JSON.stringify(cs.map(x => [x.c, x.row, x.state])));
    for (const [id, row] of [['kaypal2', p2], ['liampal2', l2]]) {
      const b = await I.st(T.t, id);
      if (b.row !== row || b.state !== 'check' || !/PRO 777000/.test(b.trk)) fail(`${id}: ${JSON.stringify({ row: b.row, state: b.state, trk: b.trk })}`);
      await I.tap(T, id, 'still');
      await T.t.ev(`patchBox(${JSON.stringify(id)}, x => { x.row.weight = String(+x.row.weight + 1); x.edited.weight = true; }).then(() => updateRows(${JSON.stringify(id)})).then(() => 1)`); await G.idle(T.t, 60000);
    }
    await I.settle(T);
    if (T.sh.row(p2)[3] !== '351' || T.sh.row(l2)[3] !== '451') fail('Updates: ' + JSON.stringify([T.sh.row(p2)[3], T.sh.row(l2)[3]]));
    if (I.linksAt(T.sh, p2).length !== 2 || I.linksAt(T.sh, l2).length !== 2) fail('photos: ' + JSON.stringify([I.linksAt(T.sh, p2), I.linksAt(T.sh, l2)]));
    if (I.snap(T.sh, o.row) !== so) fail('the other phone\'s row changed');
    if (JSON.parse(I.snap(T.sh, r1.kaypal1))[3] !== JSON.parse(s1)[3]) fail('pallet 1 changed');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
