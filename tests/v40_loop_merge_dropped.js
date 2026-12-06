// Owner report, 6 Dec (test app): a box with 3 inside photos got the contents of one; the other photos sat loose under
// that line with no warning. Planner's decision: after a read, every inside photo that is not a slip or invoice is on a
// contents line, or the card flags it. When the photo's OWN reading named items that the merge call left out, they are
// added as their own line(s) with that photo, and the box needs checking (so it never goes into the sheet by itself).
// Here: label, a case of water, a lamp. Each inside photo is read alone (water; TABLE LAMP), then the merge call answers
// with the water line only. Auto-send is on, the watch list is loaded: today the box reads Ready and goes into the sheet
// as "WATER (1 TOTAL)" with the lamp photo loose under the line.
// Control (must stay as it is): a merge that puts two photos on ONE line as the same unit is fine — Ready, no flag.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_merge_dropped';
(async () => {
  const one = name => ({ items: [{ item: name, qty: 1 }], slip: false, invoice: false, flags: [] });
  const ai = {
    item: { A: one('THE MOUNTAIN VALLEY SPRING WATER'), C: one('TABLE LAMP'), D: one('DELTA MUG'), E: one('DELTA MUG BOX') },
    merge: (arr, shapes) => shapes.includes('D')
      ? { contents: [{ item: 'DELTA MUG', qty: 1, photos: [1, 2] }], flags: [] }                              // the same unit twice: one line
      : { contents: [{ item: 'THE MOUNTAIN VALLEY SPRING WATER', qty: 1, photos: [1] }], flags: [] },         // the lamp is left out
  };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.G.setLs(t, { autoSend: '1' }); await t.ev('S.autoSend = true, 1');
    await R.L.waitFor(t, 'Array.isArray(S.watch)', 10000);
    // the box of the report: label, water, lamp
    const id = await R.shootBox(t, ['L1', 'A', 'C']);
    await t.page.waitForTimeout(1500); await R.G.idle(t);
    const b = await R.box(t, id), d = await R.drawn(t, id);
    const lamp = b.proof.find(c => /TABLE LAMP/.test(c.line));
    if (!/TABLE LAMP/.test(b.contents)) fail('the lamp its own photo named is not in Contents: ' + JSON.stringify(b.contents));
    else if (!lamp || !lamp.n.includes(3)) fail('the lamp has no line of its own with its photo (photo 3): ' + JSON.stringify(b.proof));
    if (!/MOUNTAIN VALLEY SPRING WATER/.test(b.contents)) fail('the water line was lost: ' + JSON.stringify(b.contents));
    if (d && d.loose.length && !/TABLE LAMP/.test(b.contents)) fail(`photo ${d.loose.join(', ')} is drawn on no contents line and the card says nothing about it`);
    if (b.sheetRow || R.sheetRows(T).some(r => r.cells[1] === 'TBA111111111111')) fail('the box went into the sheet by itself, without a check: row ' + JSON.stringify(R.sheetRows(T).map(r => r.cells[6])));
    else if (b.view !== 'check') fail('the box does not need checking (it shows ' + b.view + ')');
    // control: two photos of one unit on one line
    const id2 = await R.shootBox(t, ['L2', 'D', 'E']);
    await t.page.waitForTimeout(1500); await R.G.idle(t);
    const b2 = await R.box(t, id2);
    if (b2.contents !== 'DELTA MUG (1 TOTAL)' || b2.flags.length || b2.reasons.length) fail('control: two photos of one unit on one line must stay clean: ' + JSON.stringify({ c: b2.contents, f: b2.flags, r: b2.reasons }));
    if (!b2.sheetRow) fail('control: a clean box no longer goes in by itself (' + b2.view + ')');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
