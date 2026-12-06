// Photo saves of a box in the sheet that overlap a change on the phone (app against backend v11, Code.gs itself):
//  1) + Camera lost update: a shot is being added (its box write still running) when the upload of the shot before it
//     comes back. The save must see the new shot and save it too (v40 before: it marked the box "photos linked" from a
//     copy taken before the add; the shot never went to Drive and no Save photos button came).
//  2) A photo removed in the viewer while its upload runs never comes back: not written back to the phone, not in the
//     waiting-to-be-sorted tray after a restart, and the link the upload just added leaves the row again.
//  3) A photo moved to another box while its upload runs keeps no Drive id of the old box and its link leaves the old row.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_link_race';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, ctl, day } = s;
    const D1 = 'DRIVEL1xxxxxxxxxxxxxxxx', D2 = 'DRIVEA1xxxxxxxxxxxxxxxx';
    await P.driveFile(t, be, D1, 'L1'); await P.driveFile(t, be, D2, 'A');
    const box = G.sentBox({ id: 'boxs1', day, seq: 1, sheetRow: 100, photos: ['s1', 's2'], photosLinked: true, linkedBv: 11 });
    const unsent = Object.assign(G.sentBox({ id: 'boxu1', day, seq: 2, sheetRow: null, photos: ['u1'], status: 'read', row: { customer: 'MARY JONES', tracking: 'TBA222222222222' } }), { sentCells: null, sentAt: null });
    P.G6.boxRow(be.sh, 100, day, box.sentCells.slice(0, 7), [P.link(D1, 'LABEL 1'), P.link(D2, 'INSIDE 1')]); P.coded(be, box);
    await P.injectP(t, [{ id: 's1', shape: 'L1', kind: 'label', box: 'boxs1' }, { id: 's2', shape: 'A', kind: 'item', box: 'boxs1' }, { id: 'u1', shape: 'L2', kind: 'label', box: 'boxu1' }], [box, unsent],
      { s1: { driveId: D1 }, s2: { driveId: D2 } });
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11 && S.boxes.size === 2', 15000); await G.idle(t);
    const photosCalls = () => ctl.bodies.filter(b => b.op === 'photosId');
    const fileOf = shape => [...be.drive.files.keys()].filter(id => P.shapeOf(be, id) === shape);

    // 1) the upload of P1 comes back while P2's box write is still running
    let g = P.hold(ctl, 'photosId');
    const p1 = await P.newPhoto(t, 'P1', 'B'), p2 = await P.newPhoto(t, 'P2', 'C');
    await t.ev(`attachToBox('boxs1', [${p1}]).then(() => 1)`);
    await g.seenP;                                                  // P1's upload is on its way
    await t.ev(`(() => { window.__g2 = new Promise(r => { window.__g2open = r; }); const o = putPhotoAndBox;
      putPhotoAndBox = async (p, b) => { if (p.id === 'P2') await window.__g2; return o(p, b); }; window.__a2 = attachToBox('boxs1', [${p2}]); return 1; })()`);
    await t.page.waitForTimeout(200);
    g.open(); await t.page.waitForTimeout(700);                    // P1's save is back and waits for the box
    await t.ev('(window.__g2open(), window.__a2.then(() => 1))');
    await L.waitFor(t, 'S.boxes.get("boxs1").photosLinked', 15000).catch(() => {}); await G.idle(t);
    const b1 = await G.box(t, 'boxs1'), ids1 = await t.ev('JSON.stringify(["P1","P2"].map(id => (S.photos.get(id) || {}).driveId || ""))').then(JSON.parse);
    if (!ids1[0] || !ids1[1]) fail(`1) Drive ids after the overlap: P1 ${ids1[0] || '-'}, P2 ${ids1[1] || '-'} (P2 never saved); box linked=${b1.linked}`);
    else if (!P.linked(be, 100).includes(ids1[1])) fail('1) row 100 has no link for P2: ' + P.rowLinks(be, 100).join(','));

    // 2) P3 removed in the viewer while its upload runs
    g = P.hold(ctl, 'photosId');
    const p3 = await P.newPhoto(t, 'P3', 'D');
    await t.ev(`attachToBox('boxs1', [${p3}]).then(() => 1)`);
    await g.seenP;
    await t.ev('(openLb("P3"), 1)'); await t.page.click('#lbDel'); await t.page.click('#lbDel');
    await L.waitFor(t, '!S.photos.has("P3")', 5000);
    g.open(); await t.page.waitForTimeout(500); await G.idle(t);
    const f3 = fileOf('D');
    if (!f3.length) fail('2) setup: P3 never reached Drive');
    if (f3.some(id => P.linked(be, 100).includes(id))) fail('2) the removed photo is still linked in row 100: ' + P.rowLinks(be, 100).join(','));
    if (await P.stored(t, 'photos', 'P3')) fail('2) the removed photo was written back to the phone');

    // 3) P4 moved to the unsent box U1 while its upload runs
    g = P.hold(ctl, 'photosId');
    const p4 = await P.newPhoto(t, 'P4', 'E');
    await t.ev(`attachToBox('boxs1', [${p4}]).then(() => 1)`);
    await g.seenP;
    await t.ev('(openLb("P4"), 1)'); await t.page.selectOption('#lbMove', 'boxu1'); await t.page.click('#lbMoveBtn');
    await L.waitFor(t, 'S.boxes.get("boxu1").photos.includes("P4")', 5000);
    g.open(); await t.page.waitForTimeout(500); await G.idle(t);
    const f4 = fileOf('E'), p4now = await P.stored(t, 'photos', 'P4');
    if (f4.some(id => P.linked(be, 100).includes(id))) fail('3) the moved photo is still linked in its old row: ' + P.rowLinks(be, 100).join(','));
    if (!p4now || p4now.driveId || p4now.box !== 'boxu1') fail('3) moved photo as stored: ' + JSON.stringify(p4now && { box: p4now.box, driveId: p4now.driveId }));
    const b3 = await G.box(t, 'boxs1');
    if (!b3.linked || b3.linkError) fail('3) box S1 after the saves: ' + JSON.stringify({ linked: b3.linked, err: b3.linkError }));
    if (P.linked(be, 100).slice(0, 2).join() !== [D1, D2].join()) fail('the row\'s first links changed: ' + P.rowLinks(be, 100).join(','));

    // after a restart nothing comes back to be sorted
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.bv >= 11', 15000); await t.page.waitForTimeout(800); await G.idle(t);
    const back = await t.ev('JSON.stringify({ tray: pendingPhotos().map(p => p.id), p3: S.photos.has("P3"), s1: S.boxes.get("boxs1").photos })').then(JSON.parse);
    if (back.tray.length || back.p3 || back.s1.includes('P3')) fail('after restart: ' + JSON.stringify(back));
    if (photosCalls().some(b => (b.photos || []).some(p => p.photoId === 's1' || p.photoId === 's2'))) fail('a photo already in Drive was sent again');
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
