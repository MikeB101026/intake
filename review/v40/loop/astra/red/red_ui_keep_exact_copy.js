// RED (ui lens, round 8): [Keep row N] on the "ROW COPIED — KEEP ONE" panel after the office copied a whole row.
//   The office copies a box's row in the sheet (select the row, copy, insert it below — a template for the next box).
//   The copy carries the box's code too, so the card says: "Rows 100 and 101 both carry this box’s code (row copied in
//   the sheet?). Nothing is written until you keep one." with [Keep row 100: …] and [Keep row 101: …].
//   The operator taps [Keep row 100] (the original). Expected (SPEC-8 3.9: "dup: [Keep row N] for each row … The next
//   sheet check rebinds"; 3.10; section 7 risk 3 and owner question 6: "A copied row is safe: the app asks which row
//   to keep" — "safe but cost a tap"): that row keeps the code, the copy loses it, the box is OK again and its waiting
//   photos are saved to the kept row.
// Today: a plain copy holds exactly the same A–G, and the backend's keep refuses whenever two coded rows hold the same
// (TWINS) — it never looks at the row number the app sends (keepRow). Both buttons answer "Rows 100 and 101 hold
// exactly the same, so the app can’t tell which to keep. Nothing was changed." The box stays "need checking" for good:
// its photos never reach Drive, and nothing on the phone can end it (only a hand edit in the sheet).
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_ui_keep_exact_copy';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, sh = T.sh;
    const r = await I.sendBoxes(T, [{ id: 'dupbox01', row: { customer: 'DUP ONE', tracking: 'TBA939393939393', weight: '3', contents: 'K (1 TOTAL)' } }], { holdPhotos: true });
    sh.copyRow(r.dupbox01, r.dupbox01 + 1);           // the whole row copied and inserted below: an exact copy, code included
    await I.sync(T); await I.sync(T);
    const s0 = await I.st(t, 'dupbox01'), rows = ((s0.info || {}).rows || []).map(x => x.row);
    if (s0.state !== 'dup' || rows.join() !== `${r.dupbox01},${r.dupbox01 + 1}`) throw new Error('setup: ' + JSON.stringify({ state: s0.state, rows }));
    const text = await I.cardText(t, 'dupbox01');
    if (!text.includes(`Rows ${rows[0]} and ${rows[1]} both carry this box’s code (row copied in the sheet?). Nothing is written until you keep one.`) || !text.includes(`Keep row ${rows[0]}: DUP ONE / 3 / K (1 TOTAL)`)) throw new Error('setup: the panel says ' + text.slice(0, 260));
    await I.tap(T, 'dupbox01', 'keep', { row: rows[0] });   // the operator keeps the original
    const said = await G.noticeText(t);
    await I.settle(T);
    const s = await I.st(t, 'dupbox01'), coded = I.rowOf(sh, s0.rid);
    if (s.state !== 'ok' || coded.join() !== String(rows[0]) || !s.linked || I.linksAt(sh, rows[0]).length !== 2)
      fail(`after [Keep row ${rows[0]}] the box is ${s.state === 'dup' ? 'still “row copied — keep one”' : s.state}, its code is on row${coded.length > 1 ? 's' : ''} ${coded.join(' and ')}, its ${s.photos} photos ${s.linked ? 'saved' : 'still wait'}; the app said “${said.replace(/Dismiss$/, '')}”`);
    if (I.linksAt(sh, rows[1]).length) fail('the copy got photo links');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
