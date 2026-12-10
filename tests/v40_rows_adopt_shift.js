// ROWS (recheck 5 item 2; recheck 7 low 3; box codes, v40 fix 8): "mark as sent" in the repeat bar. The repeat check
// reads the named row's cells and code under the append's lock (no extra read when the bar opens, none at the tap).
// While the bar is open the office deletes a row above, so the named number now holds the NEXT row (BETA).
//  1) the repeat (ALPHA) has no code: the tap's claim attaches the row of the day holding exactly ALPHA's cells — ALPHA,
//     wherever it moved — never BETA's row, whatever is at the number now; BETA gets nothing.
//  2) the repeat's cells were typed over since: the claim is refused (NOT_EXACT, "Row N changed in the sheet since it was
//     shown") and nothing is marked.
//  3) the repeat carries another phone's code: the box becomes that box (its code), wherever the row is now.
// (v40 round 5: the box was bound to the row at the number — the other box's — and its photos and Update went there.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_adopt_shift';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const ALPHA = ['ALPHA', 'TBA111111111111', '1', '7', 'AMAZON', 'NO INVOICE', 'LAMP (1 TOTAL)'], BETA = ['BETA', 'TBA222222222222', '1', '3', 'AMAZON', 'NO INVOICE', 'MUG (1 TOTAL)'];
    const lay = () => { T.sh.rows = new Map(); I.G6.sepRow(T.sh, 99, T.day); I.G6.boxRow(T.sh, 100, T.day, ['FILLER', 'TBA000000000001', '1', '1', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']); I.G6.boxRow(T.sh, 101, T.day, ALPHA); I.G6.boxRow(T.sh, 102, T.day, BETA); T.be.props.set('NEXT_ROW', '103'); };
    const bar = () => T.t.ev('document.querySelector("#plan").hidden ? "" : document.querySelector("#plan").textContent');
    const tapMark = async () => { const n0 = I.mark(T); await T.t.click ? 0 : 0; await T.t.page.click('#plan [data-adopt="0"]'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000); return I.writes(T, n0); };
    for (const k of [1, 2, 3]) {
      lay();
      if (k === 3) T.sh.set(101, 63, 'phonetwoalpha.beef');
      const id = 'boxp' + k;
      await G.seed(T.t, [G.readyBox({ id, seq: k, row: { customer: 'ALPHA', tracking: 'TBA111111111111', weight: '7', shipper: 'AMAZON', contents: 'LAMP (1 TOTAL)' } })]);
      await T.t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]).then(() => 1)`); await G.idle(T.t, 60000);
      const reads = T.ctl.bodies.filter(b => b.op === 'dayRows').length;
      if (!/#\d is row 101/.test(await bar())) throw new Error(`setup ${k}: bar ${await bar()}`);
      T.sh.deleteRows(100, 1);                                  // ALPHA 100, BETA 101
      if (k === 2) T.sh.set(100, 4, 8);                         // and ALPHA typed over
      const beta = I.snap(T.sh, 101);
      const w = await tapMark();
      await I.settle(T);
      const b = await I.st(T.t, id);
      if (T.ctl.bodies.filter(x => x.op === 'dayRows').length > reads + 4) fail(`${k}) extra reads at the tap`);
      if (I.snap(T.sh, 101) !== beta) fail(`${k}) BETA's row was written`);
      if (k === 1 && (b.row !== 100 || b.state !== 'ok' || T.sh.id(100) !== b.rid || !b.rid.startsWith(id + '.'))) fail('1) ' + JSON.stringify({ row: b.row, state: b.state, rid: b.rid, at100: T.sh.id(100) }));
      if (k === 2 && (b.row || T.sh.id(100) || !/Row 101 changed in the sheet since it was shown/.test(await G.noticeText(T.t)))) fail('2) ' + JSON.stringify({ row: b.row, notice: await G.noticeText(T.t), w: w.map(x => x.op) }));
      if (k === 3 && (b.row !== 100 || b.rid !== 'phonetwoalpha.beef' || b.state !== 'ok')) fail('3) ' + JSON.stringify({ row: b.row, rid: b.rid, state: b.state }));
      if (k === 2) await T.t.page.click('#planCancel').catch(() => {});
    }
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
