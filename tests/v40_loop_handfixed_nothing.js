// Audit of loop 1 batch 6 (nothing_read): an inside photo whose own reading found nothing is flagged on the card and
// holds the box on Check — also when the box's Contents were fixed by hand before that photo was added. The fixer's
// decision: "Contents fixed by hand: a photo the hand fix was made against gets no photo flag. A newer photo that read
// nothing is flagged." Without it, the photo added with + Camera after the fix sits loose on the card without a word
// and auto-send puts the box into the sheet by itself (planner, 6 Dec: every inside photo is on a contents line or the
// card flags it; never sent silently).
// Here: label + shoe, read Ready; the operator types the count into Contents; + Camera on the card, one shot whose own
// reading finds nothing, DONE. Then auto-send is on.
// Control (must stay): the shoe photo the hand fix was made against is not flagged.
const R = require('./lib_loop_reads.js');
const { G, G2, L } = R;
const NAME = 'v40_loop_handfixed_nothing';
(async () => {
  const ai = { item: { '?': { items: [], slip: false, invoice: false, flags: [] } } };   // the + Camera shot: nothing read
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
    const b = await R.box(t, id), card = await R.cardText(t, id);
    if (b.photos.length !== 3) throw new Error('setup: the shot is not in the box: ' + JSON.stringify(b.photos));
    if (b.contents !== 'ALPHA SHOE (2 TOTAL)') fail('the hand-fixed Contents changed: ' + JSON.stringify(b.contents));
    const said = R.NOTHING_READ.test(card) || [...b.flags, ...b.reasons].some(x => R.NOTHING_READ.test(x));
    if (!said) fail(`photo 3 (added after the contents were fixed by hand; nothing read in it) is on no contents line and the card says nothing about it (${b.view}, flags ${JSON.stringify(b.flags)})`);
    if ([...b.flags, ...b.reasons].some(x => /\bPHOTO 2\b/i.test(x))) fail('control: the photo the hand fix was made against is flagged: ' + JSON.stringify(b.flags));
    await R.autoSendOn(t);
    await R.settle(t);
    const x = await R.box(t, id);
    if (x.sheetRow || R.sheetRows(T).some(r => r.cells[1] === 'TBA111111111111')) fail('the box went into the sheet by itself with the photo that read nothing loose on its card');
    else if (x.view !== 'check') fail('the box does not need checking (it shows ' + x.view + ')');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
