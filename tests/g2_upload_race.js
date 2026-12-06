// linkPhotos takes its photos and row when it starts. (F2/F1) A photo that comes into the box while its photos are being
// saved must get a second save (v37 marked the box saved anyway: the photo never reached Drive). (F9) "Send as a new
// row" tapped while the old row's save is still running: the end of that save must not mark the box saved, so the new
// row gets the photos (v37: the new row got none, the card said "photos linked").
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'g2_upload_race';
(async () => {
  let release = null;
  const ctl = { photosHook: async (body, n) => { if (ctl.hold === n) await new Promise(r => { release = r; }); } };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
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
    if (!last || !last.who.includes('B') || last.n !== 3) fail('the photo that came in during the save never went to Drive: ' + JSON.stringify(ctl.uploads.map(u => [u.row, u.who])));
    if (!b1.linked) fail('box not marked saved after its second save: ' + JSON.stringify(b1));
    // 2) Skip holds a repeat from an earlier row; it does not create a second row.
    ctl.hold = ctl.photoCalls + 1;
    await L.phonePhoto(t, 'L2'); await L.phonePhoto(t, 'C');
    await L.waitFor(t, '!S.sortP.size');
    const id2 = await t.ev('S.current'), q2 = JSON.stringify(id2);
    await t.page.click('#curFinish');
    await L.waitFor(t, `S.linking === ${q2}`, 20000);
    await new Promise(r => { const w = () => release ? r() : setTimeout(w, 20); w(); });
    const rowA = (await G.box(t, id2)).sheetRow;
    await t.ev('syncBusy = true, 1');                                            // no 30-s sync in between (it would clear the flag)
    await t.ev(`patchBox(${q2}, x => { x.wrongRow = true; }).then(() => 1)`);   // the sync found it took an earlier day's row
    await G.expand(t, id2);
    await t.page.click(`[data-id="${id2}"] [data-act="resend"]`);
    await L.waitFor(t, '!document.querySelector("#plan").hidden', 10000);       // the tracking is in the sheet already
    await t.page.click('#planSkip');
    await L.waitFor(t, `document.querySelector("#plan").hidden && S.held.has(${q2})`, 10000);   // (not idle: the old row's save is held on purpose)
    release(); release = null;                                                   // the old row's save ends only now
    await t.ev('syncBusy = false, 1');
    await t.page.waitForTimeout(500);
    await G.idle(t);
    const b2 = await G.box(t, id2);
    if (b2.sheetRow !== rowA || !(await t.ev(`S.held.has(${q2})`))) fail('Skip did not hold the repeated box at its original row');
    if (ctl.sheet.rows.filter(r => r.row === rowA).length !== 1) fail('Skip wrote another row for the repeat');
    // 3) (F9) a real "Send as a new row": a box whose tracking has no number (DELIVERED BY VENDOR: never a repeat, as in
    // Code.gs) took row C, which the sync then finds is an earlier day's box. Its save to row C is still running when
    // "Send as a new row" writes row D. The end of the row-C save must not mark the box saved; the new row D gets the
    // photos, and the box is marked saved only once the row-D save is done.
    await t.ev('syncBusy = false, 1');
    await G.idle(t);
    const gates = [];
    ctl.photosHook = async body => { if (ctl.holdRows.includes(+body.row)) await new Promise(r => gates.push({ row: +body.row, r })); };
    const rowC = ctl.sheet.next++, vendor = { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', contents: 'LINENS (2 TOTAL)' };
    const v = G.sentBox({ id: 'vend', seq: 9, sheetRow: rowC, row: vendor, photos: ['vend-l', 'vend-i'], photosLinked: false });
    ctl.sheet.rows.push({ row: rowC, day: v.day, cells: v.sentCells.slice(0, 7), pics: [] });
    ctl.holdRows = [rowC];
    await G.inject(t, [{ id: 'vend-l', shape: 'L3', kind: 'label', box: 'vend' }, { id: 'vend-i', shape: 'D', kind: 'item', box: 'vend' }], [v]);
    await G.reload(t);                                                            // start-up saves its photos to row C: held
    for (let i = 0; i < 300 && !gates.length; i++) await L.sleep(50);
    if (!gates.length) throw new Error('setup: no save to row ' + rowC + ' started');
    await t.ev('syncBusy = true, 1');
    await t.ev(`patchBox('vend', x => { x.wrongRow = true; }).then(() => 1)`);  // the sync found row C is an earlier day's box
    await G.expand(t, 'vend');
    ctl.holdRows = [rowC, rowC + 1];                                              // hold the new row's save too, to look in between
    // A tracking with no number: the app asks first (fix4/rows; the repeat check can't stop a second row). The operator
    // has looked at row C (an earlier day's box, not this one) and answers OK.
    const asked = [];
    t.page.once('dialog', d => { asked.push(d.type() + ': ' + d.message()); d.accept().catch(() => {}); });
    await t.page.click('[data-id="vend"] [data-act="resend"]');
    await L.waitFor(t, `S.boxes.get('vend').sheetRow && S.boxes.get('vend').sheetRow !== ${rowC}`, 10000);
    if (asked.length !== 1 || !/^confirm: .*no number/s.test(asked[0])) fail('"Send as a new row" for a tracking with no number did not ask first: ' + JSON.stringify(asked));
    const rowD = (await G.box(t, 'vend')).sheetRow;
    if (rowD !== rowC + 1 || ctl.sheet.rows.filter(r => r.cells[0] === 'KAY MOSS').length !== 2) fail(`"Send as a new row" did not write a new row: box at ${rowD}`);
    gates.shift().r();                                                            // the row-C save ends only now
    for (let i = 0; i < 100 && !ctl.uploads.some(u => u.row === rowC); i++) await L.sleep(50);
    await t.page.waitForTimeout(400);
    const mid = await G.box(t, 'vend');
    if (mid.linked) fail('the end of the row-' + rowC + ' save marked the box saved while row ' + rowD + ' has no photos');
    for (let i = 0; i < 200 && !gates.length; i++) await L.sleep(50);
    if (!gates.length || gates[0].row !== rowD) fail('no save to the new row ' + rowD + ': ' + JSON.stringify(gates.map(g => g.row)));
    ctl.holdRows = []; while (gates.length) gates.shift().r();
    await t.ev('syncBusy = false, 1');
    await G.idle(t);
    const vb = await G.box(t, 'vend'), upD = ctl.uploads.filter(u => u.row === rowD).pop();
    if (!upD || upD.n !== 2) fail(`the new row ${rowD} got no photos: ` + JSON.stringify(ctl.uploads.map(u => [u.row, u.who])));
    if (!vb.linked || vb.sheetRow !== rowD) fail('box after "Send as a new row": ' + JSON.stringify(vb));
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { if (release) release(); await t.close(); }
  L.report(NAME, ok, why);
})();
