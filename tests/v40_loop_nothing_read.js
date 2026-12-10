// Owner report, 6 Dec (test app), second half: an inside photo whose own reading found NOTHING (a blurry item on a
// floor) sat loose under the contents lines with no warning, and the box went into the sheet by itself.
// Planner's decision: after a read, every inside photo that is not a slip or invoice is on a contents line or the card
// shows a clear flag for it; when its own reading found nothing, the card flags that photo ("nothing read: retake it
// or type it in") and the box needs checking.
// Here: label, water, a blurry photo (its own reading: no items), a lamp. The merge call is honest: a water line and a
// lamp line, each with its photo. Auto-send is on. Today: Ready, sent, the blurry photo loose under the lines.
// Control (must stay as it is): a packing slip photo that is on no line (its lines carry the item's photo) is not
// flagged — the box stays Ready and goes in by itself.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_nothing_read';
(async () => {
  const one = name => ({ items: [{ item: name, qty: 1 }], slip: false, invoice: false, flags: [] });
  const ai = {
    item: { A: one('THE MOUNTAIN VALLEY SPRING WATER'), B: { items: [], slip: false, invoice: false, flags: [] }, C: one('TABLE LAMP'),
      D: { items: [{ item: 'DELTA MUG', qty: 2 }], slip: true, invoice: false, flags: [] }, E: one('DELTA MUG') },
    merge: (arr, shapes) => shapes.includes('D')
      ? { contents: [{ item: 'DELTA MUG', qty: 2, photos: [2] }], flags: [] }                                  // the slip's line, with the item's photo
      : { contents: arr.filter(e => e.items.length).map(e => ({ item: e.items[0].item, qty: 1, photos: [e.n] })), flags: [] },
  };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'A', 'B', 'C']);
    await R.settle(t);
    const b = await R.box(t, id), d = await R.drawn(t, id), card = await R.cardText(t, id);
    if (!/SPRING WATER/.test(b.contents) || !/TABLE LAMP/.test(b.contents)) fail('setup: the two lines read: ' + JSON.stringify(b.contents));
    const said = R.NOTHING_READ.test(card) || [...b.flags, ...b.reasons].some(x => R.NOTHING_READ.test(x));
    if (d && d.loose.includes(3) && !said) fail('photo 3 (nothing read in it) is on no contents line and the card says nothing about it');
    else if (!said) fail('the card does not say that nothing was read in photo 3');
    if (b.sheetRow || R.sheetRows(T).some(r => r.cells[1] === 'TBA111111111111')) fail('the box went into the sheet by itself, without a check');
    else if (b.view !== 'check') fail('the box does not need checking (it shows ' + b.view + ')');
    // control: a slip photo on no line
    const id2 = await R.shootBox(t, ['L2', 'D', 'E']);
    await R.settle(t);
    const b2 = await R.box(t, id2), card2 = await R.cardText(t, id2);
    if (b2.contents !== 'DELTA MUG (2 TOTAL)' || b2.reasons.length || R.NOTHING_READ.test(card2)) fail('control: a packing slip photo on no line must not be flagged: ' + JSON.stringify({ c: b2.contents, f: b2.flags, r: b2.reasons }));
    if (!b2.sheetRow) fail('control: the box with a slip no longer goes in by itself (' + b2.view + ')');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
