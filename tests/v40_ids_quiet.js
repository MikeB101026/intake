// recheck 4 lows 27, 35, 40 and 58 (box codes, v40 fix 8): a box that is not 'ok' — its row changed (check), gone, its
// code on two rows (dup), sent before codes (legacy) — with photos waiting sends no photo save from anywhere: + Camera's
// close (camLinks), the phone back online, the start-up check, the bar. The bar says "N boxes need checking — tap to see
// them" and its tap shows just those. A start-up ping that fails keeps WAIT mode (nothing goes) and a box's list of
// links to take off (dropLinks) stays.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_ids_quiet';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, T.day, ['LEGA', 'DELIVERED BY OLD', '1', '1', 'UPS', 'NO INVOICE', 'L (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    await G.seed(T.t, [G.G2.sentBox({ id: 'legabox1', coded: false, seq: 9, sheetRow: 100, photosLinked: false, row: { customer: 'LEGA', tracking: 'DELIVERED BY OLD', weight: '1', shipper: 'UPS', contents: 'L (1 TOTAL)' } })]);
    const r = await I.sendBoxes(T, [{ id: 'checkbox', row: { customer: 'CHEK', tracking: 'DELIVERED BY ACME', weight: '2', contents: 'C (1 TOTAL)' } },
      { id: 'gonebox1', row: { customer: 'GONA', tracking: 'TBA252525252525', weight: '3', contents: 'G (1 TOTAL)' } },
      { id: 'dupbox01', row: { customer: 'DUPA', tracking: 'DELIVERED BY DUPCO', weight: '4', contents: 'D (1 TOTAL)' } }], { holdPhotos: true });
    T.sh.set(r.checkbox, 4, 22);
    T.sh.copyRow(r.dupbox01, r.dupbox01 + 1); T.sh.set(r.dupbox01, 4, 44);
    T.sh.deleteRows(r.gonebox1, 1);
    await I.hold(T, true); await I.sync(T); await I.hold(T, false);
    const ids = ['checkbox', 'gonebox1', 'dupbox01', 'legabox1'];
    const states = await Promise.all(ids.map(id => I.st(T.t, id).then(b => b.state)));
    if (JSON.stringify(states) !== '["check","gone","dup","legacy"]') throw new Error('setup: ' + JSON.stringify(states));
    const m0 = I.mark(T);
    for (const id of ids) await T.t.ev(`(camLinks(${JSON.stringify(id)}), 1)`);
    await T.t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await G.idle(T.t, 60000);
    await G.reload(T.t); await I.settle(T);
    const bar = (await T.t.page.textContent('#sendBtn')).trim();
    if (bar !== '4 boxes need checking — tap to see them') fail('the bar: ' + bar);
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300);
    const shown = await T.t.ev('[...document.querySelectorAll("#boxes [data-id]")].map(e => e.dataset.id).sort().join()');
    if (shown !== ids.slice().sort().join()) fail('the tap shows ' + shown);
    const sent = I.writes(T, m0).filter(x => /^photos/.test(x.op));
    if (sent.length) fail('photo saves for boxes not ok: ' + JSON.stringify(sent.map(x => x.stamp || x.row)));
    // low 58: the start-up ping fails — WAIT mode; a box's drop list stays
    await T.t.ev('patchBox("checkbox", x => { x.dropLinks = ["DROPMExxxxxxxxxxxxxxxx"]; }).then(() => 1)');
    T.ctl.hook = op => (op === 'claude' ? undefined : 'ABORT');   // (no answer at all at the start: the ping fails)
    await G.reload(T.t); await T.t.page.waitForTimeout(800); await G.idle(T.t, 60000);
    if (await T.t.ev('idMode()')) fail('box-code mode without a ping answer');
    if (await T.t.ev('JSON.stringify(S.boxes.get("checkbox").dropLinks)') !== '["DROPMExxxxxxxxxxxxxxxx"]') fail('the drop list was lost');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
