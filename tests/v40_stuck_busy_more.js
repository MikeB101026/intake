// Review of f98d278 (Dec 9 2026). Against Code.gs (box codes on), auto-send on. (a) Box #1's read failed Claude busy and
// waits to try again (a minute here), so Ready #2 behind it waits too; deleting #1 lets #2 go in at once. (b) The backend
// answered busy (its wait 3 s here): another automatic send asked meanwhile (a read ending) sends nothing — the box goes
// when the wait is over, one append for the busy answer and one after it.
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_busy_more';
const row = seq => ({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000080' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const appendTimes = [];
  try {
    T = await I.open();
    let over = false, busy = 0;
    T.ctl.hook = async op => {
      if (op === 'claude' && over) return { error: 'Claude API error 529: Overloaded' };
      if (op === 'append') { appendTimes.push(Date.now()); if (busy) { busy--; return { error: 'The backend is busy. Try again in a moment.' }; } }
    };
    // (a)
    await G.seed(T.t, [G.readyBox({ id: 'mora0001', seq: 1, status: 'error', readError: 'Reading failed. Tap Read again.', read: null, ok: false, row: row(1) }), G.readyBox({ id: 'morb0001', seq: 2, row: row(2) })]);
    await T.t.ev('(() => { try { BUSY_WAITS = [60000, 60000, 60000]; } catch (e) {} return 1; })()');
    over = true;
    await T.t.ev('queueRead("mora0001"), 1');
    await L.waitFor(T.t, '(S.busyRead.get("mora0001") || {}).at', 15000);
    over = false;
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, autoSend(), 1');
    await T.t.page.waitForTimeout(800);
    if ((await I.st(T.t, 'morb0001')).row) fail('(a) #2 went in ahead of #1 waiting to try again');
    await T.t.ev('deleteBox("mora0001").then(() => 1)');
    await L.waitFor(T.t, 'S.boxes.get("morb0001").sheetRow', 5000).catch(() => {});
    if (!(await I.st(T.t, 'morb0001')).row) fail('(a) #2 did not go in after #1 was deleted');
    // (b)
    await G.setLs(T.t, { autoSend: '0' });
    await G.seed(T.t, [G.readyBox({ id: 'morc0001', seq: 3, row: row(3) })]);
    await T.t.ev('(() => { try { BUSY_SEND_MS = 3000; } catch (e) {} return 1; })()');
    busy = 1; appendTimes.length = 0;
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, autoSend(), 1');
    for (let i = 0; i < 100 && !appendTimes.length; i++) await L.sleep(50);
    await L.waitFor(T.t, '!S.busy', 10000);
    for (let i = 0; i < 4; i++) { await T.t.ev('autoSend(), 1'); await T.t.page.waitForTimeout(300); }   // reads ending meanwhile
    if (appendTimes.length !== 1) fail('(b) sent again during the busy wait: ' + appendTimes.length + ' appends');
    await L.waitFor(T.t, 'S.boxes.get("morc0001").sheetRow', 10000).catch(() => {});
    const c = await I.st(T.t, 'morc0001');
    if (!c.row || appendTimes.length !== 2 || appendTimes[1] - appendTimes[0] < 2800) fail('(b) ' + JSON.stringify({ row: c.row, appends: appendTimes.length, gap: appendTimes[1] - appendTimes[0] }));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
