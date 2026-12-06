// R5: a photo save the backend keeps refusing is tried less and less often. Box "oldbox" of 3 days ago sits at row 100,
// but its row was deleted by hand: row 100 now holds another package (an earlier day's) and every save is refused ("no
// longer holds this box"). Box "net" of today (row 101) fails for lost signal. The app stays on screen for 30 simulated
// minutes (a sync every 30 s, the phone back online at minutes 10 and 20).
//  - the refused box waits 2, 4, 8, 16 … minutes between tries, is not tried again at a restart nor when the phone is
//    back online (v38: a full upload every ~2 minutes, at every start and at every 'online', for good);
//  - the lost-signal box still goes at every 'online' (F26), but the sync's tries back off too;
//  - the office types its row back in (row 99): the next sync of its day — done by itself, its day never opened (recheck
//    4: v40 before followed it only once someone opened that day) — moves "oldbox" there and it is saved at once; "net"
//    goes once the signal is back.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'r_R5_backoff';
const PORT = +process.env.PORT || 10210;
(async () => {
  const ctl = { v: 11 }, base = G.makeBackend2(ctl), tries = [];
  let netDown = true;
  const backend = async (op, body, calls) => {
    // (box codes: a save names its box's code; its row number is only a hint — counted by box here)
    if (op === 'photosId') { const row = body.stamp === G.ridFor('oldbox') ? 100 : 101; tries.push({ row, n: (body.photos || []).length }); if (row === 101 && netDown) return 'ABORT'; }
    return base(op, body, calls);
  };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), port: PORT, backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const count = row => tries.filter(x => x.row === row).length;
  try {
    await t.page.waitForTimeout(500);
    const day = G.daysAgo(3), at = Date.now() - 3 * 86400000, err = 'No connection to the backend. Check your signal and try again.';
    const old = G.sentBox({ id: 'oldbox', day, seq: 1, sheetRow: 100, photos: ['o1', 'o2', 'o3'], linkError: err, createdAt: at, sentAt: at });   // left by v37: no linkErrAt
    const net = G.sentBox({ id: 'net', seq: 1, sheetRow: 101, photos: ['n1', 'n2'], linkError: err, linkErrAt: Date.now() - 30000, row: { customer: 'MARY JONES', tracking: 'TBA222222222222' } });
    await G.inject(t, [{ id: 'o1', shape: 'L1', kind: 'label', box: 'oldbox' }, { id: 'o2', shape: 'A', kind: 'item', box: 'oldbox' }, { id: 'o3', shape: 'B', kind: 'item', box: 'oldbox' },
      { id: 'n1', shape: 'L2', kind: 'label', box: 'net' }, { id: 'n2', shape: 'C', kind: 'item', box: 'net' }], [old, net]);
    ctl.sheet.rows.push({ row: 100, day: G.daysAgo(4), cells: ['PETER PAN', 'TBA333333333333', '1', '9', 'AMAZON', 'NO INVOICE', 'CHARLIE LAMP (1 TOTAL)'], pics: [] }, G.sheetRowFor(net, 101));
    await G.reload(t);
    await L.waitFor(t, 'S.boxes.size === 2', 10000);
    await t.page.waitForTimeout(1500); await G.idle(t, 60000);
    // (its day's sheet check may find it gone first — locate — so its save may never be sent at all)
    if (count(100) > 1 || count(101) !== 1) throw new Error(`setup: start-up tries ${count(100)} / ${count(101)}`);
    // its code is on no row (its row was deleted by hand): the backend refuses (NO_ROW) — the box is gone, never retried
    if (await t.ev('S.boxes.get("oldbox").rowState') !== 'gone') throw new Error('setup: old: ' + await t.ev('JSON.stringify([S.boxes.get("oldbox").rowState, S.boxes.get("oldbox").linkError])'));
    // a restart right after: the refused box waits, the lost-signal one goes again
    const o1 = count(100);
    await G.reload(t);
    await L.waitFor(t, 'S.boxes.size === 2', 10000);
    await t.page.waitForTimeout(1500); await G.idle(t, 60000);
    if (count(100) !== o1) fail(`the refused save went again at the restart (${count(100) - o1} more)`);
    if (count(101) !== 2) fail(`the lost-signal save at the restart: ${count(101) - 1} tries (expected 1)`);
    // 30 simulated minutes on screen
    await t.ev('(() => { const real = Date.now; window.__off = 0; Date.now = () => real() + window.__off; return 1; })()');
    const o0 = count(100), n0 = count(101), atOnline = [];
    for (let i = 1; i <= 60; i++) {
      await t.ev('window.__off += 30000, 1');
      await t.ev('syncDay().then(() => 1)');
      await t.page.waitForTimeout(60); await G.idle(t, 60000);
      if (i === 20 || i === 40) {
        const a = count(100), b = count(101);
        await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
        await t.page.waitForTimeout(150); await G.idle(t, 60000);
        atOnline.push([count(100) - a, count(101) - b]);
      }
    }
    const oN = count(100) - o0, nN = count(101) - n0;
    if (process.env.VERBOSE) console.log(JSON.stringify({ refused30min: oN, lostSignal30min: nN, atOnline }));
    if (oN) fail(`refused save (its row gone): ${oN} uploads in 30 minutes (expected none)`);
    if (atOnline.some(x => x[0])) fail('refused save went again when the phone came back online ' + JSON.stringify(atOnline));
    if (atOnline.some(x => x[1] !== 1)) fail('lost-signal save not tried when the phone came back online ' + JSON.stringify(atOnline));
    if (nN > 6) fail(`lost-signal save: ${nN} uploads in 30 minutes (expected at most 6)`);
    // the office types the refused box's row back in at 99 (no box code): a sync of its day (not opened) shows the hint
    // "Row 99 holds exactly this box"; the operator attaches it (a claim: exactly those cells), and its photos go there
    const s0 = ctl.uploads.length;
    ctl.sheet.rows.push({ row: 99, day, cells: old.sentCells.slice(0, 7), pics: [] });
    await t.ev('window.__off += 150000, 1');
    await t.ev('syncDay().then(() => 1)'); await G.idle(t, 60000);
    if (((await t.ev('JSON.stringify(S.boxes.get("oldbox").stateInfo || {})').then(JSON.parse)).hint || 0) !== 99) fail('no hint for the row typed back in: ' + await t.ev('JSON.stringify(S.boxes.get("oldbox").stateInfo)'));
    if (ctl.uploads.length !== s0) fail('a save went before the operator attached the row');
    t.page.once('dialog', d => d.accept());
    await t.ev('openAttach("oldbox").then(() => attachTo("oldbox", 99)).then(() => 1)');
    await L.waitFor(t, 'S.boxes.get("oldbox").photosLinked', 20000).catch(() => {});
    await G.idle(t, 60000);
    const up = ctl.uploads.slice(s0).find(u => u.row === 99), ob = await G.box(t, 'oldbox');
    if (!up || up.n !== 3 || ob.sheetRow !== 99 || !ob.linked) fail('after its row came back: ' + JSON.stringify({ row: ob.sheetRow, linked: ob.linked, err: ob.linkError, ups: ctl.uploads.slice(s0) }));
    if (await t.ev('S.day') === day) fail('its day was opened');
    // the signal is back: the lost-signal box goes at the next 'online'
    netDown = false;
    await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await L.waitFor(t, 'S.boxes.get("net").photosLinked', 20000).catch(() => {});
    await G.idle(t, 60000);
    if (!(await G.box(t, 'net')).linked) fail('the lost-signal box not saved once the signal was back');
    const st = await t.ev('JSON.stringify(["oldbox", "net"].map(id => { const b = S.boxes.get(id); return [b.linkErrAt || 0, b.linkFails || 0, !!b.linkRefused]; }))');
    if (st !== '[[0,0,false],[0,0,false]]') fail('the wait between tries is still on the saved boxes: ' + st);
    if (t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e)).length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
