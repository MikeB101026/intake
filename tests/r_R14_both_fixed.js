// R14 (box codes, v40 fix 8): a box went in with a hard-to-read label (NO NAME ON LABEL and a misread UPS number);
// another phone's box went in the same way (shown here as its card). The office types the right name and number into
// both rows. Each card stays on its own row (its code) — one card per row. This phone's box: its tracking changed in the
// sheet, so its writes wait (CHECK) until [Still this box]; then the weight fixed on its card goes to its row by Update
// and its photos save there. The other phone's card simply shows its row (nothing of its own waits).
// Control (F10): a row deleted by hand, so another row slides onto this box's number, is never taken over.
// (v38 brought each row back as a second card and left the old card on it, stuck "Changed".)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'r_R14_both_fixed';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, T.day, ['FILLER', 'TBA000000000099', '1', '1', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    const r = await I.sendBoxes(T, [{ id: 'mineone', row: { customer: 'NO NAME ON LABEL', tracking: '1Z999AA10123456700', weight: '6', contents: 'A (1 TOTAL)' } }], { holdPhotos: true });
    const o = I.other(T, { id: 'theirone', cells: ['NO NAME ON LABEL', '1Z999AA10123456711', '1', '3', 'UPS', 'NO INVOICE', 'B (1 TOTAL)'] });
    await I.hold(T, true); await I.sync(T);
    T.sh.set(r.mineone, 1, 'MARY JONES'); T.sh.set(r.mineone, 2, '1Z999AA10123456784');
    T.sh.set(o.row, 1, 'PETER PAN'); T.sh.set(o.row, 2, '1Z999AA10123456795');
    await I.sync(T); await I.hold(T, false);
    let b = await I.st(T.t, 'mineone');
    const cs = await I.cards(T.t, T.day), mine = cs.filter(x => x.row === r.mineone), theirs = cs.filter(x => x.row === o.row);
    if (mine.length !== 1 || theirs.length !== 1 || theirs[0].c !== 'PETER PAN') fail('cards per row: ' + JSON.stringify(cs.map(x => [x.c, x.row, x.state])));
    if (b.state !== 'check' || b.c !== 'MARY JONES') fail('this phone\'s box: ' + JSON.stringify({ state: b.state, c: b.c }));
    await I.tap(T, 'mineone', 'still');
    await T.t.ev('patchBox("mineone", x => { x.row.weight = "7"; x.edited.weight = true; }).then(() => updateRows("mineone")).then(() => 1)'); await G.idle(T.t, 60000);
    await I.save(T);
    b = await I.st(T.t, 'mineone');
    if (T.sh.row(r.mineone)[3] !== '7' || T.sh.row(r.mineone)[0] !== 'MARY JONES' || !b.linked || I.linksAt(T.sh, r.mineone).length !== 2) fail('after Still: ' + JSON.stringify({ row: T.sh.row(r.mineone), linked: b.linked }));
    // control: the filler row above deleted — the other phone's row slides onto this box's old number
    const oNow = I.snap(T.sh, o.row);
    T.sh.deleteRows(100, 1);
    await T.t.ev('patchBox("mineone", x => { x.row.weight = "8"; x.edited.weight = true; }).then(() => updateRows("mineone")).then(() => 1)'); await G.idle(T.t, 60000);
    await I.settle(T);
    if (I.snap(T.sh, o.row - 1) !== oNow.replace(/^/, '') && T.sh.row(o.row - 1)[0] !== 'PETER PAN') fail('control: the other row moved oddly');
    if (T.sh.row(r.mineone - 1)[3] !== '8' || T.sh.row(o.row - 1)[3] !== '3') fail('control: ' + JSON.stringify([T.sh.row(r.mineone - 1), T.sh.row(o.row - 1)]));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
