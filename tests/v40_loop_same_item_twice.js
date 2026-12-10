// Review of loop 1 batch 6 (merge_dropped fix, introduced): a second photo of an item that IS on a contents line is now
// added as a second line of that same item. The operator shoots a lamp from the front and from the back. Each photo is
// read on its own as TABLE LAMP; the combining call (which looks at the images) makes ONE line, TABLE LAMP qty 1, and
// cites only photo 2 for it. Before batch 6 the box read "WATER /// TABLE LAMP (1 TOTAL)": right. Now loosePhotos
// sees photo 3 on no line and adds its own reading as a new line, so Contents say the box holds TABLE LAMP twice
// ("TABLE LAMP (1 TOTAL) /// TABLE LAMP (1 TOTAL)"), with the flag "PHOTO 4: LEFT OUT OF THE CONTENTS" — it was not
// left out. "Looks good" then Send writes two lamp lines for one lamp.
// Rules: MERGE_PROMPT — photos of the same unit are ONE line; identical units are counted on one line. The app's own
// full read keeps one line per item (readOnce merges a same-named line from its extra photos into the line already
// there). The planner's decision (6 Dec) asks that every inside photo is on a line or flagged, and that an item the
// combining call LEFT OUT is added; an item already on a line is not left out.
// Expected: Contents name TABLE LAMP on one line only (its count may be checked), the water line stays, and photo 4 is
// on a contents line or the card flags it.
// Control (must keep passing): the lamp the combining call really dropped is still added as its own line, Check.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_same_item_twice';
(async () => {
  const one = name => ({ items: [{ item: name, qty: 1 }], slip: false, invoice: false, flags: [] });
  const ai = {
    item: { A: one('THE MOUNTAIN VALLEY SPRING WATER'), C: one('TABLE LAMP'), D: one('TABLE LAMP') },
    merge: (arr, shapes) => shapes.includes('D')
      ? { contents: [{ item: 'THE MOUNTAIN VALLEY SPRING WATER', qty: 1, photos: [1] }, { item: 'TABLE LAMP', qty: 1, photos: [2] }], flags: [] }   // one lamp, front and back: photo 3 not cited
      : { contents: [{ item: 'THE MOUNTAIN VALLEY SPRING WATER', qty: 1, photos: [1] }], flags: [] },                                                  // control: the lamp dropped
  };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const lamps = c => String(c || '').split(/\s*\/\/\/\s*\n?\s*/).filter(l => /TABLE LAMP/.test(l));
  try {
    const id = await R.shootBox(t, ['L1', 'A', 'C', 'D']);
    await R.settle(t, 800);
    const b = await R.box(t, id), d = await R.drawn(t, id), card = await R.cardText(t, id);
    if (!/MOUNTAIN VALLEY SPRING WATER/.test(b.contents)) fail('the water line was lost: ' + JSON.stringify(b.contents));
    if (lamps(b.contents).length !== 1) fail(`one lamp shot from two sides is now ${lamps(b.contents).length} lines of TABLE LAMP in Contents: ${JSON.stringify(b.contents)} (flags ${JSON.stringify(b.flags)})`);
    if (d && d.loose.includes(4) && !/PHOTO 4|Photo 4/.test(card)) fail('photo 4 is on no line and the card says nothing about it');
    // control: a lamp the combining call really left out is still added, and the box waits on Check
    const id2 = await R.shootBox(t, ['L2', 'A', 'C']);
    await R.settle(t, 800);
    const b2 = await R.box(t, id2);
    if (lamps(b2.contents).length !== 1) fail('control: the left-out lamp is not added as its own line: ' + JSON.stringify(b2.contents));
    if (b2.view !== 'check') fail('control: the box with the left-out lamp does not need checking: ' + b2.view);
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t).slice(0, 2)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
