// F31: the per-photo sort failed (weak signal), so the read sorts the photos itself; while that sort runs, the operator
// opens the label photo and taps "Make it a label". The flip must stand (v37: the sort's answer, "inside", overwrote
// it, and the box waited on "No label photo").
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'g1_sort_flip';
(async () => {
  let release; const hold = new Promise(r => { release = r; });
  // v40 sorts a box's photos in batched "classify" calls (the first photo at once, then the rest together): every one
  // before Finish fails (weak signal), and the read's own sort is the one held.
  const ctl = { sortFail: true, n: 0, classifyAs: { L2: 'inside' }, hook: async kind => {
    if (kind !== 'classify') return;
    if (ctl.n++, !ctl.fin) { await L.sleep(50); return { error: 'Claude is busy (test).' }; }
    ctl.held = (ctl.held || 0) + 1;                   // a classify held until release(): the race's other half
    await hold;
  } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await L.phonePhoto(t, 'L2'); await L.phonePhoto(t, 'C');
    await L.waitFor(t, '!S.sortP.size', 10000);         // both per-photo sorts failed: no L / IN tags
    const [id, lab] = await t.ev('JSON.stringify([S.current, S.boxes.get(S.current).photos[0]])').then(JSON.parse);
    ctl.fin = true;
    await t.page.click('#curFinish');
    await L.waitFor(t, `S.active.has(${JSON.stringify(id)})`, 10000);
    // the read's own sort call must be on its way (held) when the label is flipped, or there is no race to test
    for (let i = 0; i < 200 && !ctl.held; i++) await L.sleep(50);
    if (!ctl.held || ctl.n < 2) throw new Error('the read sent no sort of its own: no race (classify calls ' + ctl.n + ')');
    await t.page.click(`[data-id="${id}"] [data-act="toggle"]`);
    await t.page.click(`[data-id="${id}"] [data-photo="${lab}"]`);
    await t.page.click('#lbKind');                      // "Make it a label"
    await L.waitFor(t, `S.photos.get(${JSON.stringify(lab)}).kind === 'label'`, 5000);
    if (!(await t.ev(`S.active.has(${JSON.stringify(id)})`))) fail('the read was over before the flip: no race');
    release();                                          // the sort answers "inside" for the label
    await L.waitIdle(t, 20000);
    const kind = await t.ev(`S.photos.get(${JSON.stringify(lab)}).kind`), bx = await L.boxes(t);
    if (kind !== 'label') fail('the flip was overwritten: kind ' + kind);
    if (!ctl.sheet.rows.some(r => r.cells[0] === 'MARY JONES')) fail('box not read with its label: ' + JSON.stringify(bx.map(b => [b.view, b.customer, b.reasons])));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { release(); await t.close(); }
  L.report(NAME, ok, why);
})();
