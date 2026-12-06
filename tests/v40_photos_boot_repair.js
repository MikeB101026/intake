// The start-up repair of photos whose box doesn't list them reads a photo's full record (its picture) only when it may
// need a repair: a start with 30 photos all in their boxes reads none of them (v40 before: all 40, one at a time, while
// the operator was already shooting). A photo its box lost is still put back.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_boot_repair';
const SH = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const day = G.daysAgo(8), old = Date.now() - 8 * 86400000;
    const s = await P.boot({ day }); t = s.t; const { be } = s;
    const photos = [], boxes = [], extra = {};
    for (let b = 0; b < 4; b++) {
      const ids = Array.from({ length: 10 }, (_, i) => `b${b}p${i}`);
      ids.forEach((id, i) => { photos.push({ id, shape: i ? SH[i % 9] : 'L1', kind: i ? 'item' : 'label', box: 'X' + b, t: old }); extra[id] = { driveId: ('DRIVE' + id + 'xxxxxxxxxxxxxxxxxxxx').slice(0, 23) }; });
      const bx = G.sentBox({ id: 'X' + b, day, seq: b + 1, sheetRow: 100 + b, photos: ids, createdAt: old, sentAt: old + 60000, photosLinked: true, linkedBv: 11, row: { customer: 'CUSTOMER ' + b, tracking: 'TBA10000000000' + b } });
      boxes.push(bx); P.G6.boxRow(be.sh, 100 + b, day, bx.sentCells.slice(0, 7));
    }
    // a photo of X0 that the box no longer lists, not sorted yet: it goes back into X0
    photos.push({ id: 'lost', shape: 'G', kind: null, box: 'X0', t: Date.now() });
    await P.injectP(t, photos, boxes, extra);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    // count every read of one stored photo from the moment the app starts
    await t.page.addInitScript(() => {
      window.__photoGets = [];
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (k) { if (this.name === 'photos') window.__photoGets.push(String(k)); return get.apply(this, arguments); };
    });
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.get("X0").photos.includes("lost")', 15000).catch(() => {});
    await t.page.waitForTimeout(1500); await G.idle(t);
    const gets = await t.page.evaluate(() => window.__photoGets.slice());
    const boxed = gets.filter(id => !/^b0p|^lost$/.test(id));    // (X0 is read again with its photo put back: that read loads X0's photos)
    if (boxed.length) fail(`${boxed.length} photos already in their boxes were read in full at start-up (${[...new Set(boxed)].slice(0, 5).join(',')}…)`);
    const x0 = await G.box(t, 'X0');
    if (!x0.photos.includes('lost')) fail('the lost photo was not put back into its box: ' + JSON.stringify(x0.photos));
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
