// F3: backend v11 saves all photos and returns exact Drive IDs after an existing phone refreshes its cached version.
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'g6_photos_all';
// Photos of the box only on this phone (not saved to Drive with an exact ID). v40 keeps no photosLeft count: it knows
// each photo's Drive ID (driveSavedIds), so this counts the box's photos without one.
const onlyHere = (t, id) => t.ev(`(b => b.photos.length - driveSavedIds(b).size)(S.boxes.get(${JSON.stringify(id)}))`);
const SHAPES = ['L1', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  let t;
  try {
    const day = G.daysAgo(8), be = G6.loadBackend({ file: path.resolve(__dirname, '..', 'backend', 'Code.gs'), props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    if (be.version !== 11) throw new Error('setup: backend says v' + be.version);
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
    const left = await onlyHere(t, 'big');
    if (!box.savedIds || box.savedIds.length !== 17 || left !== 0) fail('exact IDs ' + (box.savedIds || []).length + ', local photos ' + left);
    await t.page.selectOption('#daySel', day);                     // the box is 8 days old: its day's list shows its card
    await G.expand(t, 'big');
    const card = await G.cardText(t, 'big');
    if (!/2 more in the Drive photo folder/.test(card) || /only on this phone/.test(card)) fail('card did not account for all 17 Drive photos: ' + card.slice(-200));
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted 17 photos/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const after = await G.box(t, 'big');
    if (after.n !== 0 || await onlyHere(t, 'big') !== 0) fail('exactly saved photos were not purgeable: ' + after.n + ' left on the phone');
    if (t.errs.length) fail('page errors ' + t.errs.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  finally { if (t) await t.close(); }
  G6.report(NAME, ok, why);
})();