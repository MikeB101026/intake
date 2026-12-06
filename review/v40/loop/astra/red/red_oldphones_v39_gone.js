// RED (oldphones): a phone still on app v39, backend v11 with box codes: a box whose row is gone can never be sent again,
// the phone says it IS in the sheet, and with auto-send on (v39's default) it repeats the same send without end.
// Two ways an operator gets there, both with v39's own buttons:
//  1) The office empties the day's first row (A:G; the hidden code stays in BK). v39's sheet check then says on that box's
//     card "Row 100 in the sheet is a box from an earlier day, so this box never went into the sheet" with the button
//     [Send as a new row]. The operator taps it.
//  2) A send's answer never reaches the phone, though its row was written; the office deletes that row; the operator
//     taps Send to sheet on the card again.
//   Live v10 today: each box is written again as a new row and shows "In sheet" at it (old request, old answer).
//   v11 with codes: the append answers {placed: [], gone: [id]} — a shape v39 does not know. v39 says "✓ Box  is in the
//   sheet (rows Infinity–-Infinity). Photos are saving in the background.", nothing is in the sheet, the box stays Ready;
//   and with auto-send on v39 sends that same append again at once, for ever (and again at every start of the app).
// Correct (RULES.md: backend changes must keep working with v39 phones, old request shapes keep their old answers; the
// rubric: a box never sent without the operator being told; v39 phones broken by v11): each box ends in the sheet once
// with the phone showing it at that row — or the phone says, as an error, that it was not sent; and a v39 phone never
// repeats a send that wrote nothing.
const R = require('./redlib_oldphones.js');
const NAME = 'red_oldphones_v39_gone';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const W = R.world({ v: 11 });
  try {
    const P = await R.phone(W, { app: 'v39' });              // auto-send off first, so each step is the operator's tap
    await R.seed(P, [R.ready({ id: 'oldbox0001', seq: 1, row: { customer: 'OLGA OLD', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'O (1 TOTAL)' } }),
      R.ready({ id: 'oldbox0002', seq: 2, row: { customer: 'PAUL PAST', tracking: '1Z0000000000000V39', weight: '5', contents: 'P (1 TOTAL)' } }),
      R.ready({ id: 'oldbox0003', seq: 3, row: { customer: 'RITA REST', tracking: 'DELIVERED BY BETA', weight: '7', contents: 'R (1 TOTAL)' } })]);
    await R.tapCard(P, 'oldbox0001', 'send1'); await R.idle(P);
    await R.tapCard(P, 'oldbox0002', 'send1'); await R.idle(P);
    P.lose.append = 1;                                        // box 3: written, the answer lost on its way back
    await R.tapCard(P, 'oldbox0003', 'send1'); await R.idle(P);
    const r1 = R.rowsOfCustomer(W.sh, 'OLGA OLD')[0], r3 = R.rowsOfCustomer(W.sh, 'RITA REST')[0], b1 = await R.box(P, 'oldbox0001');
    if (b1.row !== r1 || !r3 || !W.sh.id(r1) || (await R.box(P, 'oldbox0003')).row) throw new Error('setup: the sends: ' + JSON.stringify([r1, r3, b1, await R.box(P, 'oldbox0003')]));
    W.sh.deleteRows(r3, 1);                                   // the office deletes box 3's row…
    W.sh.clearCells(r1);                                      // …and empties box 1's (the day's first row)
    await R.sync(P); await R.sync(P);
    if (!(await R.hasAct(P, 'oldbox0001', 'resend'))) throw new Error('setup: v39 does not offer "Send as a new row": ' + (await R.cardText(P, 'oldbox0001')).slice(0, 200));
    const m = P.bodies.length;
    const said = async () => ({ note: (await R.noticeText(P)).replace(/Dismiss$/, ''), bad: await P.t.ev('!document.querySelector("#notice").hidden && document.querySelector("#notice").classList.contains("bad")') });
    await R.tapCard(P, 'oldbox0001', 'resend'); await P.t.page.waitForTimeout(400); await R.idle(P);   // 1) v39's own [Send as a new row]
    const s1 = await said();
    await R.tapCard(P, 'oldbox0003', 'send1'); await R.idle(P);                                           // 2) Send to sheet again
    const s3 = await said();
    for (const [id, name, s, what] of [['oldbox0001', 'OLGA OLD', s1, 'Send as a new row'], ['oldbox0003', 'RITA REST', s3, 'Send again']]) {
      const b = await R.box(P, id), rows = R.rowsOfCustomer(W.sh, name);
      const sent = rows.length === 1 && b.row === rows[0] && b.view === 'sent';
      const told = !rows.length && s.bad && !/^✓/.test(s.note);
      if (!sent && !told) fail(`${what} (${name}): the sheet has ${rows.length} row(s) of it, the phone shows it "${b.view}"${b.row ? ' at row ' + b.row : ''} and said "${s.note}"`);
    }
    const taps = R.writes(P, m).filter(b => b.op === 'append').length;
    if (taps > 4) fail(`the two taps sent ${taps} appends`);
    // The app is opened again with auto-send on (v39's default): a send that writes nothing must not be repeated without end.
    await P.t.page.evaluate(() => localStorage.setItem('autoSend', '1'));
    const m2 = P.bodies.length;
    await P.t.page.reload({ waitUntil: 'load' });
    await P.t.page.waitForTimeout(4000);
    const n = P.bodies.slice(m2).filter(b => b.op === 'append').length;
    P.offline = true;                                         // (the phone is switched off: a loop ends here)
    if (n > 3) fail(`opened again with auto-send on (its default), v39 sent the same append ${n} times in 4 s, no row written`);
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await W.close(); }
  R.report(NAME, ok, why);
})();
