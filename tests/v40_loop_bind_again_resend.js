// RED (bind): the gate is passed without the operator by an "again" answer.
// A box with a real tracking number is sent (its photos still wait). The office empties its row by hand (typed into the
// wrong row); the sheet check says so on the card: "Its row is no longer in the sheet — deleted or emptied by hand …"
// [Send as a new row]. The office then types ANOTHER delivery into that emptied row — the box's hidden code is still on
// it. Before the phone's next sheet check (it was in a pocket, or the box is of another day: checked every 2 minutes)
// the operator taps [Send as a new row].
// Expected (spec "GATE": a hand-emptied row retyped with another delivery must pause the box — "it is never written
// silently"; P3: content never chooses a row; severity rubric): the other delivery's row gets none of this box's
// photos, and the box ends in a row of its own — at once, or after the operator said [Not this box] and sent it again.
// Today: the backend answers "again" (the code is on a filled row), the app takes that row's cells as the box's
// accepted cells without any gate, says "✓ Box #1 is in the sheet (row 100)", shows the other delivery's data on the
// card and links the box's photos into the other delivery's row. No row holds the box itself.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_bind_again_resend';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'againbx1', row: { customer: 'MINE', tracking: 'TBA717171717171', weight: '30', contents: 'DESK (1 TOTAL)' } }], { holdPhotos: true });
    const row = r.againbx1, stamp = T.sh.id(row);
    T.sh.clearCells(row);                                                  // the office empties the row
    await I.hold(T, true); await I.sync(T); await I.sync(T); await I.hold(T, false);
    const a = await I.st(T.t, 'againbx1');
    if (a.state !== 'gone' || !/Send as a new row/.test(await I.cardText(T.t, 'againbx1'))) throw new Error('setup: gone, with Send as a new row: ' + JSON.stringify({ state: a.state, why: a.why }));
    // … and types another delivery into it (the code is still on the row)
    I.G6.boxRow(T.sh, row, T.day, ['OTHER CUSTOMER', 'TBA727272727272', '1', '9', 'UPS', 'NO INVOICE', 'ZED STUFF (1 TOTAL)']);
    if (T.sh.id(row) !== stamp) throw new Error('setup: the code stayed on the row');
    await I.tap(T, 'againbx1', 'resend');                                  // before the next sheet check
    await I.settle(T);
    const said = await G.noticeText(T.t);
    let b = await I.st(T.t, 'againbx1');
    const first = { state: b.state, row: b.row, card: b.c, acc: (b.acc || [])[0] };
    if (I.linksAt(T.sh, row).length) fail(`${I.linksAt(T.sh, row).length} of the box's photos were linked into the other delivery's row ${row} (${T.sh.row(row)[0]})`);
    if (b.state === 'ok' && (b.acc || [])[0] === 'OTHER CUSTOMER') fail(`the box took the other delivery's cells as its own without a tap (state ok, row ${b.row}, card now shows "${b.c}"; the app said: "${said.replace(/Dismiss$/, '')}")`);
    // whatever the card asks: [Not this box], then [Send as a new row] again
    if (b.state === 'check') { await I.tap(T, 'againbx1', 'notthis'); await I.settle(T); b = await I.st(T.t, 'againbx1'); }
    if (b.state === 'gone') { await I.tap(T, 'againbx1', 'resend'); await I.settle(T); b = await I.st(T.t, 'againbx1'); }
    const own = T.sh.findRows(x => x[0] === 'MINE' && x[1] === 'TBA717171717171');
    if (own.length !== 1 || I.linksAt(T.sh, own[0]).length !== 2 || b.row !== own[0] || b.state !== 'ok') fail('in the end no row of its own holds the box and its photos: ' + JSON.stringify({ rowsWithIt: own, links: own.map(n => I.linksAt(T.sh, n).length), box: { state: b.state, row: b.row }, first }));
    if (T.sh.row(row)[0] !== 'OTHER CUSTOMER' || T.sh.row(row)[1] !== 'TBA727272727272') fail('the other delivery\'s cells changed: ' + JSON.stringify(T.sh.row(row)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
