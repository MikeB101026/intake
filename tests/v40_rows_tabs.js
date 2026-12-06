// ROWS (recheck 4 items 19 and 20; box codes, v40 fix 8): a device's log tab changes (Linked devices, from another phone).
//  1) a phone on MARC's small log (its rows end near 20, the main log's near 100): a send's answer is lost; Send again
//     gets its row back by its code (again) — never written twice (recheck 4 item 20: a number kept from the main log).
//  2) a box sent to the main log (photos waiting), then the device moved to MARC: the box's row is in the other log —
//     OTHER LOG: no photo save, no Update, no write in either log (recheck 4 item 19).
//  3) a box whose append reached the main log with its answer lost, then the device moved to MARC: Send again names it a
//     retry; the backend finds its code in the main log (elsewhere) and writes nothing in MARC; the card says where.
//  4) a box sent to MARC, then the device moved to KEVIN's log, which has a row of the same customer at the same number:
//     the box keeps its own cells — it never binds to KEVIN's row — and nothing is written.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_tabs';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open({ device: 'MARC', props: { LOGS: 'MARC|KEVIN', 'NEXT_ROW:MARC': '20' } });
    const marc = T.be.ss.getSheetByName('MARC'), kevin = T.be.ss.getSheetByName('KEVIN'), main = T.sh;
    I.G6.sepRow(marc, 19, T.day);
    const move = tab => T.be.call({ op: 'setTab', id: T.dev.id, tab });
    // 1) MARC, a lost answer, Send again
    await G.seed(T.t, [G.readyBox({ id: 'marcbox1', row: { customer: 'MIA', tracking: 'DELIVERED BY VENDOR', weight: '2', shipper: 'UPS', contents: 'M (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };
    await T.t.ev('planSend([S.boxes.get("marcbox1")]).then(() => 1)'); await G.idle(T.t, 60000);
    await T.t.ev('planSend([S.boxes.get("marcbox1")]).then(() => 1)'); await G.idle(T.t, 60000);
    const m1 = await I.st(T.t, 'marcbox1'), mr = marc.findRows(x => x[0] === 'MIA');
    if (mr.length !== 1 || m1.row !== mr[0] || m1.state !== 'ok') fail('1) ' + JSON.stringify({ rows: mr, row: m1.row, state: m1.state }));
    // 2) and 3): the device on the main log first
    move('MAIN LOG (MBS)'); await T.t.ev('waitPing(true), syncDay().then(() => 1)'); await G.idle(T.t, 60000);
    await I.sync(T);
    const r2 = await I.sendBoxes(T, [{ id: 'mainbox2', row: { customer: 'NOEL', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'N (1 TOTAL)' } }], { holdPhotos: true });
    await G.seed(T.t, [G.readyBox({ id: 'mainbox3', seq: 3, row: { customer: 'OTTO', tracking: 'DELIVERED BY CARGO', weight: '4', shipper: 'UPS', contents: 'O (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };
    await T.t.ev('planSend([S.boxes.get("mainbox3")]).then(() => 1)'); await G.idle(T.t, 60000);
    if (!r2.mainbox2 || main.findRows(x => x[0] === 'OTTO').length !== 1) throw new Error('setup 2/3: ' + JSON.stringify(r2));
    move('MARC');
    await I.sync(T);
    const before = [main, marc].map(sh => JSON.stringify([...sh.rows].map(([k, m]) => [k, [...m]]))), w0 = I.mark(T);
    await T.t.ev('patchBox("mainbox2", x => { x.row.weight = "5"; x.edited.weight = true; x.photosLinked = false; x.savedIds = []; }).then(() => updateRows("mainbox2")).then(() => 1)'); await G.idle(T.t, 60000);   // (a change and a photo of its own wait)
    await I.save(T);
    const b2 = await I.st(T.t, 'mainbox2');
    if (b2.state !== 'otherlog' || b2.linked) fail('2) ' + JSON.stringify({ state: b2.state, linked: b2.linked }));
    if (!/Its row is in MAIN LOG \(MBS\); this phone now logs into MARC\. Nothing is written for it from here\./.test(await I.cardText(T.t, 'mainbox2'))) fail('2) card: ' + (await I.cardText(T.t, 'mainbox2')).slice(0, 300));
    await T.t.ev('planSend([S.boxes.get("mainbox3")]).then(() => 1)'); await G.idle(T.t, 60000);
    const b3 = await I.st(T.t, 'mainbox3');
    if (b3.state !== 'otherlog' || marc.findRows(x => x[0] === 'OTTO').length) fail('3) ' + JSON.stringify({ state: b3.state, marc: marc.findRows(x => x[0] === 'OTTO') }));
    const after = [main, marc].map(sh => JSON.stringify([...sh.rows].map(([k, m]) => [k, [...m]])));
    if (after[0] !== before[0] || after[1] !== before[1]) fail('2/3) a log changed: ' + JSON.stringify(I.writes(T, w0).map(x => [x.op, x.tab])));
    // 4) MARC → KEVIN: KEVIN's row of the same customer at the box's number
    const n1 = m1.row;
    I.G6.sepRow(kevin, n1 - 1, T.day); I.G6.boxRow(kevin, n1, T.day, ['MIA', 'DELIVERED BY VENDOR', '1', '9', 'UPS', 'NO INVOICE', 'KEVIN THING (1 TOTAL)']);
    await T.t.ev('patchBox("marcbox1", x => { x.photosLinked = false; x.savedIds = []; }).then(() => 1)');
    move('KEVIN');
    const kv = I.snap(kevin, n1);
    await I.settle(T);
    const b4 = await I.st(T.t, 'marcbox1');
    if (b4.w !== '2' || b4.state !== 'otherlog' || I.snap(kevin, n1) !== kv) fail('4) ' + JSON.stringify({ w: b4.w, state: b4.state }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
