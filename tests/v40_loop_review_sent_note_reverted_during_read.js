// Clearing a note from a sent card while its read is in flight must leave the card with the cleared note's contents.
const assert = require('node:assert/strict');
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_review_sent_note_reverted_during_read';

(async () => {
  let t, failure, releaseLabel;
  const labelPause = new Promise(resolve => { releaseLabel = resolve; });
  const temporary = 'THERE ARE TWO TABLE LAMPS';
  const ai = {
    async hook(kind, shapes, body) {
      if (kind === 'label' && R.noteOf(body) === temporary) await labelPause;
    },
    merge(per, shapes, body) {
      return { contents: [
        { item: 'TABLE LAMP', qty: R.noteOf(body) === temporary ? 2 : 1, photos: [1] },
        { item: 'FLOOR MAT', qty: 1, photos: [2] },
      ], flags: [] };
    },
  };
  try {
    const test = await R.open(ai, { port: 19794 });
    t = test.t;
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'A', 'B']);
    await R.settle(t);
    const before = await R.box(t, id);
    assert.ok(before.sheetRow && before.contents.includes('TABLE LAMP (1 TOTAL)'), 'setup: the original count reached the sheet');

    await R.cardText(t, id);
    const note = t.page.locator(`[data-id="${id}"] [data-field="note"]`);
    async function typeNote(value) {
      await note.fill(value);
      await note.press('Tab');
    }
    const started = t.page.waitForRequest(req => {
      if (!req.url().startsWith('https://backend.test/')) return false;
      const body = req.postDataJSON();
      return body?.op === 'claude' && body.prompt.startsWith('Read this photo of the OUTSIDE') && R.noteOf(body) === temporary;
    }, { timeout: 7000 });
    await Promise.all([started, typeNote(temporary)]);
    await typeNote('');
    await R.L.waitFor(t, `S.boxes.get('${id}').note === ''`, 5000);
    releaseLabel();
    await R.G.idle(t, 15000);

    const after = await R.box(t, id);
    assert.equal(after.note, '', 'the cleared note must stay cleared');
    assert.equal(after.contents, before.contents, 'a read for the discarded note must not change the contents shown on the sent card');
  } catch (error) { failure = error.message; }
  finally { releaseLabel(); if (t) await t.close(); }
  R.report(NAME, !failure, failure);
})();
