// RED (bind): a box's row was moved by hand as cells (A:H cut and pasted lower): its code stays behind on the emptied
// row, so the box is GONE and its card offers the way back: "Row 105 holds exactly this box (moved by hand?)
// [Attach to row 105]". Before the phone's next sheet check the office deletes a row higher up, so every row below moves
// up by one: the box's cells are in row 104 now and row 105 holds another delivery typed by hand (ZED). The operator
// taps [Attach to row 105] and confirms.
// Expected (P2: a write never goes by a row number; P3(b) and departure 1 of DONE-FIX-8: a claim stamps the row holding
// exactly what the operator was shown — the hint showed "holds exactly this box" — and a pure row shift attaches the
// right row or nothing): ZED's row gets neither this box's code nor its photos.
// Today: the tap re-reads the day's rows and takes whatever is at NUMBER 105 now; one confirm later ZED's row carries
// the box's code and the box's photos are linked in ZED's row.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_bind_hint_shift';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, T.day, ['ABLE', 'TBA100000000001', '1', '1', 'UPS', 'NO INVOICE', 'A (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    const r = await I.sendBoxes(T, [{ id: 'hintbox1', row: { customer: 'HINT', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' } }], { holdPhotos: true });
    const old = r.hintbox1, moved = old + 4, zed = moved + 1;
    T.sh.cutCells(old, moved, 1, 8);                                       // A:H cut and pasted lower: the code stays on the emptied row
    I.G6.boxRow(T.sh, zed, T.day, ['ZED', 'DELIVERED BY ZED', '1', '9', 'UPS', 'NO INVOICE', 'ZED STUFF (1 TOTAL)']); T.be.props.set('NEXT_ROW', String(zed + 1));
    await I.hold(T, true); await I.sync(T); await I.sync(T); await I.hold(T, false);
    const a = await I.st(T.t, 'hintbox1');
    if (a.state !== 'gone' || (a.info || {}).hint !== moved || !new RegExp(`Row ${moved} holds exactly this box`).test(await I.cardText(T.t, 'hintbox1'))) throw new Error('setup: gone with the hint ' + JSON.stringify({ state: a.state, info: a.info }));
    T.sh.deleteRows(100, 1);                                               // the office deletes a row above: everything below moves up
    const mine = moved - 1, zedNow = zed - 1;                               // (the box's cells; ZED's row — at the hint's number now)
    if (T.sh.row(mine)[0] !== 'HINT' || T.sh.row(zedNow)[0] !== 'ZED' || zedNow !== moved) throw new Error('setup: rows after the delete');
    const before = I.snap(T.sh, zedNow);
    let said = '';
    T.t.page.once('dialog', d => { said = d.message(); });
    await I.tap(T, 'hintbox1', 'attach-hint', { row: moved });             // [Attach to row 105], confirm: OK
    await I.settle(T);
    const stamp = I.G6.stampOf('hintbox1', ''), at = I.rowOf(T.sh, stamp).filter(n => T.sh.row(n)[0]);
    if (T.sh.id(zedNow)) fail(`ZED's row (${zedNow}) now carries box code ${T.sh.id(zedNow)}${said ? ` — the confirm said: "${said}"` : ''}`);
    if (I.linksAt(T.sh, zedNow).length) fail(`${I.linksAt(T.sh, zedNow).length} of the box's photos are linked in ZED's row`);
    if (I.snap(T.sh, zedNow) !== before) fail('ZED\'s row was written');
    if (at.some(n => T.sh.row(n)[0] !== 'HINT')) fail('the box\'s code is on a row that is not its own: ' + JSON.stringify(at.map(n => T.sh.row(n).slice(0, 2))));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
