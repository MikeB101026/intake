// Item reads (recheck-3 CAMERA, SPEED residual): (1) a read that hangs on bad signal gives its slot up after
// ITEM_READ_MS, so three hung reads no longer block every later one; (2) when a box is finished and someone waits on it,
// its item reads still waiting for a slot go first, at waiting speed.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_item_reads';
(async () => {
  const ctl = {}, order = [], hang = new Set(['C', 'D', 'E']), slow = new Set(), held = new Map();
  ctl.hook = async (kind, ids, body) => {
    if (kind !== 'item') return;
    order.push({ id: ids[0], waiting: !!body.waiting });
    if (hang.has(ids[0])) await new Promise(() => {});
    if (slow.has(ids[0])) await new Promise(r => held.set(ids[0], r));
  };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const b64 = {};
    for (const s of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'L2', 'L3']) b64[s] = (await L.jpeg(t.page, s)).toString('base64');
    await t.page.evaluate(b64 => { window.__b64 = b64; }, b64);
    await t.ev(`(() => { window.__ir = (shape, box, waiting) => { const u = Uint8Array.from(atob(window.__b64[shape]), c => c.charCodeAt(0));
      const p = { id: uid(), box, blob: new Blob([u], { type: 'image/jpeg' }) }; return itemRead(p, !!waiting).then(() => 'ok', e => 'err:' + e.message); }; return 1; })()`);
    // 1) three hung reads, then a normal one: it gets a slot once they time out.
    await t.ev('ITEM_READ_MS = 1200, 1');
    await t.ev(`(() => { window.__res = {}; for (const s of ['C', 'D', 'E', 'F']) window.__ir(s, 'Q').then(r => { window.__res[s] = r; }); return 1; })()`);
    await t.page.waitForTimeout(600);
    if (await t.ev('window.__res.F')) fail('the fourth read ran while three slots were taken');
    try { await L.waitFor(t, 'window.__res.F === "ok"', 6000); } catch (e) { fail('the fourth read never got a slot from the hung ones: ' + await t.ev('JSON.stringify(window.__res)')); }
    const res = await t.ev('JSON.stringify(window.__res)').then(JSON.parse);
    if (!['C', 'D', 'E'].every(s => /took too long/.test(res[s] || ''))) fail('hung reads did not time out: ' + JSON.stringify(res));
    // 2) three slow reads take the slots; box X's two reads queue, then box Y's two; box Y is finished (waiting).
    await t.ev('ITEM_READ_MS = 45000, 1');
    hang.clear(); order.length = 0; ['G', 'H', 'I'].forEach(s => slow.add(s));
    await t.ev(`(() => { window.__res2 = []; const go = (s, box) => window.__ir(s, box).then(() => window.__res2.push(s));
      go('G', 'Z'); go('H', 'Z'); go('I', 'Z'); go('A', 'X'); go('B', 'X'); go('L2', 'Y'); go('L3', 'Y'); return 1; })()`);
    await t.page.waitForTimeout(500);
    await t.ev(`itemReadsUp('Y'), 1`);
    for (let i = 0; i < 100 && held.size < 3; i++) await L.sleep(50);
    if (held.size < 3) throw new Error('setup: the three slow reads did not all start: ' + [...held.keys()]);
    // One slot frees (G's read ends); H and I keep theirs. The queued reads then go through that one slot one after
    // another, so the order they reach the backend is the queue's order (three slots freed at once would start three
    // uploads together, and which arrives first would be a race between their picture encodings).
    held.get('G')();
    await L.waitFor(t, 'window.__res2.length === 5', 15000);
    held.get('H')(); held.get('I')();
    await L.waitFor(t, 'window.__res2.length === 7', 15000);
    const later = order.slice(3);
    if (later.map(x => x.id).join(',') !== 'L2,L3,A,B') fail('order after the slots freed: ' + JSON.stringify(later));
    if (!later.slice(0, 2).every(x => x.waiting) || later.slice(2).some(x => x.waiting)) fail('waiting flags: ' + JSON.stringify(later));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
