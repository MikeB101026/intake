// ROWS (box codes, v40 fix 8): "mark as sent" across logs. A box's tracking is already in another person's log (MARC):
// the repeat bar says the row is in MARC and offers no "mark as sent" — nothing is attached or written in either log;
// Skip holds the box. Its tracking already in this phone's own log on its day (a row typed by hand, no code): "mark as
// sent" attaches that row by a claim (its exact cells) and the box is on it — nothing written twice.
// (v40 before: the backend's tab and day were trusted by number for a try noted by an older app.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_cross_tab';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open({ props: { 'NEXT_ROW:MARC': '12' } });
    const marc = T.be.ss.getSheetByName('MARC');
    I.G6.sepRow(marc, 10, T.day); I.G6.boxRow(marc, 11, T.day, ['JOHN SMITH', 'TBA111111111111', '1', '4', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)']);
    I.G6.boxRow(T.sh, 100, T.day, ['MARY JONES', 'TBA222222222222', '1', '7', 'AMAZON', 'NO INVOICE', 'BRAVO SOCK (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    await G.seed(T.t, [G.readyBox({ id: 'boxmarc', seq: 1, row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', contents: 'ALPHA SHOE (1 TOTAL)' } }),
      G.readyBox({ id: 'boxown1', seq: 2, row: { customer: 'MARY JONES', tracking: 'TBA222222222222', weight: '7', contents: 'BRAVO SOCK (1 TOTAL)' } })]);
    const snapAll = () => [T.sh, marc].map(sh => JSON.stringify([...sh.rows].map(([k, m]) => [k, [...m]])));
    let s0 = snapAll();
    await T.t.ev('planSend([S.boxes.get("boxmarc")]).then(() => 1)'); await G.idle(T.t, 60000);
    const bar = await T.t.ev('document.querySelector("#plan").textContent'), btn = await T.t.ev('!!document.querySelector("#plan [data-adopt]")');
    if (btn || !/row is in MARC; not safe to mark here/.test(bar)) fail('MARC repeat: ' + JSON.stringify({ btn, bar }));
    await T.t.page.click('#planSkip'); await G.idle(T.t, 60000);
    if (JSON.stringify(snapAll()) !== JSON.stringify(s0) || (await I.st(T.t, 'boxmarc')).row) fail('MARC repeat: written or marked');
    await T.t.ev('planSend([S.boxes.get("boxown1")]).then(() => 1)'); await G.idle(T.t, 60000);
    await T.t.page.click('#plan [data-adopt="0"]'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);
    const b = await I.st(T.t, 'boxown1');
    if (b.row !== 100 || b.state !== 'ok' || T.sh.id(100) !== b.rid || T.sh.findRows(x => x[1] === 'TBA222222222222').length !== 1) fail('own log repeat: ' + JSON.stringify({ row: b.row, state: b.state, rid: b.rid }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
