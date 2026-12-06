// RED (bind, P4): the 30-second sheet check writes for a box whose card says "Nothing is written for this box".
// The operator sends a box (a real tracking number); the answer is lost on the way back — the row was written, with the
// box's code. The office empties that row by hand. The phone sends again; backend v11 answers that the row is gone, and
// the card says: "Its row went into the sheet but was removed before this phone got the answer. Nothing is written for
// this box. 2 photos kept on this phone." [Send as a new row] [Attach to a row…] [Delete card]. Then the office types
// ANOTHER delivery into the emptied row (the old code is still on it), and the sheet check runs. Nobody taps anything.
// Expected (P4: the sheet check only updates what the screen shows, no write is sent because of it; spec 3.3: a 'gone'
// box is never sent again automatically; spec "GATE": a hand-emptied row retyped with another delivery is never written
// silently): nothing is written, and the box can still get a row of its own with what its card offers.
// Today: the check finds the box's code (by its id) on the retyped row, binds the box to it with that delivery's cells
// as its accepted cells (it has none of its own yet, so there is no gate), says "✓ Row 100" and links the box's photos
// into the other delivery's row.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_bind_check_binds_gone';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    await G.seed(T.t, [G.readyBox({ id: 'lostbox1', row: { customer: 'MINE', tracking: 'TBA757575757575', weight: '30', shipper: 'UPS', contents: 'DESK (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };                                            // the row is written, the answer is lost
    await T.t.ev('planSend([S.boxes.get("lostbox1")]).then(() => 1)'); await G.idle(T.t, 60000);
    const row = T.sh.findRows(x => x[0] === 'MINE')[0], stamp = row ? T.sh.id(row) : '';
    if (!row || !stamp || (await I.st(T.t, 'lostbox1')).row) throw new Error('setup: the row went in, the phone got no answer');
    T.sh.clearCells(row);                                                  // the office empties the row
    await T.t.ev('planSend([S.boxes.get("lostbox1")]).then(() => 1)'); await G.idle(T.t, 60000);   // Send again
    const g = await I.st(T.t, 'lostbox1'), text = await I.cardText(T.t, 'lostbox1');
    if (g.state !== 'gone' || g.why !== 'removed-before-answer' || !/Nothing is written for this box/.test(text)) throw new Error('setup: gone, removed before the answer: ' + JSON.stringify({ state: g.state, why: g.why }));
    I.G6.boxRow(T.sh, row, T.day, ['OTHER CUSTOMER', 'TBA767676767676', '1', '9', 'UPS', 'NO INVOICE', 'ZED STUFF (1 TOTAL)']);   // typed into the emptied row
    if (T.sh.id(row) !== stamp) throw new Error('setup: the old code is still on the row');
    const m0 = I.mark(T);
    await I.sync(T);                                                       // the 30-second sheet check; no tap
    let b = await I.st(T.t, 'lostbox1');
    const first = { state: b.state, row: b.row, acc: (b.acc || [])[0] }, sent = I.writes(T, m0).map(x => x.op);
    if (sent.length) fail(`the sheet check sent ${sent.join(', ')} by itself for a box whose card said "Nothing is written for this box"`);
    if (I.linksAt(T.sh, row).length) fail(`${I.linksAt(T.sh, row).length} of the box's photos were linked into the other delivery's row ${row} (${T.sh.row(row)[0]})`);
    if (b.state === 'ok' && (b.acc || [])[0] === 'OTHER CUSTOMER') fail(`the check bound the box to row ${b.row} with the other delivery's cells as its own`);
    // whatever the card offers, until the box has a row: [Not this box] / [Send as a new row] / Send
    for (let i = 0; i < 5 && !(b.state === 'ok' && b.row); i++) {
      if (b.state === 'check') await I.tap(T, 'lostbox1', 'notthis');
      else if (b.state === 'gone') await I.tap(T, 'lostbox1', 'resend');
      else if (!b.row && b.view === 'ready') await I.tap(T, 'lostbox1', 'send1');
      else break;
      await I.settle(T); b = await I.st(T.t, 'lostbox1');
    }
    const own = T.sh.findRows(x => x[0] === 'MINE' && x[1] === 'TBA757575757575');
    if (own.length !== 1 || I.linksAt(T.sh, own[0]).length !== 2 || b.row !== own[0] || b.state !== 'ok') fail('in the end no row of its own holds the box and its photos: ' + JSON.stringify({ rowsWithIt: own, links: own.map(n => I.linksAt(T.sh, n).length), box: { state: b.state, row: b.row }, first }));
    if (T.sh.row(row)[0] !== 'OTHER CUSTOMER' || T.sh.row(row)[1] !== 'TBA767676767676') fail('the other delivery\'s cells changed: ' + JSON.stringify(T.sh.row(row)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
