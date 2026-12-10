// Helpers for the v40 photo-fix tests (not a test itself): the app against backend/Code.gs itself (lib_g6), or the live
// v10 Code.gs from git (258f790), with boxes and photos written straight into the phone's storage (lib_g2 inject).
const path = require('path'), cp = require('child_process');
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L, G6 = require('./lib_g6.js');
const FOLDER = '1LVsQwAzpHMGiKzrJL0Cw1Q-l9LkalZ-w', COL = 48;
const v10src = () => cp.execFileSync('git', ['-C', path.resolve(__dirname, '..'), 'show', '258f790:backend/Code.gs'], { encoding: 'utf8' });
// → { t, be, ctl }: ctl.ops / ctl.bodies (every request), ctl.hook(op, body) (awaited first; 'ABORT' loses it)
async function boot({ v10 = false, day = G.today(), port, props } = {}) {
  const be = G6.loadBackend(Object.assign(v10 ? { src: v10src() } : {}, { props: Object.assign({ NEXT_ROW: '120', LAST_SEP: JSON.stringify({ row: 99, day }) }, v10 ? {} : { ID_READY: '1' }, props || {}) }));   // (v11: box codes on)
  G6.sepRow(be.sh, 99, day);
  const ctl = {}, backend = G6.harnessBackend(be, ctl);
  const t = await start({ repo: process.env.REPO || path.resolve(__dirname, '..'), backend, port });
  await t.page.waitForTimeout(300);
  return { t, be, ctl, day };
}
// A Drive file in the photo folder holding a lib_g1 shape (another phone's photo, or one the old app saved).
async function driveFile(t, be, id, shape) {
  const b64 = (await L.jpeg(t.page, shape)).toString('base64');
  be.drive.files.set(id, { name: 'old ' + id + '.jpg', bytes: Array.from(Buffer.from(b64, 'base64')).map(b => (b > 127 ? b - 256 : b)), folder: FOLDER });
  return id;
}
const link = (id, label) => ({ id, label });
// The Drive file ids AV–BJ of that row links (in cell order; '' for an empty cell, '=' + value for a plain value).
const rowLinks = (be, row) => Array.from({ length: 15 }, (_, i) => { const v = be.sh.get(row, COL + i); if (v == null) return ''; const m = /\/d\/([\w-]+)/.exec(String(v)); return m ? m[1] : '=' + v; });
const linked = (be, row) => rowLinks(be, row).filter(x => x && x[0] !== '=');
// What a Drive file holds (lib_g1 shape id), for a file the backend created.
const shapeOf = (be, id) => { const f = be.drive.files.get(id); return f ? L.idOf(Buffer.from(f.bytes.map(b => (b + 256) % 256)).toString('base64')) : '??'; };
// A gate the backend waits on for one op: hold(ctl, 'photos') → { open(), seen: Promise (the request arrived) }.
function hold(ctl, op) {
  let open, seen; const g = { p: new Promise(r => { open = r; }), seenP: new Promise(r => { seen = r; }) };
  const prev = ctl.hook;
  ctl.hook = async (o, body) => { if (o === op && g.p) { seen(body); const p = g.p; await p; } return prev ? prev(o, body) : undefined; };
  g.open = () => { const p = g.p; g.p = null; open(); return p; };      // (its hook stays, passing every request on)
  return g;
}
// lib_g2 inject, plus fields it leaves out (driveId, ...): extra = { photoId: { driveId } }.
async function injectP(t, photos, boxes, extra = {}) {
  await G.inject(t, photos, boxes);
  await t.page.evaluate(async extra => {
    const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise((res, rej) => {
      const tx = d.transaction('photos', 'readwrite'), s = tx.objectStore('photos');
      for (const id of Object.keys(extra)) { const r = s.get(id); r.onsuccess = () => s.put(Object.assign(r.result, extra[id])); }
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    d.close();
  }, extra);
}
// A photo for attachToBox (not stored yet): lib_g1 shape as JPEG.
async function newPhoto(t, id, shape, kind = 'item') {
  const b64 = (await L.jpeg(t.page, shape)).toString('base64');
  await t.ev(`(() => { const u = Uint8Array.from(atob(${JSON.stringify(b64)}), x => x.charCodeAt(0));
    window.__p = window.__p || {}; window.__p[${JSON.stringify(id)}] = { id: ${JSON.stringify(id)}, t: Date.now(), blob: new Blob([u], { type: 'image/jpeg' }), w: 1000, h: 400, split: false, box: null, kind: ${JSON.stringify(kind)}, src: 'camera' }; return 1; })()`);
  return `window.__p[${JSON.stringify(id)}]`;
}
// The box record as stored on the phone (IndexedDB), not the copy in memory.
const stored = (t, store, id) => t.page.evaluate(async ([store, id]) => {
  const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const v = await new Promise((res, rej) => { const r = d.transaction(store, 'readonly').objectStore(store).get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  d.close(); if (v) delete v.blob; return v || null;
}, [store, id]);
// Box codes: a box lib_g2's sentBox seeded as sent by v40 on v11 logs into this backend's main tab, and its row carries
// its code. → the box (changed in place).
const TAB = 'MAIN LOG (MBS)';
function coded(be, b, row = b.sheetRow) {
  if (b.imported && !b.rid) Object.assign(b, { rid: G.ridFor(b.id, 'another phone'), rowState: 'ok', accepted: (b.sentCells || []).slice(0, 7), rowDay: b.day });   // another phone's box
  if (b.rid) { b.tab = TAB; if (row) be.sh.set(row, 63, b.rid); }
  return b;
}
module.exports = { coded, TAB, G, L, G6, boot, injectP, driveFile, link, rowLinks, linked, shapeOf, hold, newPhoto, stored, FOLDER, COL, v10src };
