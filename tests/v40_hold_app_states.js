// SPEC-HOLD 7.3 A8 (3.3, 3.7, 4.1): a hold on a box whose row needs a decision. CHECK: the hold waits on the phone ("check
// its row") and goes after "Still this box". "Not this box" on a held row sends only the claim — the backend takes the red
// off that row (NOT HELD) — and the card stays held, GONE; "Send as a new row" holds the new row under a new key, its
// quick reasons and typed text in the new row's note. A GONE
// card has no Hold box; a held card whose row was deleted, or cleared as a whole, is released (noRow; the cleared row is
// cleaned). Another log: no Hold box, no Release, and the panel says where to release it. A typed card: Hold attaches it
// first, then holds; refused (the office changed the row), the hold stays on the phone and the card stays through the
// next sheet checks — also while the reason sheet is open on it.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_states';
const weak = n => ({ customer: 'VENDOR ' + n, tracking: 'DELIVERED BY VENDOR ' + n, weight: String(10 + n), contents: 'CHAIR (1 TOTAL)' });
const strong = n => ({ customer: 'STATE ' + n, tracking: '1Z00000000000080' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const rowOf = stamp => T.sh.findRows((x, n) => T.sh.id(n) === stamp)[0];
  try {
    T = await I.open();
    await T.t.ev("typeof HOLD_TRIES !== 'undefined' && (HOLD_TRIES = [0, 100, 100, 100]), 1");
    const r = await I.sendBoxes(T, [{ id: 'checkw01', seq: 1, row: weak(1) }, { id: 'notw0002', seq: 2, row: weak(2) }, { id: 'gonex003', seq: 3, row: strong(3) },
      { id: 'gonec005', seq: 5, row: strong(5) }, { id: 'goned004', seq: 4, row: strong(4) }]);   // (the cleared row above the deleted one: its saved row number stays right)
    const st = {}; for (const id of Object.keys(r)) st[id] = await I.st(T.t, id);
    // CHECK
    T.sh.set(r.checkw01, 4, 55);
    await I.sync(T); await H.idle(T);
    if ((await I.st(T.t, 'checkw01')).state !== 'check') throw new Error('setup: CHECK');
    let from = I.mark(T);
    await H.holdTap(T, 'checkw01');
    const c = await H.app(T.t, 'checkw01');
    if (H.holdOps(T, from).length || !c.held || !c.card.panel.includes('On this phone only: the sheet turns red after you check its row (below).')) fail('CHECK hold: ' + H.holdOps(T, from).length + ' ' + c.card.panel.slice(0, 160));
    if (!/Still this box/.test(c.card.text) || !/Not this box/.test(c.card.text)) fail('CHECK buttons missing');
    await I.tap(T, 'checkw01', 'still'); await H.idle(T);
    if (H.holdOps(T, from).length !== 1 || !H.allRed(T.sh, r.checkw01)) fail('after Still: ' + H.holdOps(T, from).length);
    // Not this box on a held row
    await H.holdTap(T, 'notw0002', { why: ['Wrong label', 'Damaged'], text: 'two labels on it' });
    const k0 = (await H.app(T.t, 'notw0002')).onHold.k;
    T.sh.set(r.notw0002, 4, 66);
    await I.sync(T); await H.idle(T);
    from = I.mark(T);
    await I.tap(T, 'notw0002', 'notthis'); await H.idle(T);
    const sent = T.ctl.bodies.slice(from).filter(q => /^(hold|claim|append|updateId|photosId)$/.test(q.op)).map(q => q.op + (q.mode ? ':' + q.mode : ''));
    if (JSON.stringify(sent) !== '["claim:release"]') fail('Not this box requests: ' + JSON.stringify(sent));
    if (H.anyRed(T.sh, r.notw0002) || !/\nNOT HELD [^\n]+ — box code taken off this row \(not this box\)$/.test(H.noteAt(T.sh, r.notw0002))) fail('Not this box row: ' + JSON.stringify(H.noteAt(T.sh, r.notw0002)));
    const g = await H.app(T.t, 'notw0002');
    if (g.state !== 'gone' || !g.held || !g.card.panel.includes('Its row is no longer in the sheet. Send it as a new row or attach it, and it goes in red there.')) fail('Not this box card: ' + g.state + ' ' + g.card.panel.slice(0, 160));
    from = I.mark(T);
    await I.tap(T, 'notw0002', 'resend'); await H.idle(T);
    const n2 = await I.st(T.t, 'notw0002'), h2 = H.holdOps(T, from);
    if (!n2.row || n2.row === r.notw0002 || !H.allRed(T.sh, n2.row) || H.anyRed(T.sh, r.notw0002)) fail('Send as a new row: row ' + n2.row);
    if (h2.length !== 1 || h2[0].key === k0) fail('Send as a new row: hold requests ' + JSON.stringify(h2.map(q => q.key)) + ' old ' + k0);
    if (!(await H.app(T.t, 'notw0002')).held) fail('Send as a new row: the card is not held');
    // (its reasons go with it: the new row's note has them all, the typed text too)
    if (h2[0] && JSON.stringify([h2[0].why, h2[0].text]) !== '[["Damaged","Wrong label"],"two labels on it"]') fail('Send as a new row: the hold request\'s reason ' + JSON.stringify([h2[0].why, h2[0].text]));
    if (!n2.row || !/^HELD [^\n]+ · main code · DELIVERED BY VENDOR 2\nDamaged, Wrong label: two labels on it$/.test(H.noteAt(T.sh, n2.row))) fail('Send as a new row: the new row\'s note ' + JSON.stringify(n2.row && H.noteAt(T.sh, n2.row)));
    // GONE
    T.sh.deleteRows(rowOf(st.gonex003.rid), 1);
    await H.holdTap(T, 'goned004');
    await H.holdTap(T, 'gonec005');
    T.sh.deleteRows(rowOf(st.goned004.rid), 1);
    const rc = rowOf(st.gonec005.rid); T.sh.clearCells(rc, 1, 63);
    await I.sync(T); await H.idle(T);
    const gx = await H.app(T.t, 'gonex003');
    if (gx.state !== 'gone' || gx.card.more.includes('Hold box')) fail('a GONE card: ' + gx.state + ' ' + JSON.stringify(gx.card.more));
    if ((await I.st(T.t, 'goned004')).state !== 'gone' || (await I.st(T.t, 'gonec005')).state !== 'gone') fail('held cards not GONE');
    await H.releaseTap(T, 'goned004');
    if ((await H.app(T.t, 'goned004')).onHold) fail('released (row deleted): still held');
    await H.releaseTap(T, 'gonec005');
    if ((await H.app(T.t, 'gonec005')).onHold || H.anyRed(T.sh, rc) || !/\nRELEASED /.test(H.noteAt(T.sh, rc))) fail('released (row cleared): red ' + H.anyRed(T.sh, rc));
    // typed cards
    const typed = (n, cust) => { I.G6.boxRow(T.sh, n, T.day, [cust, '1Z00000000000081' + String(n).slice(-2), '1', '3', 'UPS', 'NO INVOICE', 'TYPED (1 TOTAL)']); };
    typed(130, 'TYPED ONE'); typed(131, 'TYPED TWO'); typed(132, 'TYPED THREE');
    await I.sync(T); await H.idle(T);
    const tc = await I.cards(T.t, T.day), t1 = tc.find(x => x.c === 'TYPED ONE'), t2 = tc.find(x => x.c === 'TYPED TWO'), t3 = tc.find(x => x.c === 'TYPED THREE');
    if (!t1 || !t2 || !t3 || t1.state !== 'typed') throw new Error('setup: typed cards ' + JSON.stringify(tc.filter(x => /TYPED/.test(x.c))));
    from = I.mark(T);
    await H.holdTap(T, t1.id);
    const ty = T.ctl.bodies.slice(from).filter(q => q.op === 'claim' || q.op === 'hold').map(q => q.op);
    if (JSON.stringify(ty) !== '["claim","hold"]' || !H.allRed(T.sh, 130)) fail('typed card: ' + JSON.stringify(ty));
    T.sh.set(131, 1, 'TYPED TWO CORP');                    // the office changes the row before this phone attaches it
    from = I.mark(T);
    await H.holdTap(T, t2.id);
    const t2a = await H.app(T.t, t2.id);
    if (H.holdOps(T, from).length || !t2a.held || H.anyRed(T.sh, 131)) fail('typed-changed: ' + H.holdOps(T, from).length);
    if (!/Row 131 changed in the sheet since this phone read it, so nothing was attached\./.test(t2a.card.text)) fail('typed-changed text: ' + t2a.card.text.slice(0, 200));
    for (let i = 0; i < 2; i++) { await I.sync(T); await H.idle(T); }
    const t2b = await H.app(T.t, t2.id);
    if (!t2b || !t2b.held) fail('the typed-changed card or its hold went at a sheet check');
    // the reason sheet open on a typed card while the office edits its row
    await H.openCard(T, t3.id);
    await T.t.page.click(`[data-id="${t3.id}"] .card-more [data-act="hold"]`);
    await T.t.page.waitForSelector('#holdPrompt:not([hidden])');
    await T.t.page.fill('#hpText', 'label torn off');
    T.sh.set(132, 1, 'TYPED THREE LTD');
    await T.t.ev('syncDay().then(() => 1)'); await G.idle(T.t);
    const kept = await T.t.ev(`JSON.stringify({ box: S.boxes.has(${JSON.stringify(t3.id)}), open: !document.querySelector('#holdPrompt').hidden, text: document.querySelector('#hpText').value })`).then(JSON.parse);
    if (!kept.box || !kept.open || kept.text !== 'label torn off') fail('reason sheet on a typed card: ' + JSON.stringify(kept));
    await T.t.page.click('#hpCancel');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
    await T.t.close(); T = null;
    // another log
    T = await I.open({ device: '', props: { 'NEXT_ROW:MARC': '100' } });
    I.G6.sepRow(T.be.ss.getSheetByName('MARC'), 99, T.day);
    await I.sendBoxes(T, [{ id: 'otherl01', seq: 1, row: strong(11) }, { id: 'otherl02', seq: 2, row: strong(12) }]);
    await H.holdTap(T, 'otherl01');
    T.be.call({ op: 'setTab', id: T.dev.id, tab: 'MARC' });
    await I.sync(T); await H.idle(T);
    const o1 = await H.app(T.t, 'otherl01'), o2 = await H.app(T.t, 'otherl02');
    if (o1.state !== 'otherlog' || o1.card.release || !o1.card.panel.includes('Held in MAIN LOG (MBS). Release it from a phone that logs into MAIN LOG (MBS).')) fail('other log, held: ' + o1.state + ' ' + o1.card.panel.slice(0, 160));
    if (o2.state !== 'otherlog' || o2.card.more.includes('Hold box')) fail('other log: Hold box shown ' + JSON.stringify(o2.card.more));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
