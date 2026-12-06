// ROWS (recheck 3): an automatic send that gets no answer from the backend (no signal, a dropped connection) is no fault
// of the box: the box isn't held, shows no "Automatic send failed", and nothing counts towards the 3-failure pause, so a
// dead spot can't hold three clean boxes and pause auto-send (v40 before: one drop held 3 boxes red and paused it until
// the app was reopened). Nor is the next box tried straight away. The boxes go when the phone is back online, or at the
// next sheet check that gets an answer. A real refusal from the backend still holds its box with its error and counts.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_offline_send';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const ctl = { start: 99, v: 11 }, base = G.makeBackend4(ctl);   // (backend v11 with box codes: Code.gs itself)
    // ctl.refuse: the backend answers the write with an error (a real refusal)
    const backend = async (op, body, calls) => (op === 'append' && ctl.refuse ? { error: ctl.refuse } : base(op, body, calls));
    t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const trk = ['TBA111111111111', 'TBA222222222222', 'TBA333333333333', 'TBA444444444444', 'TBA555555555555', 'TBA666666666666'];
    const names = ['ANNA LEE', 'BOB RAY', 'CARL DOE', 'DINA OX', 'EVE ZED', 'FAY ZED'], ids = ['b0', 'b1', 'b2', 'b3', 'e', 'f'];
    await G.setLs(t, { autoSend: '0', nextRowSeen: '100' });
    await G.seed(t, trk.map((tracking, i) => G.readyBox({ id: ids[i], seq: i + 1, row: { customer: names[i], tracking, weight: String(i + 2) } })));
    await t.ev('S.held.add("e"), S.held.add("f"), 1');                // set aside (as the operator's Skip does) until their turn
    const state = () => t.ev(`JSON.stringify({ held: [...S.held], paused: !!S.autoSendPaused, fails: S.autoSendFails || 0,
      errs: allBoxes().filter(b => b.sendError).map(b => b.id), sent: allBoxes().filter(b => b.sheetRow).map(b => b.id).sort() })`).then(JSON.parse);
    const appends = () => ctl.ops.filter(o => o === 'append').length;
    // a dead spot: every write gets no answer
    ctl.fail = ['append'];
    await t.ev('S.autoSend = true, autoSend(), 1'); await G.idle(t);
    await t.page.waitForTimeout(800); await G.idle(t);
    let s = await state();
    const others = h => h.filter(id => id !== 'e' && id !== 'f');
    if (others(s.held).length || s.errs.length || s.paused || s.fails) fail('after a dropped connection: ' + JSON.stringify(s));
    if (appends() !== 1) fail('the next boxes were tried at once: ' + appends() + ' writes');
    // more triggers while still offline (a read finishing, the watch list): still nothing held, no pause
    for (let i = 0; i < 3; i++) { await t.ev('autoSend(), 1'); await G.idle(t); }
    s = await state();
    if (others(s.held).length || s.errs.length || s.paused || s.fails) fail('after 4 dropped tries: ' + JSON.stringify(s));
    // back online: the boxes go by themselves
    ctl.fail = [];
    await t.ev('window.dispatchEvent(new Event("online")), 1');
    await L.waitFor(t, 'allBoxes().filter(b => b.sheetRow).length === 4', 20000).catch(() => {}); await G.idle(t);
    s = await state();
    if (s.sent.length !== 4) fail('back online: sent ' + JSON.stringify(s.sent));
    // the same at the next sheet check that gets an answer (no "online" event: the signal only dropped)
    await t.ev('S.held.delete("e"), 1');
    ctl.fail = ['append'];
    await t.ev('autoSend(), 1'); await G.idle(t);
    s = await state();
    if (s.sent.includes('e') || s.held.includes('e') || s.errs.includes('e')) fail('box e after a drop: ' + JSON.stringify(s));
    ctl.fail = [];
    await t.ev('syncDay()');
    await L.waitFor(t, '!!S.boxes.get("e").sheetRow', 15000).catch(() => {}); await G.idle(t);
    if (!(await G.box(t, 'e')).sheetRow) fail('box e not sent at the next sheet check');
    // a real refusal still holds the box, shows its error and counts
    await t.ev('S.held.delete("f"), 1');
    ctl.refuse = 'The MAIN LOG tab is full (test).';
    await t.ev('autoSend(), 1'); await G.idle(t);
    s = await state();
    if (!s.held.includes('f') || !s.errs.includes('f') || s.fails !== 1) fail('a backend refusal: ' + JSON.stringify(s));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
