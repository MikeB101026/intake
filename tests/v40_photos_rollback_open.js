// The backend is rolled back from v11 to the live v10 (DEPLOY.md "Roll back") while the app stays open. v11 ADDS the
// links it gets; v10 (commit 258f790) writes exactly the photos sent and blanks the rest of AV–BJ. A photo added after
// the rollback must not go as a v11 save of that photo alone (v40 before: the version seen at the start was trusted for
// the whole session — the row's 3 earlier links were blanked, again at every retry, and another phone's row lost its
// links for good):
//  1) this phone's sent box (3 photos saved on v11) gets a 4th photo: the save sends all 4 (v10's way), so the row
//     still links every photo of the box;
//  2) another phone's row (its 2 links) gets a photo shot here: nothing is sent (it waits for v11), its links stay.
const vm = require('vm');
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_rollback_open';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s;
    const own = G.sentBox({ id: 'rb', day, seq: 1, sheetRow: 101, photos: ['p0', 'p1', 'p2'], photosLinked: false, row: { customer: 'RUTH BELL', tracking: 'TBA800000000001' } });
    P.G6.boxRow(be.sh, 101, day, own.sentCells.slice(0, 7), []);
    const K1 = 'OTHERPHONEL1xxxxxxxxxxxx', K2 = 'OTHERPHONEI1xxxxxxxxxxxx';
    const imp = G.sentBox({ id: 'imp', day, seq: 2, sheetRow: 102, photos: ['i1', 'i2'], photosLinked: true, linkedBv: 11, imported: true, pics: [P.link(K1, 'LABEL 1'), P.link(K2, 'INSIDE 1')], picsDone: [K1, K2], row: { customer: 'IDA KNOX', tracking: 'TBA800000000002' } });
    P.G6.boxRow(be.sh, 102, day, imp.sentCells.slice(0, 7), [P.link(K1, 'LABEL 1'), P.link(K2, 'INSIDE 1')]);
    await P.driveFile(t, be, K1, 'L4'); await P.driveFile(t, be, K2, 'E');
    await P.injectP(t, [{ id: 'p0', shape: 'L1', kind: 'label', box: 'rb' }, { id: 'p1', shape: 'A', kind: 'item', box: 'rb' }, { id: 'p2', shape: 'B', kind: 'item', box: 'rb' },
      { id: 'i1', shape: 'L4', kind: 'label', box: 'imp', src: 'drive' }, { id: 'i2', shape: 'E', kind: 'item', box: 'imp', src: 'drive' }], [own, imp], { i1: { driveId: K1 }, i2: { driveId: K2 } });
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11 && S.bvLive', 15000); await t.page.waitForTimeout(500); await G.idle(t, 60000);
    if (P.linked(be, 101).length !== 3 || !(await t.ev('!!S.boxes.get("rb").photosLinked'))) throw new Error('setup: box not saved on v11: ' + P.rowLinks(be, 101).join(','));
    // the rollback, with the app open: v10's photo save and its ping
    const src10 = P.v10src(), m = src10.match(/function savePhotos_\(req, who\) \{[\s\S]*?\n\}/);
    if (!m) throw new Error('setup: v10 savePhotos_ not found');
    vm.runInContext(m[0], be.ctx);
    ctl.hook = async (op, body) => op === 'ping' ? Object.assign(be.call(body), { v: 10 }) : undefined;
    const n0 = ctl.bodies.length;
    // 1) a 4th photo for this phone's box
    const p3 = await P.newPhoto(t, 'p3', 'C');
    await t.ev(`attachToBox('rb', [${p3}]).then(() => 1)`);
    await t.page.waitForTimeout(500); await G.idle(t, 90000);
    const after = ctl.bodies.slice(n0), saves = after.filter(b => b.op === 'photos');
    const short = saves.filter(b => +b.row === 101 && (b.photos || []).length < 4);
    if (short.length) fail('1) a save sent only part of the box after the rollback: ' + JSON.stringify(short.map(b => b.photos.map(p => p.photoId))));
    const links = P.linked(be, 101);
    if (links.length !== 4) fail('1) row 101 links ' + links.length + ' photos (expected all 4): ' + P.rowLinks(be, 101).join(','));
    if (!after.some(b => b.op === 'ping')) fail('1) the version was not asked again before the save');
    // 2) a photo shot here for another phone's row
    const n1 = ctl.bodies.length;
    const q1 = await P.newPhoto(t, 'q1', 'D');
    await t.ev(`attachToBox('imp', [${q1}]).then(() => 1)`);
    await t.page.waitForTimeout(500); await G.idle(t, 90000);
    const impSaves = ctl.bodies.slice(n1).filter(b => b.op === 'photos' && +b.row === 102);
    if (impSaves.length) fail('2) a save went to the other phone\'s row on v10: ' + JSON.stringify(impSaves.map(b => b.photos.map(p => p.photoId))));
    if (P.linked(be, 102).join() !== [K1, K2].join()) fail('2) the other phone\'s links changed: ' + P.rowLinks(be, 102).join(','));
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
