// RED (ui lens, round 8): the office fixes a row of THIS phone's own box — it must stay one card.
//   The backend is below "v11 with box codes" (WAIT: today's live v10, or v11 before setup()). The operator sends a box
//   with a real UPS number (row 100); in WAIT its photos stay on the phone. The office fixes its weight in the sheet by
//   hand (4 → 9), everyday office work. Expected: the phone still shows that box ONCE — one card for row 100, and the
//   day's line counts 1 box (v39 on v10 takes the office's fix into the box's own card; SPEC-8 P4: the sheet check only
//   updates what the screen shows; 3.4 step 5 hides the rows of this phone's own boxes sent before codes).
//   Then box codes come on (setup()). The phone's own box is "CONFIRM ITS ROW" ([This is its row…]: its photos wait for
//   that tap). Expected: its row 100 stays its row to confirm — nothing on this phone takes it first.
// Today: syncWait (and syncIds step 5 after the upgrade) hides a row without a code only while it equals the box's sent
// cells exactly, so the fixed row comes in as a second card, "typed in sheet" (WEAK ONE … 9 lb) beside the box's own
// card (6 lb): "2 boxes · 15 lb · 2 in sheet" for one row. With codes on, that second card is a typed card: the
// operator's first change on it (here the shipper typed in) claims row 100 for it, so the phone's own box loses its row —
// [This is its row…] no longer lists it, and the box's photos can never be saved (only Delete card is left).
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_own_row_second_card';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open({ v: '11off' });                 // WAIT (v11 deployed, setup() not run yet; live v10 behaves the same)
    const t = T.t;
    const r = await I.sendBoxes(T, [{ id: 'ownupsbox', row: { customer: 'WEAK ONE', tracking: '1Z999AA10123456784', weight: '4', contents: 'W (1 TOTAL)' } }]);
    await I.settle(T);
    const s0 = await I.st(t, 'ownupsbox');
    if (s0.row !== 100 || s0.linked || s0.state !== 'legacy') throw new Error('setup: the box after its send: ' + JSON.stringify({ row: s0.row, linked: s0.linked, state: s0.state }));
    T.sh.set(r.ownupsbox, 4, 9);                      // the office fixes the weight
    await I.settle(T);
    const onRow = async () => (await I.cards(t)).filter(c => c.row === 100);
    const stats = () => t.page.evaluate(() => document.querySelector('#dayStats').textContent.trim());
    let c1 = await onRow();
    if (c1.length !== 1) fail(`WAIT: after the office fixed the weight of this phone's own box, row 100 is shown by ${c1.length} cards (${c1.map(c => `${c.imported ? 'a typed card' : 'the box'} ${c.w} lb`).join(', ')}); the day line says “${await stats()}”`);
    // box codes come on
    T.be.setup();
    await t.ev('waitPing(true), 1');
    await I.L.waitFor(t, 'idMode()', 10000);
    await G.idle(t, 60000); await I.settle(T);
    c1 = await onRow();
    const second = c1.find(c => c.id !== 'ownupsbox');
    if (second) {                                     // the operator types the shipper on that card (any first change)
      await t.ev(`(S.expanded.add(${JSON.stringify(second.id)}), render(), 1)`);
      await t.page.fill(`[id="sh-${second.id}"]`, 'UPS GROUND'); await t.page.keyboard.press('Tab');
      await t.page.waitForTimeout(1500); await G.idle(t, 30000); await I.settle(T);
    }
    await I.tap(T, 'ownupsbox', 'attach');
    await I.L.waitFor(t, `!!S.attach && S.attach.id === 'ownupsbox' && !S.attach.loading`, 15000);   // the day's rows are read
    await t.ev('render(), 1'); await t.page.waitForTimeout(200);
    const rows = await t.page.$$eval('[data-id="ownupsbox"] [data-act="attach-row"]', els => els.map(e => +e.dataset.row));
    const own = await I.st(t, 'ownupsbox');
    if (own.state !== 'ok' && !rows.includes(100)) fail(`with box codes on, this phone's own box (${own.state}, ${own.photos} photos waiting) can no longer be given its row: [This is its row…] lists ${rows.length ? 'rows ' + rows.join(', ') : 'no row'}, row 100 now carries ${T.sh.id(100) ? 'the code of the second card (' + T.sh.id(100) + ')' : 'no code'}`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
