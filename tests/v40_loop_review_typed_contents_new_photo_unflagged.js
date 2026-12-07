// A new photo that matches a line typed earlier still needs proof on that line or a warning when the merge omits it.
const assert = require('node:assert/strict');
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_review_typed_contents_new_photo_unflagged';

(async () => {
  let t, failure;
  const contents = 'ALPHA SHOE (1 TOTAL) ///\nFLOOR MAT (1 TOTAL)';
  try {
    const test = await R.open({
      item: { '?': { items: [{ item: 'FLOOR MAT', qty: 1 }], slip: false, invoice: false, flags: [] } },
      merge: () => ({ contents: [{ item: 'ALPHA SHOE', qty: 1, photos: [1] }], flags: [] }),
    }, { port: 19795 });
    t = test.t;
    const id = await R.shootBox(t, ['L1', 'A']);
    await R.cardText(t, id);
    const field = t.page.locator(`[data-id="${id}"] [data-field="contents"]`);
    await field.fill('ALPHA SHOE (1 TOTAL)\nFLOOR MAT (1 TOTAL)');
    await field.press('Tab');
    await R.L.waitFor(t, `S.boxes.get('${id}').edited.contents`, 5000);
    assert.equal((await R.box(t, id)).contents, contents, 'setup: the typed contents were saved before the new photo');

    await R.G2.camOnCard(t, id, 1);
    await R.autoSendOn(t);
    await t.page.locator('#camDone').click();
    await R.L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await R.settle(t);

    const box = await R.box(t, id), drawn = await R.drawn(t, id);
    assert.equal(box.photos.length, 3, 'setup: the new photo must be on the card');
    assert.equal(box.contents, contents, 'the hand-entered count must stay');
    const linked = drawn.lines.some(line => /FLOOR MAT/i.test(line.text) && line.photos.includes(3));
    const warned = [...box.flags, ...box.reasons].some(text => /\bPHOTO 3\b/i.test(text));
    assert.ok(linked || warned,
      `photo 3 must be on its contents line or flagged, got loose photos ${drawn.loose.join(', ')} and ${box.sheetRow ? `auto-sent row ${box.sheetRow}` : box.view}`);
    if (!linked) assert.ok(!box.sheetRow && box.view === 'check', 'a loose, flagged photo must hold the box for a check');
  } catch (error) { failure = error.message; }
  finally { if (t) await t.close(); }
  R.report(NAME, !failure, failure);
})();
