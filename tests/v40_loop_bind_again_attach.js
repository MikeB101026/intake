// RED (bind): Attach writes to another row than the one the operator confirmed.
// A vendor-name box is sent (its photos still wait). The office moves its row by hand as cells (A:H cut and pasted
// lower): the box's hidden code stays on the emptied row, the card says GONE and offers "Row 104 holds exactly this box
// (moved by hand?) [Attach to row 104]". The office then types ANOTHER delivery into the emptied row (the old code is
// still on it). Before the phone's next sheet check the operator taps [Attach to row 104] and confirms: "Attach box #1 to
// row 104 (MINE / DELIVERED BY ACME / 30 / DESK (1 TOTAL))? Its photos and changes will go to that row."
// Expected (P3(b): a claim stamps the row holding exactly what the operator was shown; spec "GATE": a hand-emptied row
// retyped with another delivery pauses the box, never a silent write): the photos go to row 104 — at once, or after the
// operator said [Not this box] to the retyped row — and the other delivery's row gets none of them.
// Today: the claim answers "again" for the old row (the code is on a filled row; the cells shown are not looked at), the
// app takes that row's cells as accepted without any gate, says "✓ Box #1 is attached to row 100" and links the box's
// photos into the other delivery's row. Row 104, which the operator confirmed, gets nothing.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_bind_again_attach';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'againbx2', row: { customer: 'MINE', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' } }], { holdPhotos: true });
    const old = r.againbx2, moved = old + 4, stamp = T.sh.id(old);
    T.sh.cutCells(old, moved, 1, 8); T.be.props.set('NEXT_ROW', String(moved + 1));   // A:H cut and pasted lower: the code stays behind
    await I.hold(T, true); await I.sync(T); await I.sync(T); await I.hold(T, false);
    const a = await I.st(T.t, 'againbx2');
    if (a.state !== 'gone' || (a.info || {}).hint !== moved) throw new Error('setup: gone with the hint ' + JSON.stringify({ state: a.state, info: a.info }));
    // the office types another delivery into the emptied row (the old code is still on it)
    I.G6.boxRow(T.sh, old, T.day, ['OTHER CUSTOMER', 'DELIVERED BY ZED', '1', '9', 'UPS', 'NO INVOICE', 'ZED STUFF (1 TOTAL)']);
    if (T.sh.id(old) !== stamp) throw new Error('setup: the code stayed on the old row');
    let asked = '';
    T.t.page.once('dialog', d => { asked = d.message(); });
    await I.tap(T, 'againbx2', 'attach-hint', { row: moved });             // [Attach to row 104], confirm: OK — before the next sheet check
    await I.settle(T);
    const said = (await G.noticeText(T.t)).replace(/Dismiss$/, '');
    let b = await I.st(T.t, 'againbx2');
    const first = { state: b.state, row: b.row, acc: (b.acc || [])[0] };
    if (!new RegExp(`to row ${moved} \\(MINE`).test(asked)) throw new Error('setup: the confirm named row ' + moved + ': ' + asked);
    if (I.linksAt(T.sh, old).length) fail(`${I.linksAt(T.sh, old).length} of the box's photos were linked into the other delivery's row ${old} (${T.sh.row(old)[0]}) — the operator had confirmed row ${moved}; the app said: "${said}"`);
    if (b.state === 'ok' && (b.acc || [])[0] === 'OTHER CUSTOMER') fail(`the box took the other delivery's cells as its own without a tap (state ok, row ${b.row})`);
    // whatever the card asks: [Not this box] to the retyped row, then Attach again
    if (b.state === 'check') { await I.tap(T, 'againbx2', 'notthis'); await I.settle(T); b = await I.st(T.t, 'againbx2'); }
    if (b.state === 'gone' && (b.info || {}).hint === moved) { await I.tap(T, 'againbx2', 'attach-hint', { row: moved }); await I.settle(T); b = await I.st(T.t, 'againbx2'); }
    if (b.state !== 'ok' || b.row !== moved || I.linksAt(T.sh, moved).length !== 2 || T.sh.id(moved) !== b.rid) fail(`in the end row ${moved} (the row confirmed) does not hold the box's photos: ` + JSON.stringify({ box: { state: b.state, row: b.row }, links: I.linksAt(T.sh, moved).length, code: T.sh.id(moved), first }));
    if (T.sh.row(old)[0] !== 'OTHER CUSTOMER') fail('the other delivery\'s cells changed');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
