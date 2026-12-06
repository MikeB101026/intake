// A card note is read again ONCE per edit (recheck-3 CAMERA): pauses while typing (each fired the 700 ms save) must not
// each start a paid read. Leaving the field reads it; staying in it, a longer pause (NOTE_IDLE_MS) reads it, and then
// leaving the field without a change reads nothing more.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_note_read';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await t.ev(`(() => { window.__reads = []; const o = readBox; readBox = (id, opts) => { window.__reads.push(id); return o(id, opts); }; return 1; })()`);
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A'); await L.phonePhoto(t, 'B');
    const id = await t.ev('S.current');
    await t.page.click('#curFinish');
    await L.waitIdle(t);
    const reads = () => t.ev(`window.__reads.filter(x => x === ${JSON.stringify(id)}).length`);
    if (await reads() !== 1) throw new Error('setup reads ' + await reads());
    await G.expand(t, id);
    const note = `[data-id="${id}"] [data-field="note"]`;
    // 1) Typing with two pauses, then leaving the field: one read, with the whole note.
    await t.page.click(note);
    await t.page.keyboard.type('10 OF THE GREEN'); await t.page.waitForTimeout(1200);
    await t.page.keyboard.type(', 5 OF THE PINK'); await t.page.waitForTimeout(1200);
    if (await reads() !== 1) fail(`read while still typing: ${await reads() - 1}`);
    await t.page.click('#listTitle');
    await L.waitIdle(t); await t.page.waitForTimeout(500); await L.waitIdle(t);
    let bx = (await L.boxes(t)).find(b => b.id === id);
    if (await reads() !== 2) fail(`reads after the edit: ${await reads() - 1} (expected 1)`);
    if (bx.readNote !== '10 OF THE GREEN, 5 OF THE PINK') fail('read note ' + JSON.stringify(bx.readNote));
    // 2) Typing, then a long pause with the field still focused: read once; leaving it afterwards adds no read.
    await t.ev('NOTE_IDLE_MS = 1500, 1');
    await t.page.click(note); await t.page.keyboard.press('End');
    await t.page.keyboard.type('; 1 BLUE');
    await t.page.waitForTimeout(800);
    if (await reads() !== 2) fail('read before the long pause');
    await t.page.waitForTimeout(2500);
    await L.waitIdle(t);
    if (await reads() !== 3) fail(`reads after a long pause in the field: ${await reads() - 2} (expected 1)`);
    await t.page.click('#listTitle');
    await t.page.waitForTimeout(800); await L.waitIdle(t);
    bx = (await L.boxes(t)).find(b => b.id === id);
    if (await reads() !== 3) fail(`leaving the field after that read read again: ${await reads() - 3}`);
    if (bx.readNote !== '10 OF THE GREEN, 5 OF THE PINK; 1 BLUE') fail('read note 2 ' + JSON.stringify(bx.readNote));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
