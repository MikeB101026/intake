// Photo storage guards, checked through the app (it was a grep of index.html): (a) a photo saved again with its details
// only (no picture: kind, box, Drive id…) keeps the picture already stored — a details-only save never erases a photo;
// and one for a photo that isn't stored writes nothing. (b) Start-up loads photo details first and the pictures later:
// the late picture goes into the SAME photo object the app already holds (so a save or read holding it sees it).
// (c) Start-up repair of photos whose box doesn't list them works on the full stored record: the picture survives it,
// in an unsent box (put back into it) and with no box at all (waits to be sorted).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_photos_boot_guard';
(async () => {
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..') });
  let ok = true, why = '', step = 'start';
  const fail = m => { ok = false; why += m + '; '; };
  const stored = id => t.ev(`getPhoto(${JSON.stringify(id)}).then(p => JSON.stringify(p ? { size: p.blob ? p.blob.size : 0, kind: p.kind || null, box: p.box || null, driveId: p.driveId || null } : null))`).then(JSON.parse);
  try {
    await t.page.waitForTimeout(400);
    // (a)
    step = 'a';
    await L.phonePhoto(t, 'L1'); await L.waitFor(t, '!S.sortP.size && !(S.saving > 0)', 15000);
    const pid = await t.ev('S.boxes.get(S.current).photos[0]'), q = JSON.stringify(pid);
    const s0 = await stored(pid);
    if (!s0 || !s0.size) throw new Error('setup: photo not stored ' + JSON.stringify(s0));
    await t.ev(`putPhoto({ id: ${q}, kind: 'item', driveId: 'DRIVEtestxxxxxxxxxxxx' }).then(() => 1)`);
    const s1 = await stored(pid);
    if (!s1 || s1.size !== s0.size) fail('(a) a details-only save erased the stored picture: ' + JSON.stringify(s1));
    if (!s1 || s1.kind !== 'item' || s1.driveId !== 'DRIVEtestxxxxxxxxxxxx') fail('(a) the details were not saved: ' + JSON.stringify(s1));
    await t.ev(`putPhoto({ id: 'nothing-here', kind: 'item' }).then(() => 1)`);
    if (await stored('nothing-here')) fail('(a) a details-only save stored a photo with no picture');
    // (b) + (c): photos written straight into storage, then the app starts on them
    step = 'c';
    const unsent = { id: 'u1', day: G.today(), seq: 5, createdAt: Date.now() - 60000, photos: ['u1-a'], note: '', status: 'read', ok: true, row: { customer: 'ANN', tracking: 'TBA555555555555', pieces: 1, weight: '3', shipper: 'AMAZON', invoice: false, contents: 'ALPHA SHOE (1 TOTAL)' },
      proof: [], flags: [], badges: [], read: { at: Date.now() - 50000 }, readError: '', edited: {}, sheetRow: null, sentCells: null, trk4s: [], noTotals: false };
    await G.inject(t, [{ id: 'u1-a', shape: 'A', kind: 'item', box: 'u1', t: Date.now() - 58000 },
      { id: 'u1-late', shape: 'B', box: 'u1', t: Date.now() - 1000 },              // its box doesn't list it (a crash between the two saves)
      { id: 'orphan', shape: 'C', box: 'gone-box', t: Date.now() - 2000 }], [unsent]);
    const size = {}; for (const id of ['u1-a', 'u1-late', 'orphan']) size[id] = (await stored(id)).size;
    await G.reload(t);
    await L.waitFor(t, `S.boxes.get('u1').photos.includes('u1-late') && S.photos.has('orphan') && !S.photos.get('orphan').box`, 15000)
      .catch(() => fail('(c) start-up repair: ' + 'not done'));
    for (const id of ['u1-late', 'orphan']) { const s = await stored(id); if (!s || s.size !== size[id]) fail(`(c) the repair lost ${id}'s picture: ` + JSON.stringify(s)); }
    if ((await stored('orphan') || {}).box) fail('(c) the photo of a box that is gone still points at it');
    // (b) the picture loaded late lands in the object the app holds
    step = 'b';
    const same = await t.ev(`(async () => {
      const id = 'u1-a', ref = S.photos.get(id);
      if (!ref) return 'no photo object';
      if (ref.blob) { delete ref.blob; }                  // as start-up holds it: details only
      await loadPhoto(id);
      const got = await ensurePhotos([ref]);
      return S.photos.get(id) === ref && ref.blob && ref.blob.size === ${size['u1-a']} && got[0] === ref ? 'ok' : 'replaced: same=' + (S.photos.get(id) === ref) + ' blob=' + !!ref.blob;
    })()`);
    if (same !== 'ok') fail('(b) late picture load: ' + same);
    if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail(step + ': exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
