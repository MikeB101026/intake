// SPEC-HOLD 2.8 / 3.7 (owner, Dec 9 2026): a held box's row cleared as a whole by the office (its code gone; red and the
// HELD note stay) and another delivery typed into it. Box #3 (not sent, "may already be in the sheet") "Already in the
// sheet: attach…" onto it, and box #4 (not sent) Send
// → the repeat bar's "mark as sent" onto the other: both refused — the card says "This row is still held for another box
// — release that hold first." — and nothing is un-held (the rows stay red, the holds stay). Once the held boxes are
// released, the same Attach and "mark as sent" work, and the rows are not red.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_attach_other';
const row = n => ({ customer: 'OTHERHELD ' + n, tracking: '1Z00000000000099' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
const C7 = n => [row(n).customer, row(n).tracking, '1', '4', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)'];
const SAY = 'This row is still held for another box — release that hold first.';
(async () => {
  let ok = true, why = '', T, step = 'setup';
  const fail = m => { ok = false; why += m + '; '; };
  const look = async () => { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); };
  const markSent = async id => {
    await I.tap(T, id, 'send1'); await T.t.page.waitForTimeout(500);
    const btn = await T.t.page.$('#plan [data-adopt="0"]');
    if (!btn) return false;
    await btn.click(); await T.t.page.waitForTimeout(800); await H.idle(T); return true;
  };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [1, 2].map(n => ({ id: 'othheld' + n, seq: n, row: row(n) })));
    await G.seed(T.t, [3, 4].map(n => G.readyBox({ id: 'othheld' + n, seq: n, row: Object.assign({ shipper: 'UPS' }, row(n)) })));
    await T.t.ev("patchBox('othheld3', x => { x.mayBeIn = 'Look for it in the sheet first.'; }).then(() => 1)");
    const st = {};
    for (const id of ['othheld1', 'othheld2']) { st[id] = await I.st(T.t, id); await H.holdTap(T, id); }
    if (!H.allRed(T.sh, r.othheld1) || !H.allRed(T.sh, r.othheld2)) throw new Error('setup: holds');
    const at3 = r.othheld1, at4 = r.othheld2;
    T.sh.clearCells(at3, 1, 63); G6.boxRow(T.sh, at3, T.day, C7(3));   // #1's held row cleared as a whole, #3's delivery typed in
    T.sh.clearCells(at4, 1, 63); G6.boxRow(T.sh, at4, T.day, C7(4));   // #2's: #4's delivery
    for (let i = 0; i < 2; i++) await look();
    // refused
    step = '#3 attach';
    await I.tap(T, 'othheld3', 'attach');
    await I.tap(T, 'othheld3', 'attach-row', { row: at3 }); await H.idle(T);
    const n3 = await H.notice(T.t), a3 = await H.app(T.t, 'othheld3');
    if (!n3.includes(SAY) || a3.row || T.sh.id(at3)) fail(`#3 attach: notice ${JSON.stringify(n3)} row ${a3.row} code ${T.sh.id(at3)}`);
    step = '#4 mark as sent';
    if (!(await markSent('othheld4'))) fail('#4: no "mark as sent" on the repeat bar');
    const n4 = await H.notice(T.t), a4 = await H.app(T.t, 'othheld4');
    if (!n4.includes(SAY) || a4.row || T.sh.id(at4)) fail(`#4 mark as sent: notice ${JSON.stringify(n4)} row ${a4.row} code ${T.sh.id(at4)}`);
    await T.t.ev('(S.plan = null, renderPlan(), 1)');
    for (const id of ['othheld1', 'othheld2']) if (!H.holdRec(T.be, st[id].rid) || !(await H.app(T.t, id)).held) fail(`${id}: its hold was ended`);
    if (!H.allRed(T.sh, at3) || !H.allRed(T.sh, at4)) fail('the held rows are not red any more');
    step = 'release';
    // released: the same Attach / mark as sent work
    for (const id of ['othheld1', 'othheld2']) await H.releaseTap(T, id);
    await look();
    if (H.anyRed(T.sh, at3) || H.anyRed(T.sh, at4) || H.holdProps(T.be).length) fail('released: rows red ' + H.anyRed(T.sh, at3) + ' ' + H.anyRed(T.sh, at4) + ' records ' + H.holdProps(T.be).join(', '));
    step = '#3 attach after the release';
    await I.tap(T, 'othheld3', 'attach');
    await I.tap(T, 'othheld3', 'attach-row', { row: at3 }); await H.idle(T); await look();
    const b3 = await H.app(T.t, 'othheld3');
    if (+b3.row !== at3 || T.sh.id(at3) !== b3.rid || b3.state !== 'ok') fail(`#3 attach after the release: row ${b3.row} state ${b3.state} code ${T.sh.id(at3)}`);
    step = '#4 after the release';
    if (!(await markSent('othheld4'))) fail('#4 after the release: no "mark as sent"');
    await look();
    const b4 = await H.app(T.t, 'othheld4');
    if (+b4.row !== at4 || T.sh.id(at4) !== b4.rid) fail(`#4 mark as sent after the release: row ${b4.row} code ${T.sh.id(at4)}`);
    if (H.anyRed(T.sh, at3) || H.anyRed(T.sh, at4)) fail('rows red after the attach');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception at ' + step + ': ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
