// A box written into a row the office emptied keeps the PREVIOUS box's photo links (lens: tests — no test, and not the
// harness invariant, looks at what an appended row holds besides what its append wrote). The real app on the real
// Code.gs (v11, box codes).
// The operator sends box #1 (XAVIER) and its 2 photos are saved: row 100 links them. It was sent by mistake, so the
// office empties the row the usual way (select A:G, Delete) — the photo links far right in AV–BJ stay. The operator
// sends the next box (YOLANDA): the backend takes the first free row, which is row 100, and writes A–H and the box code.
// YOLANDA's row must link YOLANDA's photos only. Today it also links XAVIER's two (v11 adds links beside the row's and
// append never clears them; v39 on v10 replaced the whole set at its save), and every phone that shows the row loads
// XAVIER's photos as YOLANDA's.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_tests_emptied_row_links';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r1 = await I.sendBoxes(T, [{ id: 'xbox0001', row: { customer: 'XAVIER OLD', tracking: '1Z0000000000000X01', weight: '4', contents: 'X THING (1 TOTAL)' } }]);
    await I.settle(T);
    const xRow = r1.xbox0001, xLinks = I.linksAt(T.sh, xRow);
    if (xRow !== 100 || xLinks.length !== 2 || !(await I.st(T.t, 'xbox0001')).linked) throw new Error('setup: box 1 at ' + xRow + ' links ' + JSON.stringify(xLinks));
    T.sh.clearCells(xRow);                                  // the office: A:G of that row selected, Delete
    await I.sync(T);
    const x = await I.st(T.t, 'xbox0001');
    if (x.state !== 'gone') throw new Error('setup: box 1 after its row was emptied: ' + JSON.stringify({ state: x.state, why: x.why }));
    const r2 = await I.sendBoxes(T, [{ id: 'ybox0001', seq: 2, row: { customer: 'YOLANDA NEW', tracking: '1Z0000000000000Y01', weight: '5', contents: 'Y THING (1 TOTAL)' } }]);
    await I.settle(T);
    const yRow = r2.ybox0001, y = await I.st(T.t, 'ybox0001'), links = I.linksAt(T.sh, yRow);
    if (!yRow || T.sh.row(yRow)[0] !== 'YOLANDA NEW' || !y.linked || y.savedIds.length !== 2) throw new Error('setup: box 2: ' + JSON.stringify({ yRow, cells: yRow && T.sh.row(yRow), linked: y.linked, saved: y.savedIds }));
    const foreign = links.filter(id => xLinks.includes(id));
    if (foreign.length) fail(`YOLANDA's row ${yRow} links ${foreign.length} photo(s) of XAVIER's box (the row's earlier box): row links ${JSON.stringify(links)}, YOLANDA's own Drive files ${JSON.stringify(y.savedIds)}`);
    if (JSON.stringify(links.slice().sort()) !== JSON.stringify(y.savedIds.slice().sort())) fail(`row ${yRow} links ${links.length} photos, the box has ${y.savedIds.length}`);
    // what any phone is told that row's photos are (the sheet check)
    const seen = (T.be.call({ op: 'dayRows', day: T.day }).rows || []).find(q => q.row === yRow) || {};
    if ((seen.pics || []).length !== 2) fail(`the sheet check gives ${(seen.pics || []).length} photos for YOLANDA's row (2 are hers)`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
