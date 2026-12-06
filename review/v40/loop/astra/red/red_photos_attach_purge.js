// PHOTOS (red test, round 8 check): a box whose row was lost and then ATTACHED to another row keeps its photos off that row —
// and the purge then erases them from the phone.
// A box of 9 days ago (its day is on screen) is in the sheet and its two photos are saved: its row links both. In the office its row is deleted by
// mistake and typed in again (the new row has no box code and no photo links). On the phone the operator fixes the
// weight on the card; the card says its row is gone and offers "Row N holds exactly this box (moved by hand?) [Attach
// to row N]". He taps it and confirms "Its photos and changes will go to that row."
// Expected (spec 3.8 / 3.10 Attach: "Its photos and changes will go to that row"; spec 3.11 and the purge rule: a photo
// leaves the phone only when its Drive file is linked in the row carrying the box's code):
//   1) the attached row links the box's photos (as "Send as a new row" does with fullSave / keep);
//   2) after "Delete photos of boxes already in the sheet" (two taps), every photo erased from the phone is linked in
//      the box's own row.
// Today: Attach sends no photo request at all (the photos have Drive ids from the save to the OLD row, so nothing is
// "left"), the card says "photos linked in AV–BJ" while the attached row links none, rowLinkIds still lists the old
// row's links, and the purge erases both photos.
const I = require('./lib_ids.js'), { G, L, G6 } = I;
const NAME = 'red_photos_attach_purge';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const d = G.daysAgo(9);                                    // the box's day: 9 days ago (its day's rows are on screen)
    T = await I.open({ day: d, sep: 80 });
    await T.t.ev(`(S.day = ${JSON.stringify(d)}, render(), 1)`);
    const r = await I.sendBoxes(T, [{ id: 'attachbox1', day: d, createdAt: Date.now() - 9 * 86400000, row: { customer: 'KAY MOSS', tracking: '1Z999AA10123456784', weight: '12', contents: 'LINENS (2 TOTAL)' } }]);
    await T.t.ev(`(S.day = ${JSON.stringify(d)}, render(), 1)`);
    await I.settle(T);
    const b0 = await I.st(T.t, 'attachbox1'), files = I.linksAt(T.sh, r.attachbox1);
    if (!b0.linked || files.length !== 2) throw new Error('setup: not saved ' + JSON.stringify({ linked: b0.linked, files }));
    // the office: the row deleted by mistake, typed in again (same cells, same day; no code, no links)
    const cells = T.sh.row(r.attachbox1).slice(0, 7);
    T.sh.deleteRows(r.attachbox1, 1);
    G6.boxRow(T.sh, r.attachbox1, T.day, cells);
    await I.settle(T);
    if ((await I.st(T.t, 'attachbox1')).state !== 'gone') throw new Error('setup: not gone ' + JSON.stringify(await I.st(T.t, 'attachbox1')));
    // the operator fixes the weight on the card (something waits: the card shows its buttons), then attaches it
    await I.cardText(T.t, 'attachbox1');
    await T.t.page.fill('[id="wt-attachbox1"]', '13'); await T.t.page.press('[id="wt-attachbox1"]', 'Tab');
    await T.t.page.waitForTimeout(300); await G.idle(T.t);
    let asked = '';
    T.t.page.once('dialog', d => { asked = d.message(); });   // (I.tap answers it; this only notes its text)
    await I.tap(T, 'attachbox1', 'attach-hint');
    await I.settle(T);
    const b1 = await I.st(T.t, 'attachbox1');
    if (b1.state !== 'ok' || !b1.row || T.sh.id(b1.row) !== b1.rid) throw new Error('setup: not attached ' + JSON.stringify({ state: b1.state, row: b1.row, rid: b1.rid, asked }));
    if (!/Its photos and changes will go to that row/.test(asked)) throw new Error('setup: the confirm said ' + asked);
    // 1) the attached row links the box's photos
    const linked1 = I.linksAt(T.sh, b1.row);
    if (files.some(f => !linked1.includes(f))) fail(`after Attach row ${b1.row} links ${linked1.length} of the box's 2 photos (card: ${b1.linked ? 'photos linked' : 'photos waiting'})`);
    // 2) the purge (two taps): what leaves the phone is linked in the box's own row
    await T.t.page.click('#gearBtn'); await T.t.page.click('#purgeBtn'); await T.t.page.click('#purgeBtn');
    await L.waitFor(T.t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = await T.t.page.textContent('#storeInfo');
    await T.t.page.click('#setBack');
    const b2 = await I.st(T.t, 'attachbox1'), left = await T.t.ev('S.boxes.get("attachbox1").photos.filter(id => S.photos.has(id)).length');
    const linked2 = I.linksAt(T.sh, b2.row), erased = 2 - left;
    if (erased > linked2.filter(f => files.includes(f)).length) fail(`the purge erased ${erased} photo${erased === 1 ? '' : 's'} of the box from the phone (“${info.trim()}”) while its row ${b2.row} links ${linked2.length}`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
