// RED (bind): the office copies a whole row of yesterday as a template for today's delivery of the same vendor (the copy
// carries the box code too), sets its date to today and types the new weight. The operator then adds a photo to
// yesterday's box (+ Camera on its card, DONE). The backend refuses the save — two rows carry the code — and the card
// rightly says: "Rows 100 and 102 both carry this box's code … Nothing is written until you keep one." [Keep row N].
// Expected (spec 3.9 dup, 3.5 "TWO_ROWS gives 'dup'", P4: the sheet check is display only — no write is sent because of
// it): the card stays that way until the operator keeps a row, and no save is sent meanwhile.
// Today: the 30-second sheet check of the box's day sees only ONE of the two rows (the copy is listed under another
// day), binds the box to it as if nothing were wrong ('ok'), and so the save goes out again — refused again, DUP again.
// At every check: the panel with [Keep row N] goes and comes back, and one more photosId request carrying the box's
// waiting photos is sent, for as long as the app is open.
const I = require('./lib_ids.js'), { G, L, G2 } = I;
const NAME = 'v40_loop_bind_dup_other_day';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const yday = I.G6.daysAgo(1), today = I.G6.today();
    T = await I.open({ day: yday });
    const r = await I.sendBoxes(T, [{ id: 'copybox1', day: yday, row: { customer: 'ACME', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' } }]);
    await I.settle(T);
    const row = r.copybox1;
    if ((await I.st(T.t, 'copybox1')).state !== 'ok' || I.linksAt(T.sh, row).length !== 2) throw new Error('setup: sent and saved yesterday');
    // today: the copy, under today's separator, with today's date and weight (the office clears the copied photo links)
    I.G6.sepRow(T.sh, row + 1, today);
    const copy = row + 2;
    T.sh.rows.set(copy, T.sh.rowCopy(row)); T.sh.set(copy, 8, I.G6.dateOf(today)); T.sh.set(copy, 4, 44);
    for (let c = 48; c <= 62; c++) T.sh.set(copy, c, '');
    T.be.props.set('NEXT_ROW', String(copy + 1));
    if (T.sh.id(copy) !== T.sh.id(row) || !T.sh.id(row)) throw new Error('setup: the copy carries the code');
    // the operator, on yesterday's list, adds a photo to the box
    await T.t.ev(`(S.day = ${JSON.stringify(yday)}, render(), 1)`);
    const m0 = I.mark(T);
    await G2.camOnCard(T.t, 'copybox1', 1);
    await T.t.page.click('#camDone');
    await L.waitFor(T.t, 'document.querySelector("#cam").hidden', 10000);
    await T.t.page.waitForTimeout(800); await G.idle(T.t, 60000);
    const saves = () => I.writes(T, m0).filter(x => x.op === 'photosId').length;
    const s1 = await I.st(T.t, 'copybox1');
    if (s1.state !== 'dup' || saves() !== 1 || !/Nothing is written until you keep one/.test(await I.cardText(T.t, 'copybox1'))) throw new Error('setup: the refused save shows DUP: ' + JSON.stringify({ state: s1.state, saves: saves() }));
    // three sheet checks (yesterday's list is on screen); the operator has not tapped anything
    const seen = [];
    for (let i = 0; i < 3; i++) {
      await T.t.ev('syncDay().then(() => 1)'); await L.waitFor(T.t, '!syncBusy', 15000);
      seen.push((await I.st(T.t, 'copybox1')).state);                // right after the check
      await G.idle(T.t, 60000);
    }
    const s2 = await I.st(T.t, 'copybox1');
    if (seen.some(s => s !== 'dup') || s2.state !== 'dup') fail(`the sheet check took the box out of DUP by itself (after each check: ${seen.join(', ')}; then ${s2.state})`);
    if (saves() !== 1) fail(`${saves() - 1} more photosId request(s) sent by themselves in 3 sheet checks, before the operator kept a row`);
    if (I.linksAt(T.sh, copy).length || I.linksAt(T.sh, row).length !== 2) fail('links: ' + JSON.stringify([I.linksAt(T.sh, row).length, I.linksAt(T.sh, copy).length]));
    // the way out still works: [Keep row 100] → the copy loses the code, the photo goes to the box's own row
    await T.t.ev(`(S.day = ${JSON.stringify(yday)}, render(), 1)`);
    await I.tap(T, 'copybox1', 'keep', { row });
    await I.settle(T);
    const s3 = await I.st(T.t, 'copybox1');
    if (s3.state !== 'ok' || !s3.linked || I.linksAt(T.sh, row).length !== 3 || T.sh.id(copy) || I.linksAt(T.sh, copy).length) fail('after Keep row: ' + JSON.stringify({ state: s3.state, linked: s3.linked, links: I.linksAt(T.sh, row).length, copyCode: T.sh.id(copy) }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
