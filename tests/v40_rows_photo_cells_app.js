// ROWS (recheck 4 items 1 and 12; box codes, v40 fix 8): photo saves after the office typed over a box's row, against
// backend/Code.gs itself.
//  1) Boxes with a real tracking number — one whose card is "Changed" (not updated yet), one of yesterday (its day not on
//     screen): the office fixes a weight in each row. Their photos save at their rows with no refusal: the gate looks only
//     at a real tracking number (v40 before sent stale A–G for every box: refused at every retry).
//  2) A vendor-name box: a weight typed over pauses its save (CHECK — every one of A–G counts for a tracking that can't
//     tell rows apart); [Still this box] lets it go, at its row.
//  3) The backend refuses a save whose accepted cells don't hold (CHECK), never a numbered box for a weight.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_photo_cells_app';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const y = G.daysAgo(1);
    T = await I.open({ day: y, sep: 90 });
    const r = await I.sendBoxes(T, [{ id: 'oldbox', day: y, row: { customer: 'OLD ONE', tracking: '1Z0000000000000Q01', weight: '3', contents: 'Q (1 TOTAL)' } },
      { id: 'numbox', row: { customer: 'NUM ONE', tracking: '1Z0000000000000N01', weight: '4', contents: 'N (1 TOTAL)' } },
      { id: 'vendbox', row: { customer: 'VEND ONE', tracking: 'DELIVERED BY ACME', weight: '5', contents: 'V (1 TOTAL)' } }], { holdPhotos: true });
    await T.t.ev('patchBox("numbox", x => { x.row.contents = "N (2 TOTAL)"; x.edited.contents = true; }).then(() => 1)');   // "Changed"
    T.sh.set(r.oldbox, 4, 13); T.sh.set(r.numbox, 4, 14); T.sh.set(r.vendbox, 4, 15);
    const m0 = I.mark(T);
    await G.reload(T.t); await I.save(T); await I.sync(T); await I.save(T);
    for (const id of ['oldbox', 'numbox']) {
      const b = await I.st(T.t, id);
      if (!b.linked || I.linksAt(T.sh, r[id]).length !== 2 || b.state !== 'ok') fail(`1) ${id}: ${JSON.stringify({ linked: b.linked, state: b.state, links: I.linksAt(T.sh, r[id]).length })}`);
    }
    let v = await I.st(T.t, 'vendbox');
    if (v.state !== 'check' || v.linked || I.linksAt(T.sh, r.vendbox).length) fail('2) before Still: ' + JSON.stringify({ state: v.state, linked: v.linked }));
    await I.tap(T, 'vendbox', 'still'); await I.save(T);
    v = await I.st(T.t, 'vendbox');
    if (!v.linked || I.linksAt(T.sh, r.vendbox).length !== 2) fail('2) after Still: ' + JSON.stringify({ linked: v.linked }));
    // 3) the backend's own gate: a save naming stale accepted cells of a vendor box is refused (CHECK), nothing written
    const s = T.be.call({ op: 'photosId', stamp: v.rid, tab: I.MAIN, expect: ['VEND ONE', 'DELIVERED BY ACME', '1', '5', 'UPS', 'NO INVOICE', 'V (1 TOTAL)'], photos: [] });
    if (s.code !== 'CHECK') fail('3) stale cells: ' + JSON.stringify(s));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
