// Owner decision (5 Dec 2026), checked through the app (it was a grep of index.html): a box whose AUTOMATIC send fails
// is held with its error shown on its card, its finished read kept (no "read failed", no paid re-read), so the clean
// boxes behind it still go out; a tap on Send sends it and clears the error. After 3 automatic failures in a row,
// auto-send pauses (the setting stays on: reopening sends again; owner, Dec 9 2026: it also starts again by itself after
// 5 minutes, or with Resume auto-send — v40_stuck_backend_busy). (Owner, Dec 9 2026: boxes
// ready together go in one request; a refused batch goes again one box at a time, so the failing box is tried once in
// the batch and once alone, then held — v40_speed_auto_batch.)
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_auto_send';
(async () => {
  const refuse = new Set(), tried = {}, alone = {}, ctl = { start: 99 };
  const base = G.makeBackend4(ctl);
  const backend = async (op, body, calls) => {                    // refuses a send that holds a name in `refuse`
    if (op === 'append') {
      for (const r of body.rows || []) { tried[r.cells[0]] = (tried[r.cells[0]] || 0) + 1; if ((body.rows || []).length === 1) alone[r.cells[0]] = (alone[r.cells[0]] || 0) + 1; }
      if ((body.rows || []).some(r => refuse.has(r.cells[0]))) { ctl.refused = (ctl.refused || 0) + 1; await L.sleep(60); return { error: 'The sheet is busy (test). Try again.' }; }
    }
    return base(op, body, calls);
  };
  const t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  let ok = true, why = '', step = 'boot';
  const fail = m => { ok = false; why += m + '; '; };
  const claudeCalls = () => t.calls.filter(c => c.op === 'claude').length;
  const card = id => t.page.evaluate(id => { const el = document.querySelector(`[data-id="${CSS.escape(id)}"]`); return el ? el.textContent.replace(/\s+/g, ' ') : ''; }, id);
  const st = id => t.ev(`JSON.stringify((b => ({ status: b.status, sendError: b.sendError || '', held: S.held.has(b.id), sheetRow: b.sheetRow, view: viewStatus(b), readAt: (b.read || {}).at || 0 }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
  try {
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    // 1) A is refused; B and C behind it are clean
    step = 'hold';
    refuse.add('ANNA REFUSED');
    await G.setLs(t, { autoSend: '1' });
    const mk = (id, seq, customer, tracking) => G.readyBox({ id, seq, row: { customer, tracking } });
    await G.seed(t, [mk('a', 1, 'ANNA REFUSED', 'TBA100000000001'), mk('b', 2, 'BEN CLEAN', 'TBA100000000002'), mk('c', 3, 'CARL CLEAN', 'TBA100000000003')]);
    await L.waitFor(t, `S.boxes.get('b').sheetRow && S.boxes.get('c').sheetRow`, 20000).catch(() => {});
    await G.idle(t); await t.page.waitForTimeout(500); await G.idle(t);
    const c0 = claudeCalls();
    let a = await st('a');
    if (!(await st('b')).sheetRow || !(await st('c')).sheetRow) fail('the clean boxes behind the failing one did not go out');
    if (!a.held || !/busy \(test\)/.test(a.sendError) || a.status !== 'read' || a.sheetRow) fail('failing box: ' + JSON.stringify(a));
    await G.G2.expand(t, 'a');                                   // (the error is on the open card, by its Send)
    // (SPEC-HOLD 3.1: the copy says "waits" — "held" is the hold's word now)
    if (!/Automatic send failed: The sheet is busy \(test\)\. Try again\..*This box waits; fix it and tap Send/.test(await card('a'))) fail('its card does not show the error: ' + (await card('a')).slice(0, 200));
    if (alone['ANNA REFUSED'] !== 1 || tried['ANNA REFUSED'] > 2) fail('the held box was sent again by itself: ' + JSON.stringify({ alone: alone['ANNA REFUSED'], tried: tried['ANNA REFUSED'] }));
    await t.page.waitForTimeout(1500);
    if (claudeCalls() !== c0 || (await st('a')).readAt !== a.readAt) fail('the failed send started a new (paid) read');
    // 2) a tap on Send sends it and clears the error
    step = 'tap';
    refuse.clear();
    await t.page.click('[data-id="a"] [data-act="send1"]'); await G.idle(t);
    a = await st('a');
    if (!a.sheetRow || a.sendError || G.rowsWith(ctl, 'TBA100000000001').length !== 1) fail('the tap did not send it once and clear the error: ' + JSON.stringify(a));
    if (/Automatic send failed/.test(await card('a'))) fail('the card still shows the error');
    // 3) three automatic failures in a row pause auto-send (until reopened here: its 5 minutes never pass in this test)
    step = 'pause';
    for (const n of ['DAN', 'EVE', 'FAY']) refuse.add(n + ' REFUSED');
    await t.ev(`Promise.all([['d', 4, 'DAN REFUSED', 'TBA100000000004'], ['e', 5, 'EVE REFUSED', 'TBA100000000005'], ['f', 6, 'FAY REFUSED', 'TBA100000000006']].map(([id, seq, customer, tracking]) =>
      saveBox(Object.assign(structuredClone(S.boxes.get('a')), { id, seq, row: Object.assign({}, S.boxes.get('a').row, { customer, tracking }), sheetRow: null, sentCells: null, sentAt: null, status: 'read', ok: true, photosLinked: false, sendError: undefined })))).then(() => autoSend(), 1)`);
    await L.waitFor(t, 'S.autoSendPaused', 20000).catch(() => {});
    await G.idle(t);
    if (!(await t.ev('!!S.autoSendPaused'))) fail('auto-send not paused after 3 failures in a row (' + ctl.refused + ' refused)');
    if (await t.page.evaluate(() => localStorage.getItem('autoSend')) !== '1') fail('the pause was saved as auto-send off');
    await t.page.click('#gearBtn');
    await t.page.click('#setAutoSend'); await t.page.click('#setAutoSend');       // off and on again: still paused
    if (!/Auto-send is paused: it starts again by itself, or tap Resume auto-send\./.test(await G.noticeText(t))) fail('the switch does not say auto-send is paused: ' + await G.noticeText(t));
    await t.page.click('#setBack');
    const before = Object.assign({}, tried);
    refuse.clear();
    await t.page.waitForTimeout(1500); await G.idle(t);
    if (['DAN', 'EVE', 'FAY'].some(n => tried[n + ' REFUSED'] !== before[n + ' REFUSED'])) fail('auto-send ran while paused');
    // reopened: auto-send works again (the failed boxes stay held for a tap; a new clean box goes by itself)
    step = 'reopen';
    await t.ev(`saveBox(Object.assign(structuredClone(S.boxes.get('a')), { id: 'g', seq: 7, row: Object.assign({}, S.boxes.get('a').row, { customer: 'GUS CLEAN', tracking: 'TBA100000000007' }), sheetRow: null, sentCells: null, sentAt: null, status: 'read', ok: true, photosLinked: false })).then(() => 1)`);
    await G.reload(t);
    await L.waitFor(t, `S.boxes.get('g').sheetRow`, 20000).catch(() => {});
    if (!(await st('g')).sheetRow) fail('auto-send did not work again after the app was reopened');
    if (await t.ev('!!S.autoSendPaused')) fail('still paused after reopening');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail(step + ': exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
