// SPEC-HOLD 7.3 A13 (3.6, 3.7): a held box whose row the office deleted (or emptied, its code kept) stays held on this
// phone, GONE, while the sheet still has its hold — through every sheet check. Released on another phone meanwhile, the
// next sheet check that looks for its code (locate: noRowHold, or the emptied row's own hold) lets go of it here too, so
// "Send as a new row" (after a change made on it) writes a plain row: no red, no HELD note, no hold request.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_gone_released';
const row = n => ({ customer: 'GONE ' + n, tracking: '1Z00000000000066' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const look = async () => { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [1, 2, 3].map(n => ({ id: 'gonerel' + n, seq: n, row: row(n) })));
    const st = {}; for (const id of Object.keys(r)) st[id] = await I.st(T.t, id);
    await H.holdTap(T, 'gonerel1');
    await H.holdTap(T, 'gonerel2');
    const k1 = (await H.app(T.t, 'gonerel1')).onHold.k, k2 = (await H.app(T.t, 'gonerel2')).onHold.k;
    T.sh.clearCells(r.gonerel2, 1, 7);                    // the office empties #2's row (its code stays) and deletes #1's
    T.sh.deleteRows(r.gonerel1, 1);
    for (let i = 0; i < 2; i++) await look();
    for (const id of ['gonerel1', 'gonerel2']) {
      const a = await H.app(T.t, id);
      if (a.state !== 'gone' || !a.held) fail(`${id} while the sheet still holds it: ${a.state} ${JSON.stringify(a.onHold)}`);
    }
    // phone 2 releases both
    const P2 = G6.device(T.be, '', 'Phone 2');
    const rel1 = T.be.call(H.relBody(st.gonerel1.rid, { token: P2.token, key: k1, expect: st.gonerel1.acc }));
    const rel2 = T.be.call(H.relBody(st.gonerel2.rid, { token: P2.token, key: k2, expect: st.gonerel2.acc }));
    if (!rel1.ok || !rel1.noRow || !rel2.ok || H.holdRec(T.be, st.gonerel1.rid) || H.holdRec(T.be, st.gonerel2.rid)) throw new Error('setup: phone 2 release ' + JSON.stringify([rel1, rel2]));
    await look();
    for (const id of ['gonerel1', 'gonerel2']) {
      const a = await H.app(T.t, id);
      if (a.state !== 'gone' || a.held || a.onHold || /\bonhold\b/.test(a.card.cls)) fail(`${id} after phone 2's release: ${a.state} ${JSON.stringify(a.onHold)}`);
    }
    // nothing of #1 waits now (its photos are saved): its card only says its row is gone. A change made on it, and then
    // "Send as a new row": a plain row
    await H.openCard(T, 'gonerel1');
    if (!(await H.app(T.t, 'gonerel1')).card.text.includes('Its row is no longer in the sheet')) fail('#1 card: ' + (await H.app(T.t, 'gonerel1')).card.text.slice(0, 200));
    await T.t.page.fill('[data-id="gonerel1"] [data-field="weight"]', '5'); await T.t.page.press('[data-id="gonerel1"] [data-field="weight"]', 'Tab');
    await T.t.page.waitForTimeout(300); await H.idle(T);
    const from = I.mark(T);
    await I.tap(T, 'gonerel1', 'resend'); await H.idle(T); await I.sync(T); await H.idle(T);
    const n1 = await I.st(T.t, 'gonerel1');
    if (!n1.row || H.anyRed(T.sh, n1.row) || /HELD/.test(H.noteAt(T.sh, n1.row) || '') || H.holdOps(T, from).length || (await H.app(T.t, 'gonerel1')).held) fail('Send as a new row: row ' + n1.row + ' red ' + (n1.row && H.anyRed(T.sh, n1.row)) + ' holds ' + H.holdOps(T, from).length);
    // a box held here whose row was deleted and whose hold nobody released stays held (another box: #3)
    await H.holdTap(T, 'gonerel3');
    T.sh.deleteRows(T.sh.findRows((x, n) => T.sh.id(n) === st.gonerel3.rid)[0], 1);
    for (let i = 0; i < 2; i++) await look();
    const a3 = await H.app(T.t, 'gonerel3');
    if (a3.state !== 'gone' || !a3.held || !H.holdRec(T.be, st.gonerel3.rid)) fail('#3 (still held in the sheet): ' + a3.state + ' ' + JSON.stringify(a3.onHold));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
