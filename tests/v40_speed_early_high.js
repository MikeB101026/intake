// SPEED R1 (owner, Dec 9 2026): a label whose medium read comes back unsure is read again at high effort AT ONCE, while
// the box is still being shot — before, that re-read waited for Finish and the merge, and when the read had used more
// than 10 s by then (READ_BUDGET_MS / 2) it was skipped, so the box stayed on Check. Now Finish takes the early re-read
// (or waits for it) whatever the time; it is never asked twice for the same label photos, and a new label photo gets
// its own (as before). A label that reads clear is never re-read (control).
const R = require('./lib_loop_reads.js');
const NAME = 'v40_speed_early_high';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LABEL = trk => ({ text: JSON.stringify({ customer: 'JOHN SMITH', tracking: trk, weight_printed: '4', weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] }) });
(async () => {
  let unsureOn = new Set(['L1']), slowMerge = 0;
  const ai = {
    hook: async (kind, shapes, body) => {
      // the medium label read of L1 can't make out one digit; the high one (lib_g1's default) reads it all
      if (kind === 'label' && body.effort === 'medium' && shapes.some(s => unsureOn.has(s))) { await sleep(150); return LABEL('TBA1111111?1111'); }
      if (kind === 'merge' && slowMerge) await sleep(slowMerge);
      return undefined;
    }
  };
  const { T, t, calls } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const highs = (from = 0) => calls.slice(from).filter(c => c.kind === 'label' && c.effort === 'high');
  try {
    // 1) L1 + two inside photos; the merge after Finish takes 11 s (past the 10-s budget for a re-read at Finish)
    slowMerge = 11000;
    for (const s of ['L1', 'A', 'B']) await R.shot(t, s);
    for (let i = 0; i < 80 && !highs().length; i++) await sleep(100);
    const early = highs();
    if (early.length !== 1) fail('the unsure label was not read again at high while the box was still shot: ' + JSON.stringify(early.map(c => c.shapes)));
    const tFinish = Date.now(), id = await t.ev('S.current');
    await t.page.click('#curFinish');
    await sleep(300); await R.G.idle(t, 60000);
    const all = highs(), b = await R.box(t, id), read = await t.ev(`JSON.stringify(S.boxes.get(${JSON.stringify(id)}).read)`).then(JSON.parse);
    if (all.length !== 1) fail('the label was read at high ' + all.length + ' times (once is enough): ' + JSON.stringify(all.map(c => c.shapes)));
    if (all.length && all[0].at > tFinish) fail('the high re-read started only after Finish');
    if (b.tracking !== 'TBA111111111111' || !read || !read.escalated) fail('Finish did not take the high re-read (the 10-s budget skipped it?): ' + JSON.stringify({ trk: b.tracking, read }));
    if (calls.some(c => c.kind === 'main')) fail('a full read was paid for as well: ' + JSON.stringify(calls.filter(c => c.kind === 'main').map(c => c.shapes)));
    // 2) a second label photo arrives after the early re-read: the new label set gets its own re-read, once
    slowMerge = 0; unsureOn = new Set(['L2']);
    const n2 = calls.length;
    for (const s of ['L2', 'C']) await R.shot(t, s);
    for (let i = 0; i < 80 && !highs(n2).length; i++) await sleep(100);
    await R.shot(t, 'L3');                                   // (another label photo of the same box: a new set)
    await sleep(1500);
    const id2 = await t.ev('S.current');
    await t.page.click('#curFinish');
    await sleep(300); await R.G.idle(t, 60000);
    const sets = highs(n2).map(c => c.shapes.join('+')), seen = {};
    for (const s of sets) seen[s] = (seen[s] || 0) + 1;
    if (Object.values(seen).some(n => n > 1)) fail('the same label photos were read at high twice: ' + JSON.stringify(seen));
    if (!seen['L2+L3']) fail('the new label photos were not read again at high: ' + JSON.stringify(seen));
    const b2 = await t.ev(`JSON.stringify(S.boxes.get(${JSON.stringify(id2)}).read)`).then(JSON.parse);
    if (!b2 || !b2.escalated) fail('box 2 did not use its high re-read: ' + JSON.stringify(b2));
    // 3) control: a clear label is never read again at high
    unsureOn = new Set();
    const n3 = calls.length;
    await R.shootBox(t, ['L4', 'D']);
    if (highs(n3).length) fail('a clear label was read again at high: ' + JSON.stringify(highs(n3).map(c => c.shapes)));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
