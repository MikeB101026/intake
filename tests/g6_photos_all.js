// F3: a box of 17 photos (8 days old, in the sheet) is saved to Drive by the real backend code, once per version:
//  v11 (backend/Code.gs, box codes on): all 17 go to Drive with exact Drive IDs in one request, by the box's code (after
//      an existing phone refreshes its cached version); the card says 2 more are in the Drive photo folder; the purge
//      clears the 15 linked in the row carrying its code and keeps the 2 only in the folder (box codes, v40 fix 8: a photo
//      leaves the phone only when its row links it).
//  v10 (the live Apps Script, commit 258f790): WAIT mode — nothing is sent (v10 would upload and link only 15 and
//      rewrite AV–BJ); the card says the photos wait for the backend update, and the purge clears nothing.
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
    const be = G6.loadBackend(v === 11 ? { file: path.resolve(__dirname, '..', 'backend', 'Code.gs'), props: Object.assign({ ID_READY: '1' }, props) } : { src: v10src(), props });
    if (be.version !== v) throw new Error('setup: backend says v' + be.version);
    const ctl = {}, backend = G6.harnessBackend(be, ctl);
    t = await start({ repo: process.env.REPO || path.resolve(__dirname, '..'), backend });
    await t.page.waitForTimeout(300);
    const ids = SHAPES.map((s, i) => `p${String(i).padStart(2, '0')}`);
    const b = G.sentBox(Object.assign({ id: 'bigbox', day, sheetRow: 100, createdAt: Date.now() - 8 * 86400000, sentAt: Date.now() - 8 * 86400000 + 60000, photos: ids, photosLinked: false }, v === 10 ? { coded: false } : {}));
    G6.sepRow(be.sh, 99, day); G6.boxRow(be.sh, 100, day, b.sentCells.slice(0, 7));
    if (b.rid) { b.tab = 'MAIN LOG (MBS)'; be.sh.set(100, 63, b.rid); }
    await G.inject(t, SHAPES.map((s, i) => ({ id: ids[i], shape: s, kind: i ? 'item' : 'label', src: 'camera', box: 'bigbox', t: b.createdAt + i * 1000 })), [b]);
    await t.page.evaluate(() => localStorage.setItem('bv3:https://backend.test/exec', '9'));
    await G.reload(t);
    if (v === 11) await L.waitFor(t, 'S.boxes.get("bigbox") && S.boxes.get("bigbox").photosLinked', 20000); else await L.waitFor(t, 'S.ready && S.bvLive', 20000);
    await G.idle(t);
    const sends = ctl.bodies.filter(x => /^photos/.test(x.op)), box = await G.box(t, 'bigbox');
    if (v === 11 && (sends.length !== 1 || sends[0].op !== 'photosId' || sends[0].photos.length !== 17)) fail('sent photos ' + JSON.stringify(sends.map(x => x.photos.length)));
    if (v === 10 && sends.length) fail('photos sent to the live v10: ' + JSON.stringify(sends.map(x => [x.op, x.photos.length])));
    const links = be.sh.getRange(100, 48, 1, 15).getFormulas()[0].filter(Boolean).length;
    if (links !== (v === 11 ? 15 : 0)) fail('AV–BJ holds ' + links + ' links');
    const left = await onlyHere(t, 'bigbox');
    if (v === 11 && (!box.savedIds || box.savedIds.length !== 17 || left !== 0)) fail('exact IDs ' + (box.savedIds || []).length + ', local photos ' + left);
    if (v === 10 && (box.savedIds || left !== 17)) fail('photos treated as in Drive: savedIds ' + JSON.stringify(box.savedIds) + ', only here ' + left);
    await t.page.selectOption('#daySel', day);                     // the box is 8 days old: its day's list shows its card
    await G.expand(t, 'bigbox');
    const card = await G.cardText(t, 'bigbox');
    if (v === 11 && (!/2 more in the Drive photo folder/.test(card) || /only on this phone|not saved to Drive/.test(card))) fail('card did not account for all 17 Drive photos: ' + card.slice(-200));
    if (v === 10 && !/photos wait on this phone for the backend update \(v11 with box codes\)/.test(card)) fail('card did not say the photos wait: ' + card.slice(-260));
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted \\d+ photos/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = await t.page.textContent('#storeInfo'), after = await G.box(t, 'bigbox');
    if (v === 11 && (!/Deleted 15 photos/.test(info) || after.n !== 2 || JSON.stringify(after.photos) !== '["p15","p16"]')) fail('purge: ' + info + ' left ' + JSON.stringify(after.photos));
    if (v === 10 && (!/Deleted 0 photos/.test(info) || after.n !== 17)) fail('purge on v10: ' + info + ' left ' + after.n);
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
