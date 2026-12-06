// TEST GAP (audit of loop 1 batch 1, c6ed022): v11 now gives v10's append answers to every app that sends cv below 40,
// and the round-8 app was changed to send cv 40 (SEND_CV, index.html). No test runs the round-8 app on a path where the
// two answers differ, so an app that still sends cv 39 (SEND_CV = 39) passes the whole suite.
// The real round-8 app on the real Code.gs (v11, box codes on). The operator sends a box whose tracking is a vendor's
// name (the repeat check can't find it again). The send is cut off part-way: A–H reach the sheet, then the box-code write
// fails (an Apps Script / Sheets error), so the phone gets an error. Before the operator taps Send again, the office
// corrects the row's weight by hand. The retry goes out (retry: true).
// Correct (RULES.md: nothing may write a sheet row twice; the batch-1 decision "Cut-off append: v40 gets a pause (gone)
// whenever the pend row does not hold exactly what was written, and never a second row"): the box is in the sheet once
// (the row the office corrected), and the phone never shows it at a row that doesn't hold it. With cv 39 the backend
// treats the round-8 app as an old app and writes the box a second time.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_app_cut_retry';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const boom = () => { throw new Error('Service Spreadsheets failed while accessing document (test).'); };
    let cut = 0;
    T.ctl.hook = (op, body) => {                         // the first append: its 2nd sheet write (the box codes) fails
      if (op !== 'append' || cut++) return;
      T.be.invariant = false;                             // (the cut-off call is answered by an error: not judged)
      let k = 0; const hook = () => { if (++k < 2) { T.be.ss.beforeWrite = hook; return; } boom(); };
      T.be.ss.beforeWrite = hook;
    };
    const r1 = await I.sendBoxes(T, [{ id: 'cutx0001', row: { customer: 'CARL CUT', tracking: 'DELIVERED BY ACME', weight: '4', contents: 'C THING (1 TOTAL)' } }], { holdPhotos: true });
    T.be.ss.beforeWrite = null; T.be.invariant = true; T.ctl.hook = null;
    const rows0 = T.sh.findRows(x => x[0] === 'CARL CUT'), b0 = await I.st(T.t, 'cutx0001');
    if (cut !== 1 || r1.cutx0001 || rows0.length !== 1 || T.sh.id(rows0[0])) throw new Error('setup: the cut-off send: ' + JSON.stringify({ cut, r1, rows0, code: rows0.map(n => T.sh.id(n)), state: b0.state, view: b0.view }));
    T.sh.set(rows0[0], 4, 5);                             // the office corrects the weight of that row by hand
    const m = I.mark(T);
    await T.t.ev(`planSend([S.boxes.get('cutx0001')]).then(() => 1)`);   // the operator taps Send again
    await G.idle(T.t, 60000);
    const sent = I.writes(T, m).filter(b => b.op === 'append');
    if (!sent.length || !sent[0].rows.some(r => r.id === 'cutx0001' && r.retry)) throw new Error('setup: the retry: ' + JSON.stringify(sent).slice(0, 300));
    const rows = T.sh.findRows(x => x[0] === 'CARL CUT'), b = await I.st(T.t, 'cutx0001');
    if (rows.length !== 1) fail(`after the retry CARL CUT is on ${rows.length} rows of the sheet (${rows.join(', ')}); the app sent cv ${sent[0].cv}, its box shows "${b.view}" at row ${b.row || 'none'}`);
    if (b.row && T.sh.row(b.row)[0] !== 'CARL CUT') fail(`the phone shows the box at row ${b.row}, which holds ${T.sh.row(b.row)[0] || 'nothing'}`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
