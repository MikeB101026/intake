// F2, F3 (box codes, v40 fix 8): Settings → "Delete photos of boxes already in the sheet" deletes a photo only when its
// box is bound to its row by its code with nothing to check, all its photos saved, and that photo's Drive file was
// answered by a v11 save AND is linked in the row carrying the code. Everything else stays and is counted: a box still
// saving, one saved by the old app (Drive can't confirm its photos one by one), one whose row is gone, one not 7 days
// old. Another phone's box bound by its code: the copies loaded from Drive go too. A photo added later to a cleared box
// is saved beside the row's links (v11 adds), never rewriting the row without the cleared ones.
// (v37 deleted every photo of a box marked "linked": photos past the 15, photos added after the save, all of them.)
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'g2_purge';
(async () => {
  const ctl = { v: 11 };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const day = G.daysAgo(8), old = Date.now() - 8 * 86400000, sent = old + 60000, SH = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    const photos = [], boxes = [], rows = [];
    const dId = pid => 'drive' + pid + 'xxxxxxxxxxxx';
    // n photos of box `id` (label first); saved: how many of them a v11 save answered (their Drive ids, linked in its row)
    const add = (o, n, saved = 0, extra = {}) => {
      const ids = Array.from({ length: n }, (_, i) => `${o.id}${String(i).padStart(2, '0')}`);
      ids.forEach((id, i) => photos.push(Object.assign({ id, box: o.id, shape: i ? SH[i % 9] : 'L1', kind: i ? 'item' : 'label', src: 'camera', t: old + i * 1000 }, (extra.ph || {})[i] || {})));
      const sIds = ids.slice(0, saved).map(dId);          // (AV–BJ links 15 at most: the rest are in Drive, not linked)
      const b = G.sentBox(Object.assign({ day, createdAt: old, sentAt: sent, photos: ids, photosLinked: true }, saved ? { savedIds: sIds, rowLinkIds: sIds.slice(0, 15), linkedBv: 11, driveIds: Object.fromEntries(ids.slice(0, saved).map(id => [id, dId(id)])) } : {}, o));
      boxes.push(b);
      rows.push(Object.assign(G.sheetRowFor(b, b.sheetRow), { pics: sIds.slice(0, 15).map((d, i) => ({ id: d, label: i ? `INSIDE ${i}` : 'LABEL 1' })) }));
      return b;
    };
    add({ id: 'boxa', sheetRow: 101, photosLinked: false, linkError: 'No connection', linkErrAt: Date.now() }, 3, 2);   // saving: 1 still waits
    add({ id: 'boxb', sheetRow: 102 }, 17, 17);                                                   // all 17 saved by v11, 15 linked
    add({ id: 'boxc', sheetRow: 103, coded: false }, 3);                                          // saved by the old app
    add({ id: 'boxd', sheetRow: 104, coded: false }, 3, 0, { ph: { 2: { t: sent + 300000 } } });  // the old app's + one shot after its send
    add({ id: 'boxe', sheetRow: 105, coded: false }, 16);                                         // the old app's, 16 photos
    const other = { rid: 'otherbox1.beef', rowState: 'ok', tab: 'T', imported: true };
    const f = add(Object.assign({ id: 'boxf', sheetRow: 106 }, other, { rid: 'otherboxf.beef' }), 3, 3);   // another phone's, photos saved here too
    f.accepted = f.sentCells.slice(0, 7);
    const g = add(Object.assign({ id: 'boxg', sheetRow: 107 }, other, { rid: 'otherboxg.beef', pics: [{ id: dId('boxg00'), label: 'LABEL 1' }, { id: dId('boxg01'), label: 'INSIDE 1' }] }), 2, 0, { ph: { 0: { src: 'drive', driveId: dId('boxg00') }, 1: { src: 'drive', driveId: dId('boxg01') } } });
    g.accepted = g.sentCells.slice(0, 7); g.picsDone = [dId('boxg00'), dId('boxg01')]; rows[rows.length - 1].pics = g.pics.slice();
    const h = add({ id: 'boxh', sheetRow: 100 }, 2, 2);                                           // its row deleted by hand
    h.rowState = 'gone'; h.stateInfo = { why: 'deleted', at: Date.now() }; rows.pop();
    add({ id: 'boxi', sheetRow: 109, createdAt: Date.now() }, 2, 2);                              // not 7 days old
    add({ id: 'boxj', sheetRow: 110 }, 0);                                                        // cleared by the old purge
    for (const p of photos) if (p.box === 'boxf' || p.box === 'boxb' || p.box === 'boxa' || p.box === 'boxh' || p.box === 'boxi') { const b = boxes.find(x => x.id === p.box); if ((b.savedIds || []).includes(dId(p.id))) p.driveId = dId(p.id); }
    for (const r of rows) ctl.sheet.rows.push(r);
    for (const r of rows) for (const p of r.pics) ctl.drive.set(p.id, { b64: (await L.jpeg(t.page, 'A')).toString('base64'), label: p.label });
    await G.inject(t, photos, boxes);
    await t.page.evaluate(async ph => {                // the Drive ids the saves answered (lib_g2's inject() leaves them out)
      const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      await new Promise((res, rej) => { const tx = d.transaction('photos', 'readwrite'), s = tx.objectStore('photos'); for (const [id, fid] of ph) { const r = s.get(id); r.onsuccess = () => s.put(Object.assign(r.result, { driveId: fid })); } tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      d.close();
    }, photos.filter(p => p.driveId).map(p => [p.id, p.driveId]));
    ctl.offline = ['photosId'];                          // boxa stays unsaved
    await G.reload(t);
    await L.waitFor(t, 'S.boxes.size === 10', 10000); await t.page.waitForTimeout(800); await G.idle(t);
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
    const info = await t.page.textContent('#storeInfo');
    const st = await t.ev(`JSON.stringify(Object.fromEntries(allBoxes().map(b => [b.id, b.photos.filter(id => S.photos.has(id)).length])))`).then(JSON.parse);
    const want = { boxa: 3, boxb: 2, boxc: 3, boxd: 3, boxe: 16, boxf: 0, boxg: 0, boxh: 2, boxi: 2, boxj: 0 };
    for (const k of Object.keys(want)) if (st[k] !== want[k]) fail(`box ${k}: ${st[k]} photos left, expected ${want[k]}`);
    if (!/^Deleted 20 photos\./.test(info.trim()) || !/Kept 20 older photos saved by the previous app version/.test(info)) fail('message: ' + info);
    await t.page.click('#setBack');
    // a photo added later to cleared boxes (boxb, boxj, another phone's boxg): saved beside the row's links (v11 adds)
    ctl.offline = false;
    const linksOf = row => ((ctl.sheet.rows.find(r => r.row === row) || {}).pics || []).map(p => p.id);
    const before = { 102: linksOf(102), 110: linksOf(110), 107: linksOf(107) };
    const addPhoto = async (box, pid, shape) => {
      const b64 = (await L.jpeg(t.page, shape)).toString('base64');
      await t.ev(`(() => { const u = Uint8Array.from(atob(${JSON.stringify(b64)}), x => x.charCodeAt(0));
        const p = { id: ${JSON.stringify(pid)}, t: Date.now(), blob: new Blob([u], { type: 'image/jpeg' }), w: 1000, h: 480, split: false, box: null, kind: 'item', src: 'camera' };
        S.photos.set(p.id, p); return putPhoto(p).then(() => attachToBox(${JSON.stringify(box)}, [p])).then(() => 1); })()`);
    };
    await addPhoto('boxb', 'Bnew', 'E'); await addPhoto('boxj', 'Jnew', 'F'); await addPhoto('boxg', 'Gnew', 'G');
    await t.page.waitForTimeout(1000); await G.idle(t);
    for (const r of [110, 107]) {
      const now = linksOf(r);
      if (!before[r].every(id => now.includes(id)) || now.length !== before[r].length + 1) fail(`row ${r}: links ${JSON.stringify(before[r])} → ${JSON.stringify(now)} (the cleared ones kept, one added)`);
    }
    if (JSON.stringify(linksOf(102)) !== JSON.stringify(before[102])) fail('row 102 (AV–BJ full) lost links: ' + JSON.stringify(linksOf(102)));
    await t.page.selectOption('#daySel', day);
    await G.expand(t, 'boxb');
    const txt = await G.cardText(t, 'boxb');
    if (!/older photos of this box were already cleared/i.test(txt)) fail('card boxb: ' + txt.slice(-260));
    // the gone box (its row deleted) keeps its photos on the phone at a second purge too; the cleared ones stay cleared
    await t.page.click('#gearBtn'); await t.page.click('#purgeBtn'); await t.page.click('#purgeBtn');
    await L.waitFor(t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000).catch(() => {});
    const st2 = await t.ev('["boxh", "boxb"].map(id => S.boxes.get(id).photos.filter(p => S.photos.has(p)).length).join(",")');
    if (st2 !== '2,3') fail('second purge left boxh,boxb = ' + st2);
    if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
