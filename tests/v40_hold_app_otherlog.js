// SPEC-HOLD 7.3 A12 (3.4, 3.8, 4.5): holds and releases that hadn't reached the sheet when the device is moved to another
// log (MAIN LOG (MBS) → MARC, from another phone). They can't go from here, so they never count in the bar (which goes on
// showing what else waits), and each card says so and what happens: a hold not in MBS yet keeps Release hold and says it
// goes when the phone logs into MBS again; a release waiting says the same (its row there may stay red until then); a
// hold confirmed red in MBS keeps "Release it from a phone that logs into MBS". Release hold on a waiting hold sends
// nothing from here. Moved back to MBS: the waiting hold turns its row red, the waiting releases go (rows back to their
// colors, no record left), and nothing is left waiting.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_otherlog';
const MBS = 'MAIN LOG (MBS)';
const row = n => ({ customer: 'MOVE ' + n, tracking: '1Z00000000000088' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const bar = async () => (await T.t.page.textContent('#sendBtn')).trim();
  const settle = async () => { await I.sync(T); await H.idle(T); await I.sync(T); await H.idle(T); };
  try {
    T = await I.open({ device: '', props: { 'NEXT_ROW:MARC': '100' } });
    I.G6.sepRow(T.be.ss.getSheetByName('MARC'), 99, T.day);
    const r = await I.sendBoxes(T, [1, 2, 3, 4].map(n => ({ id: 'movebx0' + n, seq: n, row: row(n) })));
    await T.t.ev("HOLD_TRIES = [0, 100, 100, 100], 1");   // (after the sends, which load the page again)
    const st = {}; for (const id of Object.keys(r)) st[id] = await I.st(T.t, id);
    await H.holdTap(T, 'movebx02');                       // #2 and #4: red in MBS
    await H.holdTap(T, 'movebx04');
    if (!H.allRed(T.sh, r.movebx02) || !H.allRed(T.sh, r.movebx04)) throw new Error('setup: holds');
    T.ctl.hook = async op => (op === 'hold' ? 'ABORT' : undefined);
    await H.holdTap(T, 'movebx01');                       // #1 and #3: held with no connection
    await H.holdTap(T, 'movebx03');
    await H.releaseTap(T, 'movebx02');                    // #2: released with no connection
    T.ctl.hook = null;
    T.be.call({ op: 'setTab', id: T.dev.id, tab: 'MARC' });   // another phone moves this device to MARC
    await settle();
    // the cards
    const a1 = (await H.openCard(T, 'movebx01'), await H.app(T.t, 'movebx01'));
    if (a1.state !== 'otherlog' || !a1.held || (a1.onHold || {}).due !== 'hold') fail('#1: ' + JSON.stringify([a1.state, a1.onHold]));
    if (!a1.card.panel.includes(`Not in ${MBS} yet, and this phone logs into MARC now: the hold goes when this phone logs into ${MBS} again.`)) fail('#1 panel: ' + a1.card.panel);
    if (a1.card.panel.includes('Release it from a phone')) fail('#1 says to release it from another phone: ' + a1.card.panel);
    if (a1.card.release !== 'Release hold') fail('#1 has no Release hold: ' + JSON.stringify(a1.card.release));
    const a2 = (await H.openCard(T, 'movebx02'), await H.app(T.t, 'movebx02'));
    if (a2.state !== 'otherlog' || a2.held || (a2.onHold || {}).due !== 'release') fail('#2: ' + JSON.stringify([a2.state, a2.onHold]));
    if (!a2.card.text.includes(`Release not in ${MBS} yet, and this phone logs into MARC now: it goes when this phone logs into ${MBS} again. Until then its row there may stay red.`)) fail('#2 text: ' + a2.card.text.slice(0, 300));
    if (/It goes again by itself/.test(a2.card.text)) fail('#2 says it goes by itself');
    const a4 = (await H.openCard(T, 'movebx04'), await H.app(T.t, 'movebx04'));
    if (!a4.held || !a4.card.panel.includes(`Held in ${MBS}. Release it from a phone that logs into ${MBS}.`) || a4.card.release) fail('#4 (red in MBS): ' + a4.card.panel + ' / ' + a4.card.release);
    // the bar: no "holds" it can't send
    const b1 = await bar();
    if (/\bholds?\b/.test(b1)) fail('bar: ' + b1);
    let from = I.mark(T);
    await T.t.ev('retryHoldOps("tap"), retryHoldOps(true), 1'); await H.idle(T);
    if (H.holdOps(T, from).length) fail('hold requests to MBS from a MARC phone: ' + H.holdOps(T, from).length);
    // Release hold on #3 (not in MBS yet): nothing goes from here, the card says when it goes
    from = I.mark(T);
    await H.releaseTap(T, 'movebx03');
    const a3 = (await H.openCard(T, 'movebx03'), await H.app(T.t, 'movebx03'));
    if (H.holdOps(T, from).length || a3.held || (a3.onHold || {}).due !== 'release' || !a3.card.text.includes(`Release not in ${MBS} yet`)) fail('#3 released here: ' + H.holdOps(T, from).length + ' ' + JSON.stringify(a3.onHold));
    if (/\bholds?\b/.test(await bar())) fail('bar after #3: ' + await bar());
    // moved back to MBS
    T.be.call({ op: 'setTab', id: T.dev.id, tab: MBS });
    await settle();
    const b = {}; for (const id of Object.keys(r)) b[id] = await H.app(T.t, id);
    if (!H.allRed(T.sh, r.movebx01) || !b.movebx01.held || (b.movebx01.onHold || {}).due) fail('#1 back in MBS: red ' + H.allRed(T.sh, r.movebx01) + ' ' + JSON.stringify(b.movebx01.onHold));
    if (H.anyRed(T.sh, r.movebx02) || b.movebx02.onHold || H.holdRec(T.be, st.movebx02.rid)) fail('#2 back in MBS: red ' + H.anyRed(T.sh, r.movebx02) + ' ' + JSON.stringify(b.movebx02.onHold));
    if (!/\nRELEASED [^\n]+ · Test phone$/.test(H.noteAt(T.sh, r.movebx02))) fail('#2 note: ' + JSON.stringify(H.noteAt(T.sh, r.movebx02)));
    if (H.anyRed(T.sh, r.movebx03) || b.movebx03.onHold || H.holdRec(T.be, st.movebx03.rid)) fail('#3 back in MBS: ' + JSON.stringify(b.movebx03.onHold));
    if (!H.allRed(T.sh, r.movebx04) || !b.movebx04.held) fail('#4 back in MBS');
    if (/\bholds?\b/.test(await bar())) fail('bar back in MBS: ' + await bar());
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
