// RED (send): a box's send reaches the sheet, its answer is lost; meanwhile the office copies that whole row (a second,
// identical delivery: copy the row, paste it below — the hidden box code is copied with it). The operator taps Send
// again: the backend finds the box's code on two rows and writes nothing (twoRows) — right. The card says "Rows 100 and
// 101 both carry this box's code (row copied in the sheet?). Nothing is written until you keep one." with [Keep row 100]
// and [Keep row 101].
// Expected (SPEC-8 3.9 "dup: [Keep row N] for each row … The next sheet check rebinds"; section 1 "copying a row gives
// DUP, which fails safe"; risk 3 / owner question 6: "A copied row is safe: the app asks which row to keep" — one tap):
// the tap keeps the code on the row tapped and takes it off the other; the box is bound there and its photos are saved.
// Today: a copy that nobody changed holds exactly the same cells as the original, and the backend's keep refuses that
// very case ("Rows 100 and 101 hold exactly the same, so the app can't tell which to keep" — it ignores the row the
// operator tapped). Both buttons are refused for ever: the box stays ROW COPIED, its photos are never saved, and the
// only way out is for the office to change or delete one of the rows by hand — which the card never says.
const R = require('./redlib_send.js'), { I, G } = R;
const NAME = 'red_send_dup_keep_twins';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t;
    await G.seed(t, [G.readyBox({ id: 'copiedbox1', seq: 1, row: { customer: 'DORA KENT', tracking: 'DELIVERED BY ACME', weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
    await R.sendLost(T, 'copiedbox1');
    const row = T.sh.findRows(x => x[0] === 'DORA KENT')[0], stamp = T.sh.id(row);
    if (!row || !stamp || (await I.st(t, 'copiedbox1')).row) throw new Error('setup: the lost send: ' + JSON.stringify({ row, stamp }));
    T.sh.copyRow(row, row + 1);                                // the office: the whole row copied to the row below
    if (T.sh.id(row + 1) !== stamp || T.sh.row(row + 1)[0] !== 'DORA KENT') throw new Error('setup: the copy');
    await R.send1(T, 'copiedbox1');                            // Send again: twoRows, nothing written
    const d = await I.st(t, 'copiedbox1');
    if (d.state !== 'dup' || T.sh.findRows(x => x[0] === 'DORA KENT').length !== 2) throw new Error('setup: not DUP after Send again: ' + JSON.stringify({ state: d.state, rows: T.sh.findRows(x => x[0] === 'DORA KENT') }));
    const text = await I.cardText(t, 'copiedbox1');
    if (!new RegExp(`Keep row ${row}:`).test(text) || !new RegExp(`Keep row ${row + 1}:`).test(text)) throw new Error('setup: the card offers no Keep buttons: ' + text.slice(0, 300));
    // the operator keeps the original
    await I.tap(T, 'copiedbox1', 'keep', { row });
    await I.settle(T); await I.settle(T);
    const b = await I.st(t, 'copiedbox1'), note = await G.noticeText(t);
    const codes = [T.sh.id(row), T.sh.id(row + 1)];
    if (codes[0] !== stamp || codes[1] !== '') fail(`[Keep row ${row}] left the codes as ${JSON.stringify(codes)} (the notice: "${note.replace(/Dismiss$/, '')}")`);
    if (b.state !== 'ok' || b.row !== row) fail('the box after the tap: ' + JSON.stringify({ state: b.state, row: b.row }));
    if (!b.linked || I.linksAt(T.sh, row).length !== 2) fail(`its photos are not saved (${I.linksAt(T.sh, row).length} links in row ${row})`);
    if (I.linksAt(T.sh, row + 1).length) fail('the copy got photo links');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
