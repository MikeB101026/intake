// ROWS (recheck 3): auto-send skips a box while one of its card fields is being edited (focused, or its 700 ms save
// pause running). When the edit ends — the field is left, with or without a change — the box is looked at again and
// goes, with what was typed (v40 before: it waited for an unrelated trigger, up to the 3-minute watch-list reload).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_edit_retry';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const ctl = { start: 99, v: 11 };                // (backend v11 with box codes: Code.gs itself)
    t = await G.begin(ctl);
    await G.setLs(t, { autoSend: '0', nextRowSeen: '100' });
    await G.seed(t, [G.readyBox({ id: 'a', seq: 1, row: { customer: 'ANNA LEE', tracking: 'TBA111111111111' } }),
      G.readyBox({ id: 'b', seq: 2, row: { customer: 'BOB RAY', tracking: 'TBA222222222222', weight: '7' } })]);
    await t.ev('S.held.add("b"), 1');
    await G.G2.expand(t, 'a');
    // the operator is in a's customer field when auto-send comes round: a is skipped
    await t.page.focus('[data-id="a"] [data-field="customer"]');
    await t.ev('S.autoSend = true, autoSend(), 1'); await G.idle(t);
    if ((await G.box(t, 'a')).sheetRow) fail('a was sent while its field had focus');
    // leaves the field without a change: it goes now
    await t.page.focus('#daySel');
    await L.waitFor(t, '!!S.boxes.get("a").sheetRow', 5000).catch(() => {}); await G.idle(t);
    if (!(await G.box(t, 'a')).sheetRow) fail('a not sent after its field was left');
    // b: typed into (the save pause runs), then the field is left — it goes, with what was typed
    await t.ev('S.held.delete("b"), 1');
    await G.G2.expand(t, 'b');
    await t.page.focus('[data-id="b"] [data-field="weight"]');
    await t.page.fill('[data-id="b"] [data-field="weight"]', '9');
    await t.ev('autoSend(), 1'); await G.idle(t);
    if ((await G.box(t, 'b')).sheetRow) fail('b was sent while being typed into');
    await t.page.waitForTimeout(900);                                // the pause saved it; the field still has focus
    await t.ev('autoSend(), 1'); await G.idle(t);
    if ((await G.box(t, 'b')).sheetRow) fail('b was sent while its field still had focus');
    await t.page.focus('#daySel');
    await L.waitFor(t, '!!S.boxes.get("b").sheetRow', 5000).catch(() => {}); await G.idle(t);
    const b = await G.box(t, 'b');
    if (!b.sheetRow) fail('b not sent after its edit ended');
    else if (ctl.sheet.get(b.sheetRow).cells[3] !== '9') fail('b went in with weight ' + ctl.sheet.get(b.sheetRow).cells[3] + ', typed 9');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
