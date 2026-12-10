// ROWS (recheck 6 item 2; recheck 7 items 2 and 3; box codes, v40 fix 8): a vendor-name box's photo save, its answer lost.
//  A) v11, the phone going on ('on') or the app reopened ('reopen'): the save went through but its answer never came.
//     The retry names the same code and the same photo ids: Drive reuses each file by its name — no new file, no second
//     link — and the row never comes back as a second card (the links were never "another phone's": a code says whose
//     row it is, not its links). (v40 round 6: marked lost for good, its row a second card with its own links.)
//  B) the save's answer lost and the phone offline (recheck 7 item 2), or the save never arrived (item 3); meanwhile the
//     office deletes the box's row (the last) and another phone's similar row lands at that number with its photo. Back
//     online: the box is gone, nothing is written to that row, the other phone's link stays (round 7: a label-name
//     exemption, linkTry, let the box take that row by likeness and erase the link on v10). On the live v10 (WAIT) the
//     box never saves at all: nothing is written either way.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_own_links_lost_answer';
(async () => {
  let ok = true, why = '';
  const XPO = 'DELIVERED BY ABC SUPPLY';
  for (const mode of ['on', 'reopen']) {
    const fail = m => { ok = false; why += `A ${mode}: ${m}; `; };
    let T;
    try {
      T = await I.open();
      const rows = await I.sendBoxes(T, [{ id: 'boxa', row: { customer: 'ABC', tracking: XPO, weight: '30', contents: 'PIPES (1 TOTAL)' } }], { holdPhotos: true });
      T.ctl.lose = { photosId: 1 };                           // written, then the answer is lost
      await I.save(T);
      const files = T.be.drive.files.size, links = I.linksAt(T.sh, rows.boxa).length;
      if (links !== 2) throw new Error('setup: the save didn\'t land: ' + links);
      if (mode === 'reopen') await G.reload(T.t);
      await I.settle(T); await I.settle(T);
      const a = await I.st(T.t, 'boxa'), cs = await I.cards(T.t, T.day);
      if (!a.linked || a.state !== 'ok' || a.row !== rows.boxa) fail('a: ' + JSON.stringify({ linked: a.linked, state: a.state, row: a.row }));
      if (T.be.drive.files.size !== files || I.linksAt(T.sh, rows.boxa).length !== 2) fail(`files ${files} → ${T.be.drive.files.size}, links ${I.linksAt(T.sh, rows.boxa).length}`);
      if (cs.length !== 1) fail('cards: ' + JSON.stringify(cs));
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  for (const [v, how] of [[11, 'lost'], [11, 'failed'], [10, 'failed']]) {
    const fail = m => { ok = false; why += `B v${v} ${how}: ${m}; `; };
    let T;
    try {
      T = await I.open({ v });
      const rows = await I.sendBoxes(T, [{ id: 'boxa', row: { customer: 'ACME', tracking: 'DELIVERED BY XPO', weight: '300', contents: 'DESKS (1 TOTAL)' } }], { holdPhotos: true });
      const n = rows.boxa;
      if (how === 'lost') { T.ctl.lose = { photosId: 1 }; await I.save(T); }   // written, answer lost …
      T.ctl.hook = op => (op === 'claude' ? undefined : 'ABORT');            // … and the phone goes offline (or the save never arrived)
      await I.save(T);
      T.sh.deleteRows(n, 1);                                                  // the office deletes its row
      const o = I.other(T, { id: 'phone2box', cells: ['ACME', 'DELIVERED BY XPO', '1', '280', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'] });
      if (o.row !== n) throw new Error('setup: the other row at ' + o.row);
      const there = I.snap(T.sh, n), m0 = I.mark(T);
      T.ctl.hook = null;                                                      // back online
      await T.t.page.evaluate(() => window.dispatchEvent(new Event('online')));
      await I.settle(T); await I.settle(T);
      const a = await I.st(T.t, 'boxa');
      if (I.snap(T.sh, n) !== there) fail(`row ${n} was written: ${JSON.stringify(I.linksAt(T.sh, n))}`);
      if (o.link && !I.linksAt(T.sh, n).includes(o.link)) fail('the other phone\'s link is gone');
      if (I.writes(T, m0).some(x => x.op === 'photos' || x.op === 'update' || x.op === 'updateId')) fail('a row-number write or an Update went: ' + JSON.stringify(I.writes(T, m0).map(x => x.op)));
      if (v === 11 && a.state !== 'gone') fail('a: ' + JSON.stringify({ state: a.state, row: a.row }));
      if (v === 10 && (a.state === 'gone' || a.linked)) fail('a on v10: ' + JSON.stringify({ state: a.state, linked: a.linked }));
      if (a.w !== '300') fail('a\'s card took the other row: ' + a.w);
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
