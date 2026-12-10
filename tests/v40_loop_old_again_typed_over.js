// LOOP 1 BATCH 2 (again_no_gate, its backend half: old apps have no gate of their own). App v39 (no cv) and the round-7
// test build (c75b5d6, cv 39) on backend v11 with box codes. A vendor-name box is sent; the row is written (with its
// code) but the answer is lost. Before the phone gets through again, the office empties that row (A:G; the hidden code
// stays) and types another delivery of the same vendor into it. The operator taps Send again.
// Before: v11 answered "again" with that row (its code is on it, whatever the row holds now), the old app took the row
// as the box's, and its photo save (by row number, tracking "DELIVERED BY ACME" as expected) linked the box's photos
// into the other delivery's row. The box's own delivery was in no row.
// Live v10 wrote such a box again as a new row (its lost-answer memory no longer matched the row).
// Correct (owner decision for old apps on v11: a box whose cache entry no longer matches is written again as a new row,
// as v10 does; RULES.md: nothing may misfile a box; rubric: no write to a row that is not the box's own, v39 phones not
// broken by v11): the other delivery's row gets nothing, and the box is in one row of its own (or the phone says in red
// that it was not sent).
const R = require('./lib_loop_oldphones.js');
const NAME = 'v40_loop_old_again_typed_over';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    for (const app of ['v39', 'r7']) {
      W = R.world({ v: 11 });
      const P = await R.phone(W, { app }), id = app === 'v39' ? 'oldagainv39' : 'oldagainr71';
      await R.seed(P, [R.ready({ id, seq: 1, row: { customer: 'OLA OWN', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'A (1 TOTAL)' } })]);
      P.lose.append = 1; await R.tapCard(P, id, 'send1'); await R.idle(P);   // written, the answer lost
      const n = R.rowsOfCustomer(W.sh, 'OLA OWN')[0];
      if (!n || !String(W.sh.id(n)).startsWith(id + '.') || (await R.box(P, id)).row) throw new Error(`setup ${app}: the lost send: ` + n);
      W.sh.clearCells(n); R.G6.boxRow(W.sh, n, W.day, ['OTTO OTHER', 'DELIVERED BY ACME', '1', '9', 'UPS', 'NO INVOICE', 'Z THINGS (2 TOTAL)']);   // the office reuses the row
      const other7 = JSON.stringify(W.sh.row(n).slice(0, 7));
      await R.tapCard(P, id, (await R.hasAct(P, id, 'send1')) ? 'send1' : 'resend');   // Send again
      await P.t.page.waitForTimeout(300); await R.idle(P, 60000);
      await R.sync(P); await R.idle(P, 60000);
      const note = (await R.noticeText(P)).replace(/Dismiss$/, ''), bad = await P.t.ev('!document.querySelector("#notice").hidden && document.querySelector("#notice").classList.contains("bad")');
      const b = await R.box(P, id), own = R.rowsOfCustomer(W.sh, 'OLA OWN');
      if (R.linksAt(W.sh, n).length) fail(`${app}: ${R.linksAt(W.sh, n).length} of the box's photos were linked into the other delivery's row ${n} (${W.sh.row(n)[0]})`);
      if (JSON.stringify(W.sh.row(n).slice(0, 7)) !== other7) fail(`${app}: the other delivery's cells changed: ${JSON.stringify(W.sh.row(n).slice(0, 7))}`);
      const sent = own.length === 1 && b.row === own[0], told = !own.length && bad && !/^✓/.test(note);
      if (!sent && !told) fail(`${app}: the sheet has ${own.length} row(s) of the box; the phone shows it "${b.view}"${b.row ? ' at row ' + b.row : ''} and said "${note}"`);
      if (sent && W.sh.id(n)) fail(`${app}: the other delivery's row still carries a box code (${W.sh.id(n)})`);
      if (W.violations().length) fail(`harness invariant (${app}): ` + W.violations().join(' | '));
      await W.close(); W = null;
    }
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
