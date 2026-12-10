// recheck-4 #8: every box read gives up in the end (READ_MS; QUICK_MS for a sort or merge), like the item reads. Boxes are
// read one at a time, so a label read that never answers (bad signal: no error, no reply) used to hold the only read slot:
// every box behind it stayed Waiting until the app restarted. Now box 1's hung label read times out, box 1 is read the
// full way (main read + tracking check), and box 2 is read after it. A box whose full read hangs too ends in Error
// ("took too long") and the box behind it is still read.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_reads_timeout';
(async () => {
  const ctl = {};
  ctl.hook = async (kind, ids) => {
    if (kind === 'label' && ids.some(x => x === 'L1' || x === 'L3')) await new Promise(() => {});   // never answers
    if (kind === 'main' && ids.includes('L3')) await new Promise(() => {});
  };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false; try { READ_MS = 2500; } catch (e) {} 1`);   // (an older app has no READ_MS: its reads never give up)
    const ids = [];
    for (const [lab, it] of [['L1', 'A'], ['L2', 'B'], ['L3', 'C'], ['L4', 'D']]) {
      await L.phonePhoto(t, lab); await L.phonePhoto(t, it);
      ids.push(await t.ev('S.current'));
      await t.page.click('#curFinish');
    }
    try { await L.waitFor(t, `${JSON.stringify(ids)}.every(id => ['read', 'error'].includes(S.boxes.get(id).status)) && !S.active.size && !S.readQ.length`, 40000); }
    catch (e) { fail('reads still held: ' + JSON.stringify((await L.boxes(t)).map(b => b.status)) + ' active ' + await t.ev('S.active.size') + ' waiting ' + await t.ev('S.readQ.length')); }
    const bx = await L.boxes(t), st = id => bx.find(b => b.id === id) || {};
    if (st(ids[0]).customer !== 'JOHN SMITH' || st(ids[0]).status !== 'read') fail('box 1 (its label read hung) not read the full way: ' + JSON.stringify(st(ids[0])));
    if (st(ids[1]).customer !== 'MARY JONES') fail('box 2 not read behind it: ' + JSON.stringify(st(ids[1])));
    const e3 = await t.ev(`S.boxes.get(${JSON.stringify(ids[2])}).readError`);
    if (st(ids[2]).status !== 'error' || !/took too long/.test(e3)) fail('box 3 (every read hung): ' + st(ids[2]).status + ' ' + JSON.stringify(e3));
    if (st(ids[3]).customer !== 'ANNA LEE') fail('box 4 not read behind the hung one: ' + JSON.stringify(st(ids[3])));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
