// RED (ui lens, round 8, low): a double tap on a new state button must run its action once.
//   The backend takes about a second to answer (as Apps Script does). The operator taps a button twice, 0.3 s apart
//   (a double tap, or a second tap because nothing on the screen shows the first one was taken):
//     [Not this box] on a "row changed" card      → one release is asked for, not two;
//     [Keep row N] on a "row copied" card         → one keep, not two;
//     [Attach to row M] on a "row not in sheet" card (the hint) → the question is asked once and one claim goes.
//   (The brief: "a double tap on any new button must not run its action twice (two claims, two releases, two sends)";
//   the app's own rule for Send: "the boxes lock … the moment it's tapped, so there's nothing to tap twice".)
// Today: none of the three locks. Two releases, two keeps, two questions and two claims go out. The backend happens to
// answer the second harmlessly (NO_ROW swallowed, keep and attach answered "again"), so nothing is written wrongly —
// but each action runs twice and the Attach question comes up twice.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_double_tap';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, sh = T.sh;
    const r = await I.sendBoxes(T, [
      { id: 'chkweak1', row: { customer: 'CHECK ONE', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30', contents: 'SOFA (1 TOTAL)' } },
      { id: 'gonebox1', row: { customer: 'GONE ONE', tracking: 'DELIVERED BY GAMMA', weight: '8', contents: 'MUG (1 TOTAL)' } },
      { id: 'dupbox01', row: { customer: 'DUP ONE', tracking: 'DELIVERED BY KEEP CO', weight: '3', contents: 'K (1 TOTAL)' } }], { holdPhotos: true });
    await I.hold(T, true);
    sh.set(r.chkweak1, 4, 32);                                 // a weight fixed by hand: CHECK
    sh.copyRow(r.dupbox01, r.dupbox01 + 1); sh.set(r.dupbox01, 4, 44); // a row copied, the copy's weight typed over: DUP
    const free = r.dupbox01 + 6; sh.cutCells(r.gonebox1, free, 1, 8);   // A:H cut and pasted lower (its code stays behind): GONE, with the hint
    await I.sync(T); await I.sync(T);
    const st = async id => I.st(t, id);
    const k = await st('dupbox01');
    if ((await st('chkweak1')).state !== 'check' || ((await st('gonebox1')).info || {}).hint !== free || k.state !== 'dup') throw new Error('setup: ' + JSON.stringify([(await st('chkweak1')).state, (await st('gonebox1')).info, k.state]));
    T.ctl.hook = async op => { if (op === 'claim') await I.L.sleep(900); };   // the backend answers a claim after about a second
    const twice = async (id, sel) => {
      await t.ev(`(S.expanded.clear(), S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
      await G.idle(t, 30000);
      const m = I.mark(T), asked = [], onD = d => { asked.push(d.message()); d.accept().catch(() => {}); };
      t.page.on('dialog', onD);
      const at = await t.page.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
      if (!at) throw new Error('setup: no button ' + sel);
      await t.page.mouse.click(at.x, at.y); await t.page.waitForTimeout(300); await t.page.mouse.click(at.x, at.y);
      await t.page.waitForTimeout(2500); await G.idle(t, 60000);
      t.page.off('dialog', onD);
      return { claims: T.ctl.bodies.slice(m).filter(b => b.op === 'claim').map(b => b.mode), asked: asked.length };
    };
    const a = await twice('chkweak1', '[data-id="chkweak1"] [data-act="notthis"]');
    if (a.claims.join() !== 'release') fail(`[Not this box] tapped twice asked for ${a.claims.length} releases`);
    const b = await twice('dupbox01', `[data-id="dupbox01"] [data-act="keep"][data-row="${k.info.rows[1].row}"]`);
    if (b.claims.join() !== 'keep') fail(`[Keep row ${k.info.rows[1].row}] tapped twice asked for ${b.claims.length} keeps`);
    const c = await twice('gonebox1', '[data-id="gonebox1"] [data-act="attach-hint"]');
    if (c.claims.join() !== 'attach' || c.asked !== 1) fail(`[Attach to row ${free}] tapped twice asked the operator ${c.asked} times and sent ${c.claims.length} claims`);
    if ((await st('chkweak1')).state !== 'gone' || (await st('gonebox1')).row !== free) throw new Error('setup: the actions themselves did not work: ' + JSON.stringify([(await st('chkweak1')).state, (await st('gonebox1')).row]));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
