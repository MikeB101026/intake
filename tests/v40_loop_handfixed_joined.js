// Loop 1 batch 6, second pass (same_item_twice): a photo the combining call put on no line, whose own reading names an
// item already on a line, goes on that line (never a second line of the same item) and the box waits on Check for the
// count. With Contents fixed by hand this must hold too: a + Camera photo added after the fix whose item the merge
// matched only by name to an older line is not seen by "NOT IN CONTENTS" (that line has the older photo), so without
// its own flag it would sit on the line without a word and auto-send would put the box in with the typed count.
// Here: label + shoe, read Ready; the operator types the count into Contents; + Camera on the card, one more shoe shot;
// the merge makes one ALPHA SHOE line citing only the older photo. Then auto-send is on.
// Expected: the hand-fixed Contents stay; the card names photo 3 and asks for the count; the box waits on Check and
// does not go into the sheet by itself. Control: the photo the hand fix was made against is not flagged.
const R = require('./lib_loop_reads.js');
const { G, G2, L } = R;
const NAME = 'v40_loop_handfixed_joined';
(async () => {
  const ai = {
    item: { '?': { items: [{ item: 'ALPHA SHOE', qty: 1 }], slip: false, invoice: false, flags: [] } },   // the + Camera shot: another shoe
    merge: (arr, shapes) => shapes.length > 1 ? { contents: [{ item: 'ALPHA SHOE', qty: 1, photos: [1] }], flags: [] } : undefined,
  };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.ev('S.autoSend = false, 1');
    const id = await R.shootBox(t, ['L1', 'A']);
    await R.settle(t, 300);
    const b0 = await R.box(t, id);
    if (b0.view !== 'ready' || b0.contents !== 'ALPHA SHOE (1 TOTAL)') throw new Error('setup: the first read: ' + JSON.stringify({ v: b0.view, c: b0.contents }));
    await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
    const co = `[data-id="${id}"] [data-field="contents"]`;
    await t.page.fill(co, 'ALPHA SHOE (2 TOTAL)');    // the operator fixes the count by hand
    await t.page.press(co, 'Tab');
    await t.page.waitForTimeout(400);
    if ((await R.box(t, id)).contents !== 'ALPHA SHOE (2 TOTAL)') throw new Error('setup: typed contents did not stay');
    await G2.camOnCard(t, id, 1);                      // + Camera on the card: one more inside photo
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await R.settle(t, 1200);
    const b = await R.box(t, id);
    if (b.photos.length !== 3) throw new Error('setup: the shot is not in the box: ' + JSON.stringify(b.photos));
    if (b.contents !== 'ALPHA SHOE (2 TOTAL)') fail('the hand-fixed Contents changed: ' + JSON.stringify(b.contents));
    if (![...b.flags, ...b.reasons].some(x => /\bPHOTO 3\b/i.test(x) && /COUNT/i.test(x))) fail(`photo 3 (added after the contents were fixed by hand, put with the ALPHA SHOE line by name only) is not named for a count check (${b.view}, flags ${JSON.stringify(b.flags)})`);
    if ([...b.flags, ...b.reasons].some(x => /\bPHOTO 2\b/i.test(x))) fail('control: the photo the hand fix was made against is flagged: ' + JSON.stringify(b.flags));
    await R.autoSendOn(t);
    await R.settle(t);
    const x = await R.box(t, id);
    if (x.sheetRow || R.sheetRows(T).some(r => r.cells[1] === 'TBA111111111111')) fail('the box went into the sheet by itself with the newer shoe photo unchecked');
    else if (x.view !== 'check') fail('the box does not need checking (it shows ' + x.view + ')');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
