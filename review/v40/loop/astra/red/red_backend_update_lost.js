// RED (backend protocol, lost answers): "Update sheet row" whose answer is lost on the way back. Backend v11 with box codes
// (Code.gs itself), app v40.
//   1) A vendor-name box is in the sheet. The operator fixes its weight on the card (4 → 5) and taps "Update sheet row".
//      The backend writes the row (updateId, by the box's code), but the answer never reaches the phone ("No connection").
//      The operator taps "Update sheet row" again.
//   2) A numbered box: the operator corrects its tracking on the card and taps Update; the answer is lost; the 30-second
//      sheet check runs.
// Today: the row holds exactly what this phone wrote, but the app takes its own write for a hand edit: the card turns to
// "ROW CHANGED — CHECK IT: Row 100 was changed in the sheet: weight 4 → 5" with [Still this box] / [Not this box], the
// retry says "row 100 needs checking first, so it wasn't changed", the box stays "Changed" and its photos and changes wait.
// Correct (SPEC-8 criterion 3: "Lost answers: recovered by the stamp, at any age, with nothing written twice"; 3.9/3.10:
// CHECK is for a row changed in the sheet by hand): a row that holds exactly what this phone's own Update asked for is
// the Update having worked: the box is In sheet with the new cells, nothing to check, nothing waiting.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_backend_update_lost';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'weakbox1', row: { customer: 'ALMA', tracking: 'DELIVERED BY ACME', weight: '4', contents: 'A (1 TOTAL)' } },
      { id: 'strongb1', row: { customer: 'BRUNO', tracking: '1Z0000000000000B01', weight: '6', contents: 'B (1 TOTAL)' } }]);
    await I.settle(T);
    const w0 = await I.st(T.t, 'weakbox1'), s0 = await I.st(T.t, 'strongb1');
    if (w0.state !== 'ok' || !w0.linked || s0.state !== 'ok' || !s0.linked) throw new Error('setup: the boxes are not sent and saved: ' + JSON.stringify([w0.state, w0.linked, s0.state, s0.linked]));
    // the operator types into the card's field, leaves it, and taps the card's button
    const edit = async (id, field, value) => {
      await T.t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
      await T.t.page.fill(`[data-id="${id}"] [data-field="${field}"]`, value);
      await T.t.page.focus('#daySel');
      await I.L.waitFor(T.t, `viewStatus(S.boxes.get(${JSON.stringify(id)})) === 'dirty'`, 8000);
      await G.idle(T.t, 30000);
    };
    // 1) the weight of a vendor-name box; the answer of its Update is lost; the operator taps Update again
    await edit('weakbox1', 'weight', '5');
    T.ctl.lose.updateId = 1;
    await I.tap(T, 'weakbox1', 'upd');
    if (T.sh.row(r.weakbox1)[3] !== '5' || T.ctl.lose.updateId !== 0) throw new Error('setup: the first Update did not write the row and lose its answer: ' + JSON.stringify(T.sh.row(r.weakbox1)));
    if ((await I.st(T.t, 'weakbox1')).view !== 'dirty') throw new Error('setup: the phone got the lost answer');
    const again = await T.t.page.$('[data-id="weakbox1"] [data-act="upd"]');
    if (again) await I.tap(T, 'weakbox1', 'upd'); else await I.sync(T);   // (no button any more: the sheet check has its say)
    const w = await I.st(T.t, 'weakbox1'), wText = await I.cardText(T.t, 'weakbox1');
    if (T.sh.row(r.weakbox1)[3] !== '5') fail('1) the row lost the new weight: ' + JSON.stringify(T.sh.row(r.weakbox1)));
    if (w.state !== 'ok' || w.view !== 'sent' || /ROW CHANGED|changed in the sheet/i.test(wText))
      fail(`1) after its own Update (answer lost) and a second tap, the vendor box is ${w.state} / ${w.view}${/ROW CHANGED/.test(wText) ? ' and its card says "' + (wText.match(/ROW CHANGED[^.]*\.[^.]*\./) || [''])[0] + '"' : ''}`);
    // 2) the tracking of a numbered box; the answer is lost; the sheet check runs
    await edit('strongb1', 'tracking', '1Z0000000000000B02');
    T.ctl.lose.updateId = 1;
    await I.tap(T, 'strongb1', 'upd');
    if (T.sh.row(r.strongb1)[1] !== '1Z0000000000000B02' || T.ctl.lose.updateId !== 0) throw new Error('setup: the second Update did not write the row and lose its answer: ' + JSON.stringify(T.sh.row(r.strongb1)));
    await I.sync(T);
    const s = await I.st(T.t, 'strongb1'), sText = await I.cardText(T.t, 'strongb1');
    if (s.state !== 'ok' || s.view !== 'sent' || /ROW CHANGED|changed in the sheet/i.test(sText))
      fail(`2) after its own Update (answer lost) and the sheet check, the numbered box is ${s.state} / ${s.view}${/ROW CHANGED/.test(sText) ? ' and its card says "' + (sText.match(/ROW CHANGED[^.]*\.[^.]*\./) || [''])[0] + '"' : ''}`);
    if (T.sh.findRows(x => x[0] === 'ALMA').length !== 1 || T.sh.findRows(x => x[0] === 'BRUNO').length !== 1) fail('a box is in the sheet twice');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
