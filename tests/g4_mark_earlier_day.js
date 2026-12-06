// F9 (box codes, v40 fix 8): today's box has a tracking number already in the sheet from an earlier day (with photo
// links). The repeat bar offers no "mark as sent" for that row (it names it an earlier day's), and Skip holds the box
// without a second write. Control: a box's own lost send whose row was changed in the sheet since — Send again gets it
// back by its code (again), and the sheet's change is kept (never written back).
// (v37 offered "mark as sent": today's photos replaced row 103's links, and the box looked sent though it never went in.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'g4_mark_earlier_day';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, G.daysAgo(2), ['OLD BOX', 'TBA333333333333', '1', '5', 'AMAZON', 'NO INVOICE', 'OLD (1 TOTAL)'], [{ id: 'OLDLINKxxxxxxxxxxxxxxxx', label: 'LABEL 1' }]);
    T.be.props.set('NEXT_ROW', '101');
    await G.seed(T.t, [G.readyBox({ id: 'boxtoday', row: { customer: 'NEW BOX', tracking: 'TBA333333333333', weight: '6', shipper: 'AMAZON', contents: 'NEW (1 TOTAL)' } })]);
    const s100 = I.snap(T.sh, 100);
    await T.t.ev('planSend([S.boxes.get("boxtoday")]).then(() => 1)'); await G.idle(T.t, 60000);
    const bar = await T.t.ev('document.querySelector("#plan").textContent'), btn = await T.t.ev('!!document.querySelector("#plan [data-adopt]")');
    if (btn || !/an earlier day’s/.test(bar)) fail('the bar: ' + JSON.stringify({ btn, bar }));
    await T.t.page.click('#planSkip'); await G.idle(T.t, 60000);
    if ((await I.st(T.t, 'boxtoday')).row || !(await T.t.ev('S.held.has("boxtoday")')) || I.snap(T.sh, 100) !== s100 || T.sh.findRows(x => x[1] === 'TBA333333333333').length !== 1) fail('Skip: written or not held');
    // control: its own lost send, changed in the sheet since
    await G.seed(T.t, [G.readyBox({ id: 'boxlost', seq: 2, row: { customer: 'LOST ONE', tracking: 'TBA444444444444', weight: '3', shipper: 'AMAZON', contents: 'L (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };
    await T.t.ev('planSend([S.boxes.get("boxlost")]).then(() => 1)'); await G.idle(T.t, 60000);
    const n = T.sh.findRows(x => x[1] === 'TBA444444444444')[0];
    T.sh.set(n, 4, 9);
    await T.t.ev('planSend([S.boxes.get("boxlost")]).then(() => 1)'); await G.idle(T.t, 60000);
    const b = await I.st(T.t, 'boxlost');
    if (b.row !== n || b.state !== 'ok' || b.w !== '9' || T.sh.row(n)[3] !== '9' || T.sh.findRows(x => x[1] === 'TBA444444444444').length !== 1) fail('own lost row: ' + JSON.stringify({ row: b.row, state: b.state, w: b.w, sheet: T.sh.row(n)[3] }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
