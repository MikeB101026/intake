// SPEC-HOLD 3.8 / 4.5 (fix round 3, 9 Dec 2026): the delete confirm of a GONE held card whose hold the backend already
// ended (re-keyed: it goes to the box's next row under a new key). Its row the office emptied; "Send as a new row" found a
// repeat — the fresh append took its code, and its hold, off the emptied row (NOT HELD, colors back) — and the operator
// tapped Skip. Nothing of the hold is in the sheet now, so the confirm says the hold is only on this phone and ends with
// it — not "tap Release hold first… no phone can release it… stays red". Deleted: no red, no hold record left.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_rekey_delete';
const row = n => ({ customer: 'REKEYDEL ' + n, tracking: '1Z00000000000095' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const look = async () => { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'rekeydl1', seq: 1, row: row(1) }]);
    const st = await I.st(T.t, 'rekeydl1');
    await H.holdTap(T, 'rekeydl1');
    T.sh.clearCells(r.rekeydl1, 1, 8);                       // emptied: red, note and code stay
    for (let i = 0; i < 2; i++) await look();
    I.other(T, { id: 'otherrkd1', cells: [row(1).customer, row(1).tracking, '1', '4', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], photo: false });
    await I.tap(T, 'rekeydl1', 'resend'); await T.t.page.waitForTimeout(500);
    if (!(await T.t.ev("!!S.plan && !document.querySelector('#plan').hidden"))) throw new Error('setup: no repeat bar');
    await T.t.page.click('#planSkip'); await T.t.page.waitForTimeout(500); await H.idle(T);
    for (let i = 0; i < 2; i++) await look();
    const a = await H.app(T.t, 'rekeydl1');
    if (a.state !== 'gone' || !a.held || !(a.onHold || {}).rekey) throw new Error('setup: not a re-keyed GONE hold ' + a.state + ' ' + JSON.stringify(a.onHold));
    if (H.anyRed(T.sh, r.rekeydl1) || H.holdRec(T.be, st.rid)) throw new Error('setup: the backend did not end the old hold');
    const c = await T.t.ev(`(S.confirmDel = 'rekeydl1', S.expanded.add('rekeydl1'), render(), (document.querySelector('[data-id="rekeydl1"] .confirm') || {}).textContent || '')`);
    if (!c.includes('Its hold is only on this phone and ends with it.') || /Release hold|no phone can|stays red|comes back/.test(c)) fail('confirm: ' + c);
    await T.t.page.click('[data-id="rekeydl1"] [data-act="del-yes"]'); await T.t.page.waitForTimeout(300); await H.idle(T);
    for (let i = 0; i < 2; i++) await look();
    if (await T.t.ev("S.boxes.has('rekeydl1')")) fail('the card was not deleted');
    if (H.anyRed(T.sh, r.rekeydl1) || H.holdProps(T.be).length) fail('after delete: red ' + H.anyRed(T.sh, r.rekeydl1) + ' records ' + H.holdProps(T.be).join(', '));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
