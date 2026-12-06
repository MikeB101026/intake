// Remove / Move photo on a box in the sheet, with backend v11 (Code.gs itself), which only ADDS links:
//  1) Remove photo on an own sent box: its link leaves the row; the box's other links and a value typed by hand in AV–BJ
//     stay (v40 before: the removed photo stayed linked in AV–BJ for good).
//  2) Move one of another phone's photos (loaded from Drive) from its card into this phone's unsent box, then send that
//     box: the photo is saved to Drive for the new box's row, and its link leaves the other phone's row (v40 before: it
//     kept src 'drive', so it was taken as already in Drive: the new row got no link, the card said "linked" and the purge
//     would later delete the phone copy).
//  3) Nothing is ever sent again for photos already in Drive, and the other phone's remaining link stays.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_edit_links';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s;
    const D1 = 'DRIVEL1xxxxxxxxxxxxxxxx', D2 = 'DRIVEA1xxxxxxxxxxxxxxxx', D3 = 'DRIVEB1xxxxxxxxxxxxxxxx', K1 = 'OTHERL4xxxxxxxxxxxxxxxx', K2 = 'OTHERCxxxxxxxxxxxxxxxxx';
    for (const [id, sh] of [[D1, 'L1'], [D2, 'A'], [D3, 'B'], [K1, 'L4'], [K2, 'C']]) await P.driveFile(t, be, id, sh);
    const own = G.sentBox({ id: 'boxs1', day, seq: 1, sheetRow: 100, photos: ['s1', 's2', 's3'], photosLinked: true, linkedBv: 11 });
    const unsent = Object.assign(G.sentBox({ id: 'boxu1', day, seq: 2, sheetRow: null, photos: ['u1'], status: 'read', row: { customer: 'MARY JONES', tracking: 'TBA222222222222' } }), { sentCells: null, sentAt: null });
    P.G6.boxRow(be.sh, 100, day, own.sentCells.slice(0, 7), [P.link(D1, 'LABEL 1'), P.link(D2, 'INSIDE 1'), P.link(D3, 'INSIDE 2')]); P.coded(be, own);
    be.sh.set(100, P.COL + 3, 'SEE EMAIL');                        // typed by hand after the links
    P.G6.boxRow(be.sh, 101, day, ['ANNA LEE', 'TBA444444444444', '1', '2', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)'], [P.link(K1, 'LABEL 1'), P.link(K2, 'INSIDE 1')]);
    await P.injectP(t, [{ id: 's1', shape: 'L1', kind: 'label', box: 'boxs1' }, { id: 's2', shape: 'A', kind: 'item', box: 'boxs1' }, { id: 's3', shape: 'B', kind: 'item', box: 'boxs1' },
      { id: 'u1', shape: 'L2', kind: 'label', box: 'boxu1' }], [own, unsent], { s1: { driveId: D1 }, s2: { driveId: D2 }, s3: { driveId: D3 } });
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11 && allBoxes().some(b => b.imported && b.sheetRow === 101)', 15000); await G.idle(t);

    // 1) remove s2 in the viewer
    await t.ev('(openLb("s2"), 1)'); await t.page.click('#lbDel'); await t.page.click('#lbDel');
    await L.waitFor(t, 'S.boxes.get("boxs1").photosLinked && !LINK.q.length && !S.linking', 15000).catch(() => {}); await G.idle(t);
    const r100 = P.rowLinks(be, 100);
    if (r100.includes(D2)) fail('1) the removed photo is still linked in row 100: ' + r100.join(','));
    if (!r100.includes(D1) || !r100.includes(D3) || !r100.includes('=SEE EMAIL')) fail('1) row 100 lost something else: ' + r100.join(','));
    if ((await G.box(t, 'boxs1')).linkError) fail('1) S1 save error ' + (await G.box(t, 'boxs1')).linkError);

    // 2) the other phone's card: open it (its photos load from Drive), move its INSIDE photo into U1
    const k = await t.ev('allBoxes().find(b => b.imported && b.sheetRow === 101).id');
    await G.expand(t, k);
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(k)}).photos.length === 2 && !picsLoading.size`, 15000);
    const moved = await t.ev(`S.boxes.get(${JSON.stringify(k)}).photos.find(id => S.photos.get(id).driveId === ${JSON.stringify(K2)})`);
    await t.ev(`(openLb(${JSON.stringify(moved)}), 1)`); await t.page.selectOption('#lbMove', 'boxu1'); await t.page.click('#lbMoveBtn');
    await L.waitFor(t, `S.boxes.get('boxu1').photos.includes(${JSON.stringify(moved)})`, 5000);
    await t.page.waitForTimeout(500); await G.idle(t);
    if (P.linked(be, 101).includes(K2)) fail('2) the moved photo is still linked in the other phone\'s row: ' + P.rowLinks(be, 101).join(','));
    if (!P.linked(be, 101).includes(K1)) fail('2) the other phone\'s remaining link was lost: ' + P.rowLinks(be, 101).join(','));
    // U1 goes to the sheet at row 102 (as Send writes it), then its photos save
    const sc = await t.ev(`JSON.stringify(cells(S.boxes.get('boxu1')))`).then(JSON.parse);
    P.G6.boxRow(be.sh, 102, day, sc.slice(0, 7)); be.sh.set(102, 63, G.ridFor('boxu1'));   // (its row carries its box code)
    await t.ev(`patchBox('boxu1', x => { x.sheetRow = 102; x.sentCells = [...cells(x).slice(0, 7), capsDate(x.day)]; x.status = 'sent'; x.sentAt = Date.now(); x.photosLinked = false;
      x.rid = ${JSON.stringify(G.ridFor('boxu1'))}; x.rowState = 'ok'; x.accepted = cells(x).slice(0, 7); x.tab = 'MAIN LOG (MBS)'; }).then(() => (queueLinks('boxu1'), 1))`);
    await L.waitFor(t, 'S.boxes.get("boxu1").photosLinked', 15000).catch(() => {}); await G.idle(t);
    const u = await G.box(t, 'boxu1'), mp = await t.ev(`JSON.stringify((p => ({ src: p.src, driveId: p.driveId || '' }))(S.photos.get(${JSON.stringify(moved)})))`).then(JSON.parse);
    const r102 = P.linked(be, 102);
    if (!u.linked || u.linkError) fail('2) U1 photos: ' + JSON.stringify({ linked: u.linked, err: u.linkError }));
    if (!mp.driveId || mp.driveId === K2 || !r102.includes(mp.driveId) || P.shapeOf(be, mp.driveId) !== 'C') fail('2) the moved photo was not saved for row 102: ' + JSON.stringify({ mp, r102 }));
    if (mp.src === 'drive') fail('2) the moved photo still counts as another phone\'s Drive copy');
    if (r102.length !== 2) fail('2) row 102 links ' + r102.join(','));
    // 3) photos already in Drive never went again
    const sentIds = ctl.bodies.filter(b => b.op === 'photosId').flatMap(b => (b.photos || []).map(p => p.photoId));
    if (sentIds.some(id => ['s1', 's3'].includes(id))) fail('3) photos already in Drive were sent again: ' + sentIds.join(','));
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
