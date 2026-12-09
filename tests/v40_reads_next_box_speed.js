// recheck-4 #36: NEXT BOX in QUICK CAM, and the Android app's next box, finish the box while the worker keeps shooting
// the next package. Owner, Dec 9 2026 (knowing it about doubles the read ahead's cost): these reads go at fast speed too
// (waiting: true; before, normal speed). Opening the card of a box whose read is still going still puts what hasn't gone
// out yet first (itemReadsUp). ("Finish this box": v40_speed_batch; read ahead: v40_speed_ahead_fast.)
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_reads_next_box_speed';
(async () => {
  const ctl = { lat: { item: 1200 } }, rec = [], held = [];
  let hold = false;
  ctl.hook = async (kind, ids, body) => {
    rec.push({ kind, ids, waiting: !!body.waiting, at: Date.now() });
    if (hold && kind === 'item') await new Promise(r => held.push(r));
  };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await t.page.click('#camBtn');
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    const fast = (from, label) => { const f = rec.slice(from).filter(r => /^(label|verify|item)$/.test(r.kind) && !r.waiting); if (f.length) fail(`${label}: read not at fast speed with the camera still open: ` + JSON.stringify(f.map(r => r.kind + ':' + r.ids.join('+')))); };
    // 1) QUICK CAM: NEXT BOX right after the last photo (its sort not sent yet; more contents photos than read slots)
    let n0 = rec.length;
    for (const s of ['L1', 'A', 'B', 'C', 'D', 'E']) await L.phonePhoto(t, s);
    const id1 = await t.ev('S.current');
    await t.page.click('#newBoxBtn');
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(id1)}).status === 'read'`, 30000); await L.waitIdle(t);
    if (await t.ev('document.querySelector("#cam").hidden')) throw new Error('setup: the camera closed');
    fast(n0, 'NEXT BOX');
    if (!rec.slice(n0).some(r => r.kind === 'item')) fail('NEXT BOX: no item reads recorded');
    // 2) the Android app's next box
    n0 = rec.length;
    for (const s of ['L2', 'F', 'G']) await L.phonePhoto(t, s);
    const id2 = await t.ev('S.current');
    await t.ev('window.__nativeNextBox(), 1');
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(id2)}).status === 'read'`, 30000); await L.waitIdle(t);
    fast(n0, 'the Android app’s next box');
    // 3) NEXT BOX with the contents reads held (5 run, 1 waits for a slot); the camera closes and the card is opened
    n0 = rec.length; hold = true;
    for (const s of ['L3', 'H', 'I', 'A', 'B', 'C', 'D']) await L.phonePhoto(t, s);
    const id3 = await t.ev('S.current');
    await t.page.click('#newBoxBtn');
    for (let i = 0; i < 150 && held.length < 5; i++) await L.sleep(100);
    if (held.length < 5) throw new Error('setup: held item reads ' + held.length);
    await L.waitFor(t, `itemReadWait.length === 1`, 10000);
    fast(n0, 'NEXT BOX (3)');
    await t.page.click('#camClose');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    const n3 = rec.length;
    await G.expand(t, id3);
    hold = false; held.splice(0).forEach(r => r());
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(id3)}).status === 'read'`, 30000); await L.waitIdle(t);
    const later = rec.slice(n3).filter(r => r.kind === 'item');
    if (later.length !== 1 || !later[0].waiting) fail('card opened: the contents read still waiting for a slot did not go at waiting speed: ' + JSON.stringify(later));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
