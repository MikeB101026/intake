// SPEC-HOLD 7.3 A7 (2.9): a backend that can't hold. (a) The live v10: the card is red and says the sheet can't show holds
// until the backend is updated; no hold request; the row gets no red and no note; Release ends it on the phone with no
// request. (b) v11 before setup() (codes off): the same; once setup() turns codes on, the next sheet check sees it, the
// box finds its row by its tracking, and the hold goes: the row turns red. (c) v11 with codes but before holds (the
// branch's base, 7c4065d): no hold request; the card stays held through 3 sheet checks; a hold forced through is refused
// ("Unknown request.") and only the hold flag goes off — box codes stay on (photos still save).
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_old_backends';
const WAIT = 'Kept on this phone: the sheet can’t show holds until the backend is updated.';
const row = n => ({ customer: 'OLD ' + n, tracking: '1Z00000000000070' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const check = async (what, id) => {
    const from = I.mark(T), R = (await I.sendBoxes(T, [{ id, row: row(1) }]))[id];
    await H.holdTap(T, id);
    const c = await H.app(T.t, id);
    if (!c.held || !c.card.panel.includes(WAIT)) fail(`${what}: card ${c.held} ${c.card.panel.slice(0, 160)}`);
    if (H.holdOps(T, from).length) fail(`${what}: a hold request went`);
    if (H.anyRed(T.sh, R) || H.noteAt(T.sh, R)) fail(`${what}: row ${R} got red or a note`);
    return R;
  };
  try {
    // (a) v10
    T = await I.open({ v: 10 });
    await check('(a) v10', 'oldbox10');
    let from = I.mark(T);
    await H.releaseTap(T, 'oldbox10');
    if (H.holdOps(T, from).length || (await H.app(T.t, 'oldbox10')).onHold) fail('(a) release: ' + H.holdOps(T, from).length);
    await T.t.close(); T = null;
    // (b) v11, codes off; then setup()
    T = await I.open({ v: '11off' });
    const R = await check('(b) 11off', 'oldbox11');
    T.be.setup();
    await I.sync(T); await H.idle(T); await I.sync(T); await H.idle(T);
    if (!H.allRed(T.sh, R) || !(await I.st(T.t, 'oldbox11')).rid) fail('(b) after setup(): red ' + H.allRed(T.sh, R) + ' rid ' + (await I.st(T.t, 'oldbox11')).rid);
    await T.t.close(); T = null;
    // (c) v11 before holds
    T = await I.open({ src: G6.gitShow('7c4065d:backend/Code.gs') });
    await check('(c) 7c4065d', 'oldboxc1');
    from = I.mark(T);
    for (let i = 0; i < 3; i++) { await I.sync(T); await H.idle(T); }
    if (!(await H.app(T.t, 'oldboxc1')).held || H.holdOps(T, from).length) fail('(c) through 3 sheet checks');
    await T.t.ev("S.hold = 1, queueHoldOp('oldboxc1'), 1");
    await H.idle(T);
    const flags = await T.t.ev('JSON.stringify({ hold: S.hold, ids: S.ids })').then(JSON.parse);
    if (H.holdOps(T, from).length !== 1 || flags.hold !== 0 || flags.ids !== 1) fail('(c) forced hold: ' + JSON.stringify(flags) + ' requests ' + H.holdOps(T, from).length);
    if (!(await H.app(T.t, 'oldboxc1')).held) fail('(c) the card let go after the refusal');
    // Release of that hold, kept on this phone only: it ends here, with no request
    from = I.mark(T);
    await H.releaseTap(T, 'oldboxc1');
    if (H.holdOps(T, from).length || (await H.app(T.t, 'oldboxc1')).onHold) fail('(c) release of a hold kept on this phone: ' + H.holdOps(T, from).length + ' ' + JSON.stringify((await H.app(T.t, 'oldboxc1')).onHold));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
