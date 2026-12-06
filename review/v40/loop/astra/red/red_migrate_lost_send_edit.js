// Upgrade of a phone that holds a send whose answer got lost (found by running the old apps, then this one on their
// storage). The old app sent a box; the row went into the sheet but the answer never reached the phone ("No connection to
// the backend"). The operator then corrects the box's tracking on its card (a misread digit) — the row in the sheet still
// has the tracking that was sent. The phone gets the update to this app and the operator taps Send.
//   1) the app before box codes (c75b5d6, the owner's test phone today) on the live backend v10: that app kept what the
//      try sent (sendTry.cells) and found its row again ("already in the sheet at row 100 — marked as sent").
//   2) app v39 (what the phones run) on v10.
// Expected (SPEC-8 3.3 "Holds for the operator": a try made below v11 that the repeat check can't find again is held with
// "may already be in the sheet … OK sends it as a new row"; RULES.md: nothing may write a sheet row twice): the box is
// not written a second time unless the operator says so — here every question the app asks is answered "no".
// Today: the migration drops what the old try sent, the changed tracking is no repeat, and a second row is written
// without a word.
const M = require('./redlib_migrate.js');
const NAME = 'red_migrate_lost_send_edit';
async function part(app, fail) {
  let T;
  try {
    T = await M.open({ app, v: 10 });
    T.ctl.lose.append = 1;                                          // the row is written, its answer is lost on the way
    const a = await M.shoot(T, ['L1', 'A'], { customer: 'ANNA ONE', tracking: '1Z0000000000000A01' });
    if (!await M.send(T)) throw new Error(`setup (${app}): the bar offers no Send`);
    const b0 = await M.box(T, a);
    if (M.rowsOf(T.W.sh, 'ANNA ONE').length !== 1 || b0.sheetRow || !b0.sendTry) throw new Error(`setup (${app}): the lost send: rows ${M.rowsOf(T.W.sh, 'ANNA ONE')}, box ${JSON.stringify({ row: b0.sheetRow, sendTry: b0.sendTry })}`);
    await M.edit(T, a, 'tr', '1Z0000000000000A07');                   // the operator corrects the tracking on the card
    if ((await M.box(T, a)).row.tracking !== '1Z0000000000000A07') throw new Error(`setup (${app}): the tracking was not changed`);
    await M.load(T, 'v40');                                          // the update arrives
    const asked = [];
    T.t.page.on('dialog', d => { asked.push(d.message()); d.dismiss().catch(() => {}); });   // "OK sends it as a new row": no
    await M.send(T);                                                // the bar's Send, if it offers one
    await M.idle(T, 30000);
    const rows = M.rowsOf(T.W.sh, 'ANNA ONE');
    if (rows.length !== 1) fail(`${app} → v40: the box is in the sheet twice (rows ${rows.join(' and ')}: ${rows.map(r => T.W.sh.row(r)[1]).join(' / ')}), the operator was asked ${asked.length ? JSON.stringify(asked) : 'nothing'}`);
    if (M.pageErrors(T).length) fail(`${app}: page errors ` + JSON.stringify(M.pageErrors(T)));
  } catch (e) { fail(`${app}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
}
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  await part('r7', fail);
  await part('v39', fail);
  M.report(NAME, ok, why);
})();
