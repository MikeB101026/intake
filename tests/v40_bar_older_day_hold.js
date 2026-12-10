// Recheck of 92ab5dd (Dec 8 2026): on an earlier day (3 days ago) a worker held a box that is in the sheet; its hold
// never reached the sheet (BAD_KEY: the app doesn't retry it by itself), so the row isn't red. Yesterday has a box not in
// the sheet (it waits on Check). Today is on screen. The grey note named only the latest other day ("1 box of <yesterday>
// not in the sheet"), so the held row was hidden and the office could ship the box. It must name the hold and its day.
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_bar_older_day_hold';
const row = (n, o = {}) => Object.assign({ customer: 'PROBE ' + n, tracking: '1Z00000000000077' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' }, o);
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const d3 = G.daysAgo(3), d1 = G.daysAgo(1);
    const r = await I.sendBoxes(T, [{ id: 'oldbox01', seq: 1, day: d3, row: row(1) }]);
    if (!r.oldbox01) throw new Error('setup: not sent ' + JSON.stringify(r));
    T.ctl.hook = async op => (op === 'hold' ? { error: 'Bad key (test).', code: 'BAD_KEY' } : undefined);
    await H.holdTap(T, 'oldbox01');
    await G.seed(T.t, [G.readyBox({ id: 'newbox02', seq: 2, day: d1, ok: false, row: Object.assign({ shipper: 'UPS' }, row(2, { weight: '' })) })]);
    await H.idle(T);
    await T.t.ev("(S.expanded.clear(), S.day = TODAY(), statusFilter = '', render(), 1)");
    await T.t.page.waitForTimeout(300);
    const st = JSON.parse(await T.t.ev(`JSON.stringify({ text: document.querySelector('#sendBtn').textContent.trim(), mode: document.querySelector('#sendBtn').dataset.mode, off: document.querySelector('#sendBtn').disabled, hw: holdsWaiting().map(b => b.id) })`));
    if (!st.hw.includes('oldbox01')) throw new Error('setup: the hold is not waiting ' + JSON.stringify(st));
    const d3s = await T.t.ev(`capsDate(${JSON.stringify(d3)}).slice(0, -5)`), d1s = await T.t.ev(`capsDate(${JSON.stringify(d1)}).slice(0, -5)`);
    const want = `1 box of ${d1s} not in the sheet, 1 hold of ${d3s} not in the sheet yet`;
    if (st.mode !== '' || !st.off || st.text !== want) fail(`today's bar: ${JSON.stringify(st.text)} (want ${JSON.stringify(want)}, a note)`);
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
