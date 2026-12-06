// RED (send): a box's send reaches the sheet but its answer is lost (weak signal, the app closed mid-send). Before the
// phone gets through again, the office empties that row's cells (select A:G, Delete — the hidden box-code cell stays) and
// types ANOTHER delivery into the empty row. Then the phone finds "its" row again: box A by a tap on Send (the backend's
// "again"), box B by the 30-second sheet check (by its code).
// Expected (SPEC-8 P3a and "GATE": cells pause a write when the row no longer holds the box — "a hand-emptied row
// retyped with another delivery"; section 5: "the gate pauses the old box (CHECK); it is never written silently"; the
// rubric: no write to a row that is not the box's own, no box left unsent without the operator being told): the box
// waits for the operator (CHECK: [Still this box] / [Not this box]) and nothing is written to that row — exactly what
// already happens to a box whose answer DID arrive when its row is typed over.
// Today: a box found again after a lost answer has no gate at all. Whatever the row holds now is taken as "what this box
// was accepted with": the card silently turns into the other delivery (customer, tracking, weight, contents), shows
// "✓ Row N", and the box's photos are saved onto the other delivery's row. The operator's box is not in the sheet any
// more, no card says so, and its photos sit on a stranger's row.
const R = require('./lib_loop_send.js'), { I, G } = R;
const NAME = 'v40_loop_lost_answer_typed_over';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t;
    await G.seed(t, [
      G.readyBox({ id: 'lostweak1', seq: 1, row: { customer: 'ANNA BELL', tracking: 'DELIVERED BY ACME', weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } }),
      G.readyBox({ id: 'loststrong', seq: 2, row: { customer: 'BEN COLE', tracking: '1Z0000000000000B22', weight: '6', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
    // both rows go into the sheet; both answers are lost on the way back
    await R.sendLost(T, 'lostweak1'); await R.sendLost(T, 'loststrong');
    const ra = T.sh.findRows(x => x[0] === 'ANNA BELL')[0], rb = T.sh.findRows(x => x[0] === 'BEN COLE')[0];
    const a0 = await I.st(t, 'lostweak1'), b0 = await I.st(t, 'loststrong');
    if (!ra || !rb || a0.row || b0.row || !T.sh.id(ra).startsWith('lostweak1.') || !T.sh.id(rb).startsWith('loststrong.')) throw new Error('setup: ' + JSON.stringify({ ra, rb, a: a0.row, b: b0.row }));
    // the office: both rows emptied (A:G) and other deliveries typed into them — the hidden code cells are not touched
    const ZA = ['ZED ONE', 'DELIVERED BY ZEBRA', '1', '50', 'ZEBRA', 'NO INVOICE', 'ZEBRA THING (1 TOTAL)'], ZB = ['ZED TWO', '1Z0000000000000Z99', '1', '70', 'UPS', 'NO INVOICE', 'ZEBRA BITS (1 TOTAL)'];
    T.sh.clearCells(ra); I.G6.boxRow(T.sh, ra, T.day, ZA);
    T.sh.clearCells(rb); I.G6.boxRow(T.sh, rb, T.day, ZB);
    const snapA = I.snap(T.sh, ra), snapB = I.snap(T.sh, rb), m = I.mark(T);
    // A: the operator taps Send again; B: the sheet check finds it. Then everything that wants to save, saves.
    await R.send1(T, 'lostweak1');
    await I.settle(T); await I.settle(T);
    const a = await I.st(t, 'lostweak1'), b = await I.st(t, 'loststrong');
    const saves = I.writes(T, m).filter(w => w.op === 'photosId').map(w => w.stamp);
    for (const [k, box, row, snap, z] of [['A (Send again)', a, ra, snapA, ZA], ['B (sheet check)', b, rb, snapB, ZB]]) {
      const links = I.linksAt(T.sh, row).length;
      if (links || I.snap(T.sh, row) !== snap) fail(`${k}: ${links} of the box's photos were saved onto row ${row}, which now holds ${z[0]} / ${z[1]}`);
      if (!['check', 'gone'].includes(box.state)) fail(`${k}: the card is ${JSON.stringify({ state: box.state, view: box.view, customer: box.c, tracking: box.trk, weight: box.w, photosSaved: box.linked })} — no check asked, though its row was typed over`);
    }
    if (saves.length) fail('photo saves sent for ' + saves.join(', '));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
