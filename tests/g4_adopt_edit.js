// F20 (box codes, v40 fix 8): a send whose row went in but whose answer was lost; the operator then corrects the weight
// (9 → 12) before the row is found again — by the 30-s sync, by its code (A), or by tapping Send again, the backend's
// "again" (B). The box then shows "Changed" (the sheet still says 9) and Update writes 12. Meanwhile the office fixed the
// customer's spelling in that row: that fix is taken over, never written back.
// (v37 noted the corrected values as what the sheet held: "✓ Row", no Update, and the next sync put 9 back.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'g4_adopt_edit';
(async () => {
  let ok = true, why = '';
  for (const how of ['sync', 'send']) {
    const fail = m => { ok = false; why += `${how}: ${m}; `; };
    let T;
    try {
      T = await I.open();
      await G.seed(T.t, [G.readyBox({ id: 'boxf20', row: { customer: 'JOHN SMTIH', tracking: 'TBA111111111111', weight: '9', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
      T.ctl.lose = { append: 1 };
      await T.t.ev('planSend([S.boxes.get("boxf20")]).then(() => 1)'); await G.idle(T.t, 60000);
      const n = T.sh.findRows(x => x[1] === 'TBA111111111111')[0];
      if (!n || (await I.st(T.t, 'boxf20')).row) throw new Error('setup: ' + n);
      T.sh.set(n, 1, 'JOHN SMITH');                          // the office fixes the name
      await T.t.ev('patchBox("boxf20", x => { x.row.weight = "12"; x.edited.weight = true; }).then(() => 1)');
      if (how === 'sync') await I.sync(T); else { await T.t.ev('planSend([S.boxes.get("boxf20")]).then(() => 1)'); await G.idle(T.t, 60000); }
      const b = await I.st(T.t, 'boxf20');
      if (b.row !== n || b.view !== 'dirty' || b.w !== '12' || b.c !== 'JOHN SMITH') fail('found: ' + JSON.stringify({ row: b.row, view: b.view, w: b.w, c: b.c }));
      await T.t.ev('updateRows("boxf20").then(() => 1)'); await G.idle(T.t, 60000);
      if (T.sh.row(n)[3] !== '12' || T.sh.row(n)[0] !== 'JOHN SMITH' || T.sh.findRows(x => x[1] === 'TBA111111111111').length !== 1) fail('after Update: ' + JSON.stringify(T.sh.row(n)));
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
