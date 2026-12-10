// Version mixes, part A (box codes, v40 fix 8; spec section D):
//  1) A phone still on v39 sends on backend v11: v11 puts v39's own box id in the row's code. That phone then updates to
//     v40 on its own storage: its box (sent before codes, by its record) binds by that code at once — no tap.
//  2) v11 deployed without setup (codes off): v40 is in WAIT (sends only; photos wait). A box with a real tracking and
//     a vendor-name box are sent meanwhile. setup() is run: the next ping (every 5 minutes while something waits) turns
//     box-code mode on without a reload; the numbered box finds its row by its tracking, exactly as it wrote it (claim
//     byTracking) and its photos go; the vendor-name box needs one tap ("This is its row…") and then saves.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_ids_versions_a';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    // 1)
    T = await I.open();
    const cells = ['VERA OLD', 'DELIVERED BY ACME', '1', '3', 'UPS', 'NO INVOICE', 'V (1 TOTAL)'];
    const p = T.be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'v39phonebox', day: T.day, cells }] }).placed[0];   // as v39 sends it
    await G.seed(T.t, [G.G2.sentBox({ id: 'v39phonebox', coded: false, sheetRow: p.row, photosLinked: false, row: { customer: 'VERA OLD', tracking: 'DELIVERED BY ACME', weight: '3', shipper: 'UPS', contents: 'V (1 TOTAL)' } })]);
    await I.settle(T);
    const v = await I.st(T.t, 'v39phonebox');
    if (v.rid !== p.stamp || v.state !== 'ok' || !v.linked || I.linksAt(T.sh, p.row).length !== 2) fail('1) the v39 box after the update: ' + JSON.stringify({ rid: v.rid, state: v.state, linked: v.linked }));
    await T.t.close(); T = null;
    // 2)
    T = await I.open({ v: '11off' });
    const r = await I.sendBoxes(T, [{ id: 'waitstrong', row: { customer: 'STRONG ONE', tracking: '1Z0000000000000W01', weight: '5', contents: 'S (1 TOTAL)' } },
      { id: 'waitweak1', row: { customer: 'WEAK ONE', tracking: 'DELIVERED BY VENDOR', weight: '6', contents: 'W (1 TOTAL)' } }]);
    await I.settle(T);
    const s0 = await I.st(T.t, 'waitstrong'), w0 = await I.st(T.t, 'waitweak1');
    if (await T.t.ev('idMode()') || s0.state !== 'legacy' || s0.linked || w0.linked || T.sh.id(r.waitstrong)) fail('2) WAIT: ' + JSON.stringify({ s: s0.state, linked: [s0.linked, w0.linked] }));
    if (!/Photos and Update wait for the backend update/.test(await T.t.page.textContent('#sendBtn'))) fail('2) the bar doesn\'t say WAIT');
    T.be.setup();
    await T.t.ev('waitPing(true), 1');
    await I.L.waitFor(T.t, 'idMode()', 10000).catch(() => {});
    await G.idle(T.t, 60000); await I.settle(T);
    const s1 = await I.st(T.t, 'waitstrong'), w1 = await I.st(T.t, 'waitweak1');
    if (!(await T.t.ev('idMode()')) || s1.state !== 'ok' || !s1.linked || I.linksAt(T.sh, r.waitstrong).length !== 2) fail('2) the numbered box after setup: ' + JSON.stringify({ idMode: await T.t.ev('idMode()'), state: s1.state, linked: s1.linked }));
    if (w1.state !== 'legacy' || w1.linked) fail('2) the vendor box saved without a tap: ' + JSON.stringify({ state: w1.state, linked: w1.linked }));
    if (!/Sent before the sheet kept box codes/.test(await I.cardText(T.t, 'waitweak1'))) fail('2) the vendor box\'s card');
    await T.t.ev('openAttach("waitweak1").then(() => 1)');
    T.t.page.once('dialog', d => d.accept().catch(() => {}));
    await T.t.ev(`attachTo("waitweak1", ${r.waitweak1}).then(() => 1)`); await I.settle(T);
    const w2 = await I.st(T.t, 'waitweak1');
    if (w2.state !== 'ok' || !w2.linked || I.linksAt(T.sh, r.waitweak1).length !== 2) fail('2) the vendor box after its tap: ' + JSON.stringify({ state: w2.state, linked: w2.linked }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
