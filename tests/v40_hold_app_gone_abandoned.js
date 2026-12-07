// SPEC-HOLD 7.3 A14 (3.6, 3.7, fix round 2): a held box whose row the office deleted is GONE + held. The operator starts
// to give it a row and stops: "Attach to a row…" opened and closed, or "Send as a new row" that found a repeat, then Skip
// or Cancel. Nothing of its hold changed in the sheet, so it is an ordinary gone hold again: released on another phone,
// the next sheet check lets go of it here too, and "Send as a new row" later writes a plain row. When it does get a row
// (Attach to a row, or "Send as a new row" — also after a repeat Skipped on a row the office had emptied, where the
// backend took the code and its hold off that row), the hold goes there under a new key: red, with its reason.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_gone_abandoned';
const row = n => ({ customer: 'ABANDON ' + n, tracking: '1Z00000000000067' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const look = async () => { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); };
  const planOpen = () => T.t.ev("!!S.plan && !document.querySelector('#plan').hidden");
  try {
    T = await I.open();
    const ids = [1, 2, 3, 4, 5].map(n => 'abandon' + n);
    const r = await I.sendBoxes(T, [1, 2, 3, 4, 5].map(n => ({ id: 'abandon' + n, seq: n, row: row(n) })));
    const st = {}, k = {};
    for (const id of ids) st[id] = await I.st(T.t, id);
    for (const id of ids) { await H.holdTap(T, id); k[id] = (await H.app(T.t, id)).onHold.k; }
    if (ids.some(id => !H.allRed(T.sh, r[id]))) throw new Error('setup: holds');
    const rowOf = stamp => T.sh.findRows((x, n) => T.sh.id(n) === stamp)[0];
    for (const id of ['abandon1', 'abandon2', 'abandon3', 'abandon5']) T.sh.deleteRows(rowOf(st[id].rid), 1);
    T.sh.clearCells(rowOf(st.abandon4.rid), 1, 8);          // #4: the office empties its row (red, note and code stay)
    for (let i = 0; i < 2; i++) await look();
    for (const id of ids) { const a = await H.app(T.t, id); if (a.state !== 'gone' || !a.held) throw new Error(`setup: ${id} ${a.state} ${JSON.stringify(a.onHold)}`); }
    const P2 = G6.device(T.be, '', 'Phone 2');
    const release2 = id => { const x = T.be.call(H.relBody(st[id].rid, { token: P2.token, key: k[id], expect: st[id].acc })); if (!x.ok || H.holdRec(T.be, st[id].rid)) throw new Error('setup: phone 2 release ' + JSON.stringify(x)); };
    // #1: Attach to a row… opened, looked at, closed — then phone 2 releases it
    await I.tap(T, 'abandon1', 'attach');
    if (!(await T.t.ev("!!(S.attach && S.attach.id === 'abandon1')"))) throw new Error('setup: the attach list did not open');
    await I.tap(T, 'abandon1', 'attach-close');
    release2('abandon1');
    for (let i = 0; i < 2; i++) await look();
    const a1 = await H.app(T.t, 'abandon1');
    if (a1.held || a1.onHold || /\bonhold\b/.test(a1.card.cls)) fail('#1 (attach closed) after phone 2\'s release: ' + JSON.stringify(a1.onHold));
    await H.openCard(T, 'abandon1');
    await T.t.page.fill('[data-id="abandon1"] [data-field="weight"]', '5'); await T.t.page.press('[data-id="abandon1"] [data-field="weight"]', 'Tab');
    await T.t.page.waitForTimeout(300); await H.idle(T);
    let from = I.mark(T);
    await I.tap(T, 'abandon1', 'resend'); await H.idle(T); await I.sync(T); await H.idle(T);
    const n1 = await I.st(T.t, 'abandon1');
    if (!n1.row || H.anyRed(T.sh, n1.row) || /HELD/.test(H.noteAt(T.sh, n1.row) || '') || H.holdOps(T, from).length) fail('#1 Send as a new row after the release: row ' + n1.row + ' red ' + (n1.row && H.anyRed(T.sh, n1.row)) + ' holds ' + H.holdOps(T, from).length);
    // #2 and #3: "Send as a new row" finds a repeat (another phone sent the same tracking); Skip (#2) or Cancel (#3) —
    // then phone 2 releases it
    const rep = {};
    for (const [id, btn] of [['abandon2', '#planSkip'], ['abandon3', '#planCancel']]) {
      rep[id] = I.other(T, { id: 'other' + id.slice(-1) + 'rep', cells: [row(+id.slice(-1)).customer, row(+id.slice(-1)).tracking, '1', '4', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], photo: false });
      await I.tap(T, id, 'resend'); await T.t.page.waitForTimeout(500);
      if (!(await planOpen())) { fail(`${id}: no repeat bar`); continue; }
      await T.t.page.click(btn); await T.t.page.waitForTimeout(500); await H.idle(T);
      release2(id);
      for (let i = 0; i < 2; i++) await look();
      const a = await H.app(T.t, id);
      if (a.held || a.onHold || /\bonhold\b/.test(a.card.cls)) fail(`${id} (repeat, ${btn.slice(5)}) after phone 2's release: ${a.state} ${JSON.stringify(a.onHold)}`);
    }
    // #4 (its row emptied): "Send as a new row" finds a repeat — the backend took its code, and the hold with it, off the
    // emptied row — Skip: still held here through the sheet checks; the repeat goes, Send as a new row: red, a new key
    rep.abandon4 = I.other(T, { id: 'other4rep', cells: [row(4).customer, row(4).tracking, '1', '4', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], photo: false });
    await I.tap(T, 'abandon4', 'resend'); await T.t.page.waitForTimeout(500);
    if (!(await planOpen())) fail('#4: no repeat bar');
    else {
      await T.t.page.click('#planSkip'); await T.t.page.waitForTimeout(500); await H.idle(T);
      for (let i = 0; i < 2; i++) await look();
      const a4 = await H.app(T.t, 'abandon4');
      if (!a4.held || a4.state !== 'gone') fail('#4 after Skip: ' + a4.state + ' ' + JSON.stringify(a4.onHold));
      T.sh.deleteRows(rep.abandon4.row, 1);
      await look();
      from = I.mark(T);
      await I.tap(T, 'abandon4', 'resend'); await H.idle(T); await I.sync(T); await H.idle(T);
      const n4 = await I.st(T.t, 'abandon4'), h4 = H.holdOps(T, from);
      if (!n4.row || !H.allRed(T.sh, n4.row) || !/^HELD [^\n]+\nDamaged$/.test(H.noteAt(T.sh, n4.row) || '') || h4.length !== 1 || h4[0].key === k.abandon4) fail('#4 Send as a new row: row ' + n4.row + ' red ' + (n4.row && H.allRed(T.sh, n4.row)) + ' holds ' + JSON.stringify(h4.map(q => q.key)));
    }
    // #5: Attach to a row the office typed back by hand: that row is held, under a new key
    G6.boxRow(T.sh, 140, T.day, [row(5).customer, row(5).tracking, '1', '4', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)']);
    await look();
    await I.tap(T, 'abandon5', 'attach');
    from = I.mark(T);
    await I.tap(T, 'abandon5', 'attach-row', { row: 140 }); await H.idle(T);
    const h5 = H.holdOps(T, from), a5 = await H.app(T.t, 'abandon5');
    if (T.sh.id(140) !== st.abandon5.rid || !H.allRed(T.sh, 140) || h5.length !== 1 || h5[0].key === k.abandon5 || !a5.held) fail('#5 attached: code ' + T.sh.id(140) + ' red ' + H.allRed(T.sh, 140) + ' holds ' + JSON.stringify(h5.map(q => q.key)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
