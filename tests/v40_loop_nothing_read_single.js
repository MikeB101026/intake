// The owner's 6 Dec report (a photo that gave nothing sits on the card with no warning), on a box with ONE inside
// photo: that photo is read alone and nothing is combined (readAhead's one-photo branch), so when its reading finds
// nothing the box has NO contents at all — and it still reads Ready and goes into the sheet by itself with an empty
// Contents cell (column G), the photo loose on the card without a word.
// Planner's decision: when a photo's own reading found nothing, the card flags that photo ("nothing read: retake it or
// type it in") and the box needs checking.
// Control (must stay as it is): a box with a label photo only (nothing inside was shot) still goes in by itself.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_nothing_read_single';
(async () => {
  const ai = { item: { B: { items: [], slip: false, invoice: false, flags: [] } } };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'B']);
    await R.settle(t);
    const b = await R.box(t, id), card = await R.cardText(t, id);
    const row = R.sheetRows(T).find(r => r.cells[1] === 'TBA111111111111');
    const said = R.NOTHING_READ.test(card) || [...b.flags, ...b.reasons].some(x => R.NOTHING_READ.test(x));
    if (b.customer !== 'JOHN SMITH') fail('setup: label not read: ' + JSON.stringify(b));
    if (!said) fail('the card does not say that nothing was read in the box’s only inside photo');
    if (b.sheetRow || row) fail('the box went into the sheet by itself with Contents ' + JSON.stringify(row ? row.cells[6] : b.contents));
    else if (b.view !== 'check') fail('the box does not need checking (it shows ' + b.view + ')');
    // control: only a label photo
    const id2 = await R.shootBox(t, ['L2']);
    await R.settle(t);
    const b2 = await R.box(t, id2);
    if (!b2.sheetRow || b2.reasons.length) fail('control: a box with only its label photo no longer goes in by itself: ' + JSON.stringify({ v: b2.view, r: b2.reasons }));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
