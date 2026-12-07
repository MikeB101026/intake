// Typing and clearing a note while the original merge waits must not pay for that same merge twice.
const assert = require('node:assert/strict');
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_review_note_reverted_double_merge';

(async () => {
  let t, failure, releaseMerge;
  const mergePause = new Promise(resolve => { releaseMerge = resolve; });
  let held = false;
  try {
    const test = await R.open({ async hook(kind) {
      if (kind === 'merge' && !held) { held = true; await mergePause; }
    } }, { port: 19793 });
    t = test.t;
    const id = await R.shootBox(t, ['L1', 'A', 'B'], { finish: false });
    const started = t.page.waitForRequest(req => {
      if (!req.url().startsWith('https://backend.test/')) return false;
      const body = req.postDataJSON();
      return body?.op === 'claude' && body.prompt.startsWith('The images are the INSIDE photos');
    }, { timeout: 10000 });
    await Promise.all([started, t.page.locator('#curFinish').click()]);

    await R.cardText(t, id);
    const note = t.page.locator(`[data-id="${id}"] [data-field="note"]`);
    await note.fill('HANDLE WITH CARE');
    await note.press('Tab');
    await R.L.waitFor(t, `S.boxes.get('${id}').note === 'HANDLE WITH CARE'`, 5000);
    await note.fill('');
    await note.press('Tab');
    await R.L.waitFor(t, `S.boxes.get('${id}').note === ''`, 5000);
    releaseMerge();
    await R.G.idle(t, 15000);

    const merges = test.calls.filter(call => call.kind === 'merge');
    assert.equal((await R.box(t, id)).view, 'ready', 'the original read must finish');
    assert.equal(merges.length, 1,
      `expected one merge across the note reversion, got ${merges.length} (${merges.map(call => call.key).join(', ')})`);
  } catch (error) { failure = error.message; }
  finally { releaseMerge(); if (t) await t.close(); }
  R.report(NAME, !failure, failure);
})();
