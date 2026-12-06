const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_app';
(async () => {
  let ok = true, why = ''; const fail = m => { ok = false; why += m + '; '; };
  const ctl = { start: 106 };
  const t = await G.begin(ctl);
  try {
    await G.setLs(t, { autoSend: '0', nextRowSeen: '108' });
    const a = G.G2.sentBox({ id: 'a', seq: 1, sheetRow: 106, row: { customer: 'ALICE NORTH', tracking: '1Z1111111111111111', weight: '10', contents: 'SHOES (1 TOTAL)' } });
    const b = G.G2.sentBox({ id: 'b', seq: 2, sheetRow: 107, row: { customer: 'BOB SOUTH', tracking: '1Z2222222222222222', weight: '20', contents: 'HATS (1 TOTAL)' } });
    ctl.sheet.set(106, G.sheetRow(G.today(), a.sentCells.slice(0, 7)));
    ctl.sheet.set(107, G.sheetRow(G.today(), b.sentCells.slice(0, 7)));
    await G.seed(t, [a, b]);
    await t.ev('patchBox("a", x => { x.row.weight = "11"; }).then(() => patchBox("b", x => { x.row.weight = "21"; }))');
    await t.ev('updateRows("a")'); await G.idle(t);
    if (ctl.sheet.get(106).cells[3] !== '11' || ctl.sheet.get(107).cells[3] !== '20') fail('card update wrote another dirty box: ' + JSON.stringify([ctl.sheet.get(106), ctl.sheet.get(107)]));
    await t.ev('undoUpdate("a")'); await G.idle(t);
    if (ctl.sheet.get(106).cells[3] !== '10') fail('Undo update did not restore prior cell: ' + ctl.sheet.get(106).cells[3]);

    // A failed day read and a missing row must leave the sent card dirty and never issue update.
    await t.ev('patchBox("a", x => { x.row.weight = "12"; })');
    ctl.fail = ['dayRows'];
    const before = ctl.writes.filter(x => x.op === 'update').length;
    await t.ev('updateRows("a")'); await G.idle(t); ctl.fail = [];
    if (ctl.writes.filter(x => x.op === 'update').length !== before) fail('wrote after dayRows failed');
    if ((await G.box(t, 'a')).view !== 'dirty') fail('failed check cleared Changed status');

    // A hand edit to the same cell as the phone edit is shown, and Cancel leaves it alone.
    let dialogText = ''; t.page.once('dialog', async d => { dialogText = d.message(); await d.dismiss(); });
    ctl.sheet.set(106, G.sheetRow(G.today(), ['ALICE NORTH', '1Z1111111111111111', '1', '13', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)']));
    await t.ev('updateRows("a")'); await G.idle(t);
    if (!/As sent: 10/.test(dialogText) || !/On card: 12/.test(dialogText) || !/In sheet now: 13/.test(dialogText)) fail('conflict prompt did not show both values: ' + dialogText);
    if (ctl.sheet.get(106).cells[3] !== '13') fail('cancel overwrote sheet hand edit');

    // A failed watch read blocks a ready box from reaching append.
    const c = G.readyBox({ id: 'c', seq: 3, row: { customer: 'WATCH PERSON', tracking: '94001111111111111111', weight: '5', shipper: 'UPS', contents: 'CUP (1 TOTAL)' } });
    await G.seed(t, [c]);
    await t.ev('S.watch = null; S.autoSend = true; autoSend()');
    if (ctl.ops.filter(x => x === 'append').length) fail('auto-send ran while watch list unavailable');

    // A repeat in another tab cannot be adopted as this phone's lost send.
    const d = G.readyBox({ id: 'd', seq: 4, sheetRow: null, row: { customer: 'THIS PHONE', tracking: '94009999999999999999', weight: '5', shipper: 'UPS', contents: 'BOX (1 TOTAL)' } });
    d.sendTry = { at: Date.now(), from: 100 };
    await G.seed(t, [d]);
    // After seed: seed reloads the page, which would drop this stand-in backend.
    await t.ev(`api = async (op, payload) => op === 'ping' ? { v: 3, tab: 'MAIN LOG' } : op === 'append' ? { dupes: { '94009999999999999999': 106 }, dupeInfo: { '94009999999999999999': { tab: 'MARC', row: 106, name: 'OTHER BOX' } }, tab: 'MAIN LOG' } : op === 'dayRows' ? { rows: [{ row: 106, cells: ['OTHER BOX', '94009999999999999999', '1', '7', 'UPS', 'NO INVOICE', 'OTHER'] }] } : {}`);
    await t.ev('S.plan = null; S.busy = false; planSend([S.boxes.get("d")])'); await G.idle(t);
    if ((await G.box(t, 'd')).sheetRow) fail('adopted another tab row');
    const plan = await t.ev('!!S.plan && S.plan.dupes.length');
    if (!plan) fail('did not keep the other-tab repeat for worker choice');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();

