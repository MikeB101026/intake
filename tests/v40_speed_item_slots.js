// SPEED R2 (owner, Dec 9 2026): the contents photos are read 5 at a time (was 3). A sixth waits for a slot; a read that
// Claude answers "busy" (rate limit) fails as before and gives its slot to the next one waiting, and nothing is stuck.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_speed_item_slots';
(async () => {
  const arrived = [], held = new Map(), hold = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']), busy = new Set();
  const ctl = { hook: async (kind, ids, body) => {
    if (kind !== 'item') return;
    arrived.push(ids[0]);
    if (busy.has(ids[0])) return { error: 'Claude is busy (rate limit). Try again in a minute.' };
    if (hold.has(ids[0])) await new Promise(r => held.set(ids[0], r));
  } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    const b64 = {};
    for (const s of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) b64[s] = (await L.jpeg(t.page, s)).toString('base64');
    await t.page.evaluate(b64 => { window.__b64 = b64; }, b64);
    await t.ev(`(() => { window.__res = {}; window.__ir = (shape, box) => { const u = Uint8Array.from(atob(window.__b64[shape]), c => c.charCodeAt(0));
      const p = { id: uid(), box, blob: new Blob([u], { type: 'image/jpeg' }) }; return itemRead(p, false).then(() => 'ok', e => 'err:' + e.message).then(r => { window.__res[shape] = r; }); }; return 1; })()`);
    // 1) seven reads: five go at once, the other two wait for a slot
    await t.ev(`['A', 'B', 'C', 'D', 'E', 'F', 'G'].forEach(s => window.__ir(s, 'Q')), 1`);
    for (let i = 0; i < 60 && arrived.length < 5; i++) await L.sleep(100);
    await L.sleep(800);
    if (arrived.length !== 5) fail('reads on their way at once: ' + arrived.length + ' (' + arrived.join(',') + '), want 5');
    if (await t.ev('itemReadWait.length') !== 2) fail('reads waiting for a slot: ' + await t.ev('itemReadWait.length'));
    // 2) F will be answered "busy"; A ends: F takes its slot, fails, and G takes F's
    busy.add('F'); hold.delete('F');
    held.get('A')();
    await L.waitFor(t, 'window.__res.A && window.__res.F', 10000);
    for (let i = 0; i < 60 && !arrived.includes('G'); i++) await L.sleep(100);
    const res = await t.ev('JSON.stringify(window.__res)').then(JSON.parse);
    if (!/busy/i.test(res.F || '')) fail('the busy answer did not fail its read: ' + JSON.stringify(res));
    if (!arrived.includes('G')) fail('the read after a busy one never got a slot: ' + arrived.join(','));
    // 3) everything ends; no slot is left taken
    for (const [s, r] of held) if (s !== 'A') r();
    await L.waitFor(t, 'Object.keys(window.__res).length === 7', 10000);
    await L.waitFor(t, 'itemReadActive === 0 && !itemReadWait.length', 5000).catch(() => fail('slots left taken: ' + 'see itemReadActive'));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
