// RED (send, low): a box with a real UPS number is sent, its answer is lost, and the office deletes its row before the
// phone gets through again. Send again: the backend says the row was removed (gone) and writes nothing — right; the card
// says "Its row went into the sheet but was removed before this phone got the answer" with [Send as a new row].
// Expected (the app's own rule at that button: only "a tracking with no real number: the repeat check can't stop a second
// row … the operator checks first"; SPEC-8 3.3: "the existing confirm text stays" — for those boxes): a numbered box is
// sent as a new row at the tap, with no question; if anything is asked, it must not say its tracking has no number.
// Today: the question is asked for EVERY box that never got an answer (it has no sent cells yet, and the check reads the
// missing sent tracking as "no number"): 'Box #1: its tracking (1Z0000000000000A11) has no number, so the sheet can't
// check for a repeat. Look at its day in the sheet first: if it is this box (its date changed), don't send it again.'
// — a false statement that sends the operator to search the sheet for a box the backend just said is not there.
const R = require('./lib_loop_send.js'), { I, G } = R;
const NAME = 'v40_loop_resend_no_number';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, TRK = '1Z0000000000000A11';
    await G.seed(t, [G.readyBox({ id: 'gonebox01', seq: 1, row: { customer: 'ANNA BELL', tracking: TRK, weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
    await R.sendLost(T, 'gonebox01');
    const row = T.sh.findRows(x => x[1] === TRK)[0];
    if (!row) throw new Error('setup: the lost send wrote no row');
    T.sh.deleteRows(row, 1);                                   // the office deletes the row
    await R.send1(T, 'gonebox01');
    const g = await I.st(t, 'gonebox01');
    if (g.state !== 'gone' || g.why !== 'removed-before-answer' || T.sh.findRows(x => x[1] === TRK).length) throw new Error('setup: not gone after Send again: ' + JSON.stringify({ state: g.state, why: g.why }));
    // [Send as a new row]: whatever is asked is answered OK, and noted
    let asked = '';
    const onDialog = d => { asked = d.message(); d.accept().catch(() => {}); };
    t.page.on('dialog', onDialog);
    await I.tap(T, 'gonebox01', 'resend', { answer: null });
    t.page.off('dialog', onDialog);
    await I.settle(T);
    const b = await I.st(t, 'gonebox01'), rows = T.sh.findRows(x => x[1] === TRK);
    if (rows.length !== 1 || b.row !== rows[0] || b.state !== 'ok') fail('Send as a new row: ' + JSON.stringify({ rows, row: b.row, state: b.state }));
    if (/has no number/.test(asked)) fail(`the tap asked: "${asked.split('\n')[0]}" — the tracking is a real UPS number`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
