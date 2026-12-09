// Park for office (owner, Dec 9 2026: "I don't want users to get stuck on a box that is hard to read"). Against Code.gs
// with box codes and holds, auto-send off. (a) A Check card (no weight) has "Park for office": one tap → one append and one
// hold, no other tap — the row goes in solid red with "Hard to read — office" in its note, the card is HELD and leaves
// Check, and the notice says it was parked. The hold request carries the reason as text (the backend keeps only the
// quick reasons it knows), so the note reads the same with every backend. (b) The office types the weight into the red
// row: the next sheet check brings it to the card. (c) A Check card with no tracking at all parks the same way (the red
// row is the safeguard: the repeat check has nothing to find). (d) A Ready card and a held one have no Park button; the
// hold reasons list has "Hard to read — office". (e) A Check card whose tracking is already in the sheet: Park opens the
// repeat bar (nothing written, nothing red) — the repeat check still decides.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, L } = I;
const NAME = 'v40_stuck_park';
const PARK = 'Hard to read — office';
const box = (id, seq, o = {}) => G.readyBox(Object.assign({ id, seq }, o, { row: Object.assign({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000030' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' }, o.row || {}) }));
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const ops = from => T.ctl.bodies.slice(from).filter(b => b.op === 'append' || b.op === 'hold').map(b => b.op);
  const parkBtn = async id => { await H.openCard(T, id); return T.t.ev(`!!document.querySelector('[data-id="${id}"] [data-act="park"]')`); };
  try {
    T = await I.open();
    await G.seed(T.t, [box('parka001', 1, { ok: false, row: { weight: '' } }), box('parkb001', 2, { ok: false, row: { tracking: '' } }), box('readyc01', 3),
      box('parkd001', 4, { ok: false, row: { weight: '' } }), box('parke001', 5, { ok: false, row: { weight: '', tracking: '1Z0000000000003001' } })]);
    await H.idle(T);
    // (d) the hold reasons list; no Park on a Ready card
    if (await parkBtn('readyc01')) fail('(d) a Ready card has Park for office');
    await T.t.page.click('[data-id="readyc01"] .card-more [data-act="hold"]');
    await T.t.page.waitForSelector('#holdPrompt:not([hidden])', { timeout: 5000 });
    const reasons = await T.t.ev(`JSON.stringify([...document.querySelectorAll('#hpWhy [data-why]')].map(e => e.dataset.why))`).then(JSON.parse);
    if (!reasons.includes(PARK)) fail('(d) the hold reasons list: ' + JSON.stringify(reasons));
    await T.t.page.click('#hpCancel');
    // (a) one tap
    if (!(await parkBtn('parka001'))) throw new Error('no Park for office button on the Check card');
    let from = I.mark(T);
    await T.t.ev('(window.__said = [], (n0 => { notice = (m, ...x) => { if (m) window.__said.push(m); return n0(m, ...x); }; })(notice), 1)');
    await T.t.page.click('[data-id="parka001"] [data-act="park"]');
    await H.idle(T);
    const said = (await T.t.ev('JSON.stringify(window.__said)').then(JSON.parse)).join(' | ');
    const a = await H.app(T.t, 'parka001');
    if (JSON.stringify(ops(from)) !== '["append","hold"]') fail('(a) requests: ' + JSON.stringify(ops(from)));
    if (!a.row || !H.allRed(T.sh, a.row)) fail('(a) row ' + a.row + ' not red');
    const note = a.row ? H.noteAt(T.sh, a.row) : '';
    if (!new RegExp(`^HELD [^\\n]+\\n${PARK}$`).test(note)) fail('(a) the note: ' + JSON.stringify(note));
    const hq = H.holdOps(T, from)[0] || {};
    if (JSON.stringify([hq.why, hq.text]) !== JSON.stringify([[], PARK])) fail('(a) the hold request: ' + JSON.stringify([hq.why, hq.text]));
    if (!a.held || a.view !== 'sent' || !a.card.badges.includes('HELD')) fail('(a) card: ' + JSON.stringify({ held: a.held, view: a.view, badges: a.card.badges }));
    if (!/^Box #1 is parked for the office\. It goes into the sheet in red now\./.test(said)) fail('(a) notice: ' + JSON.stringify(said));
    // (b) the office fixes the row
    T.sh.set(a.row, 4, 6);
    await I.sync(T);
    const a2 = await I.st(T.t, 'parka001');
    if (a2.w !== '6' || a2.state !== 'ok') fail('(b) the office\'s fix: ' + JSON.stringify({ w: a2.w, state: a2.state }));
    // (c) no tracking at all
    from = I.mark(T);
    if (!(await parkBtn('parkb001'))) fail('(c) no Park button');
    else {
      await T.t.page.click('[data-id="parkb001"] [data-act="park"]'); await T.t.page.waitForTimeout(200); await H.idle(T);
      const c = await H.app(T.t, 'parkb001');
      if (JSON.stringify(ops(from)) !== '["append","hold"]' || !c.row || !H.allRed(T.sh, c.row) || !c.held) fail('(c) ' + JSON.stringify({ ops: ops(from), row: c.row, held: c.held }));
    }
    // (d) a held card has no Park button
    await H.holdTap(T, 'parkd001', { why: ['Damaged'] });
    if (await parkBtn('parkd001')) fail('(d) a held card has Park for office');
    // (e) its tracking is already in the sheet (box #1's): the repeat bar decides
    from = I.mark(T);
    if (!(await parkBtn('parke001'))) fail('(e) no Park button');
    else {
      await T.t.page.click('[data-id="parke001"] [data-act="park"]'); await T.t.page.waitForTimeout(200); await H.idle(T);
      const e = await H.app(T.t, 'parke001'), plan = await T.t.ev('!!S.plan && S.plan.dupes.some(d => d.b.id === "parke001")');
      if (e.row || !plan || H.holdOps(T, from).length) fail('(e) ' + JSON.stringify({ row: e.row, plan, ops: ops(from) }));
    }
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
