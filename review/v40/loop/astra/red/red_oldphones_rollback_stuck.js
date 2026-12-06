// RED (oldphones): v11 (box codes) → rolled back to v10 → v11 again, the spec's own "rollback hazard" (SPEC-8 section 5).
// Box A (ALMA) is the log's last row, sent on v11, its photos saved: nothing of it waits. The backend is rolled back to
// the live v10. The office empties A's row (A:G; the hidden code in BK stays). The operator sends box B (BRUNO, a real
// tracking number): v10 writes it into that emptied row, which still carries A's code. In WAIT B's photos stay on the
// phone. The backend is v11 again.
//   Now: B's claim by tracking is answered TAKEN (the row carries a code: A's) and dropped without a word. B's card says
//   CONFIRM ITS ROW, but "This is its row…" lists no row ("No row of that day is without a box code"). A's card — which now
//   shows BRUNO's cells too — has only a grey line and no button, because nothing of A waits. The bar says "1 box needs
//   checking" for ever, and B's photos are never saved: no tap on this phone gets B out of waiting.
// Correct (SPEC-8 5: after a WAIT period a box with a real tracking re-attaches by itself, the others with one tap; the
// old box is paused, never written; P5: photos wait, they are not stranded): with the taps the two cards offer, B ends on
// its own row with its photos saved there, and the sheet still has that one row.
const R = require('./redlib_oldphones.js');
const NAME = 'red_oldphones_rollback_stuck';
const A_ID = 'lastboxa01', B_ID = 'waitboxb02';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const W = R.world({ v: 11 });
  try {
    const P = await R.phone(W, { app: 'v40' });
    await R.seed(P, [R.ready({ id: A_ID, seq: 1, row: { customer: 'ALMA FIRST', tracking: '1Z0000000000000A01', weight: '3', contents: 'A (1 TOTAL)' } })]);
    await R.tapBar(P); await R.idle(P, 40000); await R.sync(P);
    const row = R.rowsOfCustomer(W.sh, 'ALMA FIRST')[0], a0 = await R.box(P, A_ID), codeA = W.sh.id(row);
    if (!row || a0.state !== 'ok' || !a0.linked || !codeA || R.linksAt(W.sh, row).length !== 2) throw new Error('setup: box A on v11: ' + JSON.stringify([row, a0, codeA]));
    W.use(10);                                                // the rollback: every request now goes to the live v10
    await P.t.ev('waitPing(true), 1'); await R.sync(P);
    if (await P.t.ev('idMode()')) throw new Error('setup: not in WAIT on v10');
    W.sh.clearCells(row);                                     // the office empties A's row (its code stays in BK)
    await R.seed(P, [R.ready({ id: B_ID, seq: 2, row: { customer: 'BRUNO NEXT', tracking: '1Z0000000000000B02', weight: '4', contents: 'B (1 TOTAL)' } })]);
    await R.tapBar(P); await R.idle(P, 40000);
    if (W.sh.row(row)[0] !== 'BRUNO NEXT' || W.sh.id(row) !== codeA) throw new Error('setup: v10 did not write B into the emptied row: ' + JSON.stringify([W.sh.row(row), W.sh.id(row)]));
    W.use(11);                                               // v11 again
    await P.t.ev('waitPing(true), 1'); await R.L.waitFor(P.t, 'idMode()', 10000); await P.t.page.waitForTimeout(400); await R.idle(P, 40000); await R.sync(P); await R.sync(P);
    // The operator does what the cards offer: B's "This is its row…" (its own row only); A's "Not this box" if it has one.
    let offered = [];
    const tryAttach = async () => {
      if ((await R.box(P, B_ID)).state === 'ok' || !(await R.hasAct(P, B_ID, 'attach'))) return;
      await R.tapCard(P, B_ID, 'attach'); await R.L.waitFor(P.t, '!S.attach || !S.attach.loading', 20000); await R.idle(P, 40000);   // the day's rows, read fresh
      offered = await P.t.ev(`[...document.querySelectorAll('[data-id="${B_ID}"] [data-act="attach-row"]')].map(x => +x.dataset.row)`);
      if (offered.includes(row)) { await R.tapCard(P, B_ID, 'attach-row', { row }); await R.idle(P, 40000); await R.sync(P); }
      else if (await R.hasAct(P, B_ID, 'attach-close')) await R.tapCard(P, B_ID, 'attach-close');
    };
    await tryAttach();
    const letGo = (await R.box(P, B_ID)).state !== 'ok' && await R.hasAct(P, A_ID, 'notthis');
    if (letGo) { await R.tapCard(P, A_ID, 'notthis'); await R.idle(P, 40000); await R.sync(P); await tryAttach(); }
    await R.idle(P, 40000); await R.sync(P);
    // B's own photos (their Drive ids) must be linked on its row — whatever happens to the links box A left there.
    const b = await R.box(P, B_ID), rows = R.filled(W.sh), onRow = R.linksAt(W.sh, row);
    const bIds = JSON.parse(await P.t.ev(`JSON.stringify((b => b.photos.map(id => (S.photos.get(id) || {}).driveId || (b.driveIds || {})[id] || ''))(S.boxes.get('${B_ID}')))`));
    const bOn = bIds.filter(id => id && onRow.includes(id)).length;
    if (b.state !== 'ok' || !b.linked || bOn !== 2)
      fail(`box B (BRUNO) is "${b.state}", photos saved: ${b.linked}, row ${row} got ${bOn} of its 2 photos; "This is its row…" offered rows [${offered}]; box A's card (it holds row ${row}'s code) ${letGo ? 'offered' : 'offers no'} "Not this box"; the bar says "${(await R.barText(P)).split(' | ')[0]}"`);
    if (rows.length !== 1 || W.sh.row(row)[0] !== 'BRUNO NEXT') fail('the sheet: ' + JSON.stringify(rows.map(r => W.sh.row(r).slice(0, 2))));
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await W.close(); }
  R.report(NAME, ok, why);
})();
