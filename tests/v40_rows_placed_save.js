// ROWS (recheck 4, item 25): a box's row went into the sheet, but saving that on the phone failed (iPhone Safari loses
// its storage connection after the lock, or storage is full): the phone knew the row only in memory. Its photos were
// then linked into that row from memory. At the next start (the backend's 6-hour resend memory gone) the box must be on
// its row — never sent again (v40 before: it loaded as unsent with its try; the row now had photo links, so it wasn't
// taken as its own lost send, and a tracking with no number was written a second time). Fake backend v11 (lib_g4).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_placed_save';
(async () => {
  const ctl = { start: 639, v: 11 };
  const t = await G.begin(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const y = G.daysAgo(1);
    const k = G.readyBox({ id: 'k', seq: 12, day: y, row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY ACME', weight: '20', contents: 'ALPHA SHOE (1 TOTAL)' } });
    await G.setLs(t, { autoSend: '0', nextRowSeen: '640' });
    await G.seed(t, [k]);
    await t.ev('ensurePhotos(S.boxes.get("k").photos.map(id => S.photos.get(id))).then(() => 1)');   // shot this session: in memory
    let closed = false;
    // The connection is lost and can't be opened again until the app is reopened (a lost connection that CAN be opened
    // again is opened again and the save goes through: platform #26, v40_platform_idb_reconnect).
    const lose = `IDB.then(d => { d.close(); indexedDB.open = () => { const r = {}; setTimeout(() => { r.error = new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError'); if (r.onerror) r.onerror(); }, 0); return r; }; }).then(() => 1)`;
    ctl.hook = async op => { if (op === 'append' && !closed) { closed = true; await t.ev(lose); } };
    await t.ev('planSend([S.boxes.get("k")]).then(() => 1)'); await G.idle(t);
    const mem = await G.box(t, 'k');
    if (mem.sheetRow !== 640) throw new Error('setup: the send didn\'t place it at 640: ' + JSON.stringify(mem) + ' ' + JSON.stringify(ctl.writes));
    if (!/couldn’t save/.test(await G.noticeText(t))) fail('no notice that the phone couldn\'t save it: ' + await G.noticeText(t));
    await t.ev('syncDay()'); await G.idle(t);                          // its photos go to row 640 from memory
    await L.waitFor(t, '!LINK.q.length && !S.linking', 15000).catch(() => {});
    if (!(ctl.sheet.get(640).pics || []).length) fail('setup: its photos weren\'t linked to row 640 from memory');
    // the next start, the next morning: auto-send on
    ctl.hook = null;
    await G.setLs(t, { autoSend: '1' });
    await G.reload(t);
    await t.page.waitForTimeout(1500); await G.idle(t);
    const b = await G.box(t, 'k'), rows = G.rowsWith(ctl, 'DELIVERED BY ACME');
    if (JSON.stringify(rows) !== '[640]') fail('KAY MOSS is on rows ' + JSON.stringify(rows) + ' (written twice)');
    if (!b || b.sheetRow !== 640 || b.view !== 'sent') fail('after the restart the box is ' + JSON.stringify(b && { row: b.sheetRow, view: b.view }));
    if ((await G.boxes(t)).some(x => x.imported && x.sheetRow === 640)) fail('row 640 came back as a second card');
    const stored = await t.page.evaluate(() => new Promise(res => { const r = indexedDB.open('intake', 1); r.onsuccess = () => { const q = r.result.transaction('boxes').objectStore('boxes').get('k'); q.onsuccess = () => { res(q.result && q.result.sheetRow); r.result.close(); }; }; }));
    if (stored !== 640) fail('the box on the phone (storage) still has no row: ' + stored);
    if (G.pageErrors(t).filter(e => !/database connection is closing|Connection to Indexed Database/i.test(e)).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
