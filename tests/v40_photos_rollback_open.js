// recheck-4 #9 (box codes, v40 fix 8): the backend is rolled back from v11 to the live v10 (DEPLOY.md "Roll back")
// while the app stays open. v10 knows no box codes: the app must notice at once (a new request answered "Unknown
// request.", or a sheet check answered without a version) and go to WAIT mode — it then only sends; photos and Update
// wait on the phone. It never sends v10 a row-number write ('photos', 'update'): v10 writes exactly the photos sent and
// blanks the rest of AV–BJ. So: this phone's box (3 photos saved on v11) gets a 4th photo and a card change — its row
// keeps its 3 links and its cells; another phone's row (2 links) gets a photo shot here — its links stay. The card and
// the bar say why (WAIT text). Then v11 is back: the photo goes, beside the 3 (v40 before: a per-save version ping).
const P = require('./lib_p4.js'), { G, L, G6 } = P;
const NAME = 'v40_photos_rollback_open';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s;
    const own = G.sentBox({ id: 'rbbox', day, seq: 1, sheetRow: 101, photos: ['p0', 'p1', 'p2'], photosLinked: false, row: { customer: 'RUTH BELL', tracking: 'TBA800000000001' } });
    P.G6.boxRow(be.sh, 101, day, own.sentCells.slice(0, 7), []); P.coded(be, own);
    const K1 = await P.driveFile(t, be, 'OTHERPHONEL1xxxxxxxxxxxx', 'L4'), K2 = await P.driveFile(t, be, 'OTHERPHONEI1xxxxxxxxxxxx', 'E');
    const imp = G.sentBox({ id: 'impbox', day, seq: 2, sheetRow: 102, photos: ['i1', 'i2'], photosLinked: true, linkedBv: 11, imported: true, pics: [P.link(K1, 'LABEL 1'), P.link(K2, 'INSIDE 1')], picsDone: [K1, K2], row: { customer: 'ANNA LEE', tracking: 'TBA444444444444' } });
    P.G6.boxRow(be.sh, 102, day, imp.sentCells.slice(0, 7), [P.link(K1, 'LABEL 1'), P.link(K2, 'INSIDE 1')]); P.coded(be, imp);
    await P.injectP(t, [{ id: 'p0', shape: 'L1', kind: 'label', box: 'rbbox' }, { id: 'p1', shape: 'A', kind: 'item', box: 'rbbox' }, { id: 'p2', shape: 'B', kind: 'item', box: 'rbbox' },
      { id: 'i1', shape: 'L4', kind: 'label', box: 'impbox', src: 'drive' }, { id: 'i2', shape: 'E', kind: 'item', box: 'impbox', src: 'drive' }], [own, imp], { i1: { driveId: K1 }, i2: { driveId: K2 } });
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && idMode()', 15000); await t.page.waitForTimeout(500); await G.idle(t, 60000);
    if (P.linked(be, 101).length !== 3 || !(await t.ev('!!S.boxes.get("rbbox").photosLinked'))) throw new Error('setup: box not saved on v11: ' + P.rowLinks(be, 101).join(','));
    // the rollback, with the app open: every request now goes to v10 (258f790) on the same sheet and Drive
    const be10 = G6.loadBackend({ src: P.v10src(), props: { NEXT_ROW: '120', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    be10.ctx.SpreadsheetApp.openById = () => be.ss; be10.ctx.DriveApp = be.ctx.DriveApp;
    ctl.hook = async (op, body) => op === 'claude' || op === 'warm' ? undefined : be10.call(body);
    const n0 = ctl.bodies.length, row101 = be.sh.row(101).join('|');
    // 1) a 4th photo and a card change on this phone's box
    const p3 = await P.newPhoto(t, 'p3', 'C');
    await t.ev(`attachToBox('rbbox', [${p3}]).then(() => 1)`);
    await t.page.waitForTimeout(500); await G.idle(t, 90000);
    await t.ev('syncDay().then(() => 1)'); await G.idle(t, 60000);
    if (await t.ev('idMode()')) fail('1) still in box-code mode after the rollback');
    await t.ev('patchBox("rbbox", x => { x.row.weight = "9"; x.edited.weight = true; }).then(() => 1)');
    await t.ev('updateRows("rbbox").then(() => 1)'); await G.idle(t, 60000);
    // 2) a photo shot here for another phone's row
    const q1 = await P.newPhoto(t, 'q1', 'D');
    await t.ev(`attachToBox('impbox', [${q1}]).then(() => 1)`);
    await t.page.waitForTimeout(500); await G.idle(t, 90000);
    await t.ev('retryLinks(true), 1'); await G.idle(t, 60000);
    const after = ctl.bodies.slice(n0), old = after.filter(b => b.op === 'photos' || b.op === 'update');
    if (old.length) fail('a row-number write went to v10: ' + JSON.stringify(old.map(b => [b.op, b.row])));
    if (P.linked(be, 101).length !== 3 || be.sh.row(101).join('|') !== row101) fail('1) row 101 changed: ' + P.rowLinks(be, 101).join(',') + ' / ' + be.sh.row(101).join('|'));
    if (P.linked(be, 102).join() !== [K1, K2].join()) fail('2) the other phone\'s links changed: ' + P.rowLinks(be, 102).join(','));
    await t.ev('(S.expanded.add("rbbox"), render(), 1)');
    const card = await G.cardText(t, 'rbbox'), bar = await t.page.textContent('#sendBtn');
    if (!/Photos and Update wait for the backend update \(v11 with box codes\)/.test(card + ' ' + bar)) fail('the card / bar don\'t say why: ' + card.slice(0, 200) + ' | ' + bar);
    if (/data-act="upd"/.test(await t.page.evaluate(() => (document.querySelector('[data-id="rbbox"]') || {}).innerHTML || ''))) fail('Update is offered on v10');
    // v11 is back (the ping every 5 minutes while something waits): the 4th photo goes beside the 3, the other row gets its own
    ctl.hook = null;
    await t.ev('waitPing(true), 1'); await L.waitFor(t, 'idMode()', 10000).catch(() => {}); await G.idle(t, 60000);
    await L.waitFor(t, 'S.boxes.get("rbbox").photosLinked && S.boxes.get("impbox").photosLinked', 20000).catch(() => {}); await G.idle(t, 60000);
    if (P.linked(be, 101).length !== 4) fail('back on v11: row 101 links ' + P.rowLinks(be, 101).join(','));
    const l102 = P.linked(be, 102);
    if (l102.length !== 3 || l102[0] !== K1 || l102[1] !== K2) fail('back on v11: row 102 links ' + P.rowLinks(be, 102).join(','));
    if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
