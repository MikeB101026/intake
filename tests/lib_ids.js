// Helpers for the box-code app tests (not a test itself): the app against backend/Code.gs itself (lib_g6) — v11 with box
// codes on, v11 without setup ('11off', WAIT), or the live v10 from git (258f790, WAIT) — with boxes sent through the app
// itself (so their rows carry the codes the app and backend really make), and the sheet edited by hand with lib_g6's
// fake (insert, delete, drag, cut, copy, clear, sort). Box ids must be 4+ lowercase letters or digits (a box code's
// first part, as the app's own ids are).
'use strict';
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G2 = G.G2, G6 = require('./lib_g6.js');
const MAIN = 'MAIN LOG (MBS)';
const C = (name, trk, w = '4', what = 'THING') => [name, trk, '1', String(w), 'UPS', 'NO INVOICE', `${what} (1 TOTAL)`];
// → { t, be, sh, ctl, v, day }. v: 11 | '11off' | 10. sep: the day's separator row (rows the app writes go below it).
// device: the app runs as a linked device of that log ('' = the main log; T.dev = {id, token}) instead of the main code.
// src: another Code.gs to run instead of backend/Code.gs (e.g. G6.gitShow('7c4065d:backend/Code.gs'), before holds).
async function open({ v = 11, props = {}, token, day = G.today(), sep = 99, port, device, src } = {}) {
  const base = Object.assign({ NEXT_ROW: String(sep + 1), LAST_SEP: JSON.stringify({ row: sep, day }) }, props);
  const be = v === 10 ? G6.loadBackend({ src: G6.v10src(), props: base }) : G6.loadBackend({ src, props: Object.assign(v === 11 ? { ID_READY: '1' } : {}, base) });
  if (sep) G6.sepRow(be.sh, sep, day);
  const dev = device != null ? G6.device(be, device) : null;
  const ctl = {};
  const t = await start({ backend: G6.harnessBackend(be, ctl), token: dev ? dev.token : token, port });
  await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
  await G.setLs(t, { autoSend: '0' });
  return { t, be, sh: be.sh, ctl, v, day, dev };
}
// Ready boxes (id, row: {customer, tracking, weight, contents…}, day) seeded with a label and an inside photo, then sent by
// the app in one Send (their photos saved too, unless holdPhotos). → { id: sheet row }.
async function sendBoxes(T, specs, { holdPhotos = false } = {}) {
  const boxes = specs.map((o, i) => G.readyBox(Object.assign({ seq: i + 1 }, o, { row: Object.assign({ shipper: 'UPS' }, o.row || {}) })));
  await G.seed(T.t, boxes);
  if (holdPhotos) await T.t.ev('(window.__ql = queueLinks, queueLinks = () => {}, 1)');   // (their photos wait: nothing queues them)
  await T.t.ev(`planSend(${JSON.stringify(specs.map(s => s.id))}.map(id => S.boxes.get(id))).then(() => 1)`);
  await G.idle(T.t, 60000);
  if (holdPhotos) await T.t.ev('(queueLinks = window.__ql, 1)');
  const out = {};
  for (const s of specs) out[s.id] = await T.t.ev(`(S.boxes.get(${JSON.stringify(s.id)}) || {}).sheetRow || 0`);
  return out;
}
const st = (t, id) => t.ev(`JSON.stringify((b => b ? { id: b.id, seq: b.seq, row: b.sheetRow, rid: b.rid || '', state: b.rowState || '', why: (b.stateInfo || {}).why || '', info: b.stateInfo || null,
  acc: b.accepted || null, w: b.row.weight, c: b.row.customer, trk: b.row.tracking, linked: !!b.photosLinked, view: viewStatus(b), imported: !!b.imported, day: b.day, rowDay: b.rowDay || '',
  sentCells: b.sentCells || null, photos: b.photos.length, savedIds: b.savedIds || [], rowLinkIds: b.rowLinkIds || [] } : null)(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
const cards = (t, day) => t.ev(`JSON.stringify(allBoxes().filter(b => !${JSON.stringify(day || '')} || b.day === ${JSON.stringify(day || '')}).sort((a, c) => a.seq - c.seq).map(b => ({ id: b.id, c: b.row.customer, w: b.row.weight, row: b.sheetRow, state: b.rowState || '', imported: !!b.imported, rid: b.rid || '' })))`).then(JSON.parse);
const WRITE_OPS = /^(photos|photosId|update|updateId|claim|append)$/;
const writes = (T, from = 0) => T.ctl.bodies.slice(from).filter(b => WRITE_OPS.test(b.op));
const mark = T => T.ctl.bodies.length;
// A row as it is now: A–H, AV–BJ and its box code — to show it was never written.
const snap = (sh, r) => JSON.stringify([...Array.from({ length: 8 }, (_, i) => sh.disp(r, i + 1)), ...Array.from({ length: 16 }, (_, i) => String(sh.get(r, 48 + i) || ''))]);
const linksAt = (sh, r) => Array.from({ length: 15 }, (_, i) => String(sh.get(r, 48 + i) || '')).filter(f => f.startsWith('=')).map(f => (f.match(/\/d\/([\w-]+)/) || [])[1]);
const rowOf = (sh, stamp) => sh.findRows((x, n) => sh.id(n) === stamp);
// Photos wait (nothing queues them) while held; let go: they may go again.
const hold = (T, on) => T.t.ev(on ? '(window.__ql = window.__ql || queueLinks, queueLinks = () => {}, 1)' : '(window.__ql && (queueLinks = window.__ql), window.__ql = null, 1)');
async function sync(T) { await T.t.ev('syncDay().then(() => 1)'); await G.idle(T.t, 60000); }
async function save(T) { await T.t.ev('retryLinks(true), 1'); await G.idle(T.t, 60000); }
async function settle(T) { await sync(T); await save(T); await sync(T); }
// The operator taps a card's button (data-act) on its expanded card; a confirm() is answered `answer`.
async function tap(T, id, act, { answer = true, row } = {}) {
  await T.t.ev(`(b => { if (b && S.day !== b.day) S.day = b.day; S.expanded.add(${JSON.stringify(id)}); render(); return 1; })(S.boxes.get(${JSON.stringify(id)}))`);   // (its day on screen)
  if (answer !== null) T.t.page.once('dialog', d => (answer ? d.accept() : d.dismiss()).catch(() => {}));
  const sel = `[data-id="${id}"] [data-act="${act}"]${row ? `[data-row="${row}"]` : ''}`;
  await T.t.page.click(sel, { timeout: 5000 });
  await T.t.page.waitForTimeout(300); await G.idle(T.t, 60000);
}
const cardText = (t, id) => t.ev(`((b => { if (b && S.day !== b.day) S.day = b.day; })(S.boxes.get(${JSON.stringify(id)})), S.expanded.add(${JSON.stringify(id)}), render(), (document.querySelector('[data-id="${id}"]') || {}).textContent || '')`).then(s => s.replace(/\s+/g, ' '));
// Another phone (its own device code) appends a box and, on v11 with codes, saves one photo by its code → {row, stamp, link}.
let otherDev = null;
function other(T, { id, cells, day = T.day, photo = true }) {
  otherDev = otherDev && otherDev.be === T.be ? otherDev : { be: T.be, d: G6.device(T.be) };
  const r = T.be.call({ op: 'append', token: otherDev.d.token, checkDupes: true, cv: 39, rows: [{ id, day, cells }] });
  const p = (r.placed || [])[0];
  if (!p) throw new Error('setup: the other phone’s append: ' + JSON.stringify(r));
  let link = '';
  if (photo && T.v === 11) {
    const s = T.be.call({ op: 'photosId', token: otherDev.d.token, stamp: p.stamp, tab: MAIN, expect: cells, photos: [{ label: 'LABEL 1', photoId: id + 'p', name: `intake ${id} ${id}p.jpg`, b64: 'eA==' }] });
    link = ((s.saved || [])[0] || {}).id || '';
    if (!link) throw new Error('setup: the other phone’s photo: ' + JSON.stringify(s));
  } else if (photo) {                                       // the live v10: its own row-number save (v39 on v10)
    const s = T.be.call({ op: 'photos', token: otherDev.d.token, row: p.row, expectTracking: cells[1], photos: [{ label: 'LABEL 1', name: 'x.jpg', b64: 'eA==' }] });
    link = (((s.links || [])[0] || {}).url || '').split('/d/')[1] || '';
    link = link.split('/')[0];
  }
  return { row: p.row, stamp: p.stamp || '', link };
}
// The app on this phone put back to v39 (git 3f893b5's index.html, same storage) and up again to this v40.
const fs = require('fs'), path = require('path');
async function asApp(T, which) {
  const site = path.join(__dirname, 'site-' + new URL(T.t.page.url()).port), file = path.join(site, 'index.html');
  T.v40html = T.v40html || fs.readFileSync(file, 'utf8');
  let html = T.v40html;
  if (which === 'v39') {
    html = G6.v39html().split(String.fromCharCode(13)).join('');
    const end = html.lastIndexOf('})();\n</script>');
    html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
    html = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");
  }
  fs.writeFileSync(file, html);
  await T.t.page.reload({ waitUntil: 'load' });
  await T.t.page.waitForFunction(() => typeof window.__ev === 'function');
  await T.t.page.waitForTimeout(1200);
}
const report = (name, ok, why) => L.report(name, ok, why);
module.exports = { asApp, hold, other, G, L, G2, G6, MAIN, C, open, sendBoxes, st, cards, writes, mark, snap, linksAt, rowOf, sync, save, settle, tap, cardText, report };
