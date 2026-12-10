// ROWS (recheck 4 item 38; recheck 5 low 0; box codes, v40 fix 8): boxes tried before box codes whose answer was lost.
//  A) a v39 try (sendTry {at, from}: no backend version) of a vendor-name box that reached backend v11: v11 put the box's
//     own code on its row (the id v39 sent), so the sheet check binds the box by that code — nothing is written again,
//     one card (recheck 5 low 0).
//  B) a numbered box tried on the live v10 within the backend's 6-hour memory: the retry on v11 gets its row back (again)
//     and v11 puts the box's code on that row then.
//  C) a vendor-name box tried on v10, that memory gone: nothing can find its row — an automatic send holds it with a
//     notice, a tap asks first (Cancel writes nothing); its card offers "Already in the sheet: attach…", which attaches
//     its row (exactly the cells shown). Never a second row.
// (v40 before: A and C were appended again by auto-send at start-up — the same box twice in the sheet.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_legacy_try';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const VA = ['ALMA', 'DELIVERED BY ACME', '1', '5', 'UPS', 'NO INVOICE', 'A (1 TOTAL)'], NB = ['BRUNO', '1Z0000000000000B38', '1', '6', 'UPS', 'NO INVOICE', 'B (1 TOTAL)'], VC = ['CORA', 'DELIVERED BY CARGO CO', '1', '7', 'UPS', 'NO INVOICE', 'C (1 TOTAL)'];
    // A) v39's append reached v11 (its answer lost)
    T.be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'legacya1', day: T.day, cells: VA }] });
    // B) v10 wrote this box (codes not on yet), within 6 hours
    T.be.props.delete('ID_READY');
    T.be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'legacyb1', day: T.day, cells: NB }] });
    T.be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'legacyc1', day: T.day, cells: VC }] });
    T.be.props.set('ID_READY', '1');
    T.be.cache.store.delete('sent:legacyc1');               // C: the backend's memory of it is gone
    const mk = (id, seq, c, bv) => G.readyBox({ id, seq, sendTry: bv == null ? { at: Date.now() - 600000, from: 100 } : { at: Date.now() - 600000, bv }, row: { customer: c[0], tracking: c[1], weight: c[3], shipper: 'UPS', contents: c[6] } });
    await G.setLs(T.t, { autoSend: '1' });
    await G.seed(T.t, [mk('legacya1', 1, VA), mk('legacyb1', 2, NB, 10), mk('legacyc1', 3, VC, 10)]);
    await I.settle(T); await G.idle(T.t, 60000);
    const rowsOf = c => T.sh.findRows(x => x[0] === c[0]);
    const a = await I.st(T.t, 'legacya1'), b = await I.st(T.t, 'legacyb1'), c = await I.st(T.t, 'legacyc1');
    if (a.row !== rowsOf(VA)[0] || a.state !== 'ok' || !a.rid.startsWith('legacya1.')) fail('A: ' + JSON.stringify({ row: a.row, state: a.state, rid: a.rid }));
    if (b.row !== rowsOf(NB)[0] || b.state !== 'ok' || T.sh.id(b.row) !== b.rid) fail('B: ' + JSON.stringify({ row: b.row, state: b.state, rid: b.rid, code: T.sh.id(rowsOf(NB)[0]) }));
    // (its message is in the flag; the ✓ of A and B, sent in the same automatic request, may show over it for 6 s)
    if (c.row || !(await T.t.ev('FLAG.errs.some(e => /may already be in the sheet/.test(e.msg))'))) fail('C (held): ' + JSON.stringify({ row: c.row, notice: await G.noticeText(T.t) }));
    for (const x of [VA, NB, VC]) if (rowsOf(x).length !== 1) fail(`${x[0]} written ${rowsOf(x).length} times`);
    // C: a tap on Send asks first; Cancel writes nothing; then "Already in the sheet: attach…"
    await G.setLs(T.t, { autoSend: '0' }); await T.t.ev('(S.autoSend = false, 1)');
    T.t.page.once('dialog', d => d.dismiss().catch(() => {}));
    await T.t.ev('planSend([S.boxes.get("legacyc1")]).then(() => 1)'); await G.idle(T.t, 60000);
    if (rowsOf(VC).length !== 1) fail('C: Cancel wrote a row');
    await T.t.ev('openAttach("legacyc1").then(() => 1)');
    if (!/Row \d+ holds exactly this box/.test(await I.cardText(T.t, 'legacyc1'))) fail('C: no hint in the attach list: ' + (await I.cardText(T.t, 'legacyc1')).slice(0, 300));
    T.t.page.once('dialog', d => d.accept().catch(() => {}));
    await T.t.ev(`attachTo("legacyc1", ${rowsOf(VC)[0]}).then(() => 1)`); await G.idle(T.t, 60000);
    const c2 = await I.st(T.t, 'legacyc1');
    if (c2.row !== rowsOf(VC)[0] || c2.state !== 'ok' || rowsOf(VC).length !== 1) fail('C after Attach: ' + JSON.stringify({ row: c2.row, state: c2.state }));
    if ((await I.cards(T.t, T.day)).length !== 3) fail('cards: ' + JSON.stringify(await I.cards(T.t, T.day)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
