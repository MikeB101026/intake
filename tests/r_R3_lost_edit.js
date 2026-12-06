// R3 (box codes, v40 fix 8): a box's row goes in but the answer is lost.
//  (A) Before this phone looks again, a row above is deleted: Send again gets the row back by its code (again) — one
//      row, wherever it moved.
//  (B) The office fixes the customer's spelling in the row before the next sheet check: the check finds the box by its
//      code (never a second card), takes the office's fix over (never writes the misread back), and its photos go there.
//  (C) A send tried by app v39 (its try noted with no cells) that reached backend v11: the box's code is on its row, so
//      the sheet check binds it — nothing written again.
// (v38 brought the row back as a second card; "Send all anyway" wrote it twice; "Keep one" deleted its only photos.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'r_R3_lost_edit';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, T.day, ['ABOVE', 'TBA000000000001', '1', '1', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    const lost = async (id, row) => { await G.seed(T.t, [G.readyBox({ id, row: Object.assign({ shipper: 'AMAZON' }, row) })]); T.ctl.lose = { append: 1 }; await T.t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]).then(() => 1)`); await G.idle(T.t, 60000); };
    // A
    await lost('maryboxa', { customer: 'MARY JONES', tracking: 'TBA222222222222', weight: '7', contents: 'BRAVO SOCK (1 TOTAL)' });
    T.sh.deleteRows(100, 1);
    await T.t.ev('planSend([S.boxes.get("maryboxa")]).then(() => 1)'); await G.idle(T.t, 60000);
    const a = await I.st(T.t, 'maryboxa'), ar = T.sh.findRows(x => x[0] === 'MARY JONES');
    if (ar.length !== 1 || a.row !== ar[0] || a.state !== 'ok') fail('A: ' + JSON.stringify({ rows: ar, row: a.row, state: a.state }));
    // B
    await lost('johnboxb', { customer: 'JOHN SMTIH', tracking: 'TBA111111111111', weight: '4', contents: 'ALPHA SHOE (1 TOTAL)' });
    const jr = T.sh.findRows(x => x[1] === 'TBA111111111111')[0];
    T.sh.set(jr, 1, 'JOHN SMITH');
    await I.settle(T);
    const j = await I.st(T.t, 'johnboxb'), cs = (await I.cards(T.t, T.day)).filter(x => x.row === jr);
    if (j.row !== jr || j.c !== 'JOHN SMITH' || j.view !== 'sent' || cs.length !== 1 || !j.linked || I.linksAt(T.sh, jr).length !== 2) fail('B: ' + JSON.stringify({ row: j.row, c: j.c, view: j.view, cards: cs.length, linked: j.linked }));
    if (T.sh.row(jr)[0] !== 'JOHN SMITH') fail('B: the misread was written back');
    // C: app v39's try reached v11 (its row has the box's code)
    T.be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'oldtryc1', day: T.day, cells: ['CAL', 'DELIVERED BY ACME', '1', '2', 'UPS', 'NO INVOICE', 'C (1 TOTAL)'] }] });
    await G.seed(T.t, [G.readyBox({ id: 'oldtryc1', seq: 9, sendTry: { at: Date.now() - 60000, from: 100 }, row: { customer: 'CAL', tracking: 'DELIVERED BY ACME', weight: '2', shipper: 'UPS', contents: 'C (1 TOTAL)' } })]);
    await I.settle(T);
    const c = await I.st(T.t, 'oldtryc1');
    if (!c.row || c.state !== 'ok' || T.sh.findRows(x => x[0] === 'CAL').length !== 1) fail('C: ' + JSON.stringify({ row: c.row, state: c.state }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
