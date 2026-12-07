// SPEC-HOLD 7.3 A9 (3.8): Delete box and the photo purge on held boxes. The delete confirm warns (a hold in the sheet stays
// red and its card comes back; a hold only on this phone — never sent, or sent with no answer yet — ends with the card).
// A held card deleted comes back at the
// next sheet check, held, and its Release works; deleted again once released, it stays away, and so does one whose hold
// never reached the sheet. A held card whose row the office emptied (GONE) never comes back once deleted: its confirm
// says to release it first and promises nothing of the kind (nor that its row stays in the sheet). "Delete photos…" never deletes the photos of a held box — held on this phone, or held by
// another phone since this phone's last sheet check (the purge's own look-up says so) — and says how many it kept.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_delete_purge';
const row = n => ({ customer: 'PURGE ' + n, tracking: '1Z00000000000090' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [1, 2, 3, 4, 6, 7].map(n => ({ id: 'purgebx' + n, seq: n, row: row(n) })));
    await I.save(T);
    // the delete confirm
    await H.holdTap(T, 'purgebx1');
    const c1 = await T.t.ev(`(S.confirmDel = 'purgebx1', S.expanded.add('purgebx1'), render(), (document.querySelector('[data-id="purgebx1"] .confirm') || {}).textContent || '')`);
    if (!c1.includes('Release it first if the problem is solved: deleting the card doesn’t take the red off. While its row is held, its card comes back.')) fail('held confirm: ' + c1);
    await T.t.ev("S.confirmDel = null, render(), 1");
    await G.seed(T.t, [G.readyBox({ id: 'unsentb5', seq: 5, ok: false, row: Object.assign({ shipper: 'UPS' }, row(5), { weight: '' }) })]);
    await H.idle(T);
    await H.holdTap(T, 'unsentb5');
    const c5 = await T.t.ev(`(S.confirmDel = 'unsentb5', S.expanded.add('unsentb5'), render(), (document.querySelector('[data-id="unsentb5"] .confirm') || {}).textContent || '')`);
    if (!c5.includes('Its hold is only on this phone and ends with it.')) fail('unsent held confirm: ' + c5);
    await T.t.ev("S.confirmDel = null, render(), 1");
    // a held card deleted comes back
    const s1 = await I.st(T.t, 'purgebx1');
    await T.t.ev("deleteBox('purgebx1').then(() => 1)");
    if (await T.t.ev("S.boxes.has('purgebx1')")) fail('the deleted card is still here');
    await I.sync(T); await H.idle(T);
    const back = (await I.cards(T.t, T.day)).find(c => c.rid === s1.rid);
    if (!back) fail('the held card did not come back');
    else {
      await H.openCard(T, back.id);
      const b = await H.app(T.t, back.id);
      if (!b.held || b.card.release !== 'Release hold') fail('the card that came back: ' + JSON.stringify(b.onHold));
      await H.releaseTap(T, back.id);
      if (H.anyRed(T.sh, r.purgebx1) || (await H.app(T.t, back.id)).onHold) fail('release of the card that came back');
      await T.t.ev(`deleteBox(${JSON.stringify(back.id)}).then(() => 1)`);
      await I.sync(T); await H.idle(T);
      if ((await I.cards(T.t, T.day)).some(c => c.rid === s1.rid)) fail('deleted again once released, it came back');
    }
    // a held card whose hold never reached the sheet (no connection), deleted: its row isn't held, so it stays away
    const s6 = await I.st(T.t, 'purgebx6');
    await T.t.ev("HOLD_TRIES = [0, 100, 100, 100], 1");
    T.ctl.hook = async op => (op === 'hold' ? 'ABORT' : undefined);
    await H.holdTap(T, 'purgebx6');
    // (its confirm says so: never "the red stays" or "its card comes back" for a hold the sheet never got)
    const c6 = await T.t.ev(`(S.confirmDel = 'purgebx6', S.expanded.add('purgebx6'), render(), (document.querySelector('[data-id="purgebx6"] .confirm') || {}).textContent || '')`);
    if (!c6.includes('Its hold is only on this phone and ends with it.') || /red off|comes back/.test(c6)) fail('confirm of a hold not in the sheet: ' + c6);
    await T.t.ev("S.confirmDel = null, render(), 1");
    await T.t.ev("deleteBox('purgebx6').then(() => 1)");
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    if ((await I.cards(T.t, T.day)).some(c => c.rid === s6.rid) || H.anyRed(T.sh, r.purgebx6)) fail('a card deleted with a hold only on this phone came back');
    // a held card whose row the office emptied (A:H; its red, note and code stay): GONE + held
    await H.holdTap(T, 'purgebx7');
    T.sh.clearCells(r.purgebx7, 1, 8);
    for (let i = 0; i < 2; i++) { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); }
    const a7 = await H.app(T.t, 'purgebx7');
    if (a7.state !== 'gone' || !a7.held) throw new Error('setup: GONE + held ' + a7.state);
    const c7 = await T.t.ev(`(S.confirmDel = 'purgebx7', S.expanded.add('purgebx7'), render(), (document.querySelector('[data-id="purgebx7"] .confirm') || {}).textContent || '')`);
    if (/comes back|stays in the sheet/.test(c7) || !c7.includes('Its row is no longer in the sheet, but its hold is still on: tap Release hold (above) first. Once the card is deleted, no phone can release it, and a row the office only emptied stays red.')) fail('GONE held confirm: ' + c7);
    await T.t.ev("S.confirmDel = null, render(), 1");
    // the purge
    await T.t.ev("Promise.all(['purgebx2', 'purgebx3', 'purgebx4'].map(id => patchBox(id, x => { x.createdAt = Date.now() - 8 * 86400000; }))).then(() => 1)");
    await H.holdTap(T, 'purgebx2');
    const s4 = await I.st(T.t, 'purgebx4');
    const p2 = G6.device(T.be, '', 'Phone 2');
    if (!T.be.call(H.holdBody(s4.rid, { token: p2.token, expect: T.sh.row(r.purgebx4).slice(0, 7) })).ok) throw new Error('setup: phone 2 hold');
    const n0 = { 2: (await I.st(T.t, 'purgebx2')).photos, 3: (await I.st(T.t, 'purgebx3')).photos, 4: (await I.st(T.t, 'purgebx4')).photos };
    if (!n0[2] || !n0[3] || !n0[4]) throw new Error('setup: photos ' + JSON.stringify(n0));
    await T.t.page.click('#gearBtn'); await T.t.page.click('#purgeBtn'); await T.t.page.click('#purgeBtn');
    await T.t.page.waitForFunction(() => /^Deleted /.test(document.querySelector('#storeInfo').textContent), null, { timeout: 8000 });
    const msg = await T.t.page.textContent('#storeInfo');
    const n1 = { 2: (await I.st(T.t, 'purgebx2')).photos, 3: (await I.st(T.t, 'purgebx3')).photos, 4: (await I.st(T.t, 'purgebx4')).photos };
    if (n1[3] !== 0) fail('the box not held kept its photos: ' + n1[3]);
    if (n1[2] !== n0[2]) fail('photos of the box held here went: ' + n1[2] + '/' + n0[2]);
    if (n1[4] !== n0[4]) fail('photos of the box held by phone 2 went: ' + n1[4] + '/' + n0[4]);
    if (!new RegExp(`Kept ${n0[2] + n0[4]} photos of boxes on hold\\.`).test(msg)) fail('purge message: ' + msg);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
