// A box that was being read when the app closed is read again at start-up, once (recheck-3 NEW): every later 'online'
// event re-read it (paid) although it had been read since.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_online_resume';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    const day = G.today();
    const box = { id: 'rb1', day, seq: 1, createdAt: Date.now() - 60000, photos: ['p1', 'p2', 'p3'], note: '', status: 'reading',
      row: { customer: '', tracking: '', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }, proof: [], flags: [], badges: [], read: null,
      readError: '', edited: {}, ok: false, sheetRow: null, sentCells: null, trk4s: [], noTotals: false };
    await G.inject(t, [{ id: 'p1', shape: 'L1', kind: 'label', box: 'rb1' }, { id: 'p2', shape: 'A', kind: 'inside', box: 'rb1' }, { id: 'p3', shape: 'B', kind: 'inside', box: 'rb1' }], [box]);
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.has("rb1")', 15000);
    await L.waitFor(t, 'S.boxes.get("rb1").read', 20000);
    await L.waitIdle(t);
    const merges = () => ctl.log.filter(x => x.kind === 'merge' || x.kind === 'main').length;
    const m0 = merges();
    if (m0 !== 1) fail('start-up reads of the box: ' + m0);
    for (let i = 0; i < 2; i++) { await t.page.evaluate(() => window.dispatchEvent(new Event('online'))); await t.page.waitForTimeout(400); await L.waitIdle(t); }
    if (merges() !== m0) fail(`'online' re-read a box already read: ${merges() - m0} more reads`);
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
