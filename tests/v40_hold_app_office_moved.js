// SPEC-HOLD 7.3 A6: the office moves a held row by hand, the operator updates it, the office copies it. Rows inserted
// above and the row dragged down: the card follows its code and stays held; Release restores that row and touches no
// other. Update sheet row (and Undo update) on a held row change its values only: it stays solid red with its note. A
// copied held row: the card waits (two rows carry its code, nothing is written); "Keep row N" takes the red off the copy
// (NOT HELD line), then the release goes and the kept row is restored. No red cell is left anywhere.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_office_moved';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'movebox0', row: { customer: 'ZERO', tracking: '1Z0000000000006000', weight: '2', contents: 'CUP (1 TOTAL)' } },
      { id: 'movebox1', row: { customer: 'ONE', tracking: '1Z0000000000006001', weight: '4', contents: 'DESK (1 TOTAL)' } }]);
    if (r.movebox1 !== 101) throw new Error('setup: rows ' + JSON.stringify(r));
    await H.holdTap(T, 'movebox1', { why: ['Damaged'] });
    // inserted above, then dragged
    T.sh.insertRowsBefore(100, 2); T.sh.moveRow(103, 110);
    await I.sync(T); await H.idle(T);
    const a = await H.app(T.t, 'movebox1');
    if (a.row !== 110 || !a.held || !H.allRed(T.sh, 110)) fail('after the move: row ' + a.row + ' held ' + a.held);
    const others = () => JSON.stringify([99, 100, 101, 102, 103, 104, 105, 111].map(n => I.snap(T.sh, n) + JSON.stringify([...T.sh.fmtCopy(n)])));
    const o0 = others();
    await H.releaseTap(T, 'movebox1');
    if (H.anyRed(T.sh, 110) || !/\nRELEASED /.test(H.noteAt(T.sh, 110))) fail('release at 110');
    if (others() !== o0) fail('release touched another row');
    // Update while held
    await H.holdTap(T, 'movebox1', { why: ['Wrong count'] });
    const note = H.noteAt(T.sh, 110);
    await H.openCard(T, 'movebox1');
    await T.t.page.fill('[data-id="movebox1"] [data-field="weight"]', '7'); await T.t.page.press('[data-id="movebox1"] [data-field="weight"]', 'Tab');
    await T.t.page.waitForTimeout(400);
    await I.tap(T, 'movebox1', 'upd');
    if (T.sh.row(110)[3] !== '7' || !H.allRed(T.sh, 110) || H.noteAt(T.sh, 110) !== note) fail('Update while held: weight ' + T.sh.row(110)[3] + ' red ' + H.allRed(T.sh, 110));
    await I.tap(T, 'movebox1', 'upd-undo');
    if (T.sh.row(110)[3] !== '4' || !H.allRed(T.sh, 110) || H.noteAt(T.sh, 110) !== note) fail('Undo update while held: weight ' + T.sh.row(110)[3] + ' red ' + H.allRed(T.sh, 110));
    if (!(await H.app(T.t, 'movebox1')).held) fail('the card let go of the hold after Update');
    // a copied row
    T.sh.copyRow(110, 111); T.sh.set(111, 4, 99);         // the office copies the row and edits the copy
    await I.sync(T); await H.idle(T);
    if ((await I.st(T.t, 'movebox1')).state !== 'dup') fail('not DUP: ' + (await I.st(T.t, 'movebox1')).state);
    await H.releaseTap(T, 'movebox1');
    if (!H.allRed(T.sh, 110) || !H.allRed(T.sh, 111)) fail('a release went while two rows carry the code');
    await I.tap(T, 'movebox1', 'keep', { row: 110 });
    await I.sync(T); await H.idle(T); await I.sync(T); await H.idle(T);
    if (!/\nNOT HELD [^\n]+ — copy of row 110; the hold stays on row 110$/.test(H.noteAt(T.sh, 111))) fail('the copy\'s note: ' + JSON.stringify(H.noteAt(T.sh, 111)));
    for (let n = 99; n <= 112; n++) if (H.anyRed(T.sh, n)) fail(`row ${n} is still red`);
    if ((await H.app(T.t, 'movebox1')).onHold) fail('the card still holds the release');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
