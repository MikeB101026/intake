// The MARC log's day rule, through the app (h.js's default backend, which reads days the way Code.gs dayRows_ does):
// on another person's log a row's day is the separator above it, not its column H (the tab has one date pre-filled in
// H). A phone linked to MARC lists today's rows typed there by hand under today's separator — also those under a second
// separator for today, written after an older day's late box — and never a row whose H says today under an older
// day's separator. Its own box sent to MARC gets the row number Code.gs gives it (separators count) and the next sync
// shows no second card for it. Also: a repeat found on both logs reports the device's own log (Code.gs: own tab last).
const { start, sepRow } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_tests_marc_dayrows';
const DEV = 'dev_0123456789ab_' + 'a'.repeat(64);
(async () => {
  let ok = true, why = '', step = 'start';
  const fail = m => { ok = false; why += m + '; '; };
  const t = await start({ token: DEV });
  try {
    const D = G.today(), Y = G.daysAgo(1), O = G.daysAgo(3);
    const hand = (name, trk, h) => ({ cells: [name, trk, '1', '2', 'AMAZON', 'NO INVOICE', 'THING (1 TOTAL)'], day: h });
    t.fake.rows.MARC.push(
      sepRow(O), hand('OLD HAND', 'TBA900000000001', D),            // rows 10-11: H says today, its separator says O
      sepRow(D), hand('ANNA HAND', 'TBA900000000002', '2026-01-01'),  // rows 12-13: today by its separator
      sepRow(Y), hand('YURI LATE', 'TBA900000000003', D),           // rows 14-15: an older day's late box
      sepRow(D), hand('BEN HAND', 'TBA900000000004', '2026-01-01'));  // rows 16-17: today's separator again
    step = 'boot'; await G.setLs(t, { autoSend: '0' });
    await G.reload(t);
    await t.ev('syncDay()'); await G.idle(t);
    const list = async () => (await G.boxes(t)).filter(b => b.day === D);
    let today = await list();
    const names = today.filter(b => b.imported).map(b => `${b.customer}@${b.sheetRow}`).sort();
    if (JSON.stringify(names) !== JSON.stringify(['ANNA HAND@13', 'BEN HAND@17'])) fail('today\'s MARC rows listed as ' + JSON.stringify(names));
    if (!t.calls.some(c => c.op === 'ping')) fail('setup: no ping');
    // this phone's own box goes to MARC: row 18 (today's separator is the last one, so none is added)
    step = 'send'; await G.seed(t, [G.readyBox({ id: 'own', seq: 9, row: { customer: 'MARC OWN', tracking: 'TBA900000000005' } })]);
    await t.ev('planSend()'); await G.idle(t);
    await t.ev('syncDay()'); await G.idle(t);
    const own = await G.box(t, 'own');
    if (own.sheetRow !== 18 || own.view !== 'sent') fail('own box: row ' + own.sheetRow + ', ' + own.view);
    const placed = t.fake.rows.MARC[18 - 10];
    if (!placed || placed.separator || placed.cells[0] !== 'MARC OWN') fail('row 18 of the fake MARC log: ' + JSON.stringify(placed));
    today = await list();
    const dupes = today.filter(b => G.alnum(b.tracking) === 'TBA900000000005');
    if (dupes.length !== 1) fail('own box listed ' + dupes.length + ' times: ' + JSON.stringify(dupes));
    if (today.some(b => /OLD HAND|YURI LATE/.test(b.customer))) fail('an older day\'s row (H = today) listed today');
    // the repeat check: the tracking is on MARC (own log) and on the main log; the own log's row is reported
    t.fake.rows['MAIN LOG (MBS)'].push({ cells: ['MAIN COPY', 'TBA900000000004', '1', '2', 'AMAZON', 'NO INVOICE', ''], day: D });
    const d = await t.page.evaluate(tk => fetch('https://backend.test/exec', { method: 'POST', body: JSON.stringify({ op: 'dupes', token: tk, trackings: ['TBA900000000004'] }) }).then(r => r.json()), DEV);
    const i = (d.info || {}).TBA900000000004 || {};
    if (i.tab !== 'MARC' || i.row !== 17 || i.day !== D) fail('repeat reported as ' + JSON.stringify(i));
    const dm = await t.page.evaluate(() => fetch('https://backend.test/exec', { method: 'POST', body: JSON.stringify({ op: 'dupes', token: 'tok', trackings: ['TBA900000000004'] }) }).then(r => r.json()));
    const im = (dm.info || {}).TBA900000000004 || {};
    if (im.tab !== 'MAIN LOG (MBS)' || im.row !== 10) fail('a main-log phone\'s repeat reported as ' + JSON.stringify(im));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail(step + ': exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
