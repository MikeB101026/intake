// TEST GAP (lens: tests; gapOnly — passes on the lab, fails on a planted copy). The backend's append answers `gone` for a
// box whose row went into the sheet and was removed before the phone got the answer (spec 3.3: "gone[id] gives 'gone'
// with why 'removed-before-answer' and no sheetRow … never sent again automatically"). Backend tests check the backend's
// half; NO app test ever receives that answer (no test names 'removed-before-answer' or its card text), so a planted
// app that leaves such a box "Ready" and writes it again at the next Send passes the whole suite.
// The real app on the real Code.gs (v11, box codes): the operator sends a vendor delivery, the answer is lost (no
// signal), and the office deletes that row (it was a mistake). The operator taps Send again:
//  - nothing is written; the card says its row was removed before the answer and that its photos are kept;
//  - it is not "Ready": the bar's Send and auto-send (the next start, auto-send on) never write it again by themselves;
//  - "Send as a new row" (a tap and a confirm) writes it once.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_tests_append_gone';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const rowsOfKay = () => T.sh.findRows(x => x[0] === 'KAY MOSS');
    const appends = () => T.ctl.bodies.filter(b => b.op === 'append').length;
    await G.seed(T.t, [G.readyBox({ id: 'gonebox1', seq: 1, row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', shipper: 'UPS', contents: 'LINENS (2 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };                           // the row is written, the answer never arrives
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);
    const n = rowsOfKay()[0];
    if (!n || !T.sh.id(n) || (await I.st(T.t, 'gonebox1')).row) throw new Error('setup: the lost send: row ' + n + ', box ' + JSON.stringify(await I.st(T.t, 'gonebox1')));
    T.sh.deleteRows(n, 1);                                // the office deletes the row by hand
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);   // the operator taps Send again
    let b = await I.st(T.t, 'gonebox1');
    if (rowsOfKay().length) fail('Send again wrote the deleted row anew at ' + JSON.stringify(rowsOfKay()));
    if (b.state !== 'gone' || b.why !== 'removed-before-answer' || b.row) fail('the box after the answer "gone": ' + JSON.stringify({ state: b.state, why: b.why, row: b.row, view: b.view }));
    const text = await I.cardText(T.t, 'gonebox1');
    if (!/Its row went into the sheet but was removed before this phone got the answer\. Nothing is written for this box\. 2 photos kept on this phone\./.test(text)) fail('the card does not say so: ' + text.slice(0, 260));
    if (!(await T.t.ev(`!!document.querySelector('[data-id="gonebox1"] [data-act="resend"]')`))) fail('the card offers no "Send as a new row"');
    // the bar's Send, and auto-send at the next start: never again by themselves
    const a0 = appends();
    await T.t.page.click('#sendBtn').catch(() => {}); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);
    await G.setLs(T.t, { autoSend: '1' });
    await G.reload(T.t); await T.t.page.waitForTimeout(2500); await G.idle(T.t, 60000);
    await I.sync(T);
    if (rowsOfKay().length || appends() !== a0) fail(`it was sent again by itself: ${appends() - a0} more append(s), rows ${JSON.stringify(rowsOfKay())}`);
    b = await I.st(T.t, 'gonebox1');
    if (b.state !== 'gone' || b.photos !== 2) fail('after the restart: ' + JSON.stringify({ state: b.state, photos: b.photos }));
    // the operator decides: Send as a new row (asked first), written once
    await G.setLs(T.t, { autoSend: '0' });
    await I.tap(T, 'gonebox1', 'resend');
    await I.settle(T);
    b = await I.st(T.t, 'gonebox1');
    if (rowsOfKay().length !== 1 || b.row !== rowsOfKay()[0] || b.state !== 'ok') fail('"Send as a new row": rows ' + JSON.stringify(rowsOfKay()) + ', box ' + JSON.stringify({ row: b.row, state: b.state }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
