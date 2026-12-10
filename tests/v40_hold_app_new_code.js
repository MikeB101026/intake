// SPEC-HOLD 3.7 (fix round 3, 9 Dec 2026): a held box that moves to a NEW box code. Its row the office emptied (code kept)
// or cleared as a whole (code gone), it is GONE + held; the operator attaches it to another phone's row of the same
// package ("Attach to a row…", or "Send as a new row" → the repeat bar's "another phone's box — mark as that box"). No
// claim carries its own code, so the backend ends nothing: the phone ends its old hold first (a release by its old code),
// so its old row goes back to its colors and no HOLD_ property is left behind. The new row is held under a new key: red,
// the reason in its note; Release puts back that row's colors. A phone linked again as a device (its box codes change:
// box id + device) attaching a held GONE box, or sending it as a new row (also when that send's answer got lost and the
// sheet check finds its row), ends its old hold the same way.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_new_code';
const row = n => ({ customer: 'NEWCODE ' + n, tracking: '1Z00000000000093' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
const C7 = n => [row(n).customer, row(n).tracking, '1', '4', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)'];
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const look = async () => { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); };
  try {
    T = await I.open();
    const ids = [1, 2, 3, 4, 5, 6].map(n => 'newcode' + n);
    const r = await I.sendBoxes(T, [1, 2, 3, 4, 5, 6].map(n => ({ id: 'newcode' + n, seq: n, row: row(n) })));
    const st = {}, k = {};
    for (const id of ids) st[id] = await I.st(T.t, id);
    for (const id of ids) { await H.holdTap(T, id, { why: ['Damaged'], text: 'wet corner' }); k[id] = (await H.app(T.t, id)).onHold.k; }
    if (ids.some(id => !H.allRed(T.sh, r[id]))) throw new Error('setup: holds');
    T.sh.clearCells(r.newcode1, 1, 8);                      // #1: emptied (red, note and code stay)
    for (const id of ['newcode2', 'newcode3', 'newcode4', 'newcode5', 'newcode6']) T.sh.clearCells(r[id], 1, 63);   // cleared as a whole (code gone; red and note stay)
    for (let i = 0; i < 2; i++) await look();
    for (const id of ids) { const a = await H.app(T.t, id); if (a.state !== 'gone' || !a.held) throw new Error(`setup: ${id} ${a.state} ${JSON.stringify(a.onHold)}`); }
    // the old row: its colors back, the hold's note ended, no hold record left
    const oldGone = (id, tag) => {
      const n = H.noteAt(T.sh, r[id]) || '';
      if (H.anyRed(T.sh, r[id]) || H.holdRec(T.be, st[id].rid) || !/\n(RELEASED|NOT HELD) [^\n]* · /.test(n)) fail(`${tag}: old row ${r[id]} red ${H.anyRed(T.sh, r[id])} record ${!!H.holdRec(T.be, st[id].rid)} note ${JSON.stringify(n)}`);
    };
    // the new row: red, its own note, held under a new key; Release: its colors back
    const newHeld = async (id, at, from, tag) => {
      const a = await H.app(T.t, id), h = H.holdOps(T, from).filter(q => q.mode === 'hold' && q.stamp === a.rid);
      if (+a.row !== +at || !a.held || !H.allRed(T.sh, at) || !/^HELD [^\n]+\nDamaged: wet corner$/.test(H.noteAt(T.sh, at) || '') || !h.length || h.some(q => q.key === k[id]))
        fail(`${tag}: new row ${at} (card on ${a.row}, held ${a.held}) red ${H.allRed(T.sh, at)} note ${JSON.stringify(H.noteAt(T.sh, at))} holds ${JSON.stringify(h.map(q => q.key === k[id] ? 'OLD' : 'new'))}`);
      await H.releaseTap(T, id);
      if (H.anyRed(T.sh, at) || H.holdRec(T.be, a.rid)) fail(`${tag}: released, row ${at} red ${H.anyRed(T.sh, at)}`);
    };
    // #1 and #2: Attach to a row… → another phone's row of the same package
    for (const [id, n] of [['newcode1', 1], ['newcode2', 2]]) {
      const o = I.other(T, { id: 'p2newcode' + n, cells: C7(n), photo: false });
      await look();
      await I.tap(T, id, 'attach');
      const from = I.mark(T);
      await I.tap(T, id, 'attach-row', { row: o.row }); await H.idle(T);
      await look();
      oldGone(id, `#${n} attach to another phone's row`);
      await newHeld(id, o.row, from, `#${n} attach to another phone's row`);
    }
    // #3: Send as a new row → a repeat on another phone's row → "mark as that box"
    {
      const o = I.other(T, { id: 'p2newcode3', cells: C7(3), photo: false });
      await look();
      const from = I.mark(T);
      await I.tap(T, 'newcode3', 'resend'); await T.t.page.waitForTimeout(500);
      const btn = await T.t.page.$('#plan [data-adopt="0"]');
      if (!btn) fail('#3: no "mark as that box" on the repeat bar');
      else {
        await btn.click(); await T.t.page.waitForTimeout(800); await H.idle(T); await look();
        oldGone('newcode3', '#3 mark as that box');
        await newHeld('newcode3', o.row, from, '#3 mark as that box');
      }
    }
    // #4 and #5: this phone linked again as a device (its box codes change): Attach to the row the office typed back (#4),
    // Send as a new row (#5)
    const dev = G6.device(T.be, '', 'Dock phone');
    T.ctl.hook = (op, body) => { if (body && body.token === 'tok') body.token = dev.token; };
    G6.boxRow(T.sh, 140, T.day, C7(4));
    await look();
    {
      await I.tap(T, 'newcode4', 'attach');
      const from = I.mark(T);
      await I.tap(T, 'newcode4', 'attach-row', { row: 140 }); await H.idle(T); await look();
      oldGone('newcode4', '#4 attach, linked again');
      await newHeld('newcode4', 140, from, '#4 attach, linked again');
    }
    {
      const from = I.mark(T);
      await I.tap(T, 'newcode5', 'resend'); await H.idle(T); await look();
      const a = await H.app(T.t, 'newcode5');
      oldGone('newcode5', '#5 Send as a new row, linked again');
      if (a.row) await newHeld('newcode5', a.row, from, '#5 Send as a new row, linked again'); else fail('#5: not sent ' + a.state);
    }
    {                                                       // #6: the same, its answer lost: the sheet check finds its row
      const from = I.mark(T);
      T.ctl.lose.append = 1;
      await I.tap(T, 'newcode6', 'resend'); await H.idle(T);
      for (let i = 0; i < 3; i++) await look();
      const a = await H.app(T.t, 'newcode6');
      oldGone('newcode6', '#6 Send as a new row, answer lost, linked again');
      if (a.row) await newHeld('newcode6', a.row, from, '#6 Send as a new row, answer lost, linked again'); else fail('#6: not found ' + a.state);
    }
    if (H.holdProps(T.be).length) fail('hold records left: ' + H.holdProps(T.be).join(', '));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
