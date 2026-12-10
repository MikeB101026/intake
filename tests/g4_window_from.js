// F17 / recheck 4 item 18 (box codes, v40 fix 8): the day's rows come back cut off at the top (the backend looks back
// 3,000 rows: a busy log, a day opened days later). A box whose row is above that window is never "Not in sheet" and
// never gone: on v11 its code is looked for in the whole log (locate) and found — it stays bound, its Update goes there.
// On the live v10 (WAIT) no box is ever gone or flagged, whatever the sheet check returns.
// (v37 flagged such a box "never went into the sheet — Send as a new row", which led to a second row.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'g4_window_from';
(async () => {
  let ok = true, why = '';
  for (const v of [11, 10]) {
    const fail = m => { ok = false; why += `v${v}: ${m}; `; };
    let T;
    try {
      const d = G.daysAgo(4);
      T = await I.open({ v, day: d, sep: 99 });
      await T.t.ev(`(S.day = ${JSON.stringify(d)}, render(), 1)`);
      const r = await I.sendBoxes(T, [{ id: 'oldbox1', day: d, row: { customer: 'OLD ONE', tracking: 'TBA313131313131', weight: '3', contents: 'O (1 TOTAL)' } }]);
      I.G6.fillLog(T.sh, r.oldbox1 + 1, [G.daysAgo(1)], 3100);
      T.be.props.set('NEXT_ROW', String(r.oldbox1 + 3102));
      await I.settle(T); await I.settle(T);
      const b = await I.st(T.t, 'oldbox1');
      if (b.state === 'gone' || b.view === 'wrong' || b.row !== r.oldbox1) fail('the box: ' + JSON.stringify({ state: b.state, view: b.view, row: b.row }));
      if (v === 11) {
        if (b.state !== 'ok') fail('not bound: ' + b.state);
        await T.t.ev('patchBox("oldbox1", x => { x.row.weight = "4"; x.edited.weight = true; }).then(() => updateRows("oldbox1")).then(() => 1)'); await G.idle(T.t, 60000);
        if (T.sh.row(r.oldbox1)[3] !== '4') fail('its Update did not go: ' + JSON.stringify(T.sh.row(r.oldbox1)));
      }
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
