// ROWS (recheck 4, item 38): boxes v39 tried to send whose answer was lost keep a try with no cells ({at, from}). v40's
// automatic send must never write such a box again when the repeat check can't find its row:
//  A) tracking with no number, its row in the sheet as it is now: that row is taken as its own (nothing written);
//  B) tracking with no number, no such row: held for the operator with a notice (nothing written); a tap on Send asks
//     first — Cancel writes nothing, OK writes it once;
//  C) a numbered tracking changed on the card since (the old number is in the sheet): held too.
// (v40 before: A and B were appended again by auto-send at start-up — the same box twice in the sheet — and C too.)
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_legacy_try';
(async () => {
  const ctl = { start: 106 };
  const t = await G.begin(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const y = G.daysAgo(1), old = { at: Date.now() - 14 * 3600000, from: 107 };
    const a = G.readyBox({ id: 'a', seq: 1, day: y, sendTry: old, row: { customer: 'ACME CORP', tracking: 'DELIVERED BY VENDOR', weight: '9' } });
    const bx = G.readyBox({ id: 'b', seq: 2, day: y, sendTry: old, row: { customer: 'LIZ PARK', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30' } });
    const c = G.readyBox({ id: 'c', seq: 3, day: y, sendTry: old, edited: { tracking: true }, row: { customer: 'JANE DOE', tracking: 'TBA222222222222', weight: '3' } });
    ctl.sheet.set(107, G.sheetRow(y, G.cellsOf(a.row), []));
    ctl.sheet.set(108, G.sheetRow(y, Object.assign(G.cellsOf(c.row), { 1: 'TBA111111111111' }), []));
    const dialogs = []; let answer = false;
    t.page.on('dialog', d => { dialogs.push(d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
    await G.setLs(t, { autoSend: '1', nextRowSeen: '107' });
    await G.seed(t, [a, bx, c]);                       // start-up: auto-send looks at yesterday's boxes
    await t.page.waitForTimeout(1500); await G.idle(t);
    const appends = () => ctl.writes.filter(w => w.op === 'append');
    if (appends().length) fail('auto-send wrote rows ' + JSON.stringify(appends()));
    const A = await G.box(t, 'a'), B = await G.box(t, 'b'), C = await G.box(t, 'c');
    if (A.sheetRow !== 107 || A.view !== 'sent') fail(`A: ${A.sheetRow} ${A.view} (its row 107 is in the sheet)`);
    if (B.sheetRow || C.sheetRow) fail(`B/C marked sent: ${B.sheetRow} ${C.sheetRow}`);
    if (!dialogs.length && !/may already be in the sheet/.test(await G.noticeText(t))) fail('no notice for the held boxes: ' + await G.noticeText(t));
    if (dialogs.length) fail('auto-send asked: ' + dialogs.join(' | '));
    // B: a tap on Send asks first; Cancel writes nothing
    await t.ev('planSend([S.boxes.get("b")]).then(() => 1)'); await G.idle(t);
    if (dialogs.length !== 1 || !/may already be in the sheet/.test(dialogs[0])) fail('B: the tap didn\'t ask: ' + JSON.stringify(dialogs));
    if (appends().length || (await G.box(t, 'b')).sheetRow) fail('B: cancelled, but written');
    answer = true;
    await t.ev('planSend([S.boxes.get("b")]).then(() => 1)'); await G.idle(t);
    if (appends().length !== 1 || G.rowsWith(ctl, 'DELIVERED BY ACME FURNITURE').length !== 1 || !(await G.box(t, 'b')).sheetRow) fail('B: OK didn\'t write it once: ' + JSON.stringify(appends()));
    if (G.rowsWith(ctl, 'DELIVERED BY VENDOR').length !== 1) fail('A written ' + G.rowsWith(ctl, 'DELIVERED BY VENDOR').length + ' times');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
