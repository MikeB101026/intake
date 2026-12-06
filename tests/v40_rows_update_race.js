// ROWS (box codes, v40 fix 8): an Update raced by a hand edit. Update locates the box's row by its code and reads it; the
// office types into it before the write lands, so the backend refuses (CHANGED: the row isn't what was just read) and
// writes nothing. The app reads the row again: the new hand edit conflicts with the card, so the operator is asked
// (both values shown); OK writes the card's value, Cancel keeps the sheet's.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_update_race';
(async () => {
  let ok = true, why = '';
  for (const answer of [true, false]) {
    const fail = m => { ok = false; why += `${answer ? 'OK' : 'Cancel'}: ${m}; `; };
    let T;
    try {
      T = await I.open();
      const r = await I.sendBoxes(T, [{ id: 'racebox', row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', contents: 'SHOES (1 TOTAL)' } }]);
      await I.settle(T);
      await T.t.ev('patchBox("racebox", x => { x.row.contents = "SHOES (2 TOTAL)"; x.edited.contents = true; }).then(() => 1)');
      let raced = false;
      T.ctl.hook = op => { if (op === 'updateId' && !raced) { raced = true; T.sh.set(r.racebox, 7, 'BOOTS (1 TOTAL)'); } };
      const asked = [];
      T.t.page.on('dialog', d => { asked.push(d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
      await T.t.ev('updateRows("racebox").then(() => 1)'); await G.idle(T.t, 60000);
      const row = T.sh.row(r.racebox);
      if (!asked.length || !/BOOTS \(1 TOTAL\)/.test(asked[0]) || !/SHOES \(2 TOTAL\)/.test(asked[0])) fail('the raced edit was not shown for a choice: ' + JSON.stringify(asked));
      if (answer && row[6] !== 'SHOES (2 TOTAL)') fail('OK did not write the card value: ' + row[6]);
      if (!answer && row[6] !== 'BOOTS (1 TOTAL)') fail('Cancel did not keep the sheet value: ' + row[6]);
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
