// recheck-4 #7: a note typed on a finished card, then "Send to sheet" tapped on that card (auto-send off). The tap's
// mousedown takes the focus from the note, whose change starts the note's read; that read used to redraw the card (and
// show "Reading…" above the list) before the mouseup, so the click never came and the box stayed Ready, unsent. Now the
// list stays as it is until the tap's click: the tap is kept, the box is read once with the note and goes in with it.
const { G, G2, L, begin5, shot, view, rowWith } = require('./lib_g5.js');
const NAME = 'v40_ui_note_send_tap';
(async () => {
  const ctl = {};
  const t = await begin5(ctl);
  let ok = true, why = '';
  const fail = s => { ok = false; why += ' ' + s; };
  try {
    await G.setLs(t, { autoSend: '0' });
    await G.reload(t);
    for (const s of ['L1', 'A', 'B']) await shot(t, s);
    const id = await t.ev('S.current');
    await t.page.click('#curFinish');
    await L.waitFor(t, `viewStatus(S.boxes.get(${JSON.stringify(id)})) === 'ready'`, 20000);
    await G.idle(t);
    await G2.expand(t, id);
    // every read of a box from here on is counted (one paid read for the note, not two)
    await t.ev(`(() => { const o = readBox; window.__reads = []; readBox = (i, o2) => { window.__reads.push(i); return o(i, o2); }; return 1; })()`);
    const note = `[data-id="${id}"] [data-field="note"]`;
    await t.page.click(note);
    await t.page.keyboard.type('ALSO 2 PHONE CASE');
    await t.page.waitForTimeout(300);
    // a finger's tap: down, a moment, up (the note's change comes with the down)
    const before = await t.ev(`!!document.querySelector('[data-id="${id}"] [data-act="send1"]')`);
    if (!before) throw new Error('setup: no Send button on the Ready card');
    await t.page.click(`[data-id="${id}"] [data-act="send1"]`, { delay: 150 });
    const kept = await t.ev(`S.sendAfter.has(${JSON.stringify(id)}) || S.sending.has(${JSON.stringify(id)}) || !!S.boxes.get(${JSON.stringify(id)}).sheetRow`);
    if (!kept) fail('the Send tap was lost (nothing waits to send the box);');
    await t.page.waitForTimeout(500);
    await G.idle(t);
    const b = await view(t, id), rows = rowWith(ctl, 'TBA111111111111');
    if (rows.length !== 1) fail(`expected the box in the sheet once, got ${rows.length} rows: ` + JSON.stringify(b) + ';');
    else if (!/PHONE CASE/.test(rows[0].cells[6])) fail('sent without the note’s line: ' + JSON.stringify(rows[0].cells) + ';');
    if (b.readNote !== 'ALSO 2 PHONE CASE') fail('not read with the note: ' + JSON.stringify(b) + ';');
    const reads = await t.ev('window.__reads.length');
    if (reads !== 1) fail(`the note was read ${reads} times;`);
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
