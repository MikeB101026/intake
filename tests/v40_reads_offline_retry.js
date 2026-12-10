// recheck-4 #15: a read that failed with no connection ('No connection to the backend…', or a request that took too
// long) is tried again by itself when the app starts with signal, and when the backend answers again (the sheet check
// every 30 s) — not only on an 'online' event or a return to the screen, which never come when the app is reopened, or
// when Wi-Fi had no internet while QUICK CAM keeps the screen on. (A) boxes stored in Error, app reopened with signal:
// read with no event. (B) a read that fails at start-up (Claude unreachable, the sheet answering), then Claude reachable
// again: read at the next sheet check (syncDay, called here for its 30 s timer), never twice.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_reads_offline_retry';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    const day = G.today();
    const mk = (id, seq, status, readError) => ({ id, day, seq, createdAt: Date.now() - 600000 + seq, photos: [id + '1', id + '2'], note: '', status,
      row: { customer: '', tracking: '', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }, proof: [], flags: [], badges: [], read: null,
      readError, edited: {}, ok: false, sheetRow: null, sentCells: null, trk4s: [], noTotals: false });
    const ph = (box, a, b) => [{ id: box + '1', shape: a, kind: 'label', box }, { id: box + '2', shape: b, kind: 'inside', box }];
    await G.inject(t, [...ph('ea', 'L1', 'A'), ...ph('eb', 'L2', 'B')], [mk('ea', 1, 'error', 'No connection to the backend. Check your signal and try again.'),
      mk('eb', 2, 'error', 'The backend took too long to answer. Try again.')]);
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.has("ea")', 15000);
    try { await L.waitFor(t, `['ea', 'eb'].every(id => S.boxes.get(id).status === 'read')`, 15000); }
    catch (e) { fail('(A) boxes in Error after no signal were not read at start-up: ' + await t.ev(`JSON.stringify(['ea', 'eb'].map(id => S.boxes.get(id).status))`)); }
    await L.waitIdle(t);
    const mains = id => ctl.log.filter(x => (x.kind === 'main' || x.kind === 'label') && x.ids.includes(id)).length;   // one per read of the box
    if (mains('L1') !== 1 || mains('L2') !== 1) fail(`(A) label reads: L1 ${mains('L1')} L2 ${mains('L2')} (expected 1 each)`);
    // (B) Claude unreachable while the sheet answers; the box being read at start-up fails, then Claude is back
    await G.inject(t, ph('fa', 'L3', 'C'), [mk('fa', 3, 'queued', '')]);
    ctl.offline = ['claude'];
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.has("fa")', 15000);
    await L.waitFor(t, `S.boxes.get('fa').status === 'error'`, 15000);
    await L.waitIdle(t);
    if (!/No connection to the backend/.test(await t.ev(`S.boxes.get('fa').readError`))) fail('(B) setup: ' + await t.ev(`S.boxes.get('fa').readError`));
    ctl.offline = false;
    const n0 = mains('L3');
    await t.ev('syncDay(), 1');                       // the 30-second sheet check: the backend answers
    try { await L.waitFor(t, `S.boxes.get('fa').status === 'read'`, 15000); }
    catch (e) { fail('(B) not read once the backend answered again: ' + await t.ev(`S.boxes.get('fa').status`)); }
    await L.waitIdle(t);
    await t.ev('syncDay(), 1'); await t.page.waitForTimeout(800); await L.waitIdle(t);
    if (mains('L3') - n0 !== 1) fail(`(B) label reads after the backend answered: ${mains('L3') - n0} (expected 1)`);
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
