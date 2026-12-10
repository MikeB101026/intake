// ROWS (box codes, v40 fix 8): Update from one card writes that box's row only (by its code), never another dirty box;
// the bottom bar's Update writes every changed card of the day, each by its own code. A hand edit that conflicts with a
// card's change is shown with both values before anything is written.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_app';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'alicebox', row: { customer: 'ALICE NORTH', tracking: '1Z1111111111111111', weight: '10', contents: 'SHOES (1 TOTAL)' } },
      { id: 'bobbox1', row: { customer: 'BOB SOUTH', tracking: '1Z2222222222222222', weight: '20', contents: 'HATS (1 TOTAL)' } }]);
    await I.settle(T);
    await T.t.ev('Promise.all([patchBox("alicebox", x => { x.row.weight = "11"; x.edited.weight = true; }), patchBox("bobbox1", x => { x.row.weight = "21"; x.edited.weight = true; })]).then(() => 1)');
    await I.tap(T, 'alicebox', 'upd');
    if (T.sh.row(r.alicebox)[3] !== '11' || T.sh.row(r.bobbox1)[3] !== '20') fail('the card\'s Update: ' + JSON.stringify([T.sh.row(r.alicebox)[3], T.sh.row(r.bobbox1)[3]]));
    // a hand edit conflicting with the card's change: both values shown first
    T.sh.set(r.bobbox1, 4, 25);
    const asked = [];
    T.t.page.once('dialog', d => { asked.push(d.message()); d.accept().catch(() => {}); });
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);
    if (!asked.length || !/As sent: 20/.test(asked[0]) || !/On card: 21/.test(asked[0]) || !/In sheet now: 25/.test(asked[0])) fail('conflict prompt: ' + JSON.stringify(asked));
    if (T.sh.row(r.bobbox1)[3] !== '21') fail('the bar\'s Update after OK: ' + T.sh.row(r.bobbox1)[3]);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
