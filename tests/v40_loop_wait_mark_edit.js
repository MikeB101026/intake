// RED (send, live backend v10 = WAIT mode): a box's send reaches the sheet (weight 4) but its answer is lost. The
// operator sees the weight was wrong, corrects it on the card (9) and taps Send again. Backend v10 answers "already in
// the sheet at row 100" (its repeat check); the bar offers "#1 is row 100 (BEN COLE) — mark as sent" and the operator
// taps it — the right thing to do: nothing is written twice.
// Expected (owner's rule for this lens: after everything heals a box is in the sheet with the operator's last values, or
// its card says why not; SPEC-8 3.2: sentCells "is set only from the row the box is bound to"; RULES.md "nothing may
// lose a box", v40's own F20 rule in g4_adopt_edit: "the box then shows Changed (the sheet still says 9) and Update
// writes 12"): the card must not show the box as in the sheet and clean while row 100 still holds 4 — it shows
// "Changed" (the change waits, like every Update in WAIT mode), and once backend v11 with box codes is live and its row
// is confirmed, the 9 is still on the card as a change to update (or in the sheet).
// Today: v10's repeat answer carries no cells, and round 8 no longer reads the row before marking (no dayRows at the
// tap), so the card notes ITS OWN values as "what the sheet holds": "✓ Row 100", weight 9, nothing to update — the sheet
// says 4. After the upgrade the operator confirms the row ("This is its row…") and the next sheet check silently puts
// the sheet's 4 back on the card: the correction is gone, never written, never mentioned.
const R = require('./lib_loop_send.js'), { I, G } = R;
const NAME = 'v40_loop_wait_mark_edit';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await R.open10();
    const t = T.t, weightAt = n => T.sh.row(n)[3];
    await G.seed(t, [G.readyBox({ id: 'waitbox01', seq: 1, row: { customer: 'BEN COLE', tracking: '1Z0000000000000B22', weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
    if (await t.ev('idMode()')) throw new Error('setup: not in WAIT mode on v10');
    await R.sendLost(T, 'waitbox01');
    const row = T.sh.findRows(x => x[0] === 'BEN COLE')[0];
    if (!row || weightAt(row) !== '4' || (await I.st(t, 'waitbox01')).row) throw new Error('setup: the lost send: ' + JSON.stringify({ row }));
    await t.ev('patchBox("waitbox01", x => { x.row.weight = "9"; x.edited.weight = true; }).then(() => 1)');   // the operator corrects the weight
    await R.send1(T, 'waitbox01');
    const bar = await R.plan(t);
    if (!new RegExp(`#1 is row ${row} .*mark as sent`).test(bar)) throw new Error('setup: no "mark as sent" offered: ' + bar.slice(0, 200));
    await t.page.click('#plan [data-adopt="0"]'); await t.page.waitForTimeout(400); await G.idle(t, 60000);
    await I.sync(T);
    const b1 = await I.st(t, 'waitbox01');
    if (T.sh.findRows(x => x[0] === 'BEN COLE').length !== 1) fail('the box was written twice');
    if (b1.row !== row) fail('not marked at its row: ' + JSON.stringify({ row: b1.row, state: b1.state }));
    // 1) WAIT: in the sheet and clean only if the row holds what the card shows
    if (b1.view === 'sent' && b1.w !== weightAt(row)) fail(`1) on v10 the card shows "✓ Row ${row}" with weight ${b1.w} and nothing to update (it notes the sheet as holding ${(b1.sentCells || [])[3]}), but row ${row} holds ${weightAt(row)}`);
    // 2) backend v11 with box codes goes live; the operator confirms the box's row when the card asks for it
    await R.upgrade(T);
    await I.settle(T);
    if ((await I.st(t, 'waitbox01')).state === 'legacy') {
      await I.tap(T, 'waitbox01', 'attach');
      if (await t.page.$(`[data-id="waitbox01"] [data-act="attach-row"][data-row="${row}"]`)) await I.tap(T, 'waitbox01', 'attach-row', { row });
    }
    await I.settle(T); await I.settle(T);
    const b2 = await I.st(t, 'waitbox01');
    if (b2.w !== '9' && weightAt(row) !== '9') fail(`2) after backend v11 and "This is its row…": the operator's weight 9 is nowhere — the card shows ${b2.w} (${b2.view === 'sent' ? '✓ Row ' + b2.row + ', nothing to update' : b2.view}), row ${row} holds ${weightAt(row)}`);
    else if (b2.view === 'sent' && b2.w !== weightAt(row)) fail(`2) the card shows ${b2.w} as in the sheet, row ${row} holds ${weightAt(row)}`);
    if (T.sh.findRows(x => x[0] === 'BEN COLE').length !== 1) fail('2) the box is in the sheet ' + T.sh.findRows(x => x[0] === 'BEN COLE').length + ' times');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
