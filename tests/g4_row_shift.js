// F10 (box codes, v40 fix 8): today's rows are JOHN, MARY (photos not saved yet), PETER and KAY; KAY's card was deleted on
// this phone. Someone deletes an old row above them, so every row moves up one. Each card follows its row by its code:
// no card takes its neighbour's data, no row comes back as an extra card, KAY stays hidden (its code noted when its
// card was deleted), and MARY's photos go to MARY's row. Then a row is inserted above them: nothing is "Not in sheet".
// (v37: by row number — JOHN's card turned into MARY, MARY's photos replaced PETER's links, JOHN came back as a card.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'g4_row_shift';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, G.daysAgo(3), ['OLD ROW', 'TBA999999999999', '1', '1', 'AMAZON', 'NO INVOICE', 'X (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    const r = await I.sendBoxes(T, [{ id: 'john', row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', contents: 'A (1 TOTAL)' } },
      { id: 'mary', row: { customer: 'MARY JONES', tracking: 'TBA222222222222', weight: '7', contents: 'B (1 TOTAL)' } },
      { id: 'peter', row: { customer: 'PETER PAN', tracking: 'TBA333333333333', weight: '9', contents: 'C (1 TOTAL)' } },
      { id: 'kaym', row: { customer: 'KAY MOSS', tracking: 'TBA444444444444', weight: '2', contents: 'D (1 TOTAL)' } }], { holdPhotos: true });
    await I.hold(T, true);
    await T.t.ev('deleteBox("kaym").then(() => 1)');
    await T.t.ev('Promise.all(["john", "peter"].map(id => patchBox(id, x => { x.photosLinked = true; }))).then(() => 1)');   // (only MARY's photos wait)
    T.sh.deleteRows(100, 1);
    const peterRow = I.snap(T.sh, r.peter - 1);
    await I.hold(T, false);
    await I.settle(T);
    for (const [id, c] of [['john', 'JOHN SMITH'], ['mary', 'MARY JONES'], ['peter', 'PETER PAN']]) {
      const b = await I.st(T.t, id);
      if (b.row !== r[id] - 1 || b.c !== c || b.state !== 'ok') fail(`${id}: ${JSON.stringify({ row: b.row, c: b.c, state: b.state })}`);
    }
    const cs = await I.cards(T.t, T.day);
    if (cs.length !== 3) fail('cards: ' + JSON.stringify(cs.map(x => [x.c, x.row])));
    const m = await I.st(T.t, 'mary');
    if (!m.linked || I.linksAt(T.sh, r.mary - 1).length !== 2 || I.snap(T.sh, r.peter - 1) !== peterRow) fail('MARY\'s photos: ' + JSON.stringify({ linked: m.linked, links: I.linksAt(T.sh, r.mary - 1) }));
    T.sh.insertRowsBefore(100, 1);
    await I.settle(T);
    for (const id of ['john', 'mary', 'peter']) { const b = await I.st(T.t, id); if (b.view === 'wrong' || b.state !== 'ok' || b.row !== r[id]) fail(`${id} after the insert: ${JSON.stringify({ view: b.view, state: b.state, row: b.row })}`); }
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
