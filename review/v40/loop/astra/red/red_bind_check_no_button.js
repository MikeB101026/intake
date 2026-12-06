// RED (bind): a vendor-name box (no real tracking number) is sent and its photos are saved: Drive confirmed them and they
// are linked in the row that carries the box's code. Then the office fixes the weight in that row by hand — everyday
// office work. Nothing of the box is waiting. The sheet check puts the box into CHECK (any A–G change pauses a
// vendor-name box) — and there it stays for good: with nothing waiting the card shows only the muted line "Row 100
// changed in the sheet (weight)." and NO button; later sheet checks and a reload change nothing.
// Expected (the lens question "can a gate stay shut forever with no button to open it?"; spec criterion 3: a weak box
// costs "one tap, only if something is still waiting"; the gate "pauses only boxes that have something to write";
// DECISIONS.md: old photos are cleared by hand in Settings): the operator can get the box back to 'ok' with what its
// card offers (or it never left 'ok'), and the Settings purge a week later clears its Drive-confirmed photos.
// Today: no way back to 'ok' from the card, and "Delete photos of boxes already in the sheet" silently keeps this
// box's photos on the phone for ever ("Deleted 0 photos." — no word about the ones kept).
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'red_bind_check_no_button';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'weakbox1', row: { customer: 'ACME', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' } }]);
    await I.settle(T);
    const row = r.weakbox1, s0 = await I.st(T.t, 'weakbox1');
    if (s0.state !== 'ok' || !s0.linked || s0.savedIds.length !== 2 || s0.rowLinkIds.length !== 2 || I.linksAt(T.sh, row).length !== 2) throw new Error('setup: sent and saved ' + JSON.stringify({ state: s0.state, linked: s0.linked, saved: s0.savedIds.length, links: s0.rowLinkIds.length }));
    T.sh.set(row, 4, 32);                                                  // the office fixes the weight
    await I.settle(T); await I.settle(T);
    const text = ((await I.cardText(T.t, 'weakbox1')).match(/Row \d+ (was )?changed in the sheet[^.]*\./) || [''])[0];
    // everything the card offers to accept the row as it is: [Still this box], if it is there
    const still = await T.t.ev(`!!document.querySelector('[data-id="weakbox1"] [data-act="still"]')`);
    if (still) { await I.tap(T, 'weakbox1', 'still'); await I.settle(T); }
    const s1 = await I.st(T.t, 'weakbox1');
    if (s1.state !== 'ok') fail(`the box is '${s1.state}' with nothing waiting and its card offers no button to accept the row (it says only: "${text}")`);
    if (I.linksAt(T.sh, row).length !== 2 || T.sh.id(row) !== s1.rid) throw new Error('setup: the row still carries the code and both links');
    // a week later: Settings → Delete photos of boxes already in the sheet (tap again to confirm)
    await T.t.ev(`(b => { b.createdAt = Date.now() - 8 * 86400000; return putBox(b).then(() => 1); })(S.boxes.get('weakbox1'))`);
    await T.t.page.click('#gearBtn'); await T.t.page.click('#purgeBtn'); await T.t.page.click('#purgeBtn');
    await L.waitFor(T.t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const said = await T.t.ev('document.querySelector("#storeInfo").textContent'), s2 = await I.st(T.t, 'weakbox1');
    if (s2.photos !== 0) fail(`a week later the Settings purge left its ${s2.photos} Drive-confirmed photos on the phone and said only: "${said}"`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).filter(e => !/Failed to load resource/.test(e)).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
