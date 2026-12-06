// ROWS (recheck 4 item 23; box codes, v40 fix 8): a box of yesterday whose photo save failed (no signal at closing) has its
// row moved by a row inserted by hand overnight; the phone is on today, and that day's sheet check never runs (blocked
// here). Its photos are saved by its code at its row as it is now — no sheet check of its day is needed (v40 before: every
// retry went to the old row number and was refused, all day). A box of today in the same state works the same.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_other_day';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const y = G.daysAgo(1);
    T = await I.open({ day: y, sep: 400 });
    await T.t.ev(`(S.day = ${JSON.stringify(y)}, render(), 1)`);
    const r = await I.sendBoxes(T, [{ id: 'yestbox', day: y, row: { customer: 'YVES', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'Y (1 TOTAL)' } },
      { id: 'todaybox', row: { customer: 'TARA', tracking: 'DELIVERED BY ACME', weight: '4', contents: 'T (1 TOTAL)' } }], { holdPhotos: true });   // (one Send: both days)
    const Y0 = r.yestbox, T0 = r.todaybox;
    if (!Y0 || !(T0 > Y0)) throw new Error('setup: rows ' + JSON.stringify(r));
    // overnight: a row inserted above each; yesterday's sheet check is blocked
    T.sh.insertRowsBefore(T0, 1); T.sh.insertRowsBefore(Y0, 1);
    T.ctl.hook = (op, body) => (op === 'dayRows' && body.day === y ? 'ABORT' : undefined);
    await T.t.ev(`(S.day = ${JSON.stringify(G.today())}, render(), 1)`);
    await G.reload(T.t); await I.save(T);
    const yb = await I.st(T.t, 'yestbox'), tb = await I.st(T.t, 'todaybox');
    if (!yb.linked || I.linksAt(T.sh, Y0 + 1).length !== 2 || yb.row !== Y0 + 1) fail('yesterday\'s box: ' + JSON.stringify({ linked: yb.linked, row: yb.row, links: I.linksAt(T.sh, Y0 + 1) }));
    if (!tb.linked || I.linksAt(T.sh, T0 + 2).length !== 2) fail('today\'s box: ' + JSON.stringify({ linked: tb.linked, row: tb.row }));
    if (I.linksAt(T.sh, Y0).length || I.linksAt(T.sh, T0 + 1).length) fail('links on the inserted rows');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
