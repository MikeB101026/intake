// SPEC-HOLD 3.3 (fix round 3, 9 Dec 2026): Hold box on an unsent box the operator decides about. Auto-send found a repeat
// and left it for the operator (heldTrk, kept on the phone: here after a restart), or a send found it may already be in
// the sheet (mayBeIn: "Already in the sheet: attach…"). Such a box never goes in by itself (holdSends), so its hold gets
// no send of its own and the notice says it goes in red when the operator sends it — never "…once it is ready". Nothing
// is sent by itself; Send to sheet (a tap) is then the hold's send.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_decides';
const box = (id, seq) => G.readyBox({ id, seq, row: { customer: 'DECIDES ' + seq, tracking: '1Z00000000000096' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    await G.seed(T.t, [box('decides1', 1), box('decides2', 2)]);
    await H.idle(T);
    // #1 heldTrk (as auto-send's repeat check leaves it), kept across a restart; #2 mayBeIn (as a send left it)
    await T.t.ev("patchBox('decides1', x => { x.heldTrk = alnum(x.row.tracking); }).then(() => patchBox('decides2', x => { x.mayBeIn = 'Look for it in the sheet first.'; })).then(() => 1)");
    await G.reload(T.t); await H.idle(T);
    const from = I.mark(T);
    for (const [id, what] of [['decides1', '#1 heldTrk'], ['decides2', '#2 mayBeIn']]) {
      await H.holdTap(T, id);
      const n = await H.notice(T.t), a = await H.app(T.t, id);
      if (!/on hold on this phone\. It goes into the sheet in red when you send it\./.test(n)) fail(`${what}: notice ${JSON.stringify(n)}`);
      if (!a.held || (a.onHold && a.onHold.send != null)) fail(`${what}: hold ${JSON.stringify(a.onHold)}`);
    }
    for (let i = 0; i < 2; i++) { await I.sync(T); await H.idle(T); }
    if (I.writes(T, from).length) fail('sent by itself: ' + JSON.stringify(I.writes(T, from).map(b => b.op)));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
