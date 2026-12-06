// RED (oldphones): two identical boxes sent while the backend was below box codes can never leave waiting.
// App v40, the backend still the live v10 (WAIT). A vendor delivers two identical cartons for one customer: same vendor
// line ("DELIVERED BY TILE CO"), same weight, same contents — two boxes, two rows (one box = one row). Their photos wait on
// the phone. The backend is updated (v11, setup(): box codes on). The cards say CONFIRM ITS ROW; the operator taps "This is
// its row…" on each and picks the row its card shows.
//   Now: every tap is answered "Two rows of <day> hold exactly this, so the app can't tell which is this box. Nothing was
//   attached." — for both boxes, for ever (a claim refuses whenever two rows of the day hold the same cells, also once one
//   of them carries a code). Neither card has another button: the photos of both boxes are never saved, the bar says "2
//   boxes need checking" for good. DONE-FIX-8 lists twins only "combined with a partial-range move"; here nothing was moved.
// Correct (SPEC-8 3.8 / owner question 7: vendor-name boxes sent in WAIT need ONE tap; P5: photos wait, they are not
// stranded; RULES.md: nothing may lose a box or photo): after the operator's taps each of the two boxes is on a row of its
// own (the two rows hold the same, so either is right) and its photos are saved there.
const R = require('./redlib_oldphones.js');
const NAME = 'red_oldphones_wait_twins';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const W = R.world({ v: 10 });
  try {
    const P = await R.phone(W, { app: 'v40' });
    const twin = { customer: 'TINA TWIN', tracking: 'DELIVERED BY TILE CO', weight: '40', contents: 'BOX OF TILES (1 TOTAL)' };
    await R.seed(P, [R.ready({ id: 'twinbox001', seq: 1, row: twin }), R.ready({ id: 'twinbox002', seq: 2, row: twin })]);
    await R.tapBar(P); await R.idle(P, 40000);
    const rows = R.rowsOfCustomer(W.sh, 'TINA TWIN');
    if (rows.length !== 2 || (await R.box(P, 'twinbox001')).state !== 'legacy') throw new Error('setup: the WAIT send: ' + JSON.stringify([rows, await R.box(P, 'twinbox001')]));
    W.use(11); W.setup();                                     // the backend update: v11 with box codes
    await P.t.ev('waitPing(true), 1'); await R.L.waitFor(P.t, 'idMode()', 10000); await P.t.page.waitForTimeout(400); await R.idle(P, 40000); await R.sync(P);
    const said = [];
    for (const id of ['twinbox001', 'twinbox002']) {          // the operator: "This is its row…", then the row the card shows
      const b = await R.box(P, id);
      if (b.state === 'ok' || !(await R.hasAct(P, id, 'attach'))) continue;
      await R.tapCard(P, id, 'attach'); await P.t.page.waitForTimeout(600); await R.idle(P, 40000);
      const offered = await P.t.ev(`[...document.querySelectorAll('[data-id="${id}"] [data-act="attach-row"]')].map(x => +x.dataset.row)`);
      const pick = offered.includes(b.row) ? b.row : offered.find(r => rows.includes(r));
      if (!pick) { said.push(`#${b.seq}: no row of its own offered ([${offered}])`); continue; }
      await R.tapCard(P, id, 'attach-row', { row: pick }); await R.idle(P, 40000);
      const n = (await R.noticeText(P)).replace(/Dismiss$/, ''); if (!/^✓/.test(n)) said.push(`#${b.seq} → row ${pick}: "${n}"`);
      await R.sync(P);
    }
    await R.idle(P, 40000); await R.sync(P);
    const b1 = await R.box(P, 'twinbox001'), b2 = await R.box(P, 'twinbox002'), links = rows.map(r => R.linksAt(W.sh, r).length);
    const done = b1.state === 'ok' && b2.state === 'ok' && b1.linked && b2.linked && b1.row !== b2.row && rows.includes(b1.row) && rows.includes(b2.row) && links[0] === 2 && links[1] === 2;
    if (!done) fail(`the twins after the operator's taps: #1 "${b1.state}" row ${b1.row} saved ${b1.linked}, #2 "${b2.state}" row ${b2.row} saved ${b2.linked}; photo links in rows ${rows}: ${links}; the app said: ${said.join(' / ') || 'nothing'}`);
    if (R.filled(W.sh).length !== 2) fail('the sheet has ' + R.filled(W.sh).length + ' rows');
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await W.close(); }
  R.report(NAME, ok, why);
})();
