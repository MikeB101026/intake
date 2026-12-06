// recheck-4 #35: a box whose label read unsure at medium was read again at high automatically ("medium, then high").
// A later read of the same box with the same label photos and note (+ Camera on its card, DONE) reuses both label reads
// and both tracking checks: no label or check call is paid again, and the card keeps the high reading. Before, the high
// read took the medium read's place in the cache, so each later read paid for the medium label and check again, then for
// the high ones again (or, out of time, kept the unsure medium reading: the card went back to Check).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_reads_high_reuse';
(async () => {
  const ctl = {}, rec = [];
  ctl.hook = async (kind, ids, body) => {
    rec.push(kind + ':' + (body.effort || ''));
    // the medium tracking check reads the label another way: unsure, so the label is read again at high
    if (kind === 'verify' && body.effort === 'medium') return { text: JSON.stringify({ tracking: 'TBA999999999999', weight_printed: '4', weight_unit: 'lb', sure: false }) };
  };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    const id = await t.ev('S.current'), q = JSON.stringify(id);
    await t.page.click('#curFinish');
    await L.waitIdle(t);
    const st = () => t.ev(`JSON.stringify((b => ({ view: viewStatus(b), escalated: !!(b.read || {}).escalated, tracking: b.row.tracking, match: !!((b.read || {}).verify || {}).match, contents: b.row.contents }))(S.boxes.get(${q})))`).then(JSON.parse);
    const s0 = await st();
    if (!s0.escalated || !s0.match || s0.view !== 'ready') throw new Error('setup: not read medium then high: ' + JSON.stringify(s0) + ' ' + JSON.stringify(rec));
    const n0 = rec.length;
    await G.camOnCard(t, id, 1);
    await t.page.click('#camDone');
    await L.waitFor(t, `document.querySelector('#cam').hidden`, 10000);
    await t.page.waitForTimeout(300); await L.waitIdle(t);
    const again = rec.slice(n0).filter(k => /^(label|verify):/.test(k));
    if (again.length) fail('label/check calls paid again for the same label and note: ' + JSON.stringify(again));
    const s1 = await st();
    if (!/CAMERA ITEM/.test(s1.contents)) fail('the + Camera shot was not read with the box: ' + JSON.stringify(s1));
    if (s1.view !== 'ready' || !s1.match || s1.tracking !== 'TBA111111111111') fail('the card lost the high reading: ' + JSON.stringify(s1));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
