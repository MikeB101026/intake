// RED (oldphones): app v40 on the live v10 (WAIT) — a vendor-name box whose send answer got lost has no way back to its row.
// The operator sends a box whose tracking is a vendor's name ("DELIVERED BY ACME", the most common kind). v10 writes its
// row, but the answer never reaches the phone. The operator taps Send again.
//   App v39 on v10 today: the resend goes out, v10 finds the row it wrote (its 6-hour note of the send) and gives it back:
//   the box shows "In sheet" at its row, one row in the sheet.
//   App v40 in WAIT: before asking the backend at all it stops with "Box #1 may already be in the sheet. An older version
//   of the app sent it and got no answer … OK sends it as a new row." (it was this app, a moment ago). The operator looks,
//   sees the row, taps Cancel — and the button the card then offers, "Already in the sheet: attach…", only answers "Photos
//   and Update wait for the backend update". The box stays "Ready", counted in "Send 1 to sheet", for the whole WAIT
//   period; the only way out the app leaves is "OK sends it as a new row".
// Correct (SPEC-8 3.1: in WAIT "append works as today"; 3.3 / DONE-FIX-8: such a held box gets the button "Already in the
// sheet: attach…" as its way out; departure 5: in WAIT a box found in the sheet is noted at its row without a write): the
// box ends "In sheet" at the row it wrote — by the resend itself, or by the card's own button — the sheet holds that one
// row, and nothing but the send was written.
const R = require('./redlib_oldphones.js');
const NAME = 'red_oldphones_wait_lost_send';
const ID = 'waitbox001';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const W = R.world({ v: 10 });
  try {
    const P = await R.phone(W, { app: 'v40' });
    await R.seed(P, [R.ready({ id: ID, seq: 1, row: { customer: 'WANDA WAIT', tracking: 'DELIVERED BY ACME', weight: '3', contents: 'W (1 TOTAL)' } })]);
    P.lose.append = 1;                                        // the row is written, the answer is lost on its way back
    await R.tapBar(P); await R.idle(P, 40000);
    const row = R.rowsOfCustomer(W.sh, 'WANDA WAIT')[0];
    if (!row || (await R.box(P, ID)).row) throw new Error('setup: the lost send: ' + JSON.stringify([row, await R.box(P, ID)]));
    const asked = [];
    P.t.page.on('dialog', d => { asked.push(d.message()); d.dismiss().catch(() => {}); });   // "may already be in the sheet … OK sends it as a new row": the operator looks, sees the row, taps Cancel
    await R.tapBar(P); await R.idle(P, 40000);                // Send again
    let said = '';
    if (!(await R.box(P, ID)).row && await R.hasAct(P, ID, 'attach')) {   // the card's own way out: "Already in the sheet: attach…"
      await R.tapCard(P, ID, 'attach', { answer: null });
      let offered = [];
      for (let i = 0; i < 60 && !offered.length; i++) {       // the day's rows, if the button lists them (read from the sheet: up to 15 s while they load)
        await P.t.page.waitForTimeout(250);
        const loading = await P.t.ev('!!(S.attach && S.attach.loading)');
        offered = await P.t.ev(`[...document.querySelectorAll('[data-id="${ID}"] [data-act="attach-row"]')].map(x => +x.dataset.row)`);
        if (i >= 2 && !loading) break;
      }
      await R.idle(P, 40000);
      said = (await R.noticeText(P)).replace(/Dismiss$/, '');
      if (offered.includes(row)) { P.t.page.removeAllListeners('dialog'); await R.tapCard(P, ID, 'attach-row', { row }); await R.idle(P, 40000); }
    }
    await R.sync(P);
    const b = await R.box(P, ID), rows = R.rowsOfCustomer(W.sh, 'WANDA WAIT'), wr = R.writes(P).map(x => x.op);
    if (b.view !== 'sent' || b.row !== row) fail(`the box is "${b.view}"${b.row ? ' at row ' + b.row : ' with no row'} though row ${row} holds it; Send again asked: "${(asked[0] || '').replace(/\s+/g, ' ').slice(0, 150)}"; "Already in the sheet: attach…" answered: "${said}"; the bar says "${(await R.barText(P)).split(' | ')[0]}"`);
    if (rows.length !== 1) fail(`the sheet has ${rows.length} rows of the box`);
    if (wr.some(o => o !== 'append')) fail('WAIT wrote more than the send: ' + wr.join(','));
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await W.close(); }
  R.report(NAME, ok, why);
})();
