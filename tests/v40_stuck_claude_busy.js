// A read Claude refuses as busy goes again by itself (owner, Dec 9 2026): after 30 s, 60 s, 120 s (0.8 s each here), the card
// counting down "Claude busy — trying again in N s"; after the third it stays Error with its message and Read again, as
// before. (a) Overloaded every time: 4 reads in all, then nothing more. (b) Rate limit twice, then Claude answers: the box
// reads Ready by itself. (c) No connection is not Claude busy: no retry of this kind (readWaiting's own, as before). (d) Read
// again tapped during the wait ends it: one read, no second one from the wait.
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_claude_busy';
const box = (id, seq) => G.readyBox({ id, seq, status: 'error', readError: 'Reading failed. Tap Read again.', read: null, ok: false, row: { customer: '', tracking: '', weight: '', shipper: '', contents: '' } });
const FAST = '(() => { try { BUSY_WAITS = [800, 800, 800]; } catch (e) {} readBox = (o => (id, opts) => { window.__reads = window.__reads || {}; window.__reads[id] = (window.__reads[id] || 0) + 1; return o(id, opts); })(readBox); return 1; })()';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const reads = id => T.t.ev(`(window.__reads || {})[${JSON.stringify(id)}] || 0`);
  const st = id => T.t.ev(`JSON.stringify((b => ({ view: viewStatus(b), err: b.readError, busy: (S.busyRead.get(b.id) || {}).n || 0, at: !!(S.busyRead.get(b.id) || {}).at }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse).catch(e => ({ error: e.message }));
  const errText = async id => { await I.cardText(T.t, id); return T.t.ev(`(document.querySelector('[data-id="${id}"] .detail > .err') || {}).textContent || ''`); };
  try {
    T = await I.open();
    let mode = '';
    T.ctl.hook = async op => {
      if (op !== 'claude') return;
      if (mode === 'over') return { error: 'Claude API error 529: Overloaded' };
      if (mode === 'rate') return { error: 'Claude is busy (rate limit). Try again in a minute.' };
      if (mode === 'net') return 'ABORT';
    };
    await G.seed(T.t, [box('cba00001', 1), box('cbb00001', 2), box('cbc00001', 3), box('cbd00001', 4)]);
    await T.t.ev(FAST);
    // (a) overloaded every time
    mode = 'over';
    await T.t.ev('queueRead("cba00001"), 1');
    await L.waitFor(T.t, '(S.busyRead.get("cba00001") || {}).at', 15000).catch(() => {});
    const waitTxt = await errText('cba00001');
    if (!/^Claude busy — trying again in \d s$/.test(waitTxt)) fail('(a) the card while it waits: ' + JSON.stringify(waitTxt));
    await L.waitFor(T.t, '(S.busyRead.get("cba00001") || {}).n === 3 && !S.busyRead.get("cba00001").at && !S.active.size && !S.readQ.length', 20000).catch(() => {});
    await T.t.page.waitForTimeout(2500);
    const a = await st('cba00001');
    if (await reads('cba00001') !== 4 || a.view !== 'error' || a.err !== 'Claude API error 529: Overloaded' || a.at) fail('(a) ' + JSON.stringify(Object.assign(a, { reads: await reads('cba00001') })));
    if ((await errText('cba00001')) !== 'Claude API error 529: Overloaded') fail('(a) the card after the 3rd: ' + JSON.stringify(await errText('cba00001')));
    if (!(await T.t.ev(`!!document.querySelector('[data-id="cba00001"] [data-act="reread"]')`))) fail('(a) no Read again');
    // (b) rate limit twice, then it answers
    mode = 'rate';
    await T.t.ev('queueRead("cbb00001"), 1');
    await L.waitFor(T.t, '(S.busyRead.get("cbb00001") || {}).n === 2', 15000).catch(() => {});
    mode = '';
    await L.waitFor(T.t, 'S.boxes.get("cbb00001").status === "read"', 15000).catch(() => {});
    const b = await st('cbb00001');
    if (b.view === 'error' || b.err || b.busy || await reads('cbb00001') !== 3) fail('(b) ' + JSON.stringify(Object.assign(b, { reads: await reads('cbb00001') })));
    // (c) no connection
    mode = 'net';
    await T.t.ev('queueRead("cbc00001"), 1');
    await L.waitFor(T.t, 'S.boxes.get("cbc00001").status === "error"', 15000).catch(() => {});
    await T.t.page.waitForTimeout(2000);
    const c = await st('cbc00001');
    if (c.busy || await reads('cbc00001') !== 1 || !/No connection/.test(c.err)) fail('(c) ' + JSON.stringify(Object.assign(c, { reads: await reads('cbc00001') })));
    // (d) Read again during the wait
    mode = 'over';
    await T.t.ev('BUSY_WAITS = [2500, 2500, 2500], queueRead("cbd00001"), 1');
    await L.waitFor(T.t, '(S.busyRead.get("cbd00001") || {}).at', 15000).catch(() => {});
    mode = '';
    await I.tap(T, 'cbd00001', 'reread');
    await T.t.page.waitForTimeout(3500); await G.idle(T.t);
    const d = await st('cbd00001');
    if (d.busy || d.view === 'error' || await reads('cbd00001') !== 2) fail('(d) ' + JSON.stringify(Object.assign(d, { reads: await reads('cbd00001') })));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
