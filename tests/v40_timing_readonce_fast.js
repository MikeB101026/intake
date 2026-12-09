// SAFE FIX c (owner, Dec 9 2026, "Measure + 3 safe fixes"): the full read (readOnce — used when the read ahead failed, a
// careful Read again, or "Always read at high") goes at fast speed too (waiting: true), like the read ahead: same model,
// same effort, same photos. Before, a box finished with NEXT BOX whose label read ahead failed was read in full at
// normal speed. The sort and the merge stay on the quick model.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_timing_readonce_fast';
(async () => {
  const rec = [];
  const ctl = { hook: async (kind, ids, body) => {
    rec.push({ kind, ids, waiting: !!body.waiting, effort: body.effort, careful: !!body.careful, fast: !!body.fast, n: (body.images || []).length });
    if (kind === 'label') { await L.sleep(50); return { error: 'Claude API error 400: test label failure' }; }   // the read ahead fails: the full read goes
  } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev('S.autoSend = false, 1');
    for (const s of ['L1', 'A', 'B']) await L.phonePhoto(t, s);
    await L.waitFor(t, '!S.sortP.size', 15000); await L.waitIdle(t);
    const n = rec.length;
    await t.ev('finishCurrent(false), 1');              // NEXT BOX: nobody waits on the card
    await L.waitIdle(t, 30000);
    const main = rec.slice(n).filter(r => r.kind === 'main');
    if (main.length !== 1) fail('full reads: ' + JSON.stringify(rec.slice(n).map(r => r.kind)));
    else {
      if (!main[0].waiting) fail('the full read did not go at fast speed (waiting false)');
      if (main[0].effort !== 'medium' || main[0].careful || main[0].fast || main[0].n !== 3) fail('the full read changed: ' + JSON.stringify(main[0]));
    }
    const bx = await L.boxes(t);
    if (bx.length !== 1 || bx[0].customer !== 'JOHN SMITH' || !/ALPHA SHOE/.test(bx[0].contents)) fail('box: ' + JSON.stringify(bx));
    // Read again (careful, high): fast too, still high and careful
    const m = rec.length, id = bx[0].id;
    await t.ev(`queueRead(${JSON.stringify(id)}, { effort: 'high', careful: true }), 1`);
    await L.waitIdle(t, 30000);
    const again = rec.slice(m).filter(r => r.kind === 'main');
    if (again.length !== 1 || !again[0].waiting || again[0].effort !== 'high' || !again[0].careful) fail('careful read: ' + JSON.stringify(again));
    if (rec.filter(r => /^(classify|merge|sortOne)$/.test(r.kind)).some(r => !r.fast)) fail('a sort or merge left the quick model');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
