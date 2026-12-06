// RED (bind, P4): the 30-second sheet check itself sends a write — into another delivery's row.
// A box with a real tracking number is sent (its photos still wait). The office empties its row by hand (typed into the
// wrong row); the card says GONE and offers [Send as a new row]. The operator taps it in a spot with no signal: "No
// connection to the backend" — the box waits, unsent, to go as a new row. Meanwhile the office types ANOTHER delivery
// into the emptied row (the box's hidden code is still on it). The signal comes back and the sheet check runs. Nobody
// taps anything.
// Expected (P4: the sheet check only updates what the screen shows — no write is sent because of it; spec "GATE": a
// hand-emptied row retyped with another delivery pauses the box, "it is never written silently"): no photo of the box
// goes into the other delivery's row, the box is not shown as sent there, and it can still get a row of its own with
// what its card offers.
// Today: the check finds the box's code (by its id) on the retyped row, takes that for "its send's answer got lost: in
// the sheet now", marks the box sent at that row with the other delivery's cells as its accepted cells (no gate: the
// resend had cleared them), shows the other delivery on the card and queues the photos: they are linked into the other
// delivery's row. The box itself is in no row and the operator is told nothing.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_bind_check_binds_resend';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'againbx3', row: { customer: 'MINE', tracking: 'TBA737373737373', weight: '30', contents: 'DESK (1 TOTAL)' } }], { holdPhotos: true });
    const row = r.againbx3, stamp = T.sh.id(row);
    T.sh.clearCells(row);                                                  // the office empties the row
    await I.hold(T, true); await I.sync(T); await I.sync(T); await I.hold(T, false);
    if ((await I.st(T.t, 'againbx3')).state !== 'gone') throw new Error('setup: gone');
    T.ctl.hook = op => (op === 'append' ? 'ABORT' : undefined);            // no signal: the request never arrives
    await I.tap(T, 'againbx3', 'resend');
    await T.t.page.waitForTimeout(500); await G.idle(T.t, 60000);
    T.ctl.hook = null;                                                     // the signal is back
    const u = await I.st(T.t, 'againbx3');
    if (u.row || u.view !== 'ready' || !/No connection/.test(await G.noticeText(T.t)) || T.sh.id(row) !== stamp) throw new Error('setup: the resend did not go: ' + JSON.stringify({ row: u.row, view: u.view }));
    I.G6.boxRow(T.sh, row, T.day, ['OTHER CUSTOMER', 'TBA747474747474', '1', '9', 'UPS', 'NO INVOICE', 'ZED STUFF (1 TOTAL)']);   // typed into the emptied row
    const m0 = I.mark(T);
    await I.sync(T);                                                       // the 30-second sheet check; no tap
    let b = await I.st(T.t, 'againbx3');
    const first = { state: b.state, row: b.row, view: b.view, card: b.c, acc: (b.acc || [])[0] }, sent = I.writes(T, m0).map(x => x.op);
    if (sent.length) fail(`the sheet check sent ${sent.join(', ')} by itself`);
    if (I.linksAt(T.sh, row).length) fail(`${I.linksAt(T.sh, row).length} of the box's photos were linked into the other delivery's row ${row} (${T.sh.row(row)[0]})`);
    if (b.state === 'ok' && (b.acc || [])[0] === 'OTHER CUSTOMER') fail(`the check marked the box as sent at row ${b.row} with the other delivery's cells as its own (card now shows "${b.c}")`);
    // whatever the card offers, until the box has a row: Send / [Not this box] / [Send as a new row]
    for (let i = 0; i < 5 && !(b.state === 'ok' && b.row); i++) {
      if (b.state === 'check') await I.tap(T, 'againbx3', 'notthis');
      else if (b.state === 'gone') await I.tap(T, 'againbx3', 'resend');
      else if (!b.row && b.view === 'ready') await I.tap(T, 'againbx3', 'send1');
      else break;
      await I.settle(T); b = await I.st(T.t, 'againbx3');
    }
    const own = T.sh.findRows(x => x[0] === 'MINE' && x[1] === 'TBA737373737373');
    if (own.length !== 1 || I.linksAt(T.sh, own[0]).length !== 2 || b.row !== own[0] || b.state !== 'ok') fail('in the end no row of its own holds the box and its photos: ' + JSON.stringify({ rowsWithIt: own, links: own.map(n => I.linksAt(T.sh, n).length), box: { state: b.state, row: b.row }, first }));
    if (T.sh.row(row)[0] !== 'OTHER CUSTOMER' || T.sh.row(row)[1] !== 'TBA747474747474') fail('the other delivery\'s cells changed: ' + JSON.stringify(T.sh.row(row)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
