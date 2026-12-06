// F3: a box of 17 photos (8 days old, in the sheet) is saved to Drive by the real backend code, once per version:
//  v11 (backend/Code.gs): all 17 go to Drive with exact Drive IDs (after an existing phone refreshes its cached
//      version); the card says 2 more are in the Drive photo folder; the purge clears all 17 from the phone.
//  v10 (the live Apps Script, commit 258f790): the app still sends all 17 in one request, v10 uploads and links only the
//      first 15. Those 15 get their Drive IDs from the links; the 2 others are never treated as in Drive: the card says
//      2 are not saved to Drive, and the purge clears the 15 and keeps the 2 on the phone.
const path = require('path'), cp = require('child_process');
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'g6_photos_all';
// Photos of the box only on this phone (not saved to Drive with an exact ID). v40 keeps no photosLeft count: it knows
// each photo's Drive ID (driveSavedIds), so this counts the box's photos without one.
const onlyHere = (t, id) => t.ev(`(b => b.photos.length - driveSavedIds(b).size)(S.boxes.get(${JSON.stringify(id)}))`);
const SHAPES = ['L1', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
const v10src = () => cp.execFileSync('git', ['-C', path.resolve(__dirname, '..'), 'show', '258f790:backend/Code.gs'], { encoding: 'utf8' });
let ok = true, why = '';
async function phase(v) {
  const fail = m => { ok = false; why += `v${v}: ${m}; `; };
  let t;
  try {
    const day = G.daysAgo(8), props = { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) };
    const be = G6.loadBackend(v === 11 ? { file: path.resolve(__dirname, '..', 'backend', 'Code.gs'), props } : { src: v10src(), props });
    if (be.version !== v) throw new Error('setup: backend says v' + be.version);
    const ctl = {}, backend = G6.harnessBackend(be, ctl);
    t = await start({ repo: process.env.REPO || path.resolve(__dirname, '..'), backend });
    await t.page.waitForTimeout(300);
    const ids = SHAPES.map((s, i) => `p${String(i).padStart(2, '0')}`);
    const b = G.sentBox({ id: 'big', day, sheetRow: 100, createdAt: Date.now() - 8 * 86400000, sentAt: Date.now() - 8 * 86400000 + 60000, photos: ids, photosLinked: false });
    G6.sepRow(be.sh, 99, day); G6.boxRow(be.sh, 100, day, b.sentCells.slice(0, 7));
    await G.inject(t, SHAPES.map((s, i) => ({ id: ids[i], shape: s, kind: i ? 'item' : 'label', src: 'camera', box: 'big', t: b.createdAt + i * 1000 })), [b]);
    await t.page.evaluate(() => localStorage.setItem('bv3:https://backend.test/exec', '9'));
    await G.reload(t);
    await L.waitFor(t, 'S.boxes.get("big") && S.boxes.get("big").photosLinked', 20000); await G.idle(t);
    const sends = ctl.bodies.filter(x => x.op === 'photos'), box = await G.box(t, 'big');
    if (sends.length !== 1 || sends[0].photos.length !== 17) fail('sent photos ' + JSON.stringify(sends.map(x => x.photos.length)));
    const links = be.sh.getRange(100, 48, 1, 15).getFormulas()[0].filter(Boolean).length;
    if (links !== 15) fail('AV–BJ holds ' + links + ' links');
    const left = await onlyHere(t, 'big');
    if (v === 11 && (!box.savedIds || box.savedIds.length !== 17 || left !== 0)) fail('exact IDs ' + (box.savedIds || []).length + ', local photos ' + left);
    if (v === 10) {
      const noId = await t.ev(`JSON.stringify(S.boxes.get('big').photos.filter(id => !S.photos.get(id).driveId))`);
      if (box.savedIds || left !== 2 || noId !== '["p15","p16"]') fail('photos treated as in Drive: savedIds ' + JSON.stringify(box.savedIds) + ', only here ' + left + ', without a Drive ID ' + noId);
    }
    await t.page.selectOption('#daySel', day);                     // the box is 8 days old: its day's list shows its card
    await G.expand(t, 'big');
    const card = await G.cardText(t, 'big');
    if (v === 11 && (!/2 more in the Drive photo folder/.test(card) || /only on this phone|not saved to Drive/.test(card))) fail('card did not account for all 17 Drive photos: ' + card.slice(-200));
    if (v === 10 && (!/2 photos not saved to Drive/.test(card) || /more in the Drive photo folder/.test(card))) fail('card did not say 2 photos are only on the phone: ' + card.slice(-200));
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted \\d+ photos/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = await t.page.textContent('#storeInfo'), after = await G.box(t, 'big');
    if (v === 11 && (!/Deleted 17 photos/.test(info) || after.n !== 0 || await onlyHere(t, 'big') !== 0)) fail('exactly saved photos were not purgeable: ' + after.n + ' left on the phone (' + info + ')');
    if (v === 10 && (!/Deleted 15 photos/.test(info) || after.n !== 2 || JSON.stringify(after.photos) !== '["p15","p16"]')) fail('purge: ' + info + ' left ' + JSON.stringify(after.photos));
    // (a thumbnail still loading when the purge deletes its photo: its revoked blob URL fails to load — not an error)
    const errs = t.errs.filter(e => !/^console: Failed to load resource: net::ERR_FILE_NOT_FOUND$/.test(e));
    if (errs.length) fail('page errors ' + errs.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  finally { if (t) await t.close(); }
}
(async () => {
  await phase(11);
  await phase(10);
  G6.report(NAME, ok, why);
})();
