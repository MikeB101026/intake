// ROWS (recheck 4, items 19 and 20): a device's log tab changes (moved from the main log to MARC, or MARC to another
// person's log, in Linked devices).
//  1) "Where the sheet ended" kept from the main log (row 8481) on a phone now writing to MARC (ends at 1270): a send's
//     answer is lost; the retry must find its row (1271) and write nothing again (v40 before: every MARC row was below
//     that old 8481, so a tracking with no number was written twice).
//  2) A box sent to MARC, its photos not saved yet, then the device moved to KEVIN's log, which has a row of the same
//     customer at the same number: the box keeps its own cells (it never binds to KEVIN's row), no photo save and no
//     Update goes to that row; a box whose MARC send got no answer is held, never written into KEVIN's log.
// (v40 before: boxes and tries didn't know their tab — the box took KEVIN's row over, its photos and Update went there.)
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_tabs';
// lib_g4's backend, answering with ctl.tabName as the device's tab
function tabbed(ctl) {
  const base = G.makeBackend4(ctl);
  return async (op, body, calls) => {
    const r = await base(op, body, calls);
    if (r && typeof r === 'object' && (r.tab || op === 'ping' || op === 'dayRows')) return Object.assign({}, r, { tab: ctl.tabName }, op === 'ping' ? { mainTab: 'MAIN LOG (MBS)', tabs: true } : {});
    return r;
  };
}
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const day = G.today();
  // 1)
  let t;
  try {
    const ctl = { start: 1270, tabName: 'MARC' };
    t = await G.begin(ctl, { backend: tabbed(ctl) });
    const v = G.readyBox({ id: 'v', seq: 1, row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY ACME FURNITURE', weight: '20' } });
    await G.setLs(t, { autoSend: '0', nextRowSeen: '8481' });
    await G.seed(t, [v]);
    ctl.lose.append = 1;                                 // written, the answer lost
    await t.ev('planSend([S.boxes.get("v")]).then(() => 1)'); await G.idle(t);
    if ((await G.box(t, 'v')).sheetRow) throw new Error('1) setup: the answer wasn\'t lost');
    await t.ev('planSend([S.boxes.get("v")]).then(() => 1)'); await G.idle(t);
    const rows = G.rowsWith(ctl, v.row.tracking), b = await G.box(t, 'v');
    if (JSON.stringify(rows) !== '[1271]') fail('1) KAY MOSS on rows ' + JSON.stringify(rows) + ' (written twice)');
    if (b.sheetRow !== 1271) fail('1) the box is at row ' + b.sheetRow);
    if (G.pageErrors(t).length) fail('1) page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('1) exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); t = null; }
  // 2)
  try {
    const ctl = { start: 1254, tabName: 'MARC', fail: ['photos'] };
    t = await G.begin(ctl, { backend: tabbed(ctl) });
    const m5 = G.readyBox({ id: 'm5', seq: 5, row: { customer: 'ACME CO', tracking: '1Z999AA10123456701', weight: '12', contents: 'DESK (1 TOTAL)' } });
    const v9 = G.readyBox({ id: 'v9', seq: 9, row: { customer: 'LIZ PARK', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30' } });
    await G.setLs(t, { autoSend: '0', nextRowSeen: '1255' });
    await G.seed(t, [m5, v9]);
    await t.ev('planSend([S.boxes.get("m5")]).then(() => 1)'); await G.idle(t);
    if ((await G.box(t, 'm5')).sheetRow !== 1255) throw new Error('2) setup: m5 not at 1255: ' + JSON.stringify(ctl.writes));
    ctl.lose.append = 1;
    await t.ev('planSend([S.boxes.get("v9")]).then(() => 1)'); await G.idle(t);   // v9's row goes into MARC, the answer is lost
    // the device is moved to KEVIN's log: its row 1255 is today's, same customer, another number
    ctl.tabName = 'KEVIN';
    const marc = ctl.sheet;
    ctl.sheet = new Map([[1255, G.sheetRow(day, ['ACME CO', '1Z999AA10123456702', '1', '40', 'AMAZON', 'NO INVOICE', 'TABLE (1 TOTAL)'], [])]]);
    const kevin0 = JSON.stringify(ctl.sheet.get(1255));
    await t.ev('syncDay()'); await G.idle(t);
    const b = await G.box(t, 'm5');
    if (b.row.tracking !== '1Z999AA10123456701' || b.row.weight !== '12') fail(`2) m5 took KEVIN's row: ${b.row.tracking} / ${b.row.weight}`);
    ctl.fail = []; const ops0 = ctl.ops.length, ups0 = ctl.uploads.length, w0 = ctl.writes.length;
    await t.ev('patchBox("m5", x => linkFresh(x)).then(() => { retryLinks(true); return 1; })'); await G.idle(t);
    if (ctl.uploads.slice(ups0).length || (ctl.sheet.get(1255).pics || []).length) fail('2) m5\'s photos went into KEVIN\'s row 1255');
    await t.ev('patchBox("m5", x => { x.row.weight = "13"; x.edited.weight = true; }).then(() => updateRows("m5")).then(() => 1)'); await G.idle(t);
    if (ctl.writes.slice(w0).some(w => w.op === 'update')) fail('2) Update wrote KEVIN\'s row 1255');
    if (JSON.stringify(ctl.sheet.get(1255)) !== kevin0) fail('2) KEVIN\'s row changed: ' + JSON.stringify(ctl.sheet.get(1255)));
    // v9's lost MARC send: automatic sending never writes it into KEVIN's log
    await t.ev('planSend([S.boxes.get("v9")], true).then(() => 1)'); await G.idle(t);
    if (ctl.writes.slice(w0).some(w => w.op === 'append')) fail('2) v9 written into KEVIN\'s log: ' + JSON.stringify(ctl.writes.slice(w0)));
    if ((await G.box(t, 'v9')).sheetRow) fail('2) v9 marked sent in KEVIN\'s log');
    if (![...marc.values()].some(r => r.cells[0] === 'LIZ PARK')) fail('2) setup: v9 never reached MARC');
    if (G.pageErrors(t).length) fail('2) page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('2) exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
