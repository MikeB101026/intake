// TEST GAP (lens: tests; gapOnly — passes on the lab, fails on a planted copy). Update has its own gate (spec 3.6: "a
// client-side gate failure gives 'check' and stops"; P3a; owner question 5): the app reads the row by the box's code
// (locate) and writes only if that row still is what the box was accepted with — every one of A–G for a box without a
// real tracking number. Every Update test in the suite edits the sheet, lets a sheet check see it, and only then
// updates; none has the office retype the row between the last sheet check and the tap. So a planted app that drops
// the Update gate and tells the backend "expect what the row holds now" passes all of them — and then writes the
// operator's correction into a row that has become another delivery.
// The real app on the real Code.gs (v11, box codes): a vendor delivery (no number) is in row 100. The office reuses the
// row for another delivery of that vendor (customer and contents typed over; the hidden code stays). At that moment —
// before any sheet check shows it — the operator fixes the weight on the card and taps "Update sheet row".
// Nothing may be written: the row keeps what the office typed, and the card asks (Still this box / Not this box).
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_tests_update_gate';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'vendbox1', row: { customer: 'ACME STORE', tracking: 'DELIVERED BY ACME', weight: '12', shipper: 'ACME', contents: 'TILES (1 TOTAL)' } }]);
    await I.settle(T);
    const n = r.vendbox1, b0 = await I.st(T.t, 'vendbox1');
    if (!n || b0.state !== 'ok' || !b0.linked) throw new Error('setup: ' + JSON.stringify(b0));
    // the operator corrects the weight on the card
    await T.t.ev('patchBox("vendbox1", x => { x.row.weight = "14"; x.edited.weight = true; }).then(() => (render(), 1))');
    // the office retypes the row while the phone asks where the box's row is (the tap's own read)
    const office = ['BRAVO HOTEL', 'DELIVERED BY ACME', 1, 12, 'ACME', 'NO INVOICE', 'BATH TILES (3 TOTAL)'];   // (the same weight: no conflict to ask about)
    let typed = false;
    T.ctl.hook = op => { if (op === 'locate' && !typed) { typed = true; office.forEach((v, i) => T.sh.set(n, i + 1, v)); } };
    const w0 = I.mark(T);
    T.t.page.on('dialog', d => d.accept().catch(() => {}));   // (any question is answered OK: the worst case)
    await I.tap(T, 'vendbox1', 'upd', { answer: null });
    T.ctl.hook = null;
    if (!typed) throw new Error('setup: Update did not look for the row (no locate)');
    const now = T.sh.row(n).slice(0, 7), want = office.map(String);
    if (JSON.stringify(now) !== JSON.stringify(want)) fail(`Update wrote into the row the office had retyped: row ${n} is ${JSON.stringify(now)} (the office typed ${JSON.stringify(want)})`);
    const sent = I.writes(T, w0).filter(x => x.op === 'updateId');
    if (sent.some(x => JSON.stringify(x.expect) !== JSON.stringify(b0.acc))) fail('Update told the backend to expect ' + JSON.stringify((sent[0] || {}).expect) + ', not what the box was accepted with ' + JSON.stringify(b0.acc));
    const b = await I.st(T.t, 'vendbox1');
    if (b.state !== 'check') fail('the box is not waiting to be checked: ' + JSON.stringify({ state: b.state, why: b.why, view: b.view }));
    const text = await I.cardText(T.t, 'vendbox1');
    if (!/Row \d+ was changed in the sheet: .*customer ACME STORE → BRAVO HOTEL/.test(text) || !(await T.t.ev(`!!document.querySelector('[data-id="vendbox1"] [data-act="still"]') && !!document.querySelector('[data-id="vendbox1"] [data-act="notthis"]')`))) fail('the card does not ask (Still this box / Not this box): ' + text.slice(0, 300));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
