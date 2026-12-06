// RED (oldphones): a box sent while the backend was below box codes (WAIT) loses its row to another phone's card.
// Two phones on app v40, the backend still the live v10. Phone A sends two boxes (one with a real tracking number); in
// WAIT their photos stay on phone A. Phone B's sheet check shows both rows as cards (rows with no code: "typed in sheet").
// The backend is updated to v11 and setup() turns box codes on while phone A is not in use. On phone B the operator adds
// one photo to the numbered box's card (+ Camera): B's card is attached to that row (owner question 3), so the row now
// carries the code of B's card. Phone A is opened again.
//   Now: A's claim by tracking is answered TAKEN and dropped without a word. A's box stays "CONFIRM ITS ROW" for ever:
//   "This is its row…" lists only rows without a code, so its own row is never offered (the only row offered is the
//   OTHER box's), a second card of the same row appears on phone A, and the box's own photos are never saved.
// Correct (SPEC-8 3.8 / owner question 7: a box this phone sent in WAIT with a real tracking re-attaches by itself, the
// others with one tap; P5: photos WAIT, they are not stranded; 3.7: a row that carries another phone's code is bound by
// that code, photos added beside that phone's): phone A's box ends on its own row with its photos saved there — by itself
// or by the taps its card offers — and nothing is written to any other row.
const R = require('./redlib_oldphones.js');
const NAME = 'red_oldphones_wait_taken';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const W = R.world({ v: 10 });
  try {
    const dA = W.device('', 'Phone A'), dB = W.device('', 'Phone B');
    const A = await R.phone(W, { app: 'v40', device: dA });
    await R.seed(A, [R.ready({ id: 'waitbox001', seq: 1, row: { customer: 'WANDA WAIT', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'W (1 TOTAL)' } }),
      R.ready({ id: 'waitbox002', seq: 2, row: { customer: 'STAN STRONG', tracking: '1Z0000000000000W02', weight: '5', contents: 'S (1 TOTAL)' } })]);
    await R.tapBar(A); await R.idle(A);                       // Send 2 to sheet (v10: rows, no codes; photos wait)
    const rW = R.rowsOfCustomer(W.sh, 'WANDA WAIT')[0], rS = R.rowsOfCustomer(W.sh, 'STAN STRONG')[0], a0 = await R.box(A, 'waitbox002');
    if (!rW || !rS || a0.state !== 'legacy' || a0.linked || R.linksAt(W.sh, rS).length) throw new Error('setup: the WAIT send: ' + JSON.stringify([rW, rS, a0]));
    const B = await R.phone(W, { app: 'v40', device: dB });
    await R.sync(B);
    const cardB = (await R.boxes(B)).find(x => x.c === 'STAN STRONG');
    if (!cardB || cardB.state !== 'typed') throw new Error('setup: phone B\'s card of the row: ' + JSON.stringify(cardB));
    A.offline = true;                                         // phone A is put away
    W.use(11); W.setup();                                     // the backend update: v11, setup() (box codes on)
    await B.t.ev('waitPing(true), 1'); await R.L.waitFor(B.t, 'idMode()', 10000); await R.sync(B);
    await R.G.G2.camOnCard(B.t, cardB.id, 1);                 // phone B: + Camera on that card, one photo, DONE
    await B.t.page.click('#camDone'); await B.t.page.waitForTimeout(400); await R.idle(B, 40000);
    const bidB = W.sh.id(rS);
    if (!bidB || bidB.split('.')[0] !== cardB.id || R.linksAt(W.sh, rS).length !== 1) throw new Error('setup: phone B\'s photo on the row: ' + JSON.stringify([bidB, R.linksAt(W.sh, rS)]));
    const before = R.snap(W.sh, rW);
    A.offline = false; await A.reload();                      // phone A is opened again
    await R.L.waitFor(A.t, 'idMode()', 10000); await A.t.page.waitForTimeout(400); await R.idle(A, 40000); await R.sync(A); await R.sync(A);
    // the operator on phone A does what the box's card offers for ITS row (never another box's row)
    if ((await R.box(A, 'waitbox002')).state !== 'ok' && await R.hasAct(A, 'waitbox002', 'attach')) {
      await R.tapCard(A, 'waitbox002', 'attach'); await A.t.page.waitForTimeout(600); await R.idle(A, 40000);
      const offered = await A.t.ev(`[...document.querySelectorAll('[data-id="waitbox002"] [data-act="attach-row"]')].map(x => +x.dataset.row)`);
      if (offered.includes(rS)) { await R.tapCard(A, 'waitbox002', 'attach-row', { row: rS }); await R.idle(A, 40000); }
      else fail(`"This is its row…" on phone A offers rows [${offered}], not its own row ${rS}`);
    }
    await R.sync(A); await R.idle(A, 40000); await R.sync(A);
    const a = await R.box(A, 'waitbox002'), links = R.linksAt(W.sh, rS), same = (await R.boxes(A)).filter(x => x.c === 'STAN STRONG');
    if (a.state !== 'ok' || !a.linked || links.length !== 3) fail(`phone A's box: ${a.state || 'no state'}, photos saved: ${a.linked}; its row ${rS} holds ${links.length} photo link(s) (phone B's 1 + its own 2 expected)`);
    if (same.length !== 1) fail(`phone A shows ${same.length} cards of row ${rS}`);
    if (R.snap(W.sh, rW) !== before) fail(`row ${rW} (another box's) was written`);
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(A).length || R.pageErrors(B).length) fail('page errors ' + JSON.stringify([R.pageErrors(A), R.pageErrors(B)]));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await W.close(); }
  R.report(NAME, ok, why);
})();
