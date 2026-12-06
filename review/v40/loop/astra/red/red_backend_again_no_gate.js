// RED (backend box-code protocol, "again"): a box found again by its code is bound to whatever its row holds NOW, with no
// gate. App v40 on backend v11 with box codes (Code.gs itself).
//   1) BRUNO (a numbered box, 1Z…B01) is sent; the row is written, the answer is lost on the way back ("No connection").
//      Before the phone hears of its row, the office clears that row and types another delivery into it (ZOE HAND,
//      1Z…Z99) — the hidden box code stays. The operator taps Send again: the backend answers "again" with row 100.
//   2) The same, but the 30-second sheet check comes first (it binds the box by its code).
//   3) ALMA (a vendor-name box) is in the sheet, its photos still waiting. The office empties its row: the card says ROW
//      NOT IN SHEET. The office then types another delivery into the emptied row. Before the next sheet check, the
//      operator taps [Send as a new row] (and OKs the question).
// Today, in all three: no new row; "✓ Box #1 is in the sheet (row 100)"; the card now shows the OTHER delivery's customer,
// tracking and contents as the box's own; the box's photos are linked onto the other delivery's row; and the box's own
// delivery is in no row at all. Had the phone got its answer first, the very same hand edit gives "ROW CHANGED — CHECK
// IT … its photos and changes wait until you check it" (the gate) and nothing is written.
// Correct (SPEC-8 P3a and "GATE": a row retyped by hand as another delivery must pause the box's writes — "never written
// silently"; rubric: no write to a row that is not the box's own, no box "sent" that is in no row): the box's photos are
// not written onto the retyped row without the operator's say, and the phone does not show the box as done (✓, nothing
// waiting) while no row holds it — it is paused for a check (or still to send), or really written as a new row.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_backend_again_no_gate';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const ZOE = ['ZOE HAND', '1Z0000000000000Z99', '1', '9', 'DHL', 'NO INVOICE', 'Z THINGS (2 TOTAL)'];
  const retype = (sh, row, day, cells) => { sh.clearCells(row); I.G6.boxRow(sh, row, day, cells); };   // by hand: A–G cleared, another delivery typed (BK stays)
  const tapBar = async () => { await I.L.waitFor(T.t, '!document.querySelector("#sendBtn").disabled && document.querySelector("#sendBtn").dataset.mode === "send"', 8000); await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300); await G.idle(T.t, 60000); };
  // After the retyped row was found by the box's code: what the phone and the sheet show.
  const judge = async (what, id, own, row, other) => {
    await I.save(T); await G.idle(T.t, 60000);                 // (whatever photo save the app thinks is due goes now)
    const s = await I.st(T.t, id), links = I.linksAt(T.sh, row).length, ownRows = T.sh.findRows(x => x[0] === own);
    const bad = [];
    if (T.sh.row(row)[0] !== other) bad.push(`row ${row} no longer holds the hand-typed ${other}`);
    if (links) bad.push(`${links} of ${own}'s photos are linked onto ${other}'s row ${row}`);
    if (!ownRows.length && s.state === 'ok' && s.view === 'sent') bad.push(`the phone shows the box done (✓ row ${s.row}, as "${s.c} / ${s.trk}") but no row holds ${own}`);
    if (bad.length) fail(`${what}: ${bad.join(', ')}`);
  };
  try {
    for (const how of ['send', 'sync']) {
      T = await I.open();
      await G.seed(T.t, [G.readyBox({ id: 'brunobox' + how, row: { customer: 'BRUNO', tracking: '1Z0000000000000B01', weight: '6', shipper: 'UPS', contents: 'B (1 TOTAL)' } })]);
      T.ctl.lose = { append: 1 };
      await tapBar();
      const row = T.sh.findRows(x => x[0] === 'BRUNO')[0];
      if (!row || !T.sh.id(row) || (await I.st(T.t, 'brunobox' + how)).row) throw new Error('setup: the lost send: ' + JSON.stringify([row, await I.st(T.t, 'brunobox' + how)]));
      retype(T.sh, row, T.day, ZOE);
      if (how === 'send') await tapBar(); else await I.sync(T);
      await judge(how === 'send' ? '1) answer lost, row retyped, Send again' : '2) answer lost, row retyped, sheet check', 'brunobox' + how, 'BRUNO', row, 'ZOE HAND');
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
      await T.t.close(); T = null;
    }
    // 3) Send as a new row
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'almabox01', row: { customer: 'ALMA', tracking: 'DELIVERED BY ACME', weight: '4', contents: 'A (1 TOTAL)' } }], { holdPhotos: true });
    await I.hold(T, true);                                     // (its photos have not gone yet)
    T.sh.clearCells(r.almabox01);
    await I.sync(T);
    const g = await I.st(T.t, 'almabox01');
    if (g.state !== 'gone' || !/Send as a new row/.test(await I.cardText(T.t, 'almabox01'))) throw new Error('setup: the emptied row was not shown as gone: ' + JSON.stringify(g));
    I.G6.boxRow(T.sh, r.almabox01, T.day, ['ZED HAND', 'DELIVERED BY ZETA CO', '1', '9', 'DHL', 'NO INVOICE', 'Z THINGS (2 TOTAL)']);
    await I.hold(T, false);
    await I.tap(T, 'almabox01', 'resend', { answer: true });
    await judge('3) row emptied then retyped, Send as a new row', 'almabox01', 'ALMA', r.almabox01, 'ZED HAND');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
