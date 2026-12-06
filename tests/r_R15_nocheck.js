// R15 (box codes, v40 fix 8): a box's row went in but the answer was lost; Send is tapped again on the same weak signal,
// where reading the day's rows fails. No read is needed any more: the retry names the box, and the backend finds its row
// by its code and gives it back (again) — marked as sent at its own row, nothing written twice. (A) one read of the day
// fails; (B) every read fails. (C) A first send whose tracking is an earlier day's row, reads failing: the bar opens
// and never offers to mark it as sent (an earlier day's row).
// (v38's bar said "Not this box's own earlier send … Send all anyway", which wrote it twice.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'r_R15_nocheck';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    for (const [k, id, trk] of [['A', 'lostboxa', 'TBA151515151501'], ['B', 'lostboxb', 'TBA151515151502']]) {
      await G.seed(T.t, [G.readyBox({ id, row: { customer: 'R15 ' + k, tracking: trk, weight: '3', shipper: 'AMAZON', contents: k + ' (1 TOTAL)' } })]);
      T.ctl.lose = { append: 1 };
      await T.t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]).then(() => 1)`); await G.idle(T.t, 60000);
      let reads = 0;
      T.ctl.hook = op => (op === 'dayRows' && (k === 'B' || reads++ === 0) ? 'ABORT' : undefined);
      await T.t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]).then(() => 1)`); await G.idle(T.t, 60000);
      T.ctl.hook = null;
      const b = await I.st(T.t, id), n = T.sh.findRows(x => x[1] === trk);
      if (b.row !== n[0] || n.length !== 1 || b.state !== 'ok') fail(`${k}: ${JSON.stringify({ row: b.row, rows: n, state: b.state })}`);
    }
    // C) an earlier day's row with the tracking; reads fail
    I.G6.boxRow(T.sh, 150, G.daysAgo(3), ['OLDER', 'TBA151515151503', '1', '2', 'AMAZON', 'NO INVOICE', 'O (1 TOTAL)']);
    await G.seed(T.t, [G.readyBox({ id: 'firstboxc', seq: 3, row: { customer: 'R15 C', tracking: 'TBA151515151503', weight: '3', shipper: 'AMAZON', contents: 'C (1 TOTAL)' } })]);
    T.ctl.hook = op => (op === 'dayRows' ? 'ABORT' : undefined);
    await T.t.ev('planSend([S.boxes.get("firstboxc")]).then(() => 1)'); await G.idle(T.t, 60000);
    const bar = await T.t.ev('document.querySelector("#plan").hidden ? "" : document.querySelector("#plan").textContent'), btn = await T.t.ev('!!document.querySelector("#plan [data-adopt]")');
    if (!bar || btn || !/an earlier day’s/.test(bar)) fail('C: ' + JSON.stringify({ bar, btn }));
    T.ctl.hook = null;
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
