// ROWS lows (recheck 4 lows 3 and 30; recheck 6 lows 0 and 1; recheck 7 low 0; box codes, v40 fix 8):
//  A) a vendor-name box is the day's first row; overnight its weight is fixed AND an earlier day's row is inserted above
//     it. It is still in the sheet (its code moved with it): never "Not in sheet", never "Send as a new row"; its writes
//     wait (CHECK: a weight changed on a box whose tracking can't tell rows apart) until [Still this box], then its photos
//     go to its row.
//  B) vendor box a (the log's last row) is deleted: gone. Box y (vendor) is sent, its answer lost: it landed at a's old
//     number. Send again: the backend finds y's row by its code (again) — one row, no second card; a stays gone.
//  C) a numbered box x is sent, its answer lost; a row above is deleted by hand; Send again: again, at its new number.
// (v40 before: number rules — a stale number blocked "mark as sent", a lost box was flagged "Not in sheet", a vendor-name
// box was written twice.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_lost_lows';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    // A)
    const y = G.daysAgo(1);
    T = await I.open({ day: y, sep: 50 });
    await T.t.ev(`(S.day = ${JSON.stringify(y)}, render(), 1)`);
    let r = await I.sendBoxes(T, [{ id: 'firstbox', day: y, row: { customer: 'ACME', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30', contents: 'SOFA (1 TOTAL)' } }], { holdPhotos: true });
    const n = r.firstbox;
    T.sh.set(n, 4, 32); T.sh.insertRowsBefore(n, 1); I.G6.boxRow(T.sh, n, G.daysAgo(2), ['EARLIER', 'TBA777777777777', '1', '1', 'AMAZON', 'NO INVOICE', 'X (1 TOTAL)']);
    await I.settle(T);
    let a = await I.st(T.t, 'firstbox');
    if (a.row !== n + 1 || a.state !== 'check' || a.view === 'wrong') fail('A) after the night: ' + JSON.stringify({ row: a.row, state: a.state, view: a.view }));
    if (/Send as a new row|Not in sheet/.test(await I.cardText(T.t, 'firstbox'))) fail('A) the card offers Send as a new row / says Not in sheet');
    await I.tap(T, 'firstbox', 'still'); await I.save(T);
    a = await I.st(T.t, 'firstbox');
    if (!a.linked || I.linksAt(T.sh, n + 1).length !== 2) fail('A) photos after Still: ' + JSON.stringify(I.linksAt(T.sh, n + 1)));
    await T.t.close(); T = null;
    // B)
    T = await I.open();
    r = await I.sendBoxes(T, [{ id: 'boxa', row: { customer: 'ACME', tracking: 'DELIVERED BY XPO', weight: '300', contents: 'DESKS (1 TOTAL)' } }]);
    const na = r.boxa;
    T.sh.deleteRows(na, 1); await I.settle(T);
    if ((await I.st(T.t, 'boxa')).state !== 'gone') fail('B) a not gone after its row was deleted');
    await G.seed(T.t, [G.readyBox({ id: 'boxy', seq: 5, row: { customer: 'YOLANDA', tracking: 'DELIVERED BY UPS FREIGHT', weight: '9', shipper: 'UPS', contents: 'RUG (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };
    await T.t.ev('planSend([S.boxes.get("boxy")]).then(() => 1)'); await G.idle(T.t, 60000);
    if ((await I.st(T.t, 'boxy')).row) throw new Error('B) setup: y got its answer');
    if (T.sh.findRows(x => x[0] === 'YOLANDA')[0] !== na) throw new Error('B) setup: y did not land at a\'s old number');
    await T.t.ev('planSend([S.boxes.get("boxy")]).then(() => 1)'); await G.idle(T.t, 60000);
    await I.settle(T);
    const yb = await I.st(T.t, 'boxy'), ys = T.sh.findRows(x => x[0] === 'YOLANDA');
    if (yb.row !== na || yb.state !== 'ok' || ys.length !== 1) fail('B) y: ' + JSON.stringify({ row: yb.row, state: yb.state, rows: ys }));
    const cs = (await I.cards(T.t, T.day)).filter(x => x.c === 'YOLANDA');
    if (cs.length !== 1) fail('B) YOLANDA cards: ' + JSON.stringify(cs));
    if ((await I.st(T.t, 'boxa')).state !== 'gone') fail('B) a is not gone any more');
    // C)
    await G.seed(T.t, [G.readyBox({ id: 'boxx', seq: 6, row: { customer: 'XAVIER', tracking: '1Z0000000000000X01', weight: '2', shipper: 'UPS', contents: 'PEN (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };
    await T.t.ev('planSend([S.boxes.get("boxx")]).then(() => 1)'); await G.idle(T.t, 60000);
    const xr = T.sh.findRows(x => x[0] === 'XAVIER')[0];
    T.sh.deleteRows(xr - 1, 1);                              // the row above it
    await T.t.ev('planSend([S.boxes.get("boxx")]).then(() => 1)'); await G.idle(T.t, 60000);
    await I.settle(T);
    const xb = await I.st(T.t, 'boxx'), xs = T.sh.findRows(x => x[0] === 'XAVIER');
    if (xb.row !== xr - 1 || xb.state !== 'ok' || xs.length !== 1 || (await I.cards(T.t, T.day)).filter(x => x.c === 'XAVIER').length !== 1) fail('C) x: ' + JSON.stringify({ row: xb.row, state: xb.state, rows: xs }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
