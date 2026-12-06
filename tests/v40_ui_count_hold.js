// recheck-4 #17: fixing the counts of a box whose read flagged two lines (COUNT UNSURE) with auto-send on. Fixing the
// first line used to clear every count doubt, so the next read that finished (another box's) sent the box half fixed.
// Now each doubt stays until its own line is fixed, and a count fixed on the card (+ / −, a typed count, "Same as
// above") holds the box from auto-send for a moment; it goes in by itself after the last fix, with every count.
const { G, G2, L, begin5, view, rowWith } = require('./lib_g5.js');
const NAME = 'v40_ui_count_hold';
(async () => {
  const ctl = {};
  const t = await begin5(ctl);
  let ok = true, why = '';
  const fail = s => { ok = false; why += ' ' + s; };
  try {
    const h = G.readyBox({ id: 'h', seq: 1, ok: false, _shapes: ['L1', 'A', 'B'],
      flags: ['COUNT UNSURE — ALPHA SHOE: SAME ITEM OR MORE?', 'COUNT UNSURE — BRAVO SOCK: SAME ITEM OR MORE?'],
      proof: [{ line: 'ALPHA SHOE (1 TOTAL)', photos: ['hp1'] }, { line: 'BRAVO SOCK (1 TOTAL)', photos: ['hp2'] }],
      row: { contents: 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (1 TOTAL)' } });
    const r = G.readyBox({ id: 'r', seq: 2, ok: false, _shapes: ['L2', 'C'], row: { customer: 'MARY JONES', tracking: 'TBA222222222222', weight: '' } });   // Check until read
    await G.seed(t, [h, r]);
    let b = await view(t, 'h');
    if (b.view !== 'check' || b.reasons.length !== 2) throw new Error('setup: ' + JSON.stringify(b));
    await G2.expand(t, 'h');
    // (1) + on the first line: the second line's doubt stays, so a read that finishes meanwhile doesn't send the box
    await t.page.click('[data-id="h"] [data-act="lineqty"][data-i="0"][data-d="1"]');
    await L.waitFor(t, `S.boxes.get('h').row.contents.startsWith('ALPHA SHOE (2 TOTAL)')`, 5000);
    b = await view(t, 'h');
    if (b.view !== 'check' || !b.reasons.some(x => /COUNT UNSURE — BRAVO SOCK/.test(x)) || b.reasons.some(x => /ALPHA SHOE/.test(x))) fail('(1) after the first line\'s fix: ' + JSON.stringify(b.reasons) + ';');
    await t.ev(`queueRead('r'), 1`);                                          // another box's read ends: auto-send looks
    await L.waitFor(t, `!!S.boxes.get('r').sheetRow`, 20000).catch(() => {});
    await G.idle(t);
    if (rowWith(ctl, 'TBA111111111111').length) fail('(1) the box was sent with one of its two flagged counts fixed: ' + JSON.stringify(rowWith(ctl, 'TBA111111111111')[0].cells[6]) + ';');
    // (2) the second line's count typed: Ready, but held a moment — a read ending right then doesn't send it yet
    const qty = '[data-id="h"] [data-act="lineqty-input"][data-i="1"]';
    await t.page.click(qty);
    await t.page.keyboard.press('Control+A'); await t.page.keyboard.type('3'); await t.page.keyboard.press('Tab');
    await L.waitFor(t, `S.boxes.get('h').row.contents.endsWith('BRAVO SOCK (3 TOTAL)')`, 5000);
    b = await view(t, 'h');
    if (b.view !== 'ready') fail('(2) both lines fixed, but: ' + JSON.stringify(b.reasons) + ';');
    await t.ev('autoSend(), 1');
    await t.page.waitForTimeout(400);
    if (rowWith(ctl, 'TBA111111111111').length || await t.ev(`S.sending.has('h')`)) fail('(2) sent at once after a count fix (no hold);');
    // (3) a moment later it goes by itself, with both counts
    await L.waitFor(t, `!!S.boxes.get('h').sheetRow`, 10000).catch(() => {});
    await G.idle(t);
    const rows = rowWith(ctl, 'TBA111111111111');
    if (rows.length !== 1) fail(`(3) not sent after the fixes (${rows.length} rows);`);
    else if (rows[0].cells[6] !== 'ALPHA SHOE (2 TOTAL) ///\nBRAVO SOCK (3 TOTAL)') fail('(3) sent with ' + JSON.stringify(rows[0].cells[6]) + ';');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
