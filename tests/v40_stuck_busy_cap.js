// The backend busy on a send goes again by itself, but not for ever (owner, Dec 9 2026: stop after 10 min; 1.5 s here):
// a tapped Send answered busy every time stops going again after BUSY_GIVE_UP_MS, nothing is written, and the box waits
// for a tap with "The backend was busy for 10 minutes — tap Send to try again."; a later answer that takes it puts it in once.
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_busy_cap';
const BUSY = 'The backend is busy. Try again in a moment.';
const box = (id, seq) => G.readyBox({ id, seq, row: { customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000060' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const appends = from => T.ctl.bodies.slice(from).filter(b => b.op === 'append');
  try {
    T = await I.open();
    let busy = true;
    T.ctl.hook = async op => { if (op === 'append' && busy) return { error: BUSY }; };
    await G.setLs(T.t, { autoSend: '0' });
    const from = I.mark(T);
    await G.seed(T.t, [box('bcap0001', 1)]);
    await T.t.ev('(() => { try { BUSY_SEND_MS = 200; BUSY_GIVE_UP_MS = 1500; } catch (e) {} return 1; })()');
    await I.tap(T, 'bcap0001', 'send1');
    await T.t.page.waitForTimeout(4000);
    const n1 = appends(from).length;
    await T.t.page.waitForTimeout(2500);
    const n2 = appends(from).length;
    if (n1 < 2) fail('went again by itself only ' + n1 + ' times');
    if (n2 !== n1) fail(`still going again after the give-up time: ${n1} then ${n2} appends`);
    const st = JSON.parse(await T.t.ev(`JSON.stringify((b => ({ row: b.sheetRow || 0, err: b.sendError || '' }))(S.boxes.get('bcap0001')))`));
    const said = await T.t.ev(`document.body.innerText.includes('busy for 10 minutes')`);
    if (st.row) fail('a row went in while busy');
    if (!said && !/busy for 10 minutes/.test(st.err)) fail('no "busy for 10 minutes" message: ' + JSON.stringify(st));
    busy = false;
    await I.tap(T, 'bcap0001', 'send1');
    await L.waitFor(T.t, 'S.boxes.get("bcap0001").sheetRow', 15000).catch(() => {});
    const ra = await I.st(T.t, 'bcap0001');
    if (!(await T.t.ev('S.boxes.get("bcap0001").sheetRow')) || I.rowOf(T.sh, ra.rid).length !== 1) fail('a tap after it did not put it in once');
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
