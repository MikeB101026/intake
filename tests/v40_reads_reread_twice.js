// recheck-4 #37: "Read again" tapped a second time while that same read runs (or double-tapped) adds nothing: one
// high-effort careful read, not a second full one after it (each is paid, at the fast price as the worker waits).
// (1) a Ready card: Read again, then again while it reads; (2) a card in the sheet: a double tap. (3) control: Read again
// during the read of a changed note (medium) still reads the box again after it, at high (r_R10_merge (g) for a box in
// the sheet).
const { G, G2, L, begin5, shot, typeField } = require('./lib_g5.js');
const NAME = 'v40_reads_reread_twice';
(async () => {
  const ctl = {};
  const t = await begin5(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  let release = () => {};
  const hold = () => { ctl.gate = { claude: new Promise(r => { release = () => { ctl.gate = null; r(); }; }) }; };
  try {
    await t.ev(`S.autoSend = false, 1`);
    await t.ev(`(() => { window.__reads = []; const o = readBox; readBox = (id, opts) => { window.__reads.push({ id, effort: opts && opts.effort || '', careful: !!(opts && opts.careful) }); return o(id, opts); }; return 1; })()`);
    const ids = [];
    for (const [lab, it] of [['L1', 'A'], ['L2', 'B'], ['L3', 'C']]) { await shot(t, lab); await shot(t, it); ids.push(await t.ev('S.current')); await t.page.click('#curFinish'); await G.idle(t); }
    const reads = id => t.ev(`window.__reads.filter(x => x.id === ${JSON.stringify(id)})`);
    const reread = id => t.page.click(`[data-id="${id}"] [data-act="reread"]`);
    // 1) Read again, then again while it reads
    let id = ids[0], r0 = (await reads(id)).length, m0 = ctl.log.filter(x => x.kind === 'main').length;
    await G2.expand(t, id);
    hold(); await reread(id);
    await L.waitFor(t, `S.active.has(${JSON.stringify(id)})`, 10000);
    await t.page.waitForTimeout(200);
    await reread(id);
    await t.page.waitForTimeout(200); release(); await t.page.waitForTimeout(300); await G.idle(t);
    let r = (await reads(id)).slice(r0);
    if (r.length !== 1 || r[0].effort !== 'high' || !r[0].careful) fail('(1) reads after two taps: ' + JSON.stringify(r));
    if (ctl.log.filter(x => x.kind === 'main').length - m0 !== 1) fail('(1) full reads paid: ' + (ctl.log.filter(x => x.kind === 'main').length - m0));
    // 2) a card in the sheet: double tap
    id = ids[1];
    await t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]), 1`); await G.idle(t);
    if (!(await t.ev(`S.boxes.get(${JSON.stringify(id)}).sheetRow`))) throw new Error('setup: box 2 not sent');
    r0 = (await reads(id)).length; m0 = ctl.log.filter(x => x.kind === 'main').length;
    await G2.expand(t, id);
    hold(); await t.page.dblclick(`[data-id="${id}"] [data-act="reread"]`);
    await t.page.waitForTimeout(300); release(); await t.page.waitForTimeout(300); await G.idle(t);
    r = (await reads(id)).slice(r0);
    if (r.length !== 1) fail('(2) reads after a double tap on a card in the sheet: ' + JSON.stringify(r));
    if (ctl.log.filter(x => x.kind === 'main').length - m0 !== 1) fail('(2) full reads paid: ' + (ctl.log.filter(x => x.kind === 'main').length - m0));
    // 3) control: Read again during a note's (medium) read: read again after it, at high
    id = ids[2]; r0 = (await reads(id)).length;
    hold();
    await typeField(t, id, 'note', 'ALSO 2 PHONE CASE');
    await L.waitFor(t, `S.active.has(${JSON.stringify(id)})`, 10000);
    await reread(id);
    await t.page.waitForTimeout(200); release(); await t.page.waitForTimeout(300); await G.idle(t);
    r = (await reads(id)).slice(r0);
    if (r.length !== 2 || r[1].effort !== 'high' || !r[1].careful) fail('(3) Read again during a medium read: ' + JSON.stringify(r));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { release(); await t.close(); }
  L.report(NAME, ok, why);
})();
