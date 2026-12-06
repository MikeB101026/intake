// Version mixes, part B (box codes, v40 fix 8; spec section D):
//  3) v11 → v10 → v11 with a hand-emptied last row: box A is the log's last row; the backend is rolled back to v10 (258f790)
//     and the office empties A's row; on v10 this phone sends box B, and v10 writes it into that emptied row — v10 knows
//     no codes, so A's code stays on B's row. Back on v11 the code is A's, but the row no longer holds what A was
//     accepted with: A's writes pause (CHECK) — never written silently onto B's row; B (sent in WAIT) writes nothing.
//  4) the app put back to v39 on the same storage: it starts, shows the boxes, and ignores the new fields.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_ids_versions_b';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'lastboxa', row: { customer: 'ALMA', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'A (1 TOTAL)' } }]);
    await I.settle(T);
    const stampA = T.sh.id(r.lastboxa);
    // the rollback: every request now to v10 on the same sheet
    const be10 = I.G6.loadBackend({ src: I.G6.v10src(), props: { NEXT_ROW: String(r.lastboxa), LAST_SEP: JSON.stringify({ row: 99, day: T.day }) } });
    be10.ctx.SpreadsheetApp.openById = () => T.be.ss; be10.ctx.DriveApp = T.be.ctx.DriveApp;
    T.ctl.hook = async (op, body) => (op === 'claude' || op === 'warm' ? undefined : be10.call(body));
    await T.t.ev('waitPing(true), syncDay().then(() => 1)'); await G.idle(T.t, 60000);
    T.sh.clearCells(r.lastboxa);                              // emptied by hand: A's code stays
    await G.seed(T.t, [G.readyBox({ id: 'waitboxb', seq: 2, row: { customer: 'BRUNO', tracking: 'DELIVERED BY BETA', weight: '4', shipper: 'UPS', contents: 'B (1 TOTAL)' } })]);
    await T.t.ev('planSend([S.boxes.get("waitboxb")]).then(() => 1)'); await G.idle(T.t, 60000);
    if (T.sh.row(r.lastboxa)[0] !== 'BRUNO' || T.sh.id(r.lastboxa) !== stampA) throw new Error('setup: v10 did not write into the emptied row: ' + JSON.stringify([T.sh.row(r.lastboxa), T.sh.id(r.lastboxa)]));
    await T.t.ev('patchBox("lastboxa", x => { x.photosLinked = false; x.row.weight = "4"; x.edited.weight = true; }).then(() => 1)');   // A has something waiting
    const bRow = I.snap(T.sh, r.lastboxa);
    // v11 again
    T.ctl.hook = null;
    await T.t.ev('waitPing(true), 1'); await I.L.waitFor(T.t, 'idMode()', 10000).catch(() => {});
    await I.settle(T); await T.t.ev('updateRows("lastboxa").then(() => 1)'); await G.idle(T.t, 60000); await I.settle(T);
    const a = await I.st(T.t, 'lastboxa'), b = await I.st(T.t, 'waitboxb');
    if (a.state !== 'check' || a.view !== 'dirty') fail('3) A: ' + JSON.stringify({ state: a.state, view: a.view }));   // (its change waits)
    if (I.snap(T.sh, r.lastboxa) !== bRow) fail('3) B\'s row was written');
    if (b.state !== 'legacy' || b.linked) fail('3) B: ' + JSON.stringify({ state: b.state, linked: b.linked }));
    // 4) the app put back to v39 on this storage
    await I.asApp(T, 'v39');
    const v39 = await T.t.ev('JSON.stringify([...S.boxes.values()].map(b => b.id).sort())');
    if (v39 !== JSON.stringify(['lastboxa', 'waitboxb'])) fail('4) v39 shows ' + v39);
    await I.asApp(T, 'v40');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
