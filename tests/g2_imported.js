// F2: a photo added on this phone to another phone's box (an imported card), with backend v11 (it ADDS the photos sent
// to the row's links; v40 needs it for this — r_R2_stale_links_v10 checks that against v10 nothing is sent). The photo
// reaches Drive alone (the other phone's photos are never sent again) and its link is added beside theirs; the new Drive
// file is not loaded again as a duplicate; one of the other phone's photos that can't be loaded here holds nothing up
// and its link stays. (v37: the photo was never uploaded; imported cards are always marked "photos linked".)
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'g2_imported';
(async () => {
  const ctl = { photoGetFail: id => /^OTHER901x2/.test(id) };   // one Drive file of row 901 can't be loaded
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G.makeBackend11(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const pics900 = await G.otherRow(t, ctl, { row: 900, cells: ['ANNA LEE', 'TBA444444444444', '1', '2', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)'], shapes: ['L4', 'A'] });
    const pics901 = await G.otherRow(t, ctl, { row: 901, cells: ['PETER PAN', 'TBA333333333333', '1', '9', 'AMAZON', 'NO INVOICE', 'BRAVO SOCK (1 TOTAL)'], shapes: ['L3', 'B', 'C'] });
    await t.ev('syncDay().then(() => 1)');
    await L.waitFor(t, 'allBoxes().filter(b => b.imported).length === 2', 10000);
    const ids = await t.ev('JSON.stringify(Object.fromEntries(allBoxes().map(b => [b.sheetRow, b.id])))').then(JSON.parse);
    const a = ids[900], q = JSON.stringify(a);
    await G.expand(t, a);                              // its photos load from Drive
    await L.waitFor(t, `S.boxes.get(${q}).photos.length === 2 && !picsLoading.size`, 10000);
    await G.camOnCard(t, a, 1);
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await t.page.waitForTimeout(500); await G.idle(t);
    const up = ctl.uploads.filter(u => u.row === 900).pop();
    const links900 = () => (ctl.sheet.rows.find(r => r.row === 900).pics || []).map(p => p.id);
    if (!up || up.n !== 1 || up.who.includes('L4') || up.who.includes('A')) fail('row 900 after the new photo: ' + JSON.stringify(ctl.uploads.map(u => [u.row, u.who])));
    if (links900().length !== 3 || !pics900.every(p => links900().includes(p.id))) fail('row 900 links ' + JSON.stringify(links900()));
    const gets = t.calls.filter(c => c.op === 'photoGet').length;
    await t.ev('syncDay().then(() => 1)'); await t.page.waitForTimeout(800); await G.idle(t);
    const b = await G.box(t, a), gets2 = t.calls.filter(c => c.op === 'photoGet').length;
    if (b.n !== 3 || gets2 !== gets) fail(`after the next sync: ${b.n} photos, ${gets2 - gets} downloads (its own new links loaded again?)`);
    if (!b.linked) fail('not marked saved ' + JSON.stringify(b));
    // row 901: a photo added while one of its Drive photos can't be loaded — only the new one is sent, every link stays
    const c = ids[901], qc = JSON.stringify(c);
    const b64 = (await L.jpeg(t.page, 'D')).toString('base64');
    await t.ev(`(() => { const u = Uint8Array.from(atob(${JSON.stringify(b64)}), x => x.charCodeAt(0));
      const p = { id: 'add-d', t: Date.now(), blob: new Blob([u], { type: 'image/jpeg' }), w: 1000, h: 460, split: false, box: null, kind: 'item', src: 'camera' };
      S.photos.set(p.id, p); return putPhoto(p).then(() => attachToBox(${qc}, [p])).then(() => 1); })()`);
    await t.page.waitForTimeout(1000);
    await L.waitFor(t, `!!S.boxes.get(${qc}).linkError || S.boxes.get(${qc}).photosLinked`, 40000).catch(() => {});
    const row901 = ctl.sheet.rows.find(r => r.row === 901), up901 = ctl.uploads.filter(u => u.row === 901);
    if (up901.length !== 1 || up901[0].n !== 1 || !up901[0].who.includes('D')) fail('row 901 saves: ' + JSON.stringify(up901.map(u => u.who)));
    if (JSON.stringify(row901.pics.slice(0, 3)) !== JSON.stringify(pics901) || row901.pics.length !== 4) fail('row 901 lost the other phone’s links: ' + JSON.stringify(row901.pics));
    const bc = await G.box(t, c);
    if (!bc.linked) fail('row 901 box: its new photo not saved ' + JSON.stringify(bc.linkError));
    // the app closed halfway through adding a photo to row 900's card: at start-up it goes back in, and to Drive (alone)
    // (a photo cut off while it was taken is never sorted yet: kind null — one with a kind waits to be sorted, R12)
    await G.inject(t, [{ id: 'stray-e', shape: 'E', kind: null, src: 'camera', box: a }], []);
    await G.reload(t);
    await L.waitFor(t, `S.boxes.get(${q}) && S.boxes.get(${q}).photos.includes('stray-e') && S.boxes.get(${q}).photosLinked`, 15000).catch(() => {});
    const u3 = ctl.uploads.filter(u => u.row === 900).pop();
    if (!u3 || u3.n !== 1 || !u3.who.includes('E')) fail('stray photo of row 900 after start-up: ' + JSON.stringify(u3 && u3.who));
    if (links900().length !== 4 || !pics900.every(p => links900().includes(p.id))) fail('row 900 links after the stray photo ' + JSON.stringify(links900()));
    if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
