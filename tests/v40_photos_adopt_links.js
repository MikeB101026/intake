// recheck 4 item 13 (box codes, v40 fix 8): "Mark as sent" in the repeat bar on a row another phone's box owns (its code,
// and its photo link). The bar says so ("another phone's box — mark as that box"); the tap makes this box that box (its
// code) — its photos are then ADDED beside that phone's link, never replacing it; that phone's card here (nothing of its
// own) goes, one card per box. A row of this phone's own box: no button, the bar says whose it is (recheck 7 low 1).
// (v40 before: the first try's "mark as sent" skipped the link check; on v10 its photos then overwrote the other phone's.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_photos_adopt_links';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const o = I.other(T, { id: 'phone2box1', cells: ['ANNA LEE', 'TBA444444444444', '1', '2', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)'] });
    await I.sync(T);                                        // that phone's card here
    if ((await I.cards(T.t, T.day)).filter(x => x.rid === o.stamp).length !== 1) throw new Error('setup: no card of the other phone\'s row');
    await G.seed(T.t, [G.readyBox({ id: 'boxp1', seq: 5, row: { customer: 'ANNA LEE', tracking: 'TBA444444444444', weight: '2', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
    await T.t.ev('planSend([S.boxes.get("boxp1")]).then(() => 1)'); await G.idle(T.t, 60000);
    const bar = await T.t.ev('document.querySelector("#plan").textContent');
    if (!/another phone’s box — mark as that box/.test(bar)) fail('the bar: ' + bar);
    await T.t.page.click('#plan [data-adopt="0"]'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000);
    await I.settle(T);
    const b = await I.st(T.t, 'boxp1'), links = I.linksAt(T.sh, o.row);
    if (b.rid !== o.stamp || b.row !== o.row || b.state !== 'ok' || !b.linked) fail('p1: ' + JSON.stringify({ rid: b.rid, row: b.row, state: b.state, linked: b.linked }));
    if (links.length !== 3 || links[0] !== o.link) fail('row links (the other phone\'s kept, p1\'s 2 added): ' + JSON.stringify(links));
    const cs = (await I.cards(T.t, T.day)).filter(x => x.rid === o.stamp);
    if (cs.length !== 1 || cs[0].id !== 'boxp1') fail('cards of that row: ' + JSON.stringify(cs));
    if (T.sh.findRows(x => x[1] === 'TBA444444444444').length !== 1) fail('written twice');
    // this phone's own box's row: no button
    await G.seed(T.t, [G.readyBox({ id: 'boxp2', seq: 6, row: { customer: 'ANNA LEE', tracking: 'TBA444444444444', weight: '2', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL)' } })]);
    await T.t.ev('planSend([S.boxes.get("boxp2")]).then(() => 1)'); await G.idle(T.t, 60000);
    const bar2 = await T.t.ev('document.querySelector("#plan").textContent'), btn = await T.t.ev('!!document.querySelector("#plan [data-adopt]")');
    if (btn || !/row \d+ is box #5’s on this phone — this box is a repeat of it/.test(bar2)) fail('own box\'s row: ' + bar2);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
