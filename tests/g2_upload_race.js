// linkPhotos takes its photos and its box code when it starts (backend v11 with box codes: lib_g2's makeBackend11 is
// backend/Code.gs itself). (F2/F1) A photo that comes into the box while its photos are being saved gets a second save
// (v37 marked the box saved anyway: the photo never reached Drive). (F9, box codes) "Send as a new row" for a box whose
// row is gone, tapped while a save of the old code is still on its way: (a) the old save's refusal must not mark the
// resent box gone again, and Skip on its repeat keeps it as it was, writing nothing; (b) a vendor-name box (no number:
// the app asks first) gets its new row, and that row gets every photo — the old save's end never marks it saved early.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'g2_upload_race';
(async () => {
  let release = null;
  const ctl = { v: 11, photosHook: async (body, n) => { if (ctl.hold === n) await new Promise(r => { release = r; }); } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const linksOf = row => ((ctl.sheet.rows.find(r => r.row === row) || {}).pics || []).map(p => L.idOf((ctl.drive.get(p.id) || {}).b64 || '')).sort();
  const delRow = n => { ctl.sheet.rows = ctl.sheet.rows.filter(r => r.row !== n); ctl.sheet.rows.forEach(r => { if (r.row > n) r.row--; }); };
  try {
    await t.page.waitForTimeout(500);
    // 1) a photo comes in while the box's photos are being saved
    ctl.hold = 1;
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    await L.waitFor(t, '!S.sortP.size');
    const id = await t.ev('S.current'), q = JSON.stringify(id);
    await t.page.click('#curFinish');
    await L.waitFor(t, `S.linking === ${q}`, 20000);
    await new Promise(r => { const w = () => release ? r() : setTimeout(w, 20); w(); });   // the save is on its way
    const b64 = (await L.jpeg(t.page, 'B')).toString('base64');
    await t.ev(`(() => { const u = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
      const p = { id: 'late-b', t: Date.now(), blob: new Blob([u], { type: 'image/jpeg' }), w: 1000, h: 420, split: false, box: null, kind: 'item', src: 'phone' };
      S.photos.set(p.id, p); return putPhoto(p).then(() => attachToBox(${q}, [p])).then(() => 1); })()`);   // as every caller saves a photo (v37 too)
    release(); release = null;
    await t.page.waitForTimeout(500);
    await G.idle(t);
    const b1 = await G.box(t, id), row1 = b1.sheetRow, last = ctl.uploads.filter(u => u.row === row1).pop();
    if (!last || JSON.stringify(last.who) !== '["B"]') fail('the photo that came in during the save never went to Drive: ' + JSON.stringify(ctl.uploads.map(u => [u.row, u.who])));
    if (JSON.stringify(linksOf(row1)) !== '["A","B","L1"]') fail('row ' + row1 + ' links ' + JSON.stringify(linksOf(row1)));
    if (!b1.linked) fail('box not marked saved after its second save: ' + JSON.stringify(b1));
    // 2a) a box whose row the office deleted: its save to the old code is on its way when "Send as a new row" is tapped;
    // its tracking is on an earlier day's row too, so the repeat bar opens and the operator taps Skip
    ctl.hold = ctl.photoCalls + 1;
    await L.phonePhoto(t, 'L2'); await L.phonePhoto(t, 'C');
    await L.waitFor(t, '!S.sortP.size');
    const id2 = await t.ev('S.current'), q2 = JSON.stringify(id2);
    await t.page.click('#curFinish');
    await L.waitFor(t, `S.linking === ${q2}`, 20000);
    await new Promise(r => { const w = () => release ? r() : setTimeout(w, 20); w(); });
    const rowA = (await G.box(t, id2)).sheetRow, rid2 = await t.ev(`S.boxes.get(${q2}).rid`);
    await t.ev('syncBusy = true, 1');                                            // no 30-s sync in between
    delRow(rowA);                                                                 // the office deletes its row
    ctl.sheet.rows.push({ row: 50, day: G.daysAgo(3), cells: ['MARY JONES', 'TBA222222222222', '1', '7', 'AMAZON', 'NO INVOICE', 'OLD (1 TOTAL)'], pics: [] });
    await t.ev(`goneState(${q2}, 'deleted').then(() => 1)`);                    // (what its day's next sheet check says)
    await G.expand(t, id2);
    await t.page.click(`[data-id="${id2}"] [data-act="resend"]`);
    await L.waitFor(t, '!document.querySelector("#plan").hidden', 10000);       // the tracking is in the sheet already (row 50)
    await t.page.click('#planSkip');
    await L.waitFor(t, `document.querySelector("#plan").hidden && S.held.has(${q2})`, 10000);
    release(); release = null;                                                   // the old save ends only now: NO_ROW
    await t.ev('syncBusy = false, 1');
    await t.page.waitForTimeout(500);
    await G.idle(t);
    const b2 = await t.ev(`JSON.stringify((b => ({ rid: b.rid, st: b.rowState, row: b.sheetRow }))(S.boxes.get(${q2})))`).then(JSON.parse);
    if (b2.rid !== rid2 || b2.st !== 'gone' || b2.row !== rowA) fail('Skip did not keep the box as it was (gone, its code): ' + JSON.stringify(b2));
    if (ctl.sheet.rows.filter(r => r.cells[1] === 'TBA222222222222').length !== 1) fail('a row was written for the skipped repeat');
    // 2b) a vendor-name box (no number: never a repeat) whose row was emptied by hand; its save is on its way when "Send
    // as a new row" is tapped (the app asks first). The new row gets every photo; the box is marked saved only after.
    const gates = [];
    ctl.photosHook = async body => { if (ctl.holdIt && body.stamp === G.ridFor('vend')) await new Promise(r => gates.push({ r })); };
    const rowC = Math.max(...ctl.sheet.rows.map(r => r.row)) + 1, vendor = { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', contents: 'LINENS (2 TOTAL)' };
    const v = G.sentBox({ id: 'vend', seq: 9, sheetRow: rowC, row: vendor, photos: ['vend-l', 'vend-i'], photosLinked: false });
    ctl.sheet.rows.push(G.sheetRowFor(v, rowC));
    ctl.holdIt = true;
    await G.inject(t, [{ id: 'vend-l', shape: 'L3', kind: 'label', box: 'vend' }, { id: 'vend-i', shape: 'D', kind: 'item', box: 'vend' }], [v]);
    await G.reload(t);                                                            // start-up saves its photos by its code: held
    for (let i = 0; i < 300 && !gates.length; i++) await L.sleep(50);
    if (!gates.length) throw new Error('setup: no save of the vendor box started');
    await t.ev('syncBusy = true, 1');
    const rc = ctl.sheet.rows.find(r => r.row === rowC); rc.cells = ['', '', '', '', '', '', ''];   // emptied by hand (its code stays)
    await t.ev(`goneState('vend', 'emptied').then(() => 1)`);
    await G.expand(t, 'vend');
    const asked = [];
    t.page.once('dialog', d => { asked.push(d.type() + ': ' + d.message()); d.accept().catch(() => {}); });
    await t.page.click('[data-id="vend"] [data-act="resend"]');
    await L.waitFor(t, `S.boxes.get('vend').sheetRow && S.boxes.get('vend').rowState === 'ok'`, 10000);
    if (asked.length !== 1 || !/^confirm: .*no number/s.test(asked[0])) fail('"Send as a new row" for a tracking with no number did not ask first: ' + JSON.stringify(asked));
    // (the emptied row is the log's last: Code.gs writes the new row there — its old code taken off, the box's put on)
    const rowD = (await G.box(t, 'vend')).sheetRow, rowsK = ctl.sheet.rows.filter(r => r.cells[0] === 'KAY MOSS');
    if (rowsK.length !== 1 || rowsK[0].row !== rowD || rowsK[0].bid !== 'vend.' + G.ridFor('vend').split('.')[1]) fail(`"Send as a new row": box at ${rowD}, rows ${JSON.stringify(rowsK.map(r => [r.row, r.bid]))}`);
    gates.shift().r();                                                            // the old save ends only now
    await t.page.waitForTimeout(800);
    ctl.holdIt = false; while (gates.length) gates.shift().r();
    await t.ev('syncBusy = false, 1');
    await G.idle(t);
    await L.waitFor(t, 'S.boxes.get("vend").photosLinked', 10000).catch(() => {});
    const vb = await t.ev('JSON.stringify((b => ({ linked: !!b.photosLinked, row: b.sheetRow, full: !!b.fullSave }))(S.boxes.get("vend")))').then(JSON.parse);
    if (JSON.stringify(linksOf(rowD)) !== '["D","L3"]') fail(`the new row ${rowD} links ` + JSON.stringify(linksOf(rowD)));
    if (rowD !== rowC && linksOf(rowC).length) fail('the emptied row got links: ' + JSON.stringify(linksOf(rowC)));
    if (!vb.linked || vb.row !== rowD || vb.full) fail('box after "Send as a new row": ' + JSON.stringify(vb));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { if (release) release(); await t.close(); }
  L.report(NAME, ok, why);
})();
