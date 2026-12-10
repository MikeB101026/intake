// Recheck-4 #26: iPhone drops the app's storage connection while the app is in the background. Before, the cached
// connection stayed dead: every photo save failed with "Take it again" (retakes too) and card edits were silently lost
// until the app was reloaded. Now a dropped connection is opened again and the write runs once more; when storage
// can't be opened at all, the message says to reopen the app instead of "take it again".
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_idb_reconnect';
const stored = t => t.page.evaluate(async () => {
  const d = await new Promise((res, rej) => { const r = indexedDB.open('intake'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const all = s => new Promise(res => { const q = d.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => res(q.result); });
  const [ph, bx] = [await all('photos'), await all('boxes')]; d.close();
  return { photos: ph.length, boxes: bx.map(b => ({ id: b.id, n: b.photos.length, customer: b.row.customer })) };
});
const noticeText = t => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent');
(async () => {
  const ctl = {};
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await L.phonePhoto(t, 'L1');
    // The connection the app keeps is closed under it, as WebKit does when its storage process goes away.
    const drop = () => t.ev('IDB.then(d => { d.close(); return 1; })');
    await drop();
    await L.phonePhoto(t, 'A', false);
    try { await L.waitFor(t, 'S.photos.size >= 2 && !(S.saving > 0)', 8000); } catch (e) {}
    let n = await t.ev('S.photos.size'), msg = await noticeText(t);
    if (n !== 2) fail(`photo after the dropped connection not saved (photos ${n}, notice "${msg}")`);
    let st = await stored(t);
    if (st.photos !== 2 || !st.boxes.some(b => b.n === 2)) fail('the second photo is not in storage: ' + JSON.stringify(st));
    // a card edit after another drop is stored, not only shown
    const cur = await t.ev('S.current');
    await drop();
    let editErr = await t.ev(`patchBox(${JSON.stringify(cur)}, x => { x.row.customer = 'NEW NAME'; }).then(() => '', e => String(e && e.message))`);
    if (editErr) fail('card edit after a dropped connection failed: ' + editErr);
    st = await stored(t);
    if (!st.boxes.some(b => b.id === cur && b.customer === 'NEW NAME')) fail('card edit not stored: ' + JSON.stringify(st.boxes));
    // storage that can't be opened again: the message says to reopen the app (not "take it again")
    await drop();
    await t.page.evaluate(() => { window.__realOpen = indexedDB.open.bind(indexedDB); indexedDB.open = () => { const r = {}; setTimeout(() => { r.error = new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError'); if (r.onerror) r.onerror(); }, 10); return r; }; });
    await L.phonePhoto(t, 'B', false);
    try { await L.waitFor(t, '!(S.saving > 0) && !document.querySelector("#notice").hidden', 8000); } catch (e) {}
    msg = await noticeText(t);
    if (!/open it again/i.test(msg) || /Take it again\.$/.test(msg)) fail('storage gone: notice does not say to reopen the app: "' + msg + '"');
    await t.page.evaluate(() => { indexedDB.open = window.__realOpen; });
    // and once storage answers again, the next photo saves without a reload
    await L.phonePhoto(t, 'C', false);
    try { await L.waitFor(t, 'S.photos.size >= 3 && !(S.saving > 0)', 8000); } catch (e) {}
    n = await t.ev('S.photos.size');
    if (n !== 3) fail('photo after storage came back not saved: ' + n);
    // after a restart everything saved is there
    await t.page.reload({ waitUntil: 'load' });
    await t.page.waitForFunction(() => typeof window.__ev === 'function');
    await L.waitFor(t, 'S.ready', 15000);
    const after = await t.ev(`JSON.stringify({ n: S.photos.size, customer: (S.boxes.get(${JSON.stringify(cur)}) || { row: {} }).row.customer })`).then(JSON.parse);
    if (after.n !== 3 || after.customer !== 'NEW NAME') fail('after restart: ' + JSON.stringify(after));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
