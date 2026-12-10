// SPEC-HOLD 2.8 / 3.7 (fix round 3, 9 Dec 2026): a held box whose row the office copied elsewhere and deleted (#1), or
// cleared as a whole and typed back by hand (#2), is GONE + held, and its row in the sheet is red with its old HELD note
// and no code. "Attach to a row…" (#1), or "Send as a new row" → the repeat bar's "mark as sent" (#2), puts it on that
// row: the old hold ends there (its colors back first), the phone holds the row again under a new key (red, the reason
// in its note), and Release hold leaves no red on it.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6 } = I;
const NAME = 'v40_hold_app_attach_red';
const row = n => ({ customer: 'REDROW ' + n, tracking: '1Z00000000000094' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const look = async () => { await T.t.ev('LOCATED.clear(), 1'); await I.sync(T); await H.idle(T); };
  try {
    T = await I.open();
    const ids = ['redrow1', 'redrow2'];
    const r = await I.sendBoxes(T, [1, 2].map(n => ({ id: 'redrow' + n, seq: n, row: row(n) })));
    const st = {}, k = {};
    for (const id of ids) st[id] = await I.st(T.t, id);
    for (const id of ids) { await H.holdTap(T, id, { why: ['Damaged'], text: 'wet corner' }); k[id] = (await H.app(T.t, id)).onHold.k; }
    if (ids.some(id => !H.allRed(T.sh, r[id]))) throw new Error('setup: holds');
    // #1: copied onto row 130 (A..BJ: the delivery, red, the note — not the hidden code), the held row deleted
    T.sh.copyCells(r.redrow1, 130, 1, 62); T.sh.deleteRows(r.redrow1, 1);
    const at1 = 129, at2 = r.redrow2 - 1;
    // #2: cleared as a whole, typed back by hand
    T.sh.clearCells(at2, 1, 63); G6.boxRow(T.sh, at2, T.day, [row(2).customer, row(2).tracking, '1', '4', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)']);
    for (let i = 0; i < 2; i++) await look();
    for (const id of ids) { const a = await H.app(T.t, id); if (a.state !== 'gone' || !a.held) throw new Error(`setup: ${id} ${a.state} ${JSON.stringify(a.onHold)}`); }
    if (!H.allRed(T.sh, at1) || !H.allRed(T.sh, at2) || T.sh.id(at1) || T.sh.id(at2)) throw new Error('setup: the red rows');
    const check = async (id, at, from, tag) => {
      const a = await H.app(T.t, id), h = H.holdOps(T, from).filter(q => q.mode === 'hold');
      const n = H.noteAt(T.sh, at) || '';
      if (+a.row !== at || T.sh.id(at) !== a.rid || !a.held || !H.allRed(T.sh, at) || !/\nRELEASED [^\n]* · [^\n]*\n\nHELD [^\n]+\nDamaged: wet corner$/.test(n) || !h.length || h.some(q => q.key === k[id]))
        fail(`${tag}: row ${at} (card on ${a.row}, held ${a.held}) red ${H.allRed(T.sh, at)} note ${JSON.stringify(n)} holds ${JSON.stringify(h.map(q => q.key === k[id] ? 'OLD' : 'new'))}`);
      await H.releaseTap(T, id);
      if (H.anyRed(T.sh, at)) fail(`${tag}: released, row ${at} is still red`);
    };
    // #1 Attach to a row…
    await I.tap(T, 'redrow1', 'attach');
    let from = I.mark(T);
    await I.tap(T, 'redrow1', 'attach-row', { row: at1 }); await H.idle(T); await look();
    await check('redrow1', at1, from, '#1 attach to the copy');
    // #2 Send as a new row → the repeat is its own typed-back row → mark as sent
    from = I.mark(T);
    await I.tap(T, 'redrow2', 'resend'); await T.t.page.waitForTimeout(500);
    const btn = await T.t.page.$('#plan [data-adopt="0"]');
    if (!btn) fail('#2: no "mark as sent" on the repeat bar');
    else {
      await btn.click(); await T.t.page.waitForTimeout(800); await H.idle(T); await look();
      await check('redrow2', at2, from, '#2 mark as sent');
    }
    if (H.holdProps(T.be).length) fail('hold records left: ' + H.holdProps(T.be).join(', '));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
