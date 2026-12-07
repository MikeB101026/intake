// SPEC-HOLD 7.3 A4 (3.4): the phone keeps the hold first, the sheet follows. (a) No connection: the card is red at the
// tap and says the sheet isn't red yet; one notice; after its tries the bar counts it; the next sheet check that
// answers sends it (the row turns red) and the bar lets go. (b) A hold written whose answer was lost: its retry is
// "again" — one HELD block. (c) A release whose answer was lost: the next sheet check (no hold on the row) ends
// "Releasing…", with no second RELEASED line. (d) Held before it was sent, the send finds no connection: the hold's send
// is kept, and the next sheet check sends it in red. (e) A hold that failed 5 times (a 32-minute wait) goes at once when a
// sheet check answers; one the backend refused keeps its wait. (f) A release with no connection: the bar counts it, and
// its tap opens that card in the day's list (not the "held" filter, which would hide it).
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_offline';
const row = (n, o = {}) => Object.assign({ customer: 'OFFLINE ' + n, tracking: '1Z00000000000040' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' }, o);
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const quick = () => T.t.ev("typeof HOLD_TRIES !== 'undefined' && (HOLD_TRIES = [0, 100, 100, 100]), 1");
  const bar = async () => (await T.t.page.textContent('#sendBtn')).trim();
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [1, 2, 3, 5, 6].map(n => ({ id: 'offbox0' + n, seq: n, row: row(n) })));
    await quick();
    // (a) no connection
    T.ctl.hook = async op => (op === 'hold' ? 'ABORT' : undefined);
    let from = I.mark(T);
    await H.holdTap(T, 'offbox01');
    const a = await H.app(T.t, 'offbox01');
    if (!a.held || !a.card.panel.includes('Not in the sheet yet')) fail('(a) card: ' + a.card.panel);
    const n1 = await H.notice(T.t);
    if (!n1.startsWith(`Box #1 is on hold on this phone, but row ${r.offbox01} couldn’t turn red yet (`) || !n1.includes('It tries again by itself.')) fail('(a) notice: ' + n1);
    if (H.holdOps(T, from).length !== 4) fail('(a) tries: ' + H.holdOps(T, from).length);
    if (await bar() !== '1 hold not in the sheet yet — tap to see') fail('(a) bar: ' + await bar());
    if (H.anyRed(T.sh, r.offbox01)) fail('(a) red without a connection?');
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    if (!H.allRed(T.sh, r.offbox01)) fail('(a) not red after the sheet check answered');
    if (/hold/.test(await bar())) fail('(a) bar still: ' + await bar());
    // (b) a lost answer
    T.ctl.lose.hold = 1;
    await H.holdTap(T, 'offbox02');
    const b = await H.app(T.t, 'offbox02');
    if ((H.noteAt(T.sh, r.offbox02).match(/(^|\n)HELD /g) || []).length !== 1) fail('(b) HELD blocks: ' + JSON.stringify(H.noteAt(T.sh, r.offbox02)));
    if (!b.held || !b.onHold || b.onHold.due || b.onHold.by !== 'main code' || b.onHold.painted !== 1) fail('(b) card: ' + JSON.stringify(b.onHold));
    // (c) a lost release answer
    await H.holdTap(T, 'offbox03');
    let n = 0; T.ctl.lose.hold = 1; T.ctl.hook = async op => (op === 'hold' && n++ > 0 ? 'ABORT' : undefined);
    await H.releaseTap(T, 'offbox03');
    if (!(await H.app(T.t, 'offbox03')).onHold) fail('(c) the release went without an answer, yet the card let go');
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    const c = await H.app(T.t, 'offbox03');
    if (c.onHold || H.anyRed(T.sh, r.offbox03)) fail('(c) after the sheet check: ' + JSON.stringify(c.onHold));
    if ((H.noteAt(T.sh, r.offbox03).match(/\nRELEASED /g) || []).length !== 1) fail('(c) RELEASED lines: ' + JSON.stringify(H.noteAt(T.sh, r.offbox03)));
    // (d) held before it was sent, no connection for the send
    await G.seed(T.t, [G.readyBox({ id: 'offbox04', seq: 4, row: Object.assign({ shipper: 'UPS' }, row(4)) })]);
    await H.idle(T); await quick();
    T.ctl.hook = async op => (op === 'append' ? 'ABORT' : undefined);
    from = I.mark(T);
    await H.holdTap(T, 'offbox04');
    const d = await H.app(T.t, 'offbox04'), off = await T.t.ev('!!S.sendOffline');
    if (d.row || !d.onHold || d.onHold.send == null || !off) fail('(d) after the failed send: ' + JSON.stringify({ send: d.onHold && d.onHold.send, off }));
    if (!/Not in the sheet yet \(.+\)\. It goes again by itself\./.test(d.card.panel)) fail('(d) panel after the failed send: ' + d.card.panel);
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    const d2 = await I.st(T.t, 'offbox04');
    if (!d2.row || !H.allRed(T.sh, d2.row)) fail('(d) after the sheet check: row ' + d2.row);
    // (e) a long backoff, and a refusal that keeps its wait
    const S6 = await I.st(T.t, 'offbox06');
    T.ctl.hook = async (op, body) => (op === 'hold' ? (body.stamp === S6.rid ? { error: 'The backend is busy. Try again in a moment.' } : 'ABORT') : undefined);
    await H.holdTap(T, 'offbox05');
    await H.holdTap(T, 'offbox06');
    const e6 = (await H.app(T.t, 'offbox06')).onHold;
    if (!e6 || !e6.refused || e6.due !== 'hold') fail('(e) the refused hold: ' + JSON.stringify(e6));
    await T.t.ev("patchBox('offbox05', x => Object.assign(x.onHold, { fails: 5, errAt: Date.now(), refused: false })).then(() => 1)");
    T.ctl.hook = null;
    from = I.mark(T);
    await I.sync(T); await H.idle(T);
    const sent = H.holdOps(T, from).map(q => q.stamp);
    if (!H.allRed(T.sh, r.offbox05)) fail('(e) the 5-times hold did not go at the sheet check');
    if (sent.includes(S6.rid) || H.anyRed(T.sh, r.offbox06)) fail('(e) the refused hold went at the sheet check');
    // the bar still counts it, and its tap sends it at once (the operator asks)
    if (await bar() !== '1 hold not in the sheet yet — tap to see') fail('(e) bar: ' + await bar());
    from = I.mark(T);
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300); await H.idle(T);
    if (H.holdOps(T, from).length !== 1 || !H.allRed(T.sh, r.offbox06)) fail('(e) the bar tap did not send the refused hold: ' + H.holdOps(T, from).length);
    // (f) a release with no connection: after its tries the bar counts it, and its tap shows that card (the "held" filter
    // would hide it: it isn't held any more); the next sheet check that answers releases the row
    T.ctl.hook = async op => (op === 'hold' ? 'ABORT' : undefined);
    await H.releaseTap(T, 'offbox06');
    if (await bar() !== '1 hold not in the sheet yet — tap to see') fail('(f) bar: ' + await bar());
    await T.t.ev("S.expanded.clear(), statusFilter = '', render(), 1");
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(400);
    const f = await T.t.ev("JSON.stringify({ filter: statusFilter, ex: S.expanded.has('offbox06'), shown: [...document.querySelectorAll('#boxes > .card')].map(e => e.dataset.id) })").then(JSON.parse);
    if (f.filter === 'onhold' || !f.ex || !f.shown.includes('offbox06')) fail('(f) the bar tap: ' + JSON.stringify(f));
    if (!((await H.app(T.t, 'offbox06')).card || {}).text || !(await H.app(T.t, 'offbox06')).card.text.includes('Release not in the sheet yet (')) fail('(f) the card it shows');
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    if (H.anyRed(T.sh, r.offbox06) || (await H.app(T.t, 'offbox06')).onHold) fail('(f) not released after the sheet check');
    await T.t.ev("statusFilter = '', render(), 1");
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
