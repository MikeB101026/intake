// Old apps on backend v11 with box codes, a box whose row is gone or copied (loop 1 batch 1, extra gap: no test ran the
// round-7 build on v11 with a row that is gone, nor v39 with two rows carrying its code).
//  r7) The round-7 test build (c75b5d6, the owner's test phone; it sends cv 39). Two sends whose answers are lost on the
//      way back; then the office deletes box A's row and empties box B's (A:G cleared, the hidden code stays). The
//      operator taps Send to sheet on each again.
//  v39) App v39 (no cv). A send whose answer is lost; then the office copies its row, so two rows carry its code. The
//      operator taps Send to sheet again.
// Before: v11 answered both apps with round 8's shapes (gone, twoRows, with placed: []) that they don't know: "✓ Box  is in
// the sheet (rows Infinity–-Infinity)", nothing written, and with auto-send on the same append again and again.
// Correct (RULES.md: backend changes keep working with v39 phones, old request shapes keep their old answers; owner
// decision: an old app's box whose own code is on an emptied row, or whose cache entry no longer matches, is written
// again as a new row, as v10 does; two rows become an error text the old app shows in red): A and B end in the sheet once
// with the phone showing each at its row; C is not written a third time and the phone says in red that it was not sent;
// never a ✓ with no row; reopened with auto-send on, no send repeated over and over.
const R = require('./lib_loop_oldphones.js');
const NAME = 'v40_loop_old_apps_rows';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  const said = async P => ({ note: (await R.noticeText(P)).replace(/Dismiss$/, ''), bad: await P.t.ev('!document.querySelector("#notice").hidden && document.querySelector("#notice").classList.contains("bad")') });
  const tapSend = async (P, id) => { await R.tapCard(P, id, (await R.hasAct(P, id, 'send1')) ? 'send1' : 'resend'); await P.t.page.waitForTimeout(300); await R.idle(P); return said(P); };
  const reopened = async (P, what) => {                    // auto-send on (both apps' default), the app opened again
    await P.t.page.evaluate(() => localStorage.setItem('autoSend', '1'));
    const m = P.bodies.length;
    await P.t.page.reload({ waitUntil: 'load' });
    await P.t.page.waitForTimeout(4000);
    const n = P.bodies.slice(m).filter(b => b.op === 'append').length;
    P.offline = true;
    if (n > 3) fail(`${what}: opened again with auto-send on, it sent ${n} appends in 4 s`);
  };
  try {
    // r7: a row deleted, a row emptied
    W = R.world({ v: 11 });
    let P = await R.phone(W, { app: 'r7' });
    await R.seed(P, [R.ready({ id: 'r7boxaaaa1', seq: 1, row: { customer: 'ADA ALPHA', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'A (1 TOTAL)' } }),
      R.ready({ id: 'r7boxbbbb1', seq: 2, row: { customer: 'BEA BRAVO', tracking: 'DELIVERED BY BETA', weight: '5', contents: 'B (1 TOTAL)' } })]);
    for (const id of ['r7boxaaaa1', 'r7boxbbbb1']) { P.lose.append = 1; await R.tapCard(P, id, 'send1'); await R.idle(P); }
    const ra = R.rowsOfCustomer(W.sh, 'ADA ALPHA')[0], rb = R.rowsOfCustomer(W.sh, 'BEA BRAVO')[0];
    if (!ra || !rb || !W.sh.id(ra) || !W.sh.id(rb) || (await R.box(P, 'r7boxaaaa1')).row || (await R.box(P, 'r7boxbbbb1')).row) throw new Error('setup: the lost sends: ' + JSON.stringify([ra, rb]));
    W.sh.deleteRows(ra, 1);                                 // the office deletes A's row…
    W.sh.clearCells(R.rowsOfCustomer(W.sh, 'BEA BRAVO')[0]); // …and empties B's
    await R.sync(P); await R.sync(P);
    for (const [id, name] of [['r7boxaaaa1', 'ADA ALPHA'], ['r7boxbbbb1', 'BEA BRAVO']]) {
      const s = await tapSend(P, id), b = await R.box(P, id), rows = R.rowsOfCustomer(W.sh, name);
      const sent = rows.length === 1 && b.row === rows[0] && b.view === 'sent' && !/Infinity/.test(s.note);
      const told = !rows.length && s.bad && !/^✓/.test(s.note);
      if (!sent && !told) fail(`r7 ${name}: the sheet has ${rows.length} row(s) of it, the phone shows it "${b.view}"${b.row ? ' at row ' + b.row : ''} and said "${s.note}"`);
    }
    await reopened(P, 'r7');
    if (W.violations().length) fail('harness invariant (r7): ' + W.violations().join(' | '));
    await W.close(); W = null;

    // v39: its row copied by hand
    W = R.world({ v: 11 });
    P = await R.phone(W, { app: 'v39' });
    await R.seed(P, [R.ready({ id: 'oldboxcccc', seq: 1, row: { customer: 'CY COPY', tracking: 'DELIVERED BY COPYCO', weight: '4', contents: 'C (1 TOTAL)' } })]);
    P.lose.append = 1; await R.tapCard(P, 'oldboxcccc', 'send1'); await R.idle(P);
    const rc = R.rowsOfCustomer(W.sh, 'CY COPY')[0];
    if (!rc || !W.sh.id(rc) || (await R.box(P, 'oldboxcccc')).row) throw new Error('setup: the lost send: ' + rc);
    W.sh.copyRow(rc, rc + 1);                               // the office copies the row (its hidden code too)
    await R.sync(P);
    const s = await tapSend(P, 'oldboxcccc'), b = await R.box(P, 'oldboxcccc'), rows = R.rowsOfCustomer(W.sh, 'CY COPY');
    const sent = rows.length === 2 && rows.includes(b.row) && b.view === 'sent' && !/Infinity/.test(s.note);
    const told = rows.length === 2 && s.bad && !/^✓/.test(s.note);
    if (!sent && !told) fail(`v39 CY COPY (its row copied): the sheet has ${rows.length} row(s) of it, the phone shows it "${b.view}"${b.row ? ' at row ' + b.row : ''} and said "${s.note}"`);
    await reopened(P, 'v39');
    if (W.violations().length) fail('harness invariant (v39): ' + W.violations().join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
