// An automatic send that gets no answer (no signal) is no fault of the box (recheck 3): it isn't held and shows no error,
// and it goes by itself at the next sheet check once the signal is back, or when the phone says it is back online.
// (A send the backend refuses holds its box with its error: v40_rows_offline_send.) A box whose earlier send may already
// be in the sheet and whose tracking can't find that row again (a short number) waits for a tap to avoid a duplicate.
const G = require('./lib_g3.js'), L = G.L;
const NAME = 'g3_send_retry';
(async () => {
  const ctl = {};
  L.LABELS.L4 = { customer: 'JANE DOE', tracking: '482913', weight: '20' };   // a courier's short number: not unique
  const t = await G.startAt(G.at(2026, 11, 25, 10, 0), ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    // 1) no signal when the box goes: not held, no error; it goes by itself at the next sheet check once signal returns
    ctl.appendFail = true;
    await G.shot(t, 'L1'); await G.shot(t, 'A'); await G.finish(t);
    if (G.rowsWith(ctl, 'TBA111111111111').length) fail('written while offline?');
    const held0 = await t.ev(`(() => { const b = allBoxes().find(x => x.row.tracking === 'TBA111111111111'); return !!(b && (S.held.has(b.id) || b.sendError)); })()`);
    if (held0) fail('a box with no answer from the backend was held with an error');
    ctl.appendFail = false;
    await t.page.clock.fastForward('02:01');
    await t.page.waitForTimeout(300); await L.waitIdle(t, 30000);
    if (G.rowsWith(ctl, 'TBA111111111111').length !== 1) fail('not sent by itself once the signal returned: ' + G.rowsWith(ctl, 'TBA111111111111').length + ' rows');
    // 2) fails again; the phone says it is back online
    ctl.appendFail = true;
    await G.shot(t, 'L2'); await G.shot(t, 'B'); await G.finish(t);
    ctl.appendFail = false;
    await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await t.page.waitForTimeout(300); await L.waitIdle(t, 30000);
    if (!G.rowsWith(ctl, 'TBA222222222222').length) { await t.page.click('#sendBtn'); await t.page.waitForTimeout(300); await L.waitIdle(t, 30000); }
    if (G.rowsWith(ctl, 'TBA222222222222').length !== 1) fail('not sent again when back online');
    // 3) the row goes in but its answer is lost; the retries and the next box's send must not write it twice
    ctl.loseReply = 1;
    await G.shot(t, 'L4'); await G.shot(t, 'C'); await G.finish(t);
    if (G.rowsWith(ctl, '482913').length !== 1) fail('short-number box: ' + G.rowsWith(ctl, '482913').length + ' rows after its first send');
    await t.page.clock.fastForward('02:01');
    await t.page.waitForTimeout(300); await L.waitIdle(t, 30000);
    await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await t.page.waitForTimeout(300); await L.waitIdle(t, 30000);
    await G.shot(t, 'L3'); await G.shot(t, 'D'); await G.finish(t);
    if (G.rowsWith(ctl, 'TBA333333333333').length !== 1) fail('the next box was not sent');
    if (G.rowsWith(ctl, '482913').length !== 1) fail('short-number box written ' + G.rowsWith(ctl, '482913').length + ' times');
    // It waits for a tap — or (since G4/F14) the sync has found the row that went in as its own and marked it as sent there.
    const btn = await t.page.textContent('#sendBtn'), sb = (await G.boxes(t)).find(b => b.tracking === '482913');
    if (btn !== 'Send 1 to sheet' && !(sb && sb.sheetRow === G.rowsWith(ctl, '482913')[0].row)) fail('the short-number box is not offered for a tap: ' + btn);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
