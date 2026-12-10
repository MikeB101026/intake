// A count typed by hand is replaced by the read's old count after "No (TOTAL)" and back. The read gave
// "DELTA MUG (1 TOTAL) /// ECHO FAN (1 TOTAL)"; the operator types the real count into Contents: "DELTA MUG (5 TOTAL)".
// A tap on "No (TOTAL)" (MORE row) and one on "Add (TOTAL)" to switch back: toggleTotals takes the typed lines for the
// read's own (without counts they are the same text as the photo-proof lines) and rebuilds Contents from the read:
// "DELTA MUG (1 TOTAL)" — the 5 is gone without a word, the box is Ready and goes into the sheet with 1.
// Expected (the app's own rule at toggleTotals: "The counts are kept, so it can switch back"; a quantity the operator
// typed is never changed by the app): after the two taps Contents hold the typed count again, and the sheet gets it.
const R = require('./lib_loop_reads.js');
const { I } = R;
const NAME = 'v40_loop_totals_roundtrip';
(async () => {
  const { T, t } = await R.open({});
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const id = await R.shootBox(t, ['L2', 'D', 'E']);   // (auto-send is off: the box waits, Ready)
    await R.settle(t, 300);
    let b = await R.box(t, id);
    if (b.contents !== 'DELTA MUG (1 TOTAL) ///\nECHO FAN (1 TOTAL)' || b.view !== 'ready') throw new Error('setup: the read: ' + JSON.stringify({ c: b.contents, v: b.view }));
    await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
    const co = `[data-id="${id}"] [data-field="contents"]`;
    await t.page.fill(co, 'DELTA MUG (5 TOTAL) ///\nECHO FAN (1 TOTAL)');   // the operator types the count
    await t.page.press(co, 'Tab');
    await t.page.waitForTimeout(400);
    const typed = (await R.box(t, id)).contents;
    if (typed !== 'DELTA MUG (5 TOTAL) ///\nECHO FAN (1 TOTAL)') throw new Error('setup: typed contents: ' + JSON.stringify(typed));
    await I.tap(T, id, 'totals');                     // No (TOTAL)
    const off = (await R.box(t, id)).contents;
    if (/TOTAL/.test(off)) throw new Error('setup: No (TOTAL) left a count: ' + JSON.stringify(off));
    await I.tap(T, id, 'totals');                     // Add (TOTAL): back
    b = await R.box(t, id);
    if (b.contents !== typed) fail(`after No (TOTAL) and back, Contents are ${JSON.stringify(b.contents)}: the typed "DELTA MUG (5 TOTAL)" is gone${/DELTA MUG \(1 TOTAL\)/.test(b.contents) ? ', the read’s old count 1 is back' : ''}`);
    if (b.view === 'ready') {                          // the operator sends it
      await I.tap(T, id, 'send1');
      await R.settle(t, 800);
      const row = R.sheetRows(T).find(r => r.cells[1] === 'TBA222222222222');
      if (row && !/DELTA MUG \(5 TOTAL\)/.test(row.cells[6])) fail('the sheet got ' + JSON.stringify(row.cells[6]));
    }
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
