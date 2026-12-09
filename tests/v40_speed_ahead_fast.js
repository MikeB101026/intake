// SPEED R5 (owner, Dec 9 2026, knowing it about doubles the read ahead's cost): the reads done ahead while the worker is
// still shooting go at fast speed too (waiting: true — the backend then asks Claude in fast mode), with the same model
// and the same effort as before: label and tracking check at medium, each contents photo at low; the sort and the merge
// stay on the quick model. (Before, read-ahead went at normal speed: waiting false.)
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_speed_ahead_fast';
(async () => {
  const rec = [];
  const ctl = { hook: async (kind, ids, body) => { rec.push({ kind, ids, waiting: !!body.waiting, effort: body.effort, careful: !!body.careful, fast: !!body.fast }); } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev('S.autoSend = false, 1');
    for (const s of ['L1', 'A', 'B']) await L.phonePhoto(t, s);
    await L.waitFor(t, '!S.sortP.size', 15000); await L.waitIdle(t); await t.page.waitForTimeout(800);
    const ahead = rec.slice(), reads = ahead.filter(r => /^(label|verify|item)$/.test(r.kind));
    if (!reads.some(r => r.kind === 'label') || reads.filter(r => r.kind === 'item').length !== 2) fail('setup: reads ahead ' + JSON.stringify(ahead.map(r => r.kind)));
    const slow = reads.filter(r => !r.waiting);
    if (slow.length) fail('read ahead while shooting not at fast speed: ' + JSON.stringify(slow.map(r => r.kind + ':' + r.ids.join('+'))));
    const effort = { label: 'medium', verify: 'medium', item: 'low' };
    for (const r of reads) if (r.effort !== effort[r.kind] || r.careful || r.fast) fail(`${r.kind} read with other settings: ` + JSON.stringify(r));
    for (const r of ahead.filter(r => /^(classify|sortOne)$/.test(r.kind))) if (!r.fast) fail('the sort left the quick model: ' + JSON.stringify(r));
    // Finish: nothing is read twice, the merge stays quick, the box reads with its photos
    const n = rec.length;
    await t.page.click('#curFinish');
    await L.waitIdle(t, 30000);
    const after = rec.slice(n);
    if (after.some(r => /^(label|verify|item|main)$/.test(r.kind))) fail('Finish read again what was read ahead: ' + JSON.stringify(after.map(r => r.kind)));
    const merge = after.filter(r => r.kind === 'merge');
    if (merge.length !== 1 || !merge[0].fast) fail('merge: ' + JSON.stringify(merge));
    const st = await t.ev('JSON.stringify(allBoxes().map(b => ({ c: b.row.customer, g: b.row.contents })))').then(JSON.parse);
    if (!st.length || st[0].c !== 'JOHN SMITH' || !/ALPHA SHOE/.test(st[0].g) || !/BRAVO SOCK/.test(st[0].g)) fail('box: ' + JSON.stringify(st));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
