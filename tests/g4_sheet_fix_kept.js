// F15 (box codes, v40 fix 8): box #1 went into the sheet with its customer misread ("JOHN SMTIH"); the office fixes it
// to "JOHN SMITH" in the sheet, and this phone's sheet check takes that over (its row by its code; a real tracking number:
// a name fixed by hand never pauses it). "Read again" (Claude misreads it the same way) keeps the fix, and nothing
// writes the misread back. A re-read that finds no name ("NO NAME ON LABEL") never replaces a filled name either.
// (v37: the read put "JOHN SMTIH" back, the card showed "Changed", and Update wrote it over the fix.)
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'g4_sheet_fix_kept';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'boxone', _shapes: ['L1', 'A'], row: { customer: 'JOHN SMTIH', tracking: 'TBA111111111111', weight: '4', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL)' } }]);
    T.sh.set(r.boxone, 1, 'JOHN SMITH');
    await I.settle(T);
    let b = await I.st(T.t, 'boxone');
    if (b.c !== 'JOHN SMITH' || b.state !== 'ok' || b.view !== 'sent') throw new Error('setup: the sync didn\'t take the fix: ' + JSON.stringify({ c: b.c, state: b.state, view: b.view }));
    // Read again: Claude reads JOHN SMTIH (lib_g1's L1 label is JOHN SMITH: make it the misread)
    await T.t.ev('(S.boxes.get("boxone").read = Object.assign({}, S.boxes.get("boxone").read || {}, { at: Date.now() }), 1)');
    await T.t.ev('queueRead("boxone", { effort: "high", careful: true }), 1'); await G.idle(T.t, 60000);
    b = await I.st(T.t, 'boxone');
    if (b.c !== 'JOHN SMITH' || b.view !== 'sent') fail('after Read again: ' + JSON.stringify({ c: b.c, view: b.view }));
    await T.t.ev('updateRows().then(() => 1)'); await G.idle(T.t, 60000);
    if (T.sh.row(r.boxone)[0] !== 'JOHN SMITH') fail('the misread was written back: ' + T.sh.row(r.boxone)[0]);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
    void L;
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
