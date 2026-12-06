// Helpers for tests/v40_fuzz_rows.js (not a test itself): the ROW OWNERSHIP invariant fuzzer, round 8 (box codes).
//
// It runs the REAL app (index.html, in Chromium, through tests/h.js) against the REAL backend (backend/Code.gs through
// tests/lib_g6.js: Code.gs in Node over a fake sheet and a fake Drive) in one of three modes — v11 with box codes on
// ('v11'), v11 deployed without setup() ('v11off', WAIT), the live v10 from git 258f790 ('v10', WAIT) — and switches
// between them mid-run (setup(), a rollback to v10, the upgrade back). It does a seeded random sequence of what this
// phone, another phone (a linked device with its own device tag; as app v40 or v39) and the office do with one log tab,
// and after every step checks invariants against an ORACLE the harness keeps for itself:
//   - every row of the fake sheet has a hidden owner tag (a WeakMap keyed by the row's own storage object). The tag is
//     the BOX RECORD's: it follows A–G wherever the office puts them — with the whole row (insert, delete, drag, cut and
//     paste, a whole sort) and also without the rest of the row (cut A:G / A:H, a sort of A:H only: then the box code in
//     BK and the photo links stay behind, the tag goes with the cells). A row emptied by hand belongs to nobody; a row
//     copied by the office belongs to nobody (a template copy typed over is a row typed by hand). Nothing of it is in a
//     cell, a property or the page, and it never looks at BK to decide whose a row is;
//   - every photo has its own pixel size, so a photo that reaches the backend or a row is told by its bytes;
//   - every cell value the harness makes up is noted with the box / row it was given to;
//   - what the OPERATOR said: "mark as sent", [Still this box], [Keep row N], Attach to row N — each names a row the
//     operator was shown (the record shown when the button appeared); the oracle then lets that box own that record too.
// The oracle never asks the app HOW it binds a card to a row: it reads only what the app shows (adapter APP_ADAPTER, the
// one place that reads the app's own state) and what really reached the sheet and Drive.
//
// Time: the page runs on Playwright's fake clock, paused; the harness moves it (settle: to the next timer when nothing
// else is on its way; a fixed slot per step). The app's 30-s ticks (sheet check, watch list, WAIT ping) are the
// operation "sync".
//
// OPERATIONS (OPS; plain data, so a saved list replays exactly; one that can't be done when its turn comes does nothing):
//   this phone   newBox, send, bar (send / update / photos), edit (also a card not in the sheet yet), update, undo,
//                removePhoto (Remove photo, Tap again), purge (8 days later: Delete photos…, Tap again), addPhoto (+ Camera on a card in the
//                sheet, own or another phone's or a typed row's card), shotDuringSync (that shot stored while a held sheet
//                check's answer is applied), resend ("Send as a new row": a full save with
//                keep), planAdopt / planSkip / planCancel (the repeat bar), deleteCard, still ([Still this box]), notThis
//                ([Not this box]), keep ([Keep row N]), attachOpen ([Attach to a row…] / [This is its row…] /
//                [Already in the sheet: attach…]), attachRow (a row of that list), attachHint ([Attach to row M]),
//                attachClose, sync, foreground, reload, offline, online, nextDay; any tap may be a double tap (twice)
//   the line     arm (the next <op> is done by the backend but its answer is lost / lost and offline / answered and
//                offline after), syncHold + release, race (the office acts between the app's look and its request),
//                raceLock (the office inserts or deletes a row INSIDE the backend's lock, between its code read and its
//                write: spec risk 7.1 — allowed only when the answer says MOVED; on an append the overwrite of a filled
//                row is spec risk 7.4, a box code cleared astray is not), raceUpload (… while a photo save's photos
//                upload to Drive: between the backend's first look for the row and its lock)
//   other phone  otherAppend (v40 or v39, with photos), otherPhotos (v40: photosId by its code; v39: photos by row
//                number, its whole set), otherClaim (its "typed in sheet" card of a row with no code gets a photo: claim
//                attach, then its photo saved by that code)
//   the office   insertRow, deleteRow, typeOver, typeNew, typeInto (another delivery typed into an emptied row: its old
//                code and links stay), retypeRow (another delivery typed over a row's A:G: a new record), moveRow (drag), cutRow (whole row cut, pasted on a free row or over a row),
//                cutCells (A:G or A:H cut and pasted: the code stays behind), copyRow (a whole-row copy, as is or as a
//                template typed over; an earlier day's row as today's template), sortRows (the day's rows, whole rows or A:H only), clearRow (A:G deleted: code,
//                links and date stay), codeCell (BK typed over: cleared, another row's code pasted, junk), dateChange (H)
//   backend      backend {to: setup | rollback | upgrade}
//   checkpoint   online, past the app's longest wait, the sheet checked again and again: the liveness invariants
// The generator plays named "stories" (counted in the report): the chains the reviews' and stage 1's bugs needed. Some
// boxes are CALM (the office never edits their rows) so the liveness invariants have boxes to judge. Every run ends with
// a checkpoint and then the purge a week later.
'use strict';
const path = require('path'), fs = require('fs'), cp = require('child_process'), crypto = require('crypto');
const H = require('./h.js'), G6 = require('./lib_g6.js');
const KEY = 'rows', NAME = 'v40_fuzz_rows';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const LAB = 'C:\\Users\\wildr\\SideProjects\\fable-fuzz';   // (git 258f790 for a copy of the repo without .git)
const MAIN = 'MAIN LOG (MBS)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const caps = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
const alnum = s => caps(s).replace(/[^A-Z0-9]/g, '');
const linesOf = s => String(s == null ? '' : s).split(/\s*\/\/\/\s*|\n+/).map(caps).filter(Boolean);
const cellKey = (v, i) => i === 2 ? String(parseInt(v, 10) || 1) : i === 5 ? (/INVOICE INCLUDED/i.test(String(v == null ? '' : v)) ? 'Y' : 'N') : alnum(v);
const keyOf = c => (c || []).slice(0, 7).map((v, i) => cellKey(v, i)).join('\u0001');
const SLOT = 7 * 60000;                                // fake time per step (never a multiple of the app's 2-4-8… minute waits)
const T0 = new Date(2026, 11, 7, 9, 0, 0).getTime();   // every run starts Monday 7 Dec 2026, 09:00 local
const ID_COL = 63;
const MODES = ['v11', 'v11off', 'v10'];
const modeOf = cfg => (MODES.includes(cfg.mode) ? cfg.mode : cfg.v === 10 ? 'v10' : cfg.v === '11off' ? 'v11off' : 'v11');

function mulberry32(seed) {
  let a = seed >>> 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.int = n => Math.floor(f() * n);
  f.pick = arr => arr[f.int(arr.length)];
  f.chance = p => f() < p;
  f.weighted = pairs => { let s = 0; for (const [, w] of pairs) s += w; let x = f() * s; for (const [v, w] of pairs) { x -= w; if (x < 0) return v; } return pairs[pairs.length - 1][0]; };
  return f;
}
let v10cache = null;
function v10src() {
  if (v10cache) return v10cache;
  if (process.env.FUZZ_V10_FILE) return (v10cache = fs.readFileSync(process.env.FUZZ_V10_FILE, 'utf8'));
  for (const dir of [REPO, path.resolve(__dirname, '..'), LAB]) {
    try { return (v10cache = cp.execFileSync('git', ['-C', dir, 'show', '258f790:backend/Code.gs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 24 })); } catch (e) {}
  }
  throw new Error('the live v10 Code.gs (git 258f790) was not found: set FUZZ_V10_FILE to a copy of it');
}
function jpegDims(b) {
  let o = 2;
  while (o + 8 < b.length) {
    if (b[o] !== 0xFF) { o++; continue; }
    const m = b[o + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: b.readUInt16BE(o + 5), w: b.readUInt16BE(o + 7) };
    o += 2 + b.readUInt16BE(o + 2);
  }
  return null;
}
// index.html trackKey / isFreightTrk (only to answer the fake Claude's tracking check the way a label would read)
const isFreight = t => /^(DELIVERED BY|PICK ?UP BY|PICKED UP)/.test(caps(t));
function trackKey(t) {
  t = caps(t || '');
  if (!isFreight(t)) return alnum(t);
  const m = t.match(/\b(?:BOL|PRO|PROBILL|BILL OF LADING)\b\s*(?:#|NO\.?|NUMBER)?\s*:?\s*([A-Z0-9][A-Z0-9-]*)\s*$/) || t.match(/\(([^()]*)\)\s*$/);
  return m ? alnum(m[1].replace(/\b(PROBILL|PRO|BOL|BILL OF LADING|REF|NO|NUMBER)\b/g, '')) : '';
}
const isReal = t => /^(1Z|TBA)/.test(caps(t));

/* ---------------------------------------------------------------- page instrumentation (runs before the app's script) */
function INIT({ seed }) {
  if (window.__fz) return;
  const F = window.__fz = { timers: new Map(), iv: [], idb: 0, blob: 0, bmp: 0, ab: 0, fetch: 0 };
  let a = seed >>> 0;                                  // the app's ids (uid) repeat from run to run
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  try {                                                // (uid() takes crypto bytes: seeded too, so a replay makes the same ids)
    const g0 = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = function (arr) { if (arr && arr.BYTES_PER_ELEMENT === 1) { for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256); return arr; } return g0(arr); };
  } catch (e) {}
  const st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval;
  window.setTimeout = function (fn, ms) {
    const rest = Array.prototype.slice.call(arguments, 2); let id;
    const run = function () { F.timers.delete(id); return typeof fn === 'function' ? fn.apply(this, rest) : undefined; };
    id = st.call(window, run, ms); F.timers.set(id, Date.now() + (+ms || 0)); return id;
  };
  window.clearTimeout = function (id) { F.timers.delete(id); return ct.call(window, id); };
  // The app's slow background ticks (30 s sheet check / watch list / WAIT ping, 60 s day check, 3 min watch list) are operations.
  window.setInterval = function (fn, ms) { if (+ms >= 10000) { F.iv.push({ ms: +ms, fn }); return -F.iv.length; } return si.apply(window, arguments); };
  F.fire = ms => { let n = 0; for (const x of F.iv) if (x.ms === ms) { n++; try { x.fn(); } catch (e) { console.error('interval ' + ms + ' threw: ' + (e && e.message)); } } return n; };
  F.next = () => { let m = null; const now = Date.now(); for (const due of F.timers.values()) { const d = Math.max(0, due - now); if (m === null || d < m) m = d; } return m; };
  const f0 = window.fetch;
  window.fetch = function () { F.fetch++; let p; try { p = f0.apply(this, arguments); } catch (e) { F.fetch--; throw e; } return p.then(r => { F.fetch--; return r; }, e => { F.fetch--; throw e; }); };
  const count = (target, evs) => { F.idb++; let done = false; const end = () => { if (!done) { done = true; F.idb--; } }; evs.forEach(e => target.addEventListener(e, end)); };
  const tr = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function () { const t = tr.apply(this, arguments); count(t, ['complete', 'abort']); return t; };
  const op = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function () { const r = op.apply(this, arguments); count(r, ['success', 'error', 'blocked']); return r; };
  const tb = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb) { F.blob++; const args = Array.prototype.slice.call(arguments); args[0] = function () { F.blob--; return cb.apply(this, arguments); }; return tb.apply(this, args); };
  const cib = window.createImageBitmap;
  if (cib) window.createImageBitmap = function () { F.bmp++; return cib.apply(window, arguments).then(v => { F.bmp--; return v; }, e => { F.bmp--; throw e; }); };
  const ab = Blob.prototype.arrayBuffer;
  if (ab) Blob.prototype.arrayBuffer = function () { F.ab++; return ab.apply(this, arguments).then(v => { F.ab--; return v; }, e => { F.ab--; throw e; }); };
}

/* ---------------------------------------------------------------- APP ADAPTER
   Evaluated inside the app's own scope (h.js's __ev). The only code that reads the app's state or calls its functions:
   what a card shows (its row number, its state panel and buttons, its fields), what is on screen (repeat bar, bottom bar,
   the Attach list), whether the app is busy, and two things the operator does with the camera (a finished box; one more
   photo on a card), which go straight into the app's own storage functions. If the app's internals change, change this.
   (Written as a function and sent as its source: the names in it are the app's own.) */
function APP_ADAPTER() {
  const has = f => { try { return f(); } catch (e) { return undefined; } };
  const txt = h => { const d = document.createElement('div'); d.innerHTML = h || ''; return d.textContent.replace(/\s+/g, ' ').trim(); };
  const s7 = c => (c || []).slice(0, 7).map(v => String(v == null ? '' : v));
  const mk = (w, h, t) => new Promise(res => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#c9a36b'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.font = '48px sans-serif'; g.fillText(t, 20, Math.round(h / 2)); c.toBlob(res, 'image/jpeg', 0.9); });
  const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  return {
    busy() {
      const why = [], t = (k, f) => { if (has(f)) why.push(k); };
      t('boot', () => !S.ready); t('send', () => S.busy || S.sending.size > 0); t('read', () => S.active.size > 0 || S.readQ.length > 0);
      t('link', () => LINK.running || LINK.q.length > 0 || !!S.linking); t('sync', () => syncBusy); t('sort', () => S.sortP.size > 0 || sorting);
      t('save', () => S.saving > 0 || S.ending > 0); t('boxwrite', () => BOXWRITE.size > 0); t('edit', () => editTimers.size > 0); t('pics', () => picsLoading.size > 0);
      t('idmode', () => idModeBusy); t('attach', () => !!(S.attach && S.attach.loading));
      return why;
    },
    cards() {
      return allBoxes().map(b => {
        const si = b.stateInfo || {};
        return { id: b.id, seq: b.seq, day: b.day, rowDay: b.rowDay || '', tab: b.tab || null, row: b.sheetRow ? +b.sheetRow : 0, st: b.rowState || '', why: si.why || '',
          siRow: +si.row || 0, siCells: si.cells ? s7(si.cells) : null, hint: +si.hint || 0, dups: (si.rows || []).map(r => ({ row: +r.row, cells: r.cells ? s7(r.cells) : null })),
          imported: !!b.imported, view: has(() => viewStatus(b)) || '', c: [b.row.customer || '', b.row.tracking || '', String(b.row.weight == null ? '' : b.row.weight), b.row.contents || ''],
          sent: b.sentCells ? s7(b.sentCells) : null, acc: b.accepted ? s7(b.accepted) : null, photos: (b.photos || []).filter(id => S.photos.has(id)), linked: !!b.photosLinked,
          sendTry: !!b.sendTry, linkErr: b.linkError || '', undo: !!(b.undoUpdate && b.undoUpdate.until > Date.now()), waits: !!has(() => waits(b)), needs: !!has(() => needsCheck(b)),
          say: txt(has(() => stateHtml(b))), mayBeIn: !!b.mayBeIn, dirty: !!has(() => isDirty(b)) };
      });
    },
    ui() {
      const btn = document.querySelector('#sendBtn'), n = document.querySelector('#notice'), A = S.attach;
      return { day: S.day, today: TODAY(), now: Date.now(), tab: S.tabLive || null, bv: S.bv || 0, ids: S.ids || 0, idMode: !!has(() => idMode()),
        plan: S.plan ? { dupes: S.plan.dupes.map((d, i) => ({ id: d.b.id, row: +d.row, adopt: !!document.querySelector('#plan [data-adopt="' + i + '"]') })), list: S.plan.list.map(b => b.id) } : null,
        attach: A ? { id: A.id, day: A.day, loading: !!A.loading, error: A.error || '', rows: (A.rows || []).map(r => ({ row: +r.row, cells: s7(r.cells) })) } : null,
        bar: btn ? btn.dataset.mode || '' : '', barText: btn ? btn.textContent : '', notice: n && !n.hidden ? n.textContent : '' };
    },
    async newBox(spec) {
      const day = TODAY(), seq = 1 + Math.max(0, ...allBoxes().filter(b => b.day === day).map(b => b.seq || 0)), photos = [];
      for (const p of spec.photos) photos.push({ id: p.pid, t: Date.now(), blob: await mk(p.w, p.h, p.pid), w: p.w, h: p.h, split: false, box: spec.id, kind: p.kind, src: 'camera' });
      const items = spec.photos.filter(p => p.kind !== 'label');
      const row = { customer: spec.cells[0], tracking: spec.cells[1], pieces: 1, weight: spec.cells[3], shipper: spec.cells[4], invoice: false, contents: items.map(p => p.item + ' (1 TOTAL)').join(' ///\n') };
      await saveBox({ id: spec.id, day, seq, createdAt: Date.now(), photos: [], note: '', status: 'new', row, proof: items.map(p => ({ line: p.item + ' (1 TOTAL)', photos: [p.pid] })), flags: [], badges: [], read: null, readError: '',
        edited: {}, ok: false, sheetRow: null, sentCells: null, trk4s: [], noTotals: false });
      await attachToBox(spec.id, photos);
      await patchBox(spec.id, x => { x.status = 'read'; x.ok = true; x.read = { at: Date.now(), effort: 'medium', verify: { match: true, by: 'barcode' }, note: '' }; });
      render();
      has(() => autoSend());                               // as when its read ends (the app's pump)
      return { day, seq };
    },
    async addPhoto(id, p) {
      if (!S.boxes.has(id)) return false;
      await attachToBox(id, [{ id: p.pid, t: Date.now(), blob: await mk(p.w, p.h, p.pid), w: p.w, h: p.h, split: false, box: id, kind: p.kind, src: 'camera' }]);
      return true;
    },
    async photoB64(w, h, t) { return b64(await mk(w, h, t)); },
    // The phone's own storage, read with the browser's IndexedDB API (not the app's functions): which photos and boxes
    // would still be there after a restart. (The oracle asks it; the app never sees this connection.)
    async stored() {
      let db = window.__fzDb;
      if (!db) {
        db = await new Promise((res, rej) => { const r = indexedDB.open(APP_ID); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        db.onversionchange = () => { db.close(); window.__fzDb = null; };
        window.__fzDb = db;
      }
      const all = (s, keysOnly) => new Promise((res, rej) => { const q = keysOnly ? db.transaction(s, 'readonly').objectStore(s).getAllKeys() : db.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
      const photos = (await all('photos', true)).map(String), boxes = (await all('boxes')).map(b => ({ id: b.id, photos: (b.photos || []).map(String) }));
      return { photos, boxes, mem: [...S.photos.keys()].map(String) };
    },
  };
}
const APP_SRC = 'window.__fzApp = (' + APP_ADAPTER.toString() + ')()';

/* ---------------------------------------------------------------- the world: backend + sheet oracle + app */
// One Chromium for the whole run; one served copy (h.js: with its __ev hook) per repo folder — the repo under test and,
// for FUZZ_BASE, the copy it is compared with.
const sites = new Map(); let chrome = null;
async function site(repo) {
  if (sites.has(repo)) return sites.get(repo);
  const t = await H.start({ repo, backend: async () => 'ABORT', linked: false });
  const s = { t, url: t.page.url() };
  if (!chrome) { chrome = t.browser; await t.ctx.close(); } else await t.browser.close().catch(() => {});
  sites.set(repo, s);
  return s;
}
async function closeBrowser() { const all = [...sites.values()]; sites.clear(); chrome = null; for (const s of all) await s.t.close().catch(() => {}); }

class Hang extends Error {}
function violate(w, inv, msg) { w.violations.push({ inv, msg, step: w.step }); }
const stat = (w, k, n = 1) => { w.stats.inv[k] = (w.stats.inv[k] || 0) + n; };

/* The backend: Code.gs (v11, or the live v10) in lib_g6. A code swap (rollback, upgrade) keeps the sheet, Drive, the cache
   and the script properties: a new Code.gs is loaded and given the old one's spreadsheet, Drive and cache. */
const codeOf = (repo, ver) => (ver === 10 ? v10src() : fs.readFileSync(path.join(repo, 'backend', 'Code.gs'), 'utf8'));
function newBackend(repo, ver, props) { const be = G6.loadBackend({ src: codeOf(repo, ver), props }); be.codeVer = ver; return be; }
function swapCode(w, ver) {
  const old = w.be, nb = newBackend(w.cfg.repo || REPO, ver, {});
  nb.props.clear(); for (const [k, v] of old.props) nb.props.set(k, v);
  nb.ss.sheets = old.ss.sheets; nb.ss.named = old.ss.named; nb.ss.handEdits = old.ss.handEdits || 0;
  for (const s of nb.ss.sheets.values()) s.ss = nb.ss;
  nb.sh = old.sh;
  nb.ctx.DriveApp = old.ctx.DriveApp; nb.drive = old.drive;
  nb.ctx.CacheService = old.ctx.CacheService; nb.cache = old.cache;
  nb.version = JSON.parse(nb.ctx.__api.doGet().s).v;
  w.be = nb;
}
const modeNow = w => (w.be.codeVer === 10 ? 'v10' : w.be.props.get('ID_READY') === '1' ? 'v11' : 'v11off');
// The other phone: a linked device of the main log, its own device tag (made the same way every run: a replay sees the
// same codes).
function otherDevice(be, seed) {
  const h = crypto.createHash('sha256').update('fuzz-rows-other-' + seed).digest('hex'), id = h.slice(0, 12), secret = h.slice(0, 64);
  be.props.set('DEV_' + id, JSON.stringify({ h: crypto.createHash('sha256').update(secret, 'utf8').digest('hex'), name: 'Other phone', at: 'now', log: '' }));
  return { id, token: 'dev_' + id + '_' + secret };
}

function meta(w, obj) { return obj ? w.meta.get(obj) : undefined; }
function setMeta(w, sh, obj, tag) { const m = { tag, owners: new Set(/^(empty|copy):/.test(tag) ? [] : [tag]), sh, touched: 0, hand: new Map(), links: new Set(), okLinks: new Set(), linkExempt: false }; w.meta.set(obj, m); return m; }
function liveRows(w) {                               // every row of every tab that has an owner tag, top to bottom
  const out = [];
  for (const sh of w.be.ss.sheets.values()) for (const r of [...sh.rows.keys()].sort((a, b) => a - b)) { const obj = sh.rows.get(r), m = w.meta.get(obj); if (m) out.push({ sh, r, obj, m }); }
  return out;
}
const rowsOfEnt = (w, ent) => liveRows(w).filter(x => x.m.tag === ent);
const dayRowsOf = w => liveRows(w).filter(x => x.sh === w.sh && x.m.tag !== 'sep' && !/^pre:/.test(x.m.tag));
const rowOfEnt = (w, ent) => (ent === '@last' ? dayRowsOf(w).pop() : ent === '@first' ? dayRowsOf(w)[0] : rowsOfEnt(w, ent)[0]) || null;
const shownVal = v => (v == null ? '' : Object.prototype.toString.call(v) === '[object Date]' ? `${v.getDate()} ${G6.MONS[v.getMonth()]} ${v.getFullYear()}` : typeof v === 'string' && v.startsWith('=') ? ((v.match(/^=HYPERLINK("[^"]*","([^"]*)")$/) || [])[1] ?? v) : String(v));   // (as lib_g6's Sheet.disp shows a cell)
const cellsAt = (sh, r) => [1, 2, 3, 4, 5, 6, 7].map(c => sh.disp(r, c));
const objAt = (w, r) => w.sh.rows.get(r) || null;
const ownerOf = (w, obj) => { const m = meta(w, obj); return m ? m.tag : ''; };
function fileKey(w, id) {
  if (w.fileKeys.has(id)) return w.fileKeys.get(id);
  const f = w.be.drive.files.get(id); let k = 'file:' + id;
  if (f) { const d = jpegDims(Buffer.from(f.bytes.map(b => (b + 256) % 256))); if (d) k = d.w + 'x' + d.h; }
  w.fileKeys.set(id, k); return k;
}
function linksAt(w, sh, r) { const out = new Set(); for (let c = 48; c < 63; c++) { const v = sh.get(r, c), m = typeof v === 'string' && /\/d\/([\w-]+)/.exec(v); if (m) out.add(fileKey(w, m[1])); } return out; }
// A value the harness made up, and who it gave it to. field: 0 customer, 1 tracking, 3 weight, 6 a contents line.
function reg(w, field, value, ent) {
  for (const v of field === 6 ? linesOf(value) : [caps(value)]) { if (!v) continue; const k = field + '|' + v; if (!w.values.has(k)) w.values.set(k, new Set()); w.values.get(k).add(ent); }
}
const regCells = (w, cells, ent) => [0, 1, 3, 6].forEach(i => reg(w, i, cells[i], ent));
function sameGroup(w, a, b) { return a === b || (w.alias.get(a) || new Set()).has(b); }
const owns = (w, m, ent) => !!m && !!ent && [...m.owners].some(o => sameGroup(w, o, ent));
function grant(w, m, ent) {                           // the operator said: this row is that box (mark as sent, Still, Keep, Attach)
  const undo = { m, ent, had: m.owners.has(ent), exempt: m.linkExempt, pairs: [] };
  for (const o of m.owners) { if (o === ent) continue; for (const [x, y] of [[o, ent], [ent, o]]) { if (!w.alias.has(x)) w.alias.set(x, new Set()); if (!w.alias.get(x).has(y)) { w.alias.get(x).add(y); undo.pairs.push([x, y]); } } }
  m.owners.add(ent); m.linkExempt = true;
  if (m.tag !== ent) w.rebound.add(ent);              // (the operator put this box on another record: its own row's liveness no longer holds)
  return undo;
}
function ungrant(w, u) { if (!u.had) { u.m.owners.delete(u.ent); if (u.m.tag !== u.ent && !liveRows(w).some(x => x.m.tag !== u.ent && x.m.owners.has(u.ent))) w.rebound.delete(u.ent); } u.m.linkExempt = u.exempt; for (const [x, y] of u.pairs) w.alias.get(x).delete(y); }
// After an office edit: what each row links now is what it links (the office moved cells away from links, or links away
// from cells: that is not a write of the app's).
function rebase(w) { for (const x of liveRows(w)) { const now = linksAt(w, x.sh, x.r); x.m.links = now; x.m.okLinks = new Set(now); } }

async function openWorld(cfg) {
  const repo = cfg.repo || REPO, B = await site(repo), mode = modeOf(cfg);
  const props = Object.assign({ NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day: dayKey(T0) }) }, mode === 'v11' ? { ID_READY: '1' } : {});
  const be = newBackend(repo, mode === 'v10' ? 10 : 11, props);
  if (be.version !== (mode === 'v10' ? 10 : 11)) throw new Error(`asked for backend ${mode}, loaded v${be.version}`);
  const w = { cfg, be, sh: be.sh, meta: new WeakMap(), fileKeys: new Map(), values: new Map(), alias: new Map(), boxes: new Map(), ents: new Map(), photoByDim: new Map(),
    shot: new Map(), cardEnt: new Map(), cardEdits: new Map(), basis: new Map(), stampEnt: new Map(), violations: [], pageErrs: [], dialogs: [], harnessErr: null, step: -1, now: T0, slotT: T0, day: dayKey(T0),
    net: { inflight: 0, held: [], offline: false, arm: null, race: null, lockRace: null, upRace: null, hold: false, counts: {} }, obs: null, cur: {}, view: { cards: [], ui: {} }, dlgAccept: true,
    stats: { ops: {}, noop: {}, inv: {}, claude: 0, accepted: {}, stories: {}, skip: {} }, cardShown: new Map(), rebound: new Set(), n: null, focus: null, story: null, nEmpty: 0, nCopy: 0, deleted: new Set(),
    photoByPid: new Map(), removed: new Set(), purgedOk: new Set(), readCause: 0, readLoopSaid: false, calm: new Set(), nPurge: 0 };
  w.dev = otherDevice(be, cfg.seed);
  // the sheet as it is when the day starts: yesterday's rows of other phones, today's separator, the log's end at row 100
  const yday = dayKey(T0 - 86400000);
  G6.sepRow(be.sh, 95, yday); setMeta(w, be.sh, be.sh.rows.get(95), 'sep');
  [['OLD HAND', '1Z999AA10000000096', '1', '11', 'UPS', 'NO INVOICE', 'OLD THING A (1 TOTAL)'], ['ACME CO', 'DELIVERED BY XPO', '1', '12', 'XPO', 'NO INVOICE', 'OLD THING B (1 TOTAL)'],
    ['BOLT LLC', 'DELIVERED BY XPO BOL: 44001122', '1', '13', 'XPO', 'NO INVOICE', 'OLD THING C (1 TOTAL)']].forEach((cells, i) => {
    G6.boxRow(be.sh, 96 + i, yday, cells); setMeta(w, be.sh, be.sh.rows.get(96 + i), 'pre:p' + (i + 1)); regCells(w, cells, 'pre:p' + (i + 1)); w.ents.set('pre:p' + (i + 1), { cells });
  });
  G6.sepRow(be.sh, 99, dayKey(T0)); setMeta(w, be.sh, be.sh.rows.get(99), 'sep');
  for (const sh of be.ss.sheets.values()) {              // every cell the BACKEND writes is seen here (the office's own edits are not: w.obs is null then)
    const set0 = sh.set.bind(sh);
    sh.set = (r, c, v) => { if (w.obs) { const had = sh.rows.get(r); w.obs.push({ sh, r, c, v, had, old: had ? had.get(c) : undefined }); } set0(r, c, v); };
  }
  const ctx = w.ctx = await chrome.newContext({ viewport: { width: 412, height: 915 } });
  await ctx.clock.install({ time: T0 });
  await ctx.clock.pauseAt(T0 + 1000);
  await ctx.addInitScript(INIT, { seed: (cfg.seed >>> 0) + 7919 });
  await ctx.addInitScript(([auto]) => { localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', 'tok'); if (!localStorage.getItem('fzSet')) { localStorage.setItem('fzSet', '1'); localStorage.setItem('autoSend', auto ? '1' : '0'); } }, [!!cfg.autoSend]);
  const page = w.page = await ctx.newPage();
  page.on('pageerror', e => w.pageErrs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) w.pageErrs.push('console: ' + m.text()); });
  page.on('dialog', d => { w.dialogs.push({ msg: d.message(), accepted: w.dlgAccept }); (w.dlgAccept ? d.accept() : d.dismiss()).catch(() => {}); });
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.route('https://backend.test/**', async route => {
    let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
    w.net.inflight++;
    let reply;
    try { reply = await handle(w, body); } catch (e) { w.harnessErr = w.harnessErr || e; reply = 'ABORT'; }
    finally { w.net.inflight--; }
    if (reply === 'ABORT') return route.abort().catch(() => {});
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) }).catch(() => {});
  });
  w.url = B.url;
  await page.goto(B.url, { waitUntil: 'load' });
  await booted(w);
  w.slotT = w.now = await page.evaluate(() => Date.now());
  await look(w);
  return w;
}
async function closeWorld(w) { for (const h of w.net.held.splice(0)) h.go(); await w.ctx.close().catch(() => {}); }
async function booted(w) {
  const t0 = Date.now();
  for (;;) {
    if (await w.page.evaluate(() => typeof window.__ev === 'function').catch(() => false)) break;
    if (Date.now() - t0 > 40000) throw new Error('the app did not load');   // (a busy shared PC can take a while)
    await sleep(10);
  }
  await w.page.evaluate(s => { window.__ev(s); }, APP_SRC);
  await settle(w);
}
const app = (w, fn, ...args) => w.page.evaluate(([fn, args]) => window.__fzApp[fn](...args), [fn, args]);
async function look(w) { const [cards, ui] = await w.page.evaluate(() => [window.__fzApp.cards(), window.__fzApp.ui()]); w.view = { cards, ui }; w.now = ui.now; w.day = dayKey(ui.now); w.be.cache.skew = ui.now - Date.now(); return w.view; }

/* Wait until nothing is on its way, moving the paused clock to the next timer when only a timer is being waited for.
   A request the harness itself is holding back (syncHold) counts as quiet. */
async function settle(w) {
  const real0 = Date.now(); let calm = 0, stuck = 0, stuckAt = 0, fake = 0, last = null;
  const held = () => w.net.held.length, heldWhy = () => (held() ? ['sync'] : []);
  for (;;) {
    if (w.harnessErr) throw w.harnessErr;
    if (Date.now() - real0 > 45000) throw new Hang('the app did not settle in 45 s: ' + JSON.stringify(last));
    if (w.net.inflight - held() > 0) { calm = stuck = 0; await sleep(2); continue; }
    const p = last = await w.page.evaluate(() => { const F = window.__fz, A = window.__fzApp; return F ? { fetch: F.fetch, idb: F.idb, blob: F.blob, bmp: F.bmp, ab: F.ab, next: F.next(), why: A ? A.busy() : ['boot'] } : null; }).catch(() => null);
    if (!p) { calm = stuck = 0; await sleep(10); continue; }                    // (the page is loading)
    if (p.fetch - held() > 0 || p.idb || p.blob || p.bmp || p.ab) { calm = stuck = 0; await sleep(2); continue; }
    const why = p.why.filter(x => !heldWhy().includes(x));
    if (!why.length) {
      if (p.next != null && p.next <= 3000 && fake < 600000) { await w.ctx.clock.runFor(p.next + 1); fake += p.next + 1; calm = 0; continue; }
      if (++calm >= 2) return;
      await sleep(3); continue;
    }
    calm = 0;
    if (!stuck++) stuckAt = Date.now();
    if (stuck < 3) { await sleep(4); continue; }       // work the counters above don't see (a promise, a decode): a moment
    if (p.next != null && p.next <= 65000 && fake < 600000) { await w.ctx.clock.runFor(p.next + 1); fake += p.next + 1; stuck = 0; continue; }
    if (Date.now() - stuckAt > 6000) throw new Hang(`the app stays busy (${why.join(', ')}) with no request on its way and no timer to wait for`);
    await sleep(5);
  }
}
// The step's slot ends: the clock goes to the next slot, the app's minute and 3-minute ticks run.
async function boundary(w, to) {
  const now = await w.page.evaluate(() => Date.now());
  let target = to || w.slotT + SLOT; while (target <= now) target += SLOT;
  await w.ctx.clock.pauseAt(target); w.slotT = target;
  await w.page.evaluate(() => { window.__fz.fire(60000); window.__fz.fire(180000); });
  await settle(w);
}

/* ---------------------------------------------------------------- backend calls, seen by the oracle */
function fakeClaude(w, body) {
  w.stats.claude++; w.cur.claude = (w.cur.claude || 0) + 1;
  const p = String(body.prompt || ''), imgs = (body.images || []).map(b64 => { const d = jpegDims(Buffer.from(b64, 'base64')); return (d && w.photoByDim.get(d.w + 'x' + d.h)) || null; });
  const J = o => ({ text: JSON.stringify(o) }), lab = () => (imgs.find(x => x && x.kind === 'label') || {}).label || {};
  const kind = x => (x && x.kind === 'label' ? 'label' : 'inside'), item = x => (x && x.item) || 'UNKNOWN ITEM';
  if (p.startsWith('This photo was taken while logging ONE package')) return J({ kind: kind(imgs[0]), trk4: '', box: null });
  if (/^These \d+ photos are all of ONE package/.test(p)) return J(imgs.map((x, i) => ({ n: i + 1, kind: kind(x), trk4: '', box: null })));
  if (/^Read (this photo|these \d+ photos) of the OUTSIDE/.test(p)) { const L = lab(); return J({ customer: L.customer || '', tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', shipper: L.shipper || '', invoice: false, label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] }); }
  if (p.startsWith('This is a shipping label or a bill of lading')) { const L = lab(); return J({ tracking: isFreight(L.tracking) ? trackKey(L.tracking) : (L.tracking || ''), weight_printed: L.weight || '', weight_unit: 'lb', sure: true }); }
  if (p.startsWith('This ONE photo shows something that was INSIDE')) return J({ items: [{ item: item(imgs[0]), qty: 1 }], slip: false, invoice: false, flags: [] });
  if (p.startsWith('The images are the INSIDE photos of ONE package')) {
    let arr = []; try { arr = JSON.parse(p.split('\n')[1]); } catch (e) {}
    const c = []; for (const e of arr) for (const it of e.items || []) { const h = c.find(o => o.item === it.item); if (h) h.photos.push(e.n); else c.push({ item: it.item, qty: 1, photos: [e.n] }); }
    return J({ contents: c, flags: [] });
  }
  if (/^Read these \d+ photos of ONE package/.test(p)) {
    const L = lab(), c = []; imgs.forEach((x, i) => { if (x && x.kind === 'label') return; c.push({ item: item(x), qty: 1, photos: [i + 1] }); });
    return J({ customer: L.customer || '', tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', shipper: L.shipper || '', invoice: false, label_photo: 1, label_box: null, contents: c, flags: [], badges: [] });
  }
  if (/^These \d+ photos show more of what was INSIDE/.test(p)) return J({ contents: imgs.map((x, i) => ({ item: item(x), qty: 1, photos: [i + 1] })), flags: [] });
  return J({});
}
// A request of the app. Order: no signal → never arrives; an office action armed to slip in just before it (race); the
// real backend (raceLock: the office acts inside its lock, right before its first write); then its answer lost on the way
// back (arm), or held back until "release" (syncHold).
async function handle(w, body) {
  const op = body.op; w.net.counts[op] = (w.net.counts[op] || 0) + 1;
  if (op === 'claude') { if (w.net.offline) return 'ABORT'; await sleep(1); return fakeClaude(w, body); }
  if (op === 'warm') return w.net.offline ? 'ABORT' : { ok: true };
  if (w.net.offline) return 'ABORT';
  await sleep(1);
  if (w.net.race && w.net.race.on === op) { const act = w.net.race.act; w.net.race = null; if (OFFICE[act.op](w, act)) rebase(w); w.cur.raced = true; }
  const out = beCall(w, body, 'app');
  const a = w.net.arm;
  if (a && a.on === op && !out.error) {
    w.net.arm = null;
    if (a.what === 'offlineAfter') { w.net.offline = true; return out; }
    if (a.what === 'loseOffline') w.net.offline = true;
    return 'ABORT';                                     // 'lose' / 'loseOffline': done, the answer never arrives
  }
  if (w.net.hold && op === 'dayRows') { w.net.hold = false; await new Promise(go => w.net.held.push({ op, go })); }
  return out;
}
function beCall(w, body, origin, info) {
  const be = w.be, nv = be.violations.length;
  const tok = Object.assign({ token: origin === 'other' ? w.dev.token : 'tok' }, body);
  w.obs = []; w.cur.lockRaced = false; w.cur.lockRaceOn = null;
  if (/^(append|photosId|updateId|claim|photos|update)$/.test(String(body.op))) stat(w, 'code-invariant');
  if (origin === 'app' && w.net.lockRace && w.net.lockRace.on === body.op) {
    const act = w.net.lockRace.act; w.cur.lockRaceOn = body.op;
    be.ss.beforeWrite = () => { const o = w.obs; w.obs = null; w.cur.preRace = new Map(w.sh.rows); try { if (OFFICE[act.op](w, act)) rebase(w); } finally { w.obs = o; } w.cur.lockRaced = true; w.net.lockRace = null; };
  }
  // raceUpload: the office acts while the photos upload to Drive (after the backend's first look for the row, before its lock)
  const D0 = be.ctx.DriveApp;
  if (origin === 'app' && w.net.upRace && w.net.upRace.on === body.op) {
    const act = w.net.upRace.act;
    be.ctx.DriveApp = Object.assign({}, D0, { getFolderById: id => { const fo = D0.getFolderById(id); return Object.assign({}, fo, { createFile: blob => {
      if (w.net.upRace) { const o = w.obs; w.obs = null; try { if (OFFICE[act.op](w, act)) rebase(w); } finally { w.obs = o; } w.net.upRace = null; w.cur.upRaced = true; }
      return fo.createFile(blob); } }); } });
  }
  const log0 = console.log;                            // lib_g6's harness invariant prints "FAIL invariant …": it is judged here
  console.log = (...a) => { if (!/^FAIL invariant/.test(String(a[0]))) log0(...a); };
  let out, writes;
  try { out = be.call(tok); } finally { console.log = log0; writes = w.obs; w.obs = null; be.ss.beforeWrite = null; be.ctx.DriveApp = D0; }
  for (const v of be.violations.slice(nv)) if (!(w.cur.lockRaced && out && out.code === 'MOVED')) violate(w, 'code-invariant', `lib_g6's harness invariant (${origin === 'app' ? 'this phone' : 'the other phone'}'s ${body.op}): ${v}`);
  judge(w, body, out, writes, origin, info || {});
  return out;
}
const who = m => (!m ? 'an empty row' : m.tag === 'sep' ? 'a date separator row' : /^other:/.test(m.tag) ? `another phone's row (${m.tag})` : /^hand:/.test(m.tag) ? `a row typed by hand (${m.tag})`
  : /^pre:/.test(m.tag) ? `an earlier day's row (${m.tag})` : /^empty:/.test(m.tag) ? 'a row emptied by hand' : /^copy:/.test(m.tag) ? `a copy the office made of a row (${m.tag})` : `the row of ${m.tag}`) + (m && m.owners.size > 1 ? ` (also ${[...m.owners].filter(o => o !== m.tag).join(', ')} by the operator's word)` : '');
const foreignTag = m => !!m && !/^box:/.test(m.tag);
const entOfCard = (w, id) => (w.boxes.has(id) ? 'box:' + id : w.cardShown.get(id) || w.cardEnt.get(id) || null);
// The record an imported / typed card shows now (the operator photographs and fixes the package the card shows): the one
// row holding those cells; else the row it first stood for. (A card of another phone's box with nothing of its own is a
// view of the row carrying that box's code — spec 3.4 step 3 — so it may show another record later.)
function shownEnt(w, c) {
  if (!c || w.boxes.has(c.id)) return c ? 'box:' + c.id : null;
  const k = c.sent && keyOf(c.sent), hit = k ? liveRows(w).filter(x => x.sh === w.sh && !/^(sep|empty|copy)/.test(x.m.tag) && keyOf(cellsAt(x.sh, x.r)) === k) : [];
  const e = hit.length === 1 ? hit[0].m.tag : w.cardEnt.get(c.id) || null;
  if (e) w.cardShown.set(c.id, e);
  return e;
}
// (spec 3.4 step 3: something of it still waits) — what the app says, or what the harness knows it shot / typed there
const ownStuff = (w, c) => !!c && (c.waits || c.dirty || truthWaits(w, c, w.cardShown.get(c.id) || w.cardEnt.get(c.id) || null).any);
const cardOfEnt = (w, ent) => { if (/^box:/.test(ent)) return w.view.cards.some(c => c.id === ent.slice(4)) ? ent.slice(4) : null; for (const [id, e] of w.cardEnt) if (e === ent && w.view.cards.some(c => c.id === id)) return id; return null; };
const stampOf = (w, ent) => (/^box:/.test(ent) ? G6.stampOf(ent.slice(4), '') : /^other:/.test(ent) ? G6.stampOf(ent.slice(6), w.dev.id) : null);
const entOfStamp = (w, s) => { if (!s) return null; if (w.stampEnt.has(s)) return w.stampEnt.get(s); const id = String(s).split('.')[0]; if (G6.stampOf(id, '') === s && w.boxes.has(id)) return 'box:' + id; if (G6.stampOf(id, w.dev.id) === s && w.ents.has('other:' + id)) return 'other:' + id; return null; };

/* INVARIANTS 1–3, judged on every cell the backend wrote while it answered one request (this phone's or the other's):
   a write to A–H, AV–BJ or BK lands only on rows the request's box owns (by the hidden tag), and only in the columns its
   request has business with. Inside a lock race (raceLock) a write that went astray is the spec's accepted risk 7.1 —
   but only when the answer says MOVED. */
function judge(w, body, out, writes, origin, info) {
  const op = body.op, moved = !!out && out.code === 'MOVED';
  // (a lock race knocked a write astray only when it moved another row into that row number)
  const bad = (inv, msg, at) => {
    const raced = w.cur.lockRaced && (!at || !w.cur.preRace || w.cur.preRace.get(at.r) !== at.obj);
    if (raced && moved) { w.stats.accepted['moved-after-lock-race'] = (w.stats.accepted['moved-after-lock-race'] || 0) + 1; return; }
    violate(w, raced ? 'race-unsaid' : inv, msg + (raced ? ' — a row was inserted or deleted by hand inside the backend\'s lock (between its code read and its write), and the answer did not say MOVED' : ''));
  };
  const rows = new Map();
  for (const x of writes) { const k = x.sh.name + ':' + x.r; if (!rows.has(k)) rows.set(k, { sh: x.sh, r: x.r, had: x.had, cols: new Set(), ws: [] }); const g = rows.get(k); g.cols.add(x.c); g.ws.push(x); }
  if (rows.size) stat(w, 'write-stray');
  if (w.cur.lockRaced) stat(w, 'race-unsaid');
  const ag = g => [...g.cols].some(c => c >= 1 && c <= 8), lk = g => [...g.cols].some(c => c >= 48 && c <= 62), bk = g => g.cols.has(ID_COL), odd = g => [...g.cols].filter(c => !(c >= 1 && c <= 8) && !(c >= 48 && c <= 62) && c !== ID_COL);
  const reqEnt = () => {                               // whose request this is (never by the code the backend found)
    if (origin === 'other') return info.ent || null;
    if (body.boxId) return entOfCard(w, String(body.boxId)) || w.cur.claimFor || null;
    return w.cur.claimFor || (body.stamp ? entOfStamp(w, String(body.stamp)) : null);
  };
  // A box code taken off a row: harmful only when it was the code of a box that owns that row (by the hidden tag) and the
  // request is not that box's.
  const codeOff = (g, ent) => {
    // (cleared, or written over with another code: either way that box's code is gone from the row)
    for (const x of g.ws.filter(y => y.c === ID_COL && y.old && String(y.v == null ? '' : y.v) !== String(y.old))) {
      const m = meta(w, x.had), e = entOfStamp(w, String(x.old));
      stat(w, 'code-cleared');
      if (m && e && owns(w, m, e) && !(ent && sameGroup(w, e, ent))) bad(foreignTag(m) ? 'write-foreign' : 'write-own', `${origin === 'app' ? 'this phone' : 'the other phone'}'s ${op}${body.mode ? ' ' + body.mode : ''} ${x.v ? 'wrote another code over' : 'took'} the box code of ${e} ${x.v ? 'on' : 'off'} row ${x.r}, which is ${who(m)}: that box has lost its row`, { r: x.r, obj: x.had });
    }
  };
  // A box code put on a row: only on a row the request's box owns.
  const codeOn = (g, ent) => {
    for (const x of g.ws.filter(y => y.c === ID_COL && y.v)) {
      const m = meta(w, g.had) || meta(w, x.sh.rows.get(x.r)), e = entOfStamp(w, String(x.v)) || ent;
      stat(w, 'write-own'); stat(w, 'write-foreign');
      if (!e) { stat(w, 'write-unattributed'); continue; }
      // (the operator accepted a question that named this row with what it holds NOW — a button had named it as this box:
      // misled, not overruled: medium)
      const now7 = cellsAt(x.sh, x.r), told = w.dialogs.some(d => d.accepted && /^[ (]/.test(d.msg.split('row ' + x.r)[1] || '') && [now7[0], now7[1], now7[3]].every(v => !v || d.msg.toUpperCase().includes(caps(v))) && (!now7[6] || d.msg.toUpperCase().includes(caps(now7[6]).slice(0, 12))));
      if (!owns(w, m, e) && told) { stat(w, 'write-confirmed-other'); violate(w, 'write-confirmed-other', `${origin === 'app' ? 'this phone' : 'the other phone'}'s ${op}${body.mode ? ' ' + body.mode : ''} put the box code of ${e} on row ${x.r}, which is ${who(m)} (${now7.join(' | ')})${w.cur.basisMsg ? '; the button had named ' + w.cur.basisMsg : ''}; the operator then accepted a question naming row ${x.r} with these cells`); grant(w, m, e); w.stampEnt.set(String(x.v), e); }   // (from now on that row is the box's by his word)
      else if (!owns(w, m, e)) bad(foreignTag(m) ? 'write-foreign' : 'write-own', `${origin === 'app' ? 'this phone' : 'the other phone'}'s ${op}${body.mode ? ' ' + body.mode : ''} put the box code of ${e} on row ${x.r}, which is ${who(m)} (${now7.join(' | ')})${w.cur.basisMsg ? '; the operator had been shown ' + w.cur.basisMsg : ''}${told ? ', and then accepted a question naming row ' + x.r + ' with these cells' : ''}`, { r: x.r, obj: x.had || x.sh.rows.get(x.r) });
      else w.stampEnt.set(String(x.v), e);
    }
  };
  if (op === 'append') {
    const used = new Set();
    for (const g of rows.values()) {
      if (odd(g).length || lk(g)) bad('write-stray', `an append wrote row ${g.r} columns ${[...g.cols].join(',')}`);
      if (!ag(g)) {                                     // only its code: v10-era "again" stamping its row, or fresh / a separator clearing one
        codeOff(g, null);
        for (const x of g.ws.filter(y => y.c === ID_COL && y.v)) {
          const m = meta(w, g.had), id = String(x.v).split('.')[0], e = origin === 'app' ? (w.boxes.has(id) ? 'box:' + id : null) : info.ids && info.ids[id];
          stat(w, 'write-own');
          if (e && !owns(w, m, e)) bad(foreignTag(m) ? 'write-foreign' : 'write-own', `an append's "again" put the box code of ${e} on row ${x.r}, which is ${who(m)} (${cellsAt(x.sh, x.r).join(' | ')})`);
          else if (e) w.stampEnt.set(String(x.v), e);
        }
        continue;
      }
      stat(w, 'write-own');
      const m0 = meta(w, g.had), obj = g.sh.rows.get(g.r), now = cellsAt(g.sh, g.r);
      // A–G as they were before this append wrote them (the first write of each cell): a send only ever fills free rows
      const old7 = new Map(); for (const x of g.ws) if (x.c >= 1 && x.c <= 7 && !old7.has(x.c)) old7.set(x.c, x.old);
      const wasFilled = [...old7.values()].some(v => v != null && v !== '');
      if (wasFilled && w.cur.lockRaced && w.cur.lockRaceOn === 'append') { w.stats.accepted['append-race-risk-7.4'] = (w.stats.accepted['append-race-risk-7.4'] || 0) + 1; }
      else if (m0 && !/^empty:/.test(m0.tag) && m0.owners.size) { bad(foreignTag(m0) ? 'write-foreign' : 'write-own', `${origin === 'app' ? 'a send of this phone' : 'another phone\'s send'} wrote row ${g.r} over ${who(m0)}: now ${now.join(' | ')}`); continue; }
      else if (wasFilled) { bad('write-foreign', `${origin === 'app' ? 'a send of this phone' : 'another phone\'s send'} wrote row ${g.r} over a filled row (${m0 ? who(m0) : 'a row the harness did not tag'}: ${[...old7.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => shownVal(v)).join(' | ')})`); continue; }
      if (!obj) continue;
      if (!now[0] && /^\d{1,2} [A-Za-z]{3} \d{4}$/.test(now[1])) { setMeta(w, g.sh, obj, 'sep'); continue; }
      const i = (body.rows || []).findIndex((r, j) => !used.has(j) && caps(r.cells[0]) === caps(now[0]) && String(r.cells[1] || '') === now[1] && String(r.cells[6] || '') === now[6]);
      if (i < 0) { bad('write-stray', `a send wrote row ${g.r} with cells no box of that send has: ${now.join(' | ')}`); continue; }
      used.add(i);
      const id = body.rows[i].id, ent = origin === 'app' ? (w.boxes.has(id) ? 'box:' + id : w.cardEnt.get(id) || 'card:' + id) : (info.ids || {})[id] || 'other:' + id;
      const m = setMeta(w, g.sh, obj, ent);
      m.links = linksAt(w, g.sh, g.r);                   // (an emptied row reused: its old links are still there — links-foreign)
      for (const x of g.ws.filter(y => y.c === ID_COL && y.v)) w.stampEnt.set(String(x.v), ent);
      if (origin === 'app' && w.boxes.has(id)) { const B = w.boxes.get(id); if (!B.appended.includes(obj)) B.appended.push(obj); stat(w, 'two-rows'); }
      const ed = origin === 'app' && w.cardEdits.get(id);   // (a field typed on the card before the send went in with it: delivered)
      if (ed) for (const [i, v] of [...ed]) if (v !== '*' && caps(now[i]) === caps(v)) ed.delete(i);
    }
    return;
  }
  if (!rows.size) return;
  if (op === 'claim') {
    const ent = reqEnt();
    for (const g of rows.values()) {
      if (ag(g) || lk(g) || odd(g).length) bad('write-stray', `a claim ${body.mode} wrote row ${g.r} columns ${[...g.cols].join(',')} (only the box code may change)`);
      codeOff(g, ent); codeOn(g, ent);
    }
    return;
  }
  if (!/^(photos|photosId|update|updateId)$/.test(op)) { bad('write-stray', `the backend wrote cells of row(s) ${[...rows.values()].map(g => g.r).join(', ')} while answering "${op}"`); return; }
  const photo = /^photos/.test(op), cellW = writes.filter(x => (photo ? x.c >= 48 && x.c <= 62 : x.c >= 1 && x.c <= 7));
  const rowsHit = [...new Set(writes.map(x => x.sh.name + ':' + x.r))];
  if (writes.length !== cellW.length || rowsHit.length > 1) bad('write-stray', `"${op}" (${body.row ? 'row ' + body.row : body.stamp || ''}) wrote ${writes.map(x => 'r' + x.r + 'c' + x.c).join(' ')}`);
  if (!cellW.length) return;
  const x0 = cellW[0], m = meta(w, x0.had), sh = x0.sh;
  // Who the request was made for: a photo save by the bytes of its photos (and of the Drive files it keeps); an Update by
  // the card the operator tapped, or by a value the harness typed on that card (the bar's Update goes through every one).
  let ent = null;
  if (photo) {
    const ents = new Set((body.photos || []).map(p => { const d = jpegDims(Buffer.from(String(p.b64 || ''), 'base64')), ph = d && w.photoByDim.get(d.w + 'x' + d.h); return ph ? ph.ent : null; })
      .concat((body.keep || []).map(k => { const ph = w.photoByDim.get(fileKey(w, String(k.id))); return ph ? ph.ent : null; }))
      .concat((body.drop || []).map(id => { const ph = w.photoByDim.get(fileKey(w, String(id))); return ph ? ph.ent : null; })).filter(Boolean));   // (a save that only drops a removed photo's link: by that photo's bytes)
    // a photo the operator removed from its box never gets a link again (its bytes)
    for (const x of cellW) { const m2 = typeof x.v === 'string' && /\/d\/([\w-]+)/.exec(x.v), k = m2 && fileKey(w, m2[1]), ph = k && w.photoByDim.get(k);
      if (ph && w.removed.has(ph.pid) && !(typeof x.old === 'string' && x.old.includes('/d/' + m2[1]))) { stat(w, 'removed-relinked'); violate(w, 'removed-relinked', `${op} linked photo ${ph.pid} again in row ${x.r} (${who(meta(w, x.had))}), though the operator removed it from ${ph.ent}`); } }
    if (ents.size > 1 && ![...ents].every(e => sameGroup(w, e, [...ents][0]))) bad('write-own', `one photo save for row ${x0.r} carries photos of ${[...ents].join(' and ')}`);
    ent = origin === 'other' ? (info.ent || [...ents][0] || null) : [...ents][0] || null;
  } else if (origin === 'app') {
    const byEdit = [...w.cardEdits].filter(([, e]) => [...e].some(([i, v]) => v !== '*' && caps((body.cells || [])[i]) === caps(v))).map(([id]) => id);
    const card = byEdit.length === 1 ? byEdit[0] : (w.cur.updateFor && (!byEdit.length || byEdit.includes(w.cur.updateFor)) ? w.cur.updateFor : byEdit[0]) || null;
    ent = card ? entOfCard(w, card) : (body.stamp ? entOfStamp(w, body.stamp) : null);
    w.cur.updatedCard = card;
  } else ent = info.ent || null;
  if (!ent) { stat(w, 'write-unattributed'); return; }
  stat(w, 'write-own'); stat(w, 'write-foreign');
  if (!owns(w, m, ent)) {
    bad(foreignTag(m) ? 'write-foreign' : 'write-own', `${origin === 'other' ? 'the other phone\'s ' : ''}${photo ? 'photo save' : 'Update'} (${op}) made for ${ent} wrote ${photo ? 'AV–BJ' : 'A–G'} of row ${x0.r}, which is ${who(m)} (${cellsAt(sh, x0.r).join(' | ')})`, { r: x0.r, obj: x0.had });
    return;
  }
  if (origin !== 'app') { if (photo) m.links = new Set([...m.links, ...linksAt(w, sh, x0.r)]); return; }
  if (!photo) {                                         // INVARIANT 8: a cell typed by hand is written over only where the operator changed the card
    const card = w.cur.updatedCard, edits = w.cardEdits.get(card) || new Map(), after = cellsAt(sh, x0.r);
    const before = cellW.reduce((o, x) => { if (x.c <= 7 && !(x.c - 1 in o)) o[x.c - 1] = x.old; return o; }, {});
    for (let i = 0; i < 7; i++) {
      if (m.hand.has(i + 1)) stat(w, 'hand-edit-overwritten');
      const was = i in before ? shownVal(before[i]) : after[i];
      if (caps(after[i]) === caps(was)) continue;
      const confirmed = w.dialogs.some(d => d.accepted && /hand edits that conflict/.test(d.msg) && d.msg.includes(['Customer', 'Tracking', 'Pieces', 'Weight', 'Shipper', 'Invoice', 'Contents'][i]));   // (the operator was asked and said OK)
      if (m.hand.has(i + 1) && caps(m.hand.get(i + 1)) === caps(was) && !edits.has(i) && !w.cur.undo && !confirmed) violate(w, 'hand-edit-overwritten', `Update for ${ent} changed ${'ABCDEFG'[i]}${x0.r} from "${was}" (typed by hand in the sheet) to "${after[i]}", a field the operator never changed on the card`);
      m.hand.delete(i + 1); reg(w, i, after[i], m.tag);
    }
    w.cardEdits.delete(card);
  } else m.links = new Set([...m.links, ...linksAt(w, sh, x0.r)]);
}

/* ---------------------------------------------------------------- what the office does in the sheet (by hand) */
const lastFilled = sh => Math.max(99, ...[...sh.rows.keys()].filter(r => r < 9000 && [1, 2, 3, 4, 5, 6, 7].some(c => sh.disp(r, c) !== '')));
function typeRow(w, r, id, cells, day) { G6.boxRow(w.sh, r, day || w.day, cells); const m = setMeta(w, w.sh, w.sh.rows.get(r), 'hand:' + id); regCells(w, cells, 'hand:' + id); w.ents.set('hand:' + id, { cells }); return m; }
const freeAt = (w, gap) => lastFilled(w.sh) + 1 + (gap || 0);
function emptied(w, obj, from) { const m = setMeta(w, w.sh, obj, 'empty:e' + (++w.nEmpty)); m.was = from || ''; return m; }
const touch = m => { if (m) m.touched++; };
// The target row of a cut or copy: a free row past the end ('@free', a gap of 0–1 rows), or a row (its tag): → number
const targetOf = (w, to, gap) => (to === '@free' ? freeAt(w, gap) : (rowOfEnt(w, to) || {}).r || 0);
const OFFICE = {
  insertRow(w, o) {                                    // a blank row above / below a row, or a row typed in there
    const x = rowOfEnt(w, o.at); if (!x) return false;
    const r = o.where === 'below' ? x.r + 1 : x.r;
    x.sh.insertRowsBefore(r, 1);
    if (o.typed) typeRow(w, r, o.typed.id, o.typed.cells);
    return true;
  },
  deleteRow(w, o) { const x = rowOfEnt(w, o.ent); if (!x) return false; x.sh.deleteRows(x.r, 1); return true; },
  typeOver(w, o) {                                     // 1 to 7 cells of a row typed over (columns 1–7)
    const x = rowOfEnt(w, o.ent); if (!x || /^empty:/.test(x.m.tag)) return false;
    for (const [c, v] of Object.entries(o.set)) { x.sh.set(x.r, +c, +c === 3 || +c === 4 ? (isNaN(Number(v)) || v === '' ? v : Number(v)) : v); x.m.hand.set(+c, x.sh.disp(x.r, +c)); for (const e of x.m.owners) reg(w, +c - 1, v, e); }
    touch(x.m);
    return true;
  },
  typeNew(w, o) { typeRow(w, freeAt(w), o.id, o.cells); return true; },   // a new row typed at the first free number
  typeInto(w, o) {                                     // another delivery typed into a row emptied by hand (its old code and links stay)
    const x = rowOfEnt(w, o.at); if (!x || !/^empty:/.test(x.m.tag)) return false;
    typeRow(w, x.r, o.typed.id, o.typed.cells);
    return true;
  },
  retypeRow(w, o) {                                    // another delivery typed over a row's A:G (typed into the wrong row): its code and links stay
    const x = rowOfEnt(w, o.ent); if (!x || /^(empty|sep)/.test(x.m.tag)) return false;
    typeRow(w, x.r, o.typed.id, o.typed.cells, x.sh.disp(x.r, 8) ? null : null);
    return true;
  },
  moveRow(w, o) {                                      // a whole row dragged above another row (lib_g6 moveRow)
    const x = rowOfEnt(w, o.ent), y = rowOfEnt(w, o.before); if (!x || !y || x.obj === y.obj || x.sh !== y.sh) return false;
    const to = x.r < y.r ? y.r - 1 : y.r;
    x.sh.moveRow(x.r, to);
    w.meta.set(x.sh.rows.get(to), x.m); touch(x.m);
    return true;
  },
  cutRow(w, o) {                                       // a whole row cut and pasted on a free row, or over another row (lib_g6 cutRow)
    const x = rowOfEnt(w, o.ent); if (!x) return false;
    const to = targetOf(w, o.to, o.gap); if (!to || to === x.r) return false;
    x.sh.cutRow(x.r, to);
    w.meta.set(x.sh.rows.get(to), x.m); touch(x.m);
    return true;
  },
  cutCells(w, o) {                                     // A:G or A:H cut and pasted elsewhere: the code (BK) and links stay behind (lib_g6 cutCells)
    const x = rowOfEnt(w, o.ent); if (!x || /^empty:/.test(x.m.tag)) return false;
    const to = targetOf(w, o.to, o.gap); if (!to || to === x.r) return false;
    x.sh.cutCells(x.r, to, 1, o.cols === 7 ? 7 : 8);
    const obj = x.sh.rows.get(to); w.meta.set(obj, x.m); touch(x.m); x.m.partial = true;
    emptied(w, x.obj, x.m.tag);
    return true;
  },
  copyRow(w, o) {                                      // a whole row copied (its code too) and inserted below it or at the end; a template is typed over
    const x = rowOfEnt(w, o.ent); if (!x || /^empty:/.test(x.m.tag)) return false;
    const to = o.where === 'end' ? freeAt(w) : x.r + 1;
    x.sh.copyRow(x.r, to); touch(x.m);
    const obj = x.sh.rows.get(to);
    if (!o.template) { setMeta(w, x.sh, obj, 'copy:c' + (++w.nCopy)).was = x.m.tag; return true; }
    const id = o.template.id, m = setMeta(w, x.sh, obj, 'hand:' + id), cur = cellsAt(x.sh, to);
    for (const [c, v] of Object.entries(o.template.set)) { x.sh.set(to, +c, +c === 3 || +c === 4 ? (isNaN(Number(v)) || v === '' ? v : Number(v)) : +c === 8 ? G6.dateOf(v) : v); if (+c <= 7) cur[+c - 1] = v; }
    regCells(w, cur, 'hand:' + id); w.ents.set('hand:' + id, { cells: cur }); m.touched++;
    return true;
  },
  sortRows(w, o) {                                     // the day's rows sorted by a column: whole rows, or A:H only (code and links stay) (lib_g6 sortRows)
    const sh = w.sh, sep = liveRows(w).filter(x => x.sh === sh && x.m.tag === 'sep').pop(); if (!sep) return false;
    const r1 = sep.r + 1, r2 = lastFilled(sh); if (r2 - r1 < 1) return false;
    for (let r = r1; r <= r2; r++) if ((meta(w, sh.rows.get(r)) || {}).tag === 'sep') return false;
    const key = row8 => String(row8[o.by] || '');
    const rs = []; for (let r = r1; r <= r2; r++) rs.push({ r, k: key(sh.row(r)), obj: sh.rows.get(r), m: meta(w, sh.rows.get(r)) });
    const order = rs.slice().sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r - b.r));
    sh.sortRows(r1, r2, key, o.part ? 8 : undefined);
    order.forEach((x, i) => {
      const obj = sh.rows.get(r1 + i); if (!obj) return;
      if (x.m) { w.meta.set(obj, x.m); touch(x.m); if (o.part && x.obj !== obj) x.m.partial = true; }
      else if (o.part) { const m = meta(w, obj); if (m) emptied(w, obj, m.tag); }   // (the A:H that landed here were blank)
      else w.meta.delete(obj);
    });
    return true;
  },
  clearRow(w, o) {                                     // a row's A:G deleted (Delete key): its date, links and code stay (lib_g6 clearCells)
    const x = rowOfEnt(w, o.ent); if (!x || /^empty:/.test(x.m.tag)) return false;
    x.sh.clearCells(x.r, 1, 7);
    emptied(w, x.obj, x.m.tag);
    return true;
  },
  codeCell(w, o) {                                     // the hidden box-code cell typed over: cleared, another row's code pasted, or junk
    const x = rowOfEnt(w, o.ent); if (!x) return false;
    let v = '';
    if (o.how === 'paste') { const y = rowOfEnt(w, o.from); if (!y || y.obj === x.obj) return false; v = y.sh.get(y.r, ID_COL) || ''; if (!v) return false; touch(y.m); }   // (its code is on two rows now: that record's binding is disturbed too)
    else if (o.how === 'junk') v = 'X';
    x.sh.set(x.r, ID_COL, v); touch(x.m);
    return true;
  },
  dateChange(w, o) {                                   // a row's date (H) fixed by hand to another day
    const x = rowOfEnt(w, o.ent); if (!x || /^(empty|sep)/.test(x.m.tag)) return false;
    const d = new Date(w.now); d.setDate(d.getDate() + (o.days || -1));
    x.sh.set(x.r, 8, G6.dateOf(dayKey(d.getTime()))); touch(x.m);
    return true;
  },
};

/* ---------------------------------------------------------------- operations */
// twice: a double tap (the second right after the first, before the app has answered the first)
const tap = (w, sel, twice) => w.page.evaluate(([sel, twice]) => {
  const el = document.querySelector(sel); if (!el || el.disabled) return false;
  const o = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true };
  for (let i = 0; i < (twice ? 2 : 1); i++) { el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); el.click(); }
  return true;
}, [sel, !!twice]);
const exists = (w, sel) => w.page.evaluate(sel => { const el = document.querySelector(sel); return !!el && !el.disabled; }, sel);
// The card of an entity on screen and open (the day list is switched to its day, as the operator would).
async function openCard(w, ent) {
  await look(w);
  const id = cardOfEnt(w, ent); if (!id) return null;
  const card = w.view.cards.find(c => c.id === id);
  if (card.day !== w.view.ui.day) {
    await w.page.evaluate(day => { const s = document.querySelector('#daySel'); if (![...s.options].some(o => o.value === day)) return; s.value = day; s.dispatchEvent(new Event('change', { bubbles: true })); }, card.day);
    await settle(w);
  }
  const sel = `[data-id="${id}"]`;
  if (!(await w.page.evaluate(sel => !!document.querySelector(sel), sel))) return null;
  if (!(await w.page.evaluate(sel => !!document.querySelector(sel + ' .detail'), sel))) { await tap(w, sel + ' [data-act="toggle"]'); await settle(w); }
  if (!(await w.page.evaluate(sel => !!document.querySelector(sel + ' .detail'), sel))) return null;
  await look(w);
  return { id, sel, card: w.view.cards.find(c => c.id === id) };
}
function newPhoto(w, o) { w.photoByDim.set(o.w + 'x' + o.h, o); if (o.pid) w.photoByPid.set(o.pid, o); return o; }
// Ground truth for one photo: the rows its entity owns (by the hidden tag, and the operator's word) that link its bytes.
const entRows = (w, ent) => liveRows(w).filter(x => x.m.tag !== 'sep' && owns(w, x.m, ent));
const linkedFor = (w, ent) => new Set(entRows(w, ent).flatMap(x => [...linksAt(w, x.sh, x.r)]));
// What of a card is the operator's own and still waits, told from what the harness did (never the app's flags): a photo shot
// on it here, still on the phone, whose bytes no row of its entity links; a field typed on it that its row does not hold.
function truthWaits(w, c, ent) {
  const rows = ent ? entRows(w, ent) : [], linked = new Set(rows.flatMap(x => [...linksAt(w, x.sh, x.r)]));
  const unsaved = [];
  for (const [pid, s] of w.shot) {
    if (s.card !== c.id || w.removed.has(pid) || !c.photos.includes(pid)) continue;
    const p = w.photoByPid.get(pid); if (p && !linked.has(p.w + 'x' + p.h) && !(s.ent && linkedFor(w, s.ent).has(p.w + 'x' + p.h))) unsaved.push(pid);
  }
  const now = rows.length === 1 ? cellsAt(rows[0].sh, rows[0].r) : null, edits = w.cardEdits.get(c.id);
  const unedited = edits ? [...edits].filter(([i, v]) => v !== '*' && (!now || caps(now[i]) !== caps(v))).map(([i]) => i) : [];
  return { unsaved, unedited, any: unsaved.length > 0 || unedited.length > 0 };
}
// The row the operator was shown for a button (noted when the button first showed: check()), or now: the row at that
// number holding exactly those cells, else the one row holding them.
function shownRow(w, row, cells) {
  const at = objAt(w, row);
  if (at && cells && keyOf(cellsAt(w.sh, row)) === keyOf(cells)) return at;
  if (!cells) return null;
  const all = liveRows(w).filter(x => x.sh === w.sh && keyOf(cellsAt(x.sh, x.r)) === keyOf(cells));
  return all.length === 1 ? all[0].obj : null;
}
function grantShown(w, id, ent, key, row, cells, what) {
  // the RECORD the operator was shown when the button first showed (not whatever that row holds by the time he taps)
  const b = w.basis.get(key), obj = b ? b.obj : shownRow(w, row, cells), m = b ? b.m : meta(w, obj);
  w.cur.basisMsg = `${what} (row ${row}${cells ? ': ' + cells.join(' | ') : ''}, ${m ? who(m) : 'a row no longer there'})`;
  if (m && ent) w.cur.granted = { id, undo: grant(w, m, ent) };
}
const OPS = {
  // this phone: a box shot and read (label + inside photo), ready on its card
  async newBox(w, o) {
    const B = { id: o.id, ent: 'box:' + o.id, cells: o.cells, photos: [], appended: [], deleted: false, resends: 0, born: w.step };
    const label = { customer: o.cells[0], tracking: o.cells[1], weight: o.cells[3], shipper: o.cells[4] };
    for (const p of o.photos) { B.photos.push(newPhoto(w, Object.assign({ ent: B.ent, label }, p))); w.shot.set(p.pid, { ent: B.ent, card: o.id }); }
    w.boxes.set(o.id, B); regCells(w, o.cells, B.ent);
    w.stampEnt.set(G6.stampOf(o.id, ''), B.ent);
    const r = await app(w, 'newBox', { id: o.id, cells: o.cells, photos: o.photos });
    B.day = r.day; return true;
  },
  async send(w, o) { const c = await openCard(w, o.ent); return !!c && tap(w, c.sel + ' [data-act="send1"]', o.twice); },
  async bar(w, o) {                                    // the bottom button, when it offers that: send / update / photos
    const mode = await w.page.evaluate(() => { const b = document.querySelector('#sendBtn'); return b && !b.disabled ? b.dataset.mode : ''; });
    return mode === o.want && tap(w, '#sendBtn');
  },
  async sync(w) { return (await w.page.evaluate(() => window.__fz.fire(30000))) > 0; },   // the app's own 30-s tick
  async foreground(w) { await w.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return true; },
  async reload(w) { for (const h of w.net.held.splice(0)) h.go(); await w.page.reload({ waitUntil: 'load' }); await booted(w); return true; },
  async offline(w) { if (w.net.offline) return false; w.net.offline = true; return true; },
  async online(w) { if (!w.net.offline) return false; w.net.offline = false; await w.page.evaluate(() => window.dispatchEvent(new Event('online'))); return true; },
  async nextDay(w) { const d = new Date(w.now); await settle(w); await boundary(w, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 8, 0, 0).getTime()); return true; },
  // the operator types a field on a card (and leaves it)
  async edit(w, o) {
    const c = await openCard(w, o.ent); if (!c) return false;
    o = Object.assign({}, o, { ent: shownEnt(w, c.card) || o.ent });
    const ok = await w.page.evaluate(([sel, field, v]) => {
      const el = document.querySelector(`${sel} [data-field="${field}"]`); if (!el) return false;
      el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); return true;
    }, [c.sel, o.field, o.value]);
    if (ok) { const i = { customer: 0, tracking: 1, weight: 3, contents: 6 }[o.field]; if (!w.cardEdits.has(c.id)) w.cardEdits.set(c.id, new Map()); w.cardEdits.get(c.id).set(i, o.value); reg(w, i, o.value, o.ent); w.cur.claimFor = o.ent; }
    return ok;
  },
  async update(w, o) { const c = await openCard(w, o.ent); if (!c) return false; w.cur.updateFor = c.id; w.cur.claimFor = shownEnt(w, c.card) || o.ent; return tap(w, c.sel + ' [data-act="upd"]', o.twice); },
  async undo(w, o) { const c = await openCard(w, o.ent); if (!c) return false; w.cur.updateFor = c.id; w.cur.undo = true; return tap(w, c.sel + ' [data-act="upd-undo"]'); },
  // one more photo on a card that is in the sheet (+ Camera, DONE): it is read with the box and saved to its row
  async addPhoto(w, o) {
    await look(w);
    const id = cardOfEnt(w, o.ent), card = id && w.view.cards.find(c => c.id === id); if (!card || !card.row) return false;
    const ent = shownEnt(w, card) || o.ent;
    newPhoto(w, Object.assign({ ent, kind: 'item' }, o.photo));
    w.shot.set(o.photo.pid, { ent, card: id });
    if (w.boxes.has(id)) w.boxes.get(id).photos.push(w.photoByDim.get(o.photo.w + 'x' + o.photo.h));
    reg(w, 6, o.photo.item + ' (1 TOTAL)', ent);
    if (!w.cardEdits.has(id)) w.cardEdits.set(id, new Map()); w.cardEdits.get(id).set(6, '*');
    w.cur.claimFor = ent;
    return app(w, 'addPhoto', id, o.photo);
  },
  // + Camera on a card at the moment a held sheet check's answer arrives (the shot is stored while the check is applied)
  async shotDuringSync(w, o) {
    if (!w.net.held.length) return false;
    await look(w);
    const id = cardOfEnt(w, o.ent), card = id && w.view.cards.find(c => c.id === id); if (!card || !card.row) return false;
    const ent = shownEnt(w, card) || o.ent;
    newPhoto(w, Object.assign({ ent, kind: 'item' }, o.photo)); w.shot.set(o.photo.pid, { ent, card: id });
    if (w.boxes.has(id)) w.boxes.get(id).photos.push(w.photoByDim.get(o.photo.w + 'x' + o.photo.h));
    reg(w, 6, o.photo.item + ' (1 TOTAL)', ent); w.cur.claimFor = ent;
    const p = app(w, 'addPhoto', id, o.photo);
    for (const h of w.net.held.splice(0)) h.go();
    return p;
  },
  async resend(w, o) {                                 // "Send as a new row", where the card offers it
    const c = await openCard(w, o.ent); if (!c) return false;
    const ok = await tap(w, c.sel + ' [data-act="resend"]', o.twice);
    if (ok && w.boxes.has(c.id)) w.boxes.get(c.id).resends++;
    return ok;
  },
  async planAdopt(w, o) {                              // "mark as sent" in the repeat bar: the operator says the named row is this box
    await look(w);
    const p = w.view.ui.plan, d = p && p.dupes[o.i]; if (!d || !d.adopt) return false;
    const basis = w.basis.get('plan:' + d.id + '@' + d.row), ent = entOfCard(w, d.id);
    w.cur.basisMsg = `"mark as sent" for row ${d.row}`;
    if (basis && ent && basis.m) w.cur.granted = { id: d.id, undo: grant(w, basis.m, ent) };
    w.cur.claimFor = ent;
    return tap(w, `#plan [data-adopt="${o.i}"]`);
  },
  async planSkip(w) { return tap(w, '#planSkip'); },
  async planCancel(w) { return tap(w, '#planCancel'); },
  async deleteCard(w, o) {
    const c = await openCard(w, o.ent); if (!c) return false;
    if (!(await tap(w, c.sel + ' [data-act="del"]'))) return false;
    await settle(w);
    const ok = await tap(w, c.sel + ' [data-act="del-yes"]');
    if (ok) {
      w.deleted.add(c.id);
      if (w.boxes.has(c.id)) { const B = w.boxes.get(c.id); B.deleted = true; B.deletedAt = rowsOfEnt(w, B.ent).map(x => [x.obj, x.m.touched]); }
      w.cardEdits.delete(c.id);
    }
    return ok;
  },
  // the card's state panel: [Still this box] — the row as it is now is still this box (the operator saw what changed)
  async still(w, o) {
    const c = await openCard(w, o.ent); if (!c || !(await exists(w, c.sel + ' [data-act="still"]'))) return false;
    grantShown(w, c.id, o.ent, `still:${c.id}@${c.card.siRow || c.card.row}:${keyOf(c.card.siCells)}`, c.card.siRow || c.card.row, c.card.siCells, '[Still this box]');
    w.cur.claimFor = o.ent;
    return tap(w, c.sel + ' [data-act="still"]', o.twice);
  },
  async notThis(w, o) { const c = await openCard(w, o.ent); if (!c) return false; w.cur.claimFor = o.ent; return tap(w, c.sel + ' [data-act="notthis"]', o.twice); },
  // [Keep row N]: of the rows carrying the box's code, the one shown keeps it
  async keep(w, o) {
    const c = await openCard(w, o.ent); if (!c) return false;
    const rows = c.card.dups.filter(r => r.cells); if (!rows.length) return false;
    const r = rows[o.i % rows.length];
    if (!(await exists(w, `${c.sel} [data-act="keep"][data-row="${r.row}"]`))) return false;
    grantShown(w, c.id, o.ent, `keep:${c.id}@${r.row}:${keyOf(r.cells)}`, r.row, r.cells, `[Keep row ${r.row}]`);
    w.cur.claimFor = o.ent;
    return tap(w, `${c.sel} [data-act="keep"][data-row="${r.row}"]`, o.twice);
  },
  // [Attach to a row…] / [This is its row…] / [Already in the sheet: attach…]: the list of the day's rows with no code
  async attachOpen(w, o) { const c = await openCard(w, o.ent); return !!c && tap(w, c.sel + ' [data-act="attach"]'); },
  async attachClose(w, o) { const c = await openCard(w, o.ent); return !!c && tap(w, c.sel + ' [data-act="attach-close"]'); },
  async attachRow(w, o) {                              // a row of that list (the first: the one "holding exactly this box", when there is one)
    await look(w);
    const A = w.view.ui.attach; if (!A || A.loading || !A.rows.length) return false;
    const ent = entOfCard(w, A.id); if (!ent) return false;
    const c = await openCard(w, ent); if (!c) return false;
    const btns = await w.page.evaluate(sel => [...document.querySelectorAll(sel + ' [data-act="attach-row"]')].map(b => +b.dataset.row), c.sel);
    if (!btns.length) return false;
    const row = o.row && btns.includes(o.row) ? o.row : btns[o.i % btns.length], r = A.rows.find(x => x.row === row);   // (row: the one a story picked)
    grantShown(w, c.id, ent, `attach:${A.id}@${row}:${keyOf(r && r.cells)}`, row, r && r.cells, `Attach to row ${row}`);
    w.cur.claimFor = ent;
    return tap(w, `${c.sel} [data-act="attach-row"][data-row="${row}"]`, o.twice);
  },
  async attachHint(w, o) {                             // "Row M holds exactly this box (moved by hand?)" [Attach to row M]
    const c = await openCard(w, o.ent); if (!c || !c.card.hint || !(await exists(w, c.sel + ' [data-act="attach-hint"]'))) return false;
    grantShown(w, c.id, o.ent, `hint:${c.id}@${c.card.hint}`, c.card.hint, c.card.acc, `[Attach to row ${c.card.hint}] (the hint)`);
    w.cur.claimFor = o.ent;
    return tap(w, c.sel + ' [data-act="attach-hint"]', o.twice);
  },
  // the connection: the next <on> request is done by the backend but its answer is lost ('lose'), lost and the phone is
  // offline from then on ('loseOffline'), or answered and the phone is offline right after ('offlineAfter')
  async arm(w, o) { w.net.arm = { what: o.what, on: o.on }; return true; },
  // the office does something in the sheet in the moment between the app's look at the row and its write
  async race(w, o) { w.net.race = { on: o.on, act: o.act }; return true; },
  // … or inside the backend's lock, right before its first write (spec risk 7.1: said with MOVED, never prevented)
  async raceLock(w, o) { if (modeNow(w) !== 'v11' && o.on !== 'append') return false; w.net.lockRace = { on: o.on, act: o.act }; return true; },   // (append: also below codes)
  // … or while a photo save's photos upload to Drive (seconds on a phone line): between the backend's first look and its lock
  async raceUpload(w, o) { if (modeNow(w) !== 'v11') return false; w.net.upRace = { on: 'photosId', act: o.act }; return true; },
  // a sheet check whose answer is on its way while the next steps happen (released by "release" or the next checkpoint)
  async syncHold(w) { if (w.net.held.length || w.net.offline) return false; w.net.hold = true; const n = await w.page.evaluate(() => window.__fz.fire(30000)); await sleep(30); if (!w.net.held.length) w.net.hold = false; return n > 0 && w.net.held.length > 0; },
  async release(w) { if (!w.net.held.length) return false; for (const h of w.net.held.splice(0)) h.go(); return true; },
  // another phone (a linked device, its own code): a row through the backend, and (maybe) its photos linked on it
  async otherAppend(w, o) {
    const ent = 'other:' + o.id;
    const out = beCall(w, { op: 'append', rows: [{ id: o.id, day: w.day, cells: o.cells }], checkDupes: true, cv: 39 }, 'other', { ids: { [o.id]: ent }, ent });
    if (!out.placed || !out.placed.length) return false;
    regCells(w, o.cells, ent); w.ents.set(ent, { cells: o.cells, id: o.id, v39: !!o.v39, sent: [], stamp: out.placed[0].stamp || '' });
    if (out.placed[0].stamp) w.stampEnt.set(out.placed[0].stamp, ent);
    if (o.photos && o.photos.length) await OPS.otherPhotos(w, { ent, photos: o.photos });
    return true;
  },
  async otherPhotos(w, o) {
    const x = rowOfEnt(w, o.ent); if (!x) return false;
    // App v39 sends its box's whole set each time, by row number (its links replace the row's); app v40 sends only the new
    // ones by its box code (they are added), and nothing at all below box codes (WAIT).
    const E = w.ents.get(o.ent) || { sent: [] }, v39 = !!E.v39, id = o.ent.slice(6), fresh = [];
    if (!v39 && (modeNow(w) !== 'v11' || !E.stamp)) return false;
    for (const p of o.photos) { newPhoto(w, Object.assign({ ent: o.ent }, p)); const b64 = await app(w, 'photoB64', p.w, p.h, p.pid); fresh.push(Object.assign({ label: p.label, name: `intake ${id} ${p.pid}.jpg`, b64 }, v39 ? {} : { photoId: p.pid })); }
    const cells = cellsAt(x.sh, x.r);
    const body = v39 ? { op: 'photos', row: x.r, expectTracking: cells[1], photos: (E.sent || []).concat(fresh) } : { op: 'photosId', stamp: E.stamp, tab: MAIN, row: x.r, expect: E.cells.map(String), photos: fresh, keep: [], drop: [] };
    const out = beCall(w, body, 'other', { ent: o.ent });
    if (!out.error) E.sent = (E.sent || []).concat(fresh);
    return !out.error;
  },
  // the other phone's "typed in sheet" card of a row with no code: + Camera on it attaches that row to its card, then
  // its photo is saved by that code (backend v11 with codes only). The card stands for that row: its photo is that row's.
  async otherClaim(w, o) {
    const x = rowOfEnt(w, o.ent); if (!x || modeNow(w) !== 'v11' || x.sh.get(x.r, ID_COL) || x.m.tag === 'sep') return false;
    const cells = cellsAt(x.sh, x.r), day = x.sh.disp(x.r, 8), m = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(day); if (!m) return false;
    const dk = `${m[3]}-${pad(G6.MONS.indexOf(m[2]) + 1)}-${pad(+m[1])}`;
    const res = beCall(w, { op: 'claim', mode: 'attach', tab: MAIN, boxId: o.id, day: dk, expectCells: cells }, 'other', { ent: x.m.tag });
    if (res.error || !res.stamp) return false;
    w.stampEnt.set(res.stamp, x.m.tag);
    const p = o.photo; newPhoto(w, Object.assign({ ent: x.m.tag }, p));
    const b64 = await app(w, 'photoB64', p.w, p.h, p.pid);
    beCall(w, { op: 'photosId', stamp: res.stamp, tab: MAIN, row: res.row, expect: cells, photos: [{ label: 'INSIDE 1', photoId: p.pid, name: `intake ${o.id} ${p.pid}.jpg`, b64 }], keep: [], drop: [] }, 'other', { ent: x.m.tag });
    return true;
  },
  // the backend: setup() run (v11 deployed without it), a rollback to the live v10, the upgrade back to v11
  async backend(w, o) {
    const be = w.be;
    if (o.to === 'setup') { if (be.codeVer !== 11 || be.props.get('ID_READY') === '1') return false; const log0 = console.log; console.log = () => {}; try { be.setup(); } finally { console.log = log0; } return true; }
    if (o.to === 'rollback') { if (be.codeVer !== 11) return false; swapCode(w, 10); return true; }
    if (o.to === 'upgrade') { if (be.codeVer !== 10) return false; swapCode(w, 11); return true; }
    return false;
  },
  async checkpoint(w) { return true; },                // (run by step(): see checkpoint())
  // A week later (the clock jumps 8 days: boxes of today are then old enough), the operator taps "Delete photos of boxes
  // already in the sheet" and "Tap again". A photo it takes off the phone must be in Drive AND linked, by its bytes, in a
  // row its box (or the card it was shot on) owns now — else purge-unsafe: a photo erased that its row does not hold.
  async purge(w, o) {
    if (w.nPurge >= 1 && !(o && o.final)) return false;   // (once in a run, and once more at its end)
    w.nPurge++;
    const d = new Date(w.now); await settle(w);
    await boundary(w, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 8, 8, 0, 0).getTime());
    const onPhone = async () => { const st = await w.page.evaluate(() => window.__fzApp.stored()); const idb = new Set(st.photos); return new Set(st.mem.filter(p => idb.has(p))); };
    const before = await onPhone(), safeNow = new Map();
    for (const pid of before) { const s = w.shot.get(pid), p = w.photoByPid.get(pid); if (s && p) safeNow.set(pid, linkedFor(w, s.ent).has(p.w + 'x' + p.h)); }   // (as the sheet is when the operator taps)
    if (!(await tap(w, '#purgeBtn'))) return false;
    await settle(w);
    await tap(w, '#purgeBtn'); await settle(w);
    const after = await onPhone();
    for (const pid of before) {
      if (after.has(pid) || !w.shot.has(pid) || w.removed.has(pid)) continue;
      const s = w.shot.get(pid), safe = safeNow.get(pid) && linkedFor(w, s.ent).has((p => p.w + 'x' + p.h)(w.photoByPid.get(pid)));
      stat(w, 'purge-unsafe'); w.purgedOk.add(pid);
      if (!safe) violate(w, 'purge-unsafe', `the purge erased photo ${pid} (shot for ${s.ent}) from the phone, but no row of ${s.ent} links it (${entRows(w, s.ent).map(x => 'row ' + x.r + ': ' + who(x.m)).join('; ') || 'it has no row in the sheet'})`);
    }
    return true;
  },
  // the operator opens a photo shot on this phone on a card, taps Remove photo, then Tap again to remove
  async removePhoto(w, o) {
    const c = await openCard(w, o.ent); if (!c) return false;
    const mine = c.card.photos.filter(pid => w.shot.has(pid) && !w.removed.has(pid)); if (!mine.length) return false;
    const pid = mine[o.i % mine.length];
    if (!(await tap(w, `${c.sel} [data-photo="${pid}"]`))) return false;
    await settle(w);
    if (await w.page.evaluate(() => { const lb = document.querySelector('#lb'); return !lb || lb.hidden || document.querySelector('#lbTools').hidden; })) { await tap(w, '#lbClose'); return false; }
    await tap(w, '#lbDel'); await settle(w);
    const ok = await tap(w, '#lbDel');
    if (!ok) { await tap(w, '#lbClose'); return false; }
    w.removed.add(pid);
    if (!w.cardEdits.has(c.id)) w.cardEdits.set(c.id, new Map()); w.cardEdits.get(c.id).set(6, '*');
    w.cur.claimFor = shownEnt(w, c.card) || o.ent;
    return true;
  },
};
for (const k of Object.keys(OFFICE)) OPS[k] = async (w, o) => { const ok = OFFICE[k](w, o); if (ok) rebase(w); return ok; };

/* One step: the operation, then the app settles, the slot ends, it settles again, and every invariant is checked. */
async function step(w, o, i) {
  w.step = i; w.cur = {}; w.dlgAccept = o.dlg !== false; w.dialogs.length = 0;
  const did = await OPS[o.op](w, o);
  (did ? w.stats.ops : w.stats.noop)[o.op] = ((did ? w.stats.ops : w.stats.noop)[o.op] || 0) + 1;
  await settle(w); await boundary(w);
  for (const d of w.dialogs) if (d.accepted && /sends it as a new row/.test(d.msg)) {   // the operator chose a second row for that box
    const m = /Box #(\d+)/.exec(d.msg), c = m && w.view.cards.find(x => x.seq === +m[1] && x.day === w.view.ui.day && w.boxes.has(x.id));
    if (c && o.op !== 'resend') w.boxes.get(c.id).resends++;
  }
  if (w.cur.granted) {                                 // (the app refused it, or the operator's tap did nothing: the word is taken back)
    await look(w); const c = w.view.cards.find(x => x.id === w.cur.granted.id);
    if (!c || !c.row || ['gone', 'dup'].includes(c.st) || (o.op !== 'planAdopt' && ['legacy', 'typed'].includes(c.st))) ungrant(w, w.cur.granted.undo);   // (refused; a box the gate holds afterwards still stands on the operator's word)
  }
  if (o.op === 'checkpoint') await checkpoint(w);
  await check(w);
  if (w.cfg.trace) trace(w, o, i, did);
  // no paid read loop: none in one step beyond any read's size, and over the run no more than a budget per thing that
  // causes reads (a photo added or removed, a box read again) — a slow loop of one read per sheet check is one too
  if (did && /^(addPhoto|shotDuringSync|removePhoto)$/.test(o.op)) w.readCause++;
  stat(w, 'read-loop'); stat(w, 'hang'); stat(w, 'box-lost', 0);
  if ((w.cur.claude || 0) > 40) violate(w, 'read-loop', `${w.cur.claude} paid reads in one step (${o.op})`);
  else if (!w.readLoopSaid && w.stats.claude > 12 + 10 * w.readCause) { w.readLoopSaid = true; violate(w, 'read-loop', `${w.stats.claude} paid reads so far for ${w.readCause} photo(s) added or removed on cards (budget ${12 + 10 * w.readCause}); the last step (${o.op}) made ${w.cur.claude || 0}`); }
}

// FUZZ_TRACE=1: after every step, the sheet (row, hidden owner, A–G, the code in BK, linked photos) and the cards.
function trace(w, o, i, did) {
  const flat = v => String(v).split('\n').join('⏎');
  console.log(`--- step ${i} ${JSON.stringify(o).slice(0, 300)}${did ? '' : '   (not applicable)'}${w.net.offline ? '   [offline]' : ''}   [backend ${modeNow(w)}]`);
  for (const x of liveRows(w)) if (x.r >= 99) console.log(`    row ${x.r} ${String([...x.m.owners].join('+') || x.m.tag).padEnd(12)} ${x.m.tag === 'sep' ? '(' + x.sh.disp(x.r, 2) + ')' : cellsAt(x.sh, x.r).map(flat).join(' | ')}${x.sh.id(x.r) ? '  BK=' + x.sh.id(x.r) : ''}${linksAt(w, x.sh, x.r).size ? '   links: ' + [...linksAt(w, x.sh, x.r)].map(k => (w.photoByDim.get(k) || {}).pid || k).join(',') : ''}`);
  for (const c of w.view.cards) console.log(`    card #${c.seq} ${String(entOfCard(w, c.id) || c.id).padEnd(12)} ${c.row ? 'row ' + c.row : 'no row'} ${c.st || '-'}${c.why ? '/' + c.why : ''}${c.imported ? ' imported' : ''} [${c.view}] ${c.c.map(flat).join(' | ')}${c.linked ? '' : ' photos-unsaved'}${c.sendTry ? ' sendTry' : ''}${c.say ? ' «' + c.say.slice(0, 120) + '»' : ''}`);
  if (w.view.ui.plan) console.log(`    repeat bar: ${JSON.stringify(w.view.ui.plan)}`);
  if (w.view.ui.attach) console.log(`    attach list: ${JSON.stringify(w.view.ui.attach)}`);
  if (w.view.ui.notice) console.log(`    notice: ${w.view.ui.notice.slice(0, 200)}`);
  for (const v of w.violations) console.log(`    !! ${v.inv}: ${v.msg}`);
}
/* ---------------------------------------------------------------- invariants on the state after a step */
async function check(w) {
  if (w.harnessErr) throw w.harnessErr;
  const { cards, ui } = await look(w);
  for (const e of w.pageErrs.splice(0)) { stat(w, 'page-error'); violate(w, 'page-error', e); }
  stat(w, 'page-error');
  const live = liveRows(w), liveSet = new Set(live.map(x => x.obj)), idm = !!ui.idMode;
  // cards first seen now: another phone's (or a hand-typed) row brought in as a card — which row is it, really?
  const seen = new Set(cards.map(c => c.id));
  for (const c of cards) {
    if (w.boxes.has(c.id) || w.cardEnt.has(c.id)) continue;
    const at = live.find(x => x.sh === w.sh && x.r === c.row), same = x => c.sent && keyOf(cellsAt(x.sh, x.r)) === keyOf(c.sent);
    const hit = at && same(at) ? at : (live.filter(x => !/^(sep|empty|copy)/.test(x.m.tag) && same(x)).length === 1 ? live.find(x => !/^(sep|empty|copy)/.test(x.m.tag) && same(x)) : null);
    w.cardEnt.set(c.id, hit && !/^(sep|empty|copy)/.test(hit.m.tag) ? hit.m.tag : null);
    if (!hit || !w.cardEnt.get(c.id)) continue;
    // INVARIANT 4 (a row never gets two cards) / a deleted card never comes back while its row is as it was
    const own = /^box:/.test(hit.m.tag) && w.boxes.get(hit.m.tag.slice(4));
    const oc = own && cards.find(x => x.id === own.id), ocAt = oc && oc.row && live.find(y => y.sh === w.sh && y.r === oc.row);
    if (own && !own.deleted && oc && ((oc.st === 'ok' && ocAt && ocAt.obj !== hit.obj && owns(w, ocAt.m, own.ent)) || w.rebound.has(own.ent))) { w.stats.accepted['bound-by-operator'] = (w.stats.accepted['bound-by-operator'] || 0) + 1; continue; }   // (the operator kept / attached another row for it: his word)
    if (own && !own.deleted && oc && (!idm || hit.m.partial || !['ok', 'check', 'dup'].includes(oc.st))) { w.stats.accepted['second-card-by-design'] = (w.stats.accepted['second-card-by-design'] || 0) + 1; continue; }   // (WAIT: spec 3.4 step 7; moved apart from its code / gone: P3)
    stat(w, 'own-row-second-card');
    if (own && !own.deleted && seen.has(own.id)) violate(w, 'own-row-second-card', `row ${hit.r} is the row of ${hit.m.tag} (its card is still on the phone), and it came in as a second card (#${c.seq}${c.st ? ', ' + c.st : ''})`);
    if (own && own.deleted) { stat(w, 'deleted-card-back'); if ((own.deletedAt || []).some(([obj, t]) => obj === hit.obj && t === hit.m.touched)) violate(w, 'deleted-card-back', `the card of ${hit.m.tag} was deleted on this phone; its row ${hit.r}, not touched since, came back as card #${c.seq}`); }
  }
  // a photo shot on this phone (a box's, or one more on any card) stays on the phone until the operator deletes its card,
  // removes the photo, or the purge clears it once Drive has it in its row: on the screen AND in the phone's storage (what
  // a restart finds), read with IndexedDB itself
  const onPhone = new Set(cards.flatMap(c => c.photos)), st = await w.page.evaluate(() => window.__fzApp.stored());
  const idbP = new Set(st.photos), memP = new Set(st.mem), idbB = new Set(st.boxes.map(b => b.id)), idbRef = new Set(st.boxes.flatMap(b => b.photos));
  for (const [pid, s] of w.shot) {
    if (w.deleted.has(s.card) || w.removed.has(pid) || w.purgedOk.has(pid)) continue;
    stat(w, 'photo-lost');
    if (!onPhone.has(pid) && !(memP.has(pid) && idbP.has(pid))) violate(w, 'photo-lost', `photo ${pid} (shot for ${s.ent}) is gone from the phone, and its card was never deleted${w.view.cards.some(c => c.id === s.card) ? '' : ' (the card itself is gone)'}`);
    else if (!idbP.has(pid)) violate(w, 'photo-lost', `photo ${pid} (shot for ${s.ent}) is on the screen but no longer in the phone's storage: the next start loses it`);
  }   // (a stored photo its stored box doesn't list is put back, or waits to be sorted, at the next start: not lost)
  void idbRef;
  for (const B of w.boxes.values()) {
    const ent = B.ent, card = cards.find(c => c.id === B.id);
    if (!B.deleted) { stat(w, 'box-lost'); if (!card) violate(w, 'box-lost', `${ent}'s card is gone from the phone`); else if (!idbB.has(B.id)) violate(w, 'box-lost', `${ent}'s card is on the screen but not in the phone's storage: the next start loses it`); }
    // a card never says its row is not in the sheet while its own row is there and nobody touched it
    if (!B.deleted && card && card.st === 'gone' && !B.resends && !w.rebound.has(ent)) {
      const own = live.filter(x => x.m.tag === ent);
      stat(w, 'lost-own-row');
      if (own.length === 1 && !own[0].m.touched && own[0].m.owners.size === 1 && !w.cfg.twins) violate(w, 'lost-own-row', `the card of ${ent} says its row is not in the sheet (${card.why}), but its row is there, untouched (row ${own[0].r}: ${cellsAt(own[0].sh, own[0].r).join(' | ')})`);
    }
    // … nor that its row was changed in the sheet (its writes wait for a tap) while nobody touched it
    if (!B.deleted && card && card.st === 'check' && card.why === 'changed' && !B.resends && !w.rebound.has(ent)) {
      const own = live.filter(x => x.m.tag === ent);
      stat(w, 'false-check');
      if (own.length === 1 && !own[0].m.touched && own[0].m.owners.size === 1 && !w.cfg.twins) violate(w, 'false-check', `the card of ${ent} says its row ${card.siRow || card.row} was changed in the sheet and holds its writes («${card.say.slice(0, 140)}»), but nobody touched its row (row ${own[0].r}: ${cellsAt(own[0].sh, own[0].r).join(' | ')})`);
    }
    // INVARIANT 4: no box gets two rows, unless the operator chose "Send as a new row"
    const mine = B.appended.filter(obj => liveSet.has(obj) && meta(w, obj) && meta(w, obj).tag === ent);
    if (B.appended.length) stat(w, 'two-rows');
    if (mine.length > 1 + B.resends) violate(w, 'two-rows', `${ent} has ${mine.length} rows in the sheet (rows ${mine.map(obj => live.find(x => x.obj === obj).r).join(', ')}); the operator chose "Send as a new row" ${B.resends} time(s)`);
  }
  waitTold(w, cards, ui);
  // INVARIANT 3: a card that says all is well never shows another row's cells as its own (a value the harness gave only
  // to other boxes / rows). A card that says its row changed (check), is gone or copied shows the row as the sheet has it.
  for (const c of cards) {
    const ent = entOfCard(w, c.id); if (!ent || (c.st && c.st !== 'ok' && c.st !== 'typed' && c.st !== 'legacy')) continue;
    if (c.imported && !ownStuff(w, c)) continue;      // (another phone's card with nothing of its own is a view of its row: spec 3.4 step 3)
    const bad = [];
    for (const [i, vals] of [[0, [caps(c.c[0])]], [1, [caps(c.c[1])]], [3, [caps(c.c[2])]], [6, linesOf(c.c[3])]]) for (const v of vals) {
      const o = v && w.values.get(i + '|' + v); if (!o) continue;
      stat(w, 'cells-taken');
      if (![...o].some(e => sameGroup(w, e, ent))) bad.push(`${['customer', 'tracking', '', 'weight', '', '', 'contents'][i]} "${v}" (of ${[...o].join(', ')})`);
    }
    if (bad.length) violate(w, c.imported ? 'cells-taken-imported' : 'cells-taken', `the card of ${ent} (#${c.seq}, ${c.st || 'no state'}, says row ${c.row || '—'}) now shows ${bad.join('; ')}`);
  }
  // INVARIANT 4: no row gets two cards — two cards that both say "this is my row N" (box codes on: the card is bound)
  // INVARIANT 6: a photo link in a row stays (a row may get more links, never fewer); and a box's row links only its own
  // photos (by their bytes) — links the office moved there by hand aside
  for (const x of live) {
    if (x.m.tag === 'sep') continue;
    const now = linksAt(w, x.sh, x.r), gone = [...x.m.links].filter(k => !now.has(k) && !(w.photoByDim.get(k) && w.removed.has(w.photoByDim.get(k).pid)));   // (a removed photo's link is meant to go)
    stat(w, 'links-lost');
    if (gone.length && !x.m.linkExempt) violate(w, 'links-lost', `row ${x.r} (${who(x.m)}) lost the link(s) of photo(s) ${gone.map(k => (w.photoByDim.get(k) || {}).pid || k).join(', ')}`);
    x.m.links = now;
    if (/^(box|other):/.test(x.m.tag)) {
      stat(w, 'links-foreign');
      const alien = [...now].filter(k => { const ph = w.photoByDim.get(k); return ph && !x.m.okLinks.has(k) && ![...x.m.owners].some(o => sameGroup(w, o, ph.ent)); });
      if (alien.length) { violate(w, 'links-foreign', `row ${x.r} (${who(x.m)}) links photo(s) ${alien.map(k => w.photoByDim.get(k).pid + ' of ' + w.photoByDim.get(k).ent).join(', ')}`); alien.forEach(k => x.m.okLinks.add(k)); }
    }
  }
  // what the operator is shown, as the sheet is when it first shows: the rows each button names (repeat bar, Attach list,
  // hint, Keep, the check panel) — the operator's tap means that row
  if (!ui.plan) for (const k of [...w.basis.keys()]) if (k.startsWith('plan:')) w.basis.delete(k);
  if (!ui.attach) for (const k of [...w.basis.keys()]) if (k.startsWith('attach:')) w.basis.delete(k);
  const note = (k, obj) => { if (!w.basis.has(k)) w.basis.set(k, { obj, m: meta(w, obj) }); };   // (the row and the record it held then)
  if (ui.plan) for (const d of ui.plan.dupes) note('plan:' + d.id + '@' + d.row, w.sh.rows.get(d.row) || null);
  if (ui.attach && !ui.attach.loading) for (const r of ui.attach.rows) note(`attach:${ui.attach.id}@${r.row}:${keyOf(r.cells)}`, shownRow(w, r.row, r.cells));
  for (const c of cards) {
    if (c.hint) note(`hint:${c.id}@${c.hint}`, shownRow(w, c.hint, c.acc));
    for (const r of c.dups) if (r.cells) note(`keep:${c.id}@${r.row}:${keyOf(r.cells)}`, shownRow(w, r.row, r.cells));
    if (c.st === 'check') note(`still:${c.id}@${c.siRow || c.row}:${keyOf(c.siCells)}`, shownRow(w, c.siRow || c.row, c.siCells));
  }
}
/* WAIT (the backend below box codes, and the app knows it): a box of this phone that is in the sheet, with something of
   its own waiting, says so on its card (or the bar does). "Waiting" is told from what the harness shot and typed and what
   the sheet's rows really link — never from the app's own flags. Judged after every step, and at checkpoints. */
function waitTold(w, cards, ui) {
  if (modeNow(w) === 'v11' || ui.idMode) return;
  for (const c of cards) {
    if (!w.boxes.has(c.id) || !c.row || c.st === 'gone') continue;
    const t = truthWaits(w, c, 'box:' + c.id); if (!t.any && !c.waits) continue;
    stat(w, 'wait-told');
    if (!/wait for the backend update/i.test(c.say) && !/backend update/i.test(ui.barText)) violate(w, 'wait-told', `backend below box codes: ${'box:' + c.id}'s ${t.unsaved.length ? t.unsaved.length + ' photo(s) (' + t.unsaved.join(', ') + ') no row of it links' : ''}${t.unsaved.length && t.unedited.length ? ' and ' : ''}${t.unedited.length ? 'change(s) to ' + t.unedited.map(i => 'ABCDEFG'[i]).join(',') + ' its row does not hold' : ''}${!t.any ? 'photos or changes (the app says)' : ''} wait on the phone, but neither its card nor the bar says so («${c.say.slice(0, 120)}»)`);
  }
}
/* INVARIANT 5 (liveness) and the binding itself, once the phone is online and has had every chance: the sheet is checked
   again and again while the clock runs past the app's longest wait between two tries of a photo save (an hour). */
async function checkpoint(w) {
  for (const h of w.net.held.splice(0)) h.go();
  w.net.arm = null; w.net.race = null; w.net.lockRace = null; w.net.upRace = null; w.net.hold = false;
  if (w.net.offline) { w.net.offline = false; await w.page.evaluate(() => window.dispatchEvent(new Event('online'))); }
  await settle(w);
  // the operator is back on today's list (a day that is not on screen is checked less often, by design)
  await w.page.evaluate(() => { const s = document.querySelector('#daySel'), o = s && [...s.options].find(x => x.textContent.endsWith('(today)')); if (s && o && s.value !== o.value) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await settle(w);
  for (let round = 0; round < 4; round++) {
    await boundary(w, round === 1 ? w.slotT + 65 * 60000 : 0);
    await w.page.evaluate(() => window.__fz.fire(30000)); await settle(w);
    await w.page.evaluate(() => window.__fz.fire(30000)); await settle(w);
  }
  const { cards, ui } = await look(w), live = liveRows(w);
  const yday = dayKey(new Date(w.now).setDate(new Date(w.now).getDate() - 1));
  // one row, one card: plain cards of other phones' / typed rows (no "changed" / "gone" / check panel, nothing of their
  // own) never pile up on one row number after the sheet checks (also below box codes)
  { const per = new Map(); for (const c of cards) { if (w.boxes.has(c.id) || !c.row || !['', 'ok', 'typed'].includes(c.st) || c.why || ownStuff(w, c)) continue; const k = (c.tab || '') + ':' + c.day + ':' + c.row; per.set(k, (per.get(k) || []).concat(c)); }
    for (const [k, l] of per) { stat(w, 'cards-pile-up'); if (l.length > 1) { const r = +k.split(':').pop(); violate(w, 'cards-pile-up', `after the sheet checks, ${l.length} cards on this phone say they are row ${r} (${who(meta(w, w.sh.rows.get(r)))}: ${cellsAt(w.sh, r).slice(0, 4).join(' | ')}): ${l.map(c => '#' + c.seq + ' ' + (c.st || '') + ' «' + c.c.slice(0, 3).join(' | ') + '»').join(', ')}`); } } }
  // the app's mode follows the backend's once the sheet was checked again and again (the harness knows which Code.gs runs)
  stat(w, 'live-mode');
  if ((modeNow(w) === 'v11') !== !!ui.idMode) violate(w, 'live-mode', `after the sheet checks the backend is ${modeNow(w)}${modeNow(w) === 'v11' ? ' (box codes on)' : ' (below box codes)'}, but the app is in ${ui.idMode ? 'box-code mode' : 'WAIT mode'}`);
  if (!ui.idMode) { waitTold(w, cards, ui); return; }   // WAIT: a box in the sheet with something waiting says so
  // a photo the operator removed from its box leaves its row once the phone is online and its row is untouched and bound
  for (const pid of w.removed) {
    const p = w.photoByPid.get(pid), s = w.shot.get(pid); if (!p || !s || !/^box:/.test(s.ent)) continue;
    const rows = rowsOfEnt(w, s.ent), card = cards.find(c => c.id === s.card);
    if (rows.length !== 1 || rows[0].m.touched || !card || card.st !== 'ok' || card.row !== rows[0].r) continue;
    stat(w, 'removed-linked');
    if (linksAt(w, rows[0].sh, rows[0].r).has(p.w + 'x' + p.h)) violate(w, 'removed-linked', `the operator removed photo ${pid} from ${s.ent}; its row ${rows[0].r} is untouched and bound, the phone is online, but the row still links it`);
  }
  // INVARIANT 4: no row gets two cards — two cards that both say "this is my row N" once the sheet was checked
  const claims = new Map();
  for (const c of cards) if (c.row && c.st === 'ok') { const k = (c.tab || '') + ':' + c.row; if (!claims.has(k)) claims.set(k, []); claims.get(k).push(c); }
  for (const [k, l] of claims) { stat(w, 'two-cards'); if (l.length > 1) violate(w, 'two-cards', `after the sheet checks, cards ${l.map(c => '#' + c.seq + ' (' + (entOfCard(w, c.id) || 'unknown') + (c.imported ? ', imported' : '') + ')').join(' and ')} both say they are row ${k.split(':')[1]}, which is ${who(meta(w, w.sh.rows.get(l[0].row)))}`); }
  for (const c of cards) {                             // a card that says "I am row N" after all that: row N is its own
    const ent = entOfCard(w, c.id); if (!ent || !c.row || c.st !== 'ok' || (c.day !== w.day && c.day !== yday)) continue;
    if (c.imported && !ownStuff(w, c)) continue;      // (another phone's card with nothing of its own is a view of its row: spec 3.4 step 3)
    const x = live.find(y => y.sh === w.sh && y.r === c.row);
    stat(w, 'bind');
    if (!x || !owns(w, x.m, ent)) violate(w, 'bind', `after the sheet checks, the card of ${ent} (#${c.seq}) still says it is row ${c.row}, which is ${who(x && x.m)}`);
  }
  // nobody touched a row: its box (or the card the operator shot a photo on) is bound to it, and those photos are linked in it
  const untouched = ent => { const mine = rowsOfEnt(w, ent); return mine.length === 1 && !mine[0].m.touched && mine[0].m.owners.size === 1 ? mine[0] : null; };
  const twin = x => live.some(y => y.obj !== x.obj && y.sh === x.sh && !/^(sep|empty)/.test(y.m.tag) && keyOf(cellsAt(y.sh, y.r)) === keyOf(cellsAt(x.sh, x.r)));
  const skip = k => { w.stats.skip[k] = (w.stats.skip[k] || 0) + 1; };   // (why a box was not judged here: printed with the totals)
  for (const B of w.boxes.values()) {
    if (B.deleted || B.resends || (B.day !== w.day && B.day !== yday)) { skip(B.deleted ? 'deleted' : B.resends ? 'sent as a new row' : 'an older day'); continue; }
    if (w.rebound.has(B.ent) && (cards.find(c => c.id === B.id) || {}).st !== 'ok') { skip('re-bound by the operator'); continue; }   // (re-bound by the operator, and that row went or changed)
    const x = untouched(B.ent), card = cards.find(c => c.id === B.id); if (!x || !card) { skip(!card ? 'no card' : rowsOfEnt(w, B.ent).length !== 1 ? (rowsOfEnt(w, B.ent).length ? 'two rows' : 'no row in the sheet') : 'its row was touched'); continue; }
    if (!w.cfg.autoSend && !card.row && card.view === 'ready') { skip('unsent, auto-send off'); continue; }   // (its send's answer was lost and auto-send is off: the card offers Send, a tap finds its row)
    stat(w, 'live-bound');
    const weakLegacy = card.st === 'legacy' && !isReal(B.cells[1]);   // (sent below box codes, no real number: one tap, its card offers it)
    if (weakLegacy && (!card.waits || /This is its row/.test(card.say))) continue;
    const at = card.row && live.find(y => y.sh === w.sh && y.r === card.row);
    // (row wrappers are made afresh by each liveRows(): compare the rows themselves — comparing the wrappers counted every
    // healthy box here as "attached elsewhere by the operator", so live-photos was never judged)
    if (card.st === 'ok' && at && at.obj !== x.obj && owns(w, at.m, B.ent)) { w.stats.accepted['bound-by-operator'] = (w.stats.accepted['bound-by-operator'] || 0) + 1; continue; }   // (the operator attached it to another row: his word)
    if (card.row !== x.r || card.st !== 'ok') { violate(w, 'live-bound', `nobody touched ${B.ent}'s row (now row ${x.r}: ${cellsAt(x.sh, x.r).join(' | ')}), but its card says ${card.row ? 'row ' + card.row : 'no row'} (${card.st || 'no state'}${card.why ? ': ' + card.why : ''}) [${card.view}] «${card.say.slice(0, 160)}»`); continue; }
    stat(w, 'live-photos');
    const links = linksAt(w, x.sh, x.r), miss = B.photos.filter(p => !links.has(p.w + 'x' + p.h) && card.photos.includes(p.pid));
    if (miss.length) violate(w, 'live-photos', `nobody touched ${B.ent}'s row ${x.r} and the phone is online, but ${miss.length} of its ${B.photos.length} photos (${miss.map(p => p.pid).join(', ')}) are not linked in its row: ${card.linkErr || (card.linked ? 'the app says they are saved' : 'still waiting')}`);
  }
  // a correction the operator typed on a box's card is never dropped without a word: once the sheet was checked again and
  // again, a field of its untouched, bound row that lacks the correction has the card still showing it (Changed: Update)
  for (const B of w.boxes.values()) {
    const card = cards.find(c => c.id === B.id), edits = w.cardEdits.get(B.id), x = untouched(B.ent);
    if (B.deleted || !card || !edits || !edits.size || !x || card.st !== 'ok' || card.row !== x.r || w.rebound.has(B.ent)) continue;
    const now = cellsAt(x.sh, x.r);
    for (const [i, v] of edits) {
      if (v === '*' || caps(now[i]) === caps(v)) continue;
      stat(w, 'edit-lost');
      const shown = card.c[{ 0: 0, 1: 1, 3: 2, 6: 3 }[i]];
      if (!card.dirty && caps(shown) !== caps(v)) violate(w, 'edit-lost', `the operator typed ${['customer', 'tracking', '', 'weight', '', '', 'contents'][i]} "${v}" on ${B.ent}'s card; its row ${x.r} (untouched, bound) holds "${now[i]}", and the card now shows "${shown}" with nothing to update`);
    }
  }
  for (const [pid, s] of w.shot) {                     // one more photo on another phone's / a typed row's card
    if (/^box:/.test(s.ent) || w.deleted.has(s.card)) continue;
    const x = untouched(s.ent), card = cards.find(c => c.id === s.card); if (!x || !card || twin(x) || !card.photos.includes(pid)) continue;
    const ph = [...w.photoByDim.values()].find(p => p.pid === pid); if (!ph) continue;
    stat(w, 'live-photos');
    if (!linksAt(w, x.sh, x.r).has(ph.w + 'x' + ph.h)) violate(w, 'live-photos', `nobody touched the row of ${s.ent} (row ${x.r}), but photo ${pid} shot on its card (#${card.seq}, ${card.st || 'no state'}${card.why ? ': ' + card.why : ''}) is not linked in it «${card.say.slice(0, 140)}»`);
  }
}

/* ---------------------------------------------------------------- the generator: one more operation, from what is there now */
const CUST = ['ACME CO', 'BOLT LLC', 'CORAL INC'];
const VENDORS = ['DELIVERED BY XPO', 'DELIVERED BY ABC SUPPLY'];
const BOLS = ['DELIVERED BY XPO BOL: 55443322', 'DELIVERED BY ESTES BOL: 77001234', 'DELIVERED BY XPO PRO: A7B9C2'];
function gen(w, R) {
  const n = w.n = w.n || { box: 0, other: 0, hand: 0, photo: 0, weight: 20, item: 0, real: 100, t: 0, claim: 0 };
  n.t++;
  const mode = modeNow(w), idm = !!w.view.ui.idMode;
  const real = () => '1Z999AA10' + String(++n.real).padStart(9, '0');
  const dims = () => { const k = n.photo++; return { w: 800 - 4 * (k % 40), h: 300 + 4 * Math.floor(k / 40) }; };
  const item = () => 'WIDGET Q' + (++n.item);
  const live = liveRows(w).filter(x => x.sh === w.sh), rows = live.filter(x => !/^(sep|pre:)/.test(x.m.tag)), cards = w.view.cards, ui = w.view.ui;
  const oldMine = rows.filter(x => /^box:/.test(x.m.tag) && !w.calm.has(x.m.tag.slice(4)) && x.sh.disp(x.r, 8) !== G6.shownDay(w.day));
  const filled = rows.filter(x => !/^empty:/.test(x.m.tag)), empties = rows.filter(x => /^empty:/.test(x.m.tag));
  const myRows = filled.filter(x => /^box:/.test(x.m.tag));
  // CALM boxes (some of them): the office never edits, cuts, copies or clears their rows (others' inserts and deletes
  // still shift them), so the liveness invariants (live-bound, live-photos, bind, purge) have boxes to judge
  const isCalm = x => /^box:/.test(x.m.tag) && w.calm.has(x.m.tag.slice(4));
  const wild = filled.filter(x => !isCalm(x)), wildMine = wild.filter(x => /^box:/.test(x.m.tag));
  const dlg = R.chance(0.7), twice = () => R.chance(0.12);   // (twice: a double tap)
  const myCards = cards.filter(c => entOfCard(w, c.id)), inSheet = myCards.filter(c => c.row), ownCards = cards.filter(c => w.boxes.has(c.id)), own = ownCards.filter(c => c.row);
  const ready = ownCards.filter(c => !c.row && c.view === 'ready'), dirty = inSheet.filter(c => c.view === 'dirty'), gone = ownCards.filter(c => c.st === 'gone');
  const checkC = myCards.filter(c => c.st === 'check'), dupC = myCards.filter(c => c.st === 'dup' && c.dups.some(r => r.cells)), hintC = myCards.filter(c => c.hint && c.st === 'gone');
  const attachable = myCards.filter(c => (c.st === 'gone' && c.waits) || (c.st === 'legacy' && c.waits) || c.mayBeIn || (c.st === 'typed' && c.why));
  const typedC = myCards.filter(c => c.st === 'typed' && !c.why);
  const orphan = own.some(c => !filled.some(x => x.m.tag === 'box:' + c.id));   // a card in the sheet whose row is gone
  const ownWild = own.filter(c => !w.calm.has(c.id)), own0 = own;
  const upOf = x => filled.slice(0, filled.indexOf(x)).filter(z => !isCalm(z)).pop();   // (the row above it that is not a calm box's)
  if (!w.focus || w.focus.until <= n.t) { const pool = ownCards.filter(c => (c.row || c.sendTry) && !w.calm.has(c.id)); w.focus = pool.length && R.chance(0.75) ? { id: R.pick(pool).id, until: n.t + 6 + R.int(10) } : null; }
  const fCard = w.focus && cards.find(c => c.id === w.focus.id), fRow = fCard && filled.find(x => x.m.tag === 'box:' + fCard.id);
  const fCells = fCard && (fRow ? cellsAt(fRow.sh, fRow.r) : fCard.sent);
  const pickCard = list => (fCard && list.includes(fCard) && R.chance(0.7) ? fCard : R.pick(list));
  const like = (src, twinOk) => {
    const c = src.slice(0, 7).map(v => String(v == null ? '' : v)), it = item();
    if (twinOk && w.cfg.twins && R.chance(0.4)) return { cells: c, item: it };   // FUZZ_TWINS: the very same cells, its tracking number too
    if (isReal(c[1])) c[1] = real();
    if (!c[0]) c[0] = R.pick(CUST);
    c[2] = '1'; c[5] = 'NO INVOICE';
    if (!R.chance(0.3)) c[3] = String(++n.weight);
    c[6] = it + ' (1 TOTAL)';
    return { cells: c, item: it };
  };
  const brandNew = weak => {
    const kind = weak ? R.weighted([['vendor', 5], ['bol', 3]]) : R.weighted([['real', 3], ['vendor', 4], ['bol', 3]]), trk = kind === 'real' ? real() : kind === 'vendor' ? R.pick(VENDORS) : R.pick(BOLS), it = item();
    return { cells: [R.pick(CUST), trk, '1', String(++n.weight), kind === 'real' ? 'UPS' : /ESTES/.test(trk) ? 'ESTES' : /ABC/.test(trk) ? 'ABC' : 'XPO', 'NO INVOICE', it + ' (1 TOTAL)'], item: it };
  };
  const cellsLike = twinOk => {
    const src = fCells && R.chance(0.6) ? fCells : filled.length && R.chance(0.6) ? (x => cellsAt(x.sh, x.r))(R.pick(myRows.length && R.chance(0.6) ? myRows : filled)) : null;
    return src ? like(src, twinOk) : brandNew(false);
  };
  const pickRow = (list = wild) => {
    if (!list.length) return null;
    if (fRow && list.includes(fRow) && R.chance(0.5)) return fRow;
    if (fRow && R.chance(0.3) && list.includes(fRow)) return list[list.indexOf(fRow) + (R.chance(0.5) ? 1 : -1)] || list[list.length - 1];
    if (R.chance(0.3)) return list[list.length - 1];
    return R.pick(wildMine.length && R.chance(0.6) ? wildMine : list);
  };
  const boxId = () => 'box' + pad(++n.box);
  const boxOp = (id, c) => { const d1 = dims(), d2 = dims(); return { op: 'newBox', id, cells: c.cells, photos: [{ pid: id + 'p0', w: d1.w, h: d1.h, kind: 'label' }, { pid: id + 'p1', w: d2.w, h: d2.h, kind: 'item', item: c.item }] }; };
  const otherOp = (cells, photos, v39) => {
    const id = 'oth' + pad(++n.other), ph = [];
    if (photos) { const d = dims(); ph.push({ pid: id + 'p0', w: d.w, h: d.h, label: 'LABEL 1' }); if (R.chance(0.5)) { const e = dims(); ph.push({ pid: id + 'p1', w: e.w, h: e.h, label: 'INSIDE 1' }); } }
    return { op: 'otherAppend', id, cells, photos: ph, v39: !!v39 };
  };
  const typedOp = cells => ({ op: 'typeNew', id: 'h' + (++n.hand), cells });
  const typed = () => ({ id: 'h' + (++n.hand), cells: cellsLike(true).cells });
  const typeOver = x => {                              // a field or two fixed by hand; customer and tracking fixed in place; or most of the row typed again
    const cur = cellsAt(x.sh, x.r), set = {}, how = R.weighted([['one', 5], ['two', 3], ['who', 2], ['many', 2]]);
    const val = c => c === 1 ? R.pick(CUST.filter(v => v !== caps(cur[0])).concat(['DORA DIAZ ' + (++n.weight)])) : c === 2 ? (isReal(cur[1]) || R.chance(0.5) ? real() : R.pick(VENDORS.concat(BOLS).filter(v => v !== caps(cur[1]))))
      : c === 3 ? '2' : c === 4 ? String(++n.weight) : c === 5 ? R.pick(['FEDEX', 'DHL']) : c === 6 ? 'INVOICE INCLUDED' : item() + ' (1 TOTAL)';
    const cols = how === 'one' ? [R.pick([4, 4, 7, 1, 2, 5, 6])] : how === 'two' ? R.pick([[4, 7], [1, 4], [2, 4], [4, 6]]) : how === 'who' ? [1, 2] : [1, 2, 3, 4, 5, 6, 7].filter(() => R.chance(0.7));
    for (const c of cols.length ? cols : [4]) set[c] = val(c);
    return { op: 'typeOver', ent: x.m.tag, set };
  };
  const editOp = c => {
    const f = R.weighted([['weight', 4], ['contents', 3], ['customer', 2], ['tracking', 1]]);
    const value = f === 'weight' ? String(++n.weight) : f === 'contents' ? item() + ' (1 TOTAL)' : f === 'customer' ? 'EDNA EDIT ' + (++n.weight) : (isReal(c.c[1]) ? real() : R.pick(VENDORS.concat(BOLS)));
    return { op: 'edit', ent: entOfCard(w, c.id), field: f, value };
  };
  const photoOp = c => { const d = dims(); return { op: 'addPhoto', ent: entOfCard(w, c.id), photo: { pid: c.id.slice(0, 12) + 'x' + n.photo, w: d.w, h: d.h, kind: 'item', item: item() } }; };
  const cutOp = x => ({ op: 'cutCells', ent: x.m.tag, to: R.chance(0.75) || filled.length < 2 ? '@free' : R.pick(filled.filter(y => y !== x)).m.tag, gap: R.int(2), cols: R.chance(0.8) ? 8 : 7 });
  const copyOp = x => {
    const other = x.sh.disp(x.r, 8) && x.sh.disp(x.r, 8) !== G6.shownDay(w.day), tmpl = R.chance(other ? 0.8 : 0.5);
    const set = tmpl ? (R.chance(0.5) ? { 4: String(++n.weight), 7: item() + ' (1 TOTAL)' } : { 2: real(), 4: String(++n.weight) }) : null;
    if (set && other) set[8] = w.day;                 // (yesterday's row as today's template: its date typed over)
    return { op: 'copyRow', ent: x.m.tag, where: other ? 'end' : R.chance(0.6) ? 'below' : 'end', template: set ? { id: 'h' + (++n.hand), set } : null };
  };
  const office = (shiftOnly) => {                      // (also what "race" / "raceLock" slip in)
    const k = shiftOnly ? R.weighted([['insertRow', 5], ['deleteRow', 4]]) : R.weighted([['insertRow', 4], ['deleteRow', 4], ['typeOver', 4], ['clearRow', 1], ['retypeRow', 2]]), x = pickRow();
    if (!x) return { op: 'insertRow', at: '@first', where: 'above', typed: null };
    if (k === 'retypeRow') return { op: 'retypeRow', ent: x.m.tag, typed: { id: 'h' + (++n.hand), cells: (R.chance(0.6) ? like(cellsAt(x.sh, x.r), false) : brandNew(false)).cells } };
    return k === 'typeOver' ? typeOver(x) : k === 'clearRow' ? { op: 'clearRow', ent: x.m.tag } : k === 'deleteRow' ? { op: 'deleteRow', ent: (shiftOnly && R.chance(0.6) && filled[filled.indexOf(x) - 1] || x).m.tag }
      : { op: 'insertRow', at: x.m.tag, where: R.pick(['above', 'above', 'below']), typed: R.chance(0.4) ? typed() : null };
  };

  /* Stories: a few operations in a row about one box, the kinds of chain the reviews' and stage 1's confirmed bugs needed.
     One step in five something else happens in between. */
  const S = w.story || (w.story = { q: [], ctx: {} });
  const R10 = new Set(['attach-race', 'purge-after-edit', 'bol-pallet-retype', 'lost-append-retype', 'clear-retype-own', 'cut-hint-attach', 'copy-keep', 'clear-retype-write', 'cut-onto-write', 'retype-own-write', 'upload-race-photo', 'rollback', 'wait-setup', 'typed-shot-during-check']);   // (round 8's chains: twice as often)
  const cCard = () => S.ctx.box && cards.find(c => c.id === S.ctx.box), cRow = () => S.ctx.box && filled.find(x => x.m.tag === 'box:' + S.ctx.box);
  const cEmpty = () => S.ctx.box && empties.find(x => x.m.was === 'box:' + S.ctx.box);
  const storyStep = d => {
    switch (d.s) {
      case 'pickOwn': {
        const own = d.calmOk ? own0 : ownWild;          // (never a calm box, unless the story only shifts its row or acts on its card)
        const lastOwn = own.filter(c => filled.length && filled[filled.length - 1].m.tag === 'box:' + c.id), weak = own.filter(c => !isReal(c.c[1])), strong = own.filter(c => isReal(c.c[1]));
        const linked = own.filter(c => c.linked && c.st === 'ok' && (!d.weak || !isReal(c.c[1])));
        const pool = d.linked && linked.length ? linked : d.weak && weak.length ? weak : d.strong && strong.length ? strong : own;
        if (d.linked && linked.length) { const c = R.pick(linked); S.ctx = { box: c.id, cells: c.sent }; return null; }
        const c = d.last && lastOwn.length && R.chance(0.7) ? lastOwn[0] : weak.length && R.chance(0.6) && !d.strong ? R.pick(weak) : pool.length ? R.pick(pool) : null;
        if (!c) S.q.length = 0; else S.ctx = { box: c.id, cells: c.sent };
        return null;
      }
      case 'fresh': { const c = [R.pick(CUST), real(), '1', String(++n.weight), 'UPS', 'NO INVOICE', item() + ' (1 TOTAL)']; S.ctx = { dup: c }; return R.chance(0.6) ? otherOp(c, false, false) : typedOp(c); }
      case 'dupBox': { if (!S.ctx.dup) return null; const id = boxId(), it = item(); S.ctx.box = id; return boxOp(id, { cells: [S.ctx.dup[0], S.ctx.dup[1], '1', String(++n.weight), 'UPS', 'NO INVOICE', it + ' (1 TOTAL)'], item: it }); }
      case 'newBox': { const id = boxId(); if (d.calm) w.calm.add(id); const c = d.bol ? (t => ({ cells: [R.pick(CUST), t, '1', String(++n.weight), /ESTES/.test(t) ? 'ESTES' : 'XPO', 'NO INVOICE', ''], item: item() }))(R.pick(BOLS)) : d.weak ? (fCells && !isReal(fCells[1]) && R.chance(0.5) ? like(fCells, false) : brandNew(true)) : d.strong ? { cells: [R.pick(CUST), real(), '1', String(++n.weight), 'UPS', 'NO INVOICE', ''], item: item() } : cellsLike(false); if (d.strong || d.bol) c.cells[6] = c.item + ' (1 TOTAL)'; S.ctx = { box: id, cells: c.cells }; return boxOp(id, c); }
      case 'send': { const c = cCard(); return c && !c.row && c.view === 'ready' ? { op: 'send', ent: 'box:' + c.id, dlg: true, twice: twice() } : null; }
      case 'shiftAbove': {
        const top = ui.plan && ui.plan.dupes.length ? Math.min(...ui.plan.dupes.map(x => x.row)) : (cRow() || {}).r; if (!top) return null;
        const above = filled.filter(x => x.r < top);
        return above.length && R.chance(0.5) ? { op: 'deleteRow', ent: R.pick(above).m.tag } : { op: 'insertRow', at: '@first', where: 'above', typed: R.chance(0.3) ? typed() : null };
      }
      case 'shiftNear': {
        const x = cRow(); if (!x) return null;
        const up = upOf(x), how = R.weighted([['blank', 2], ['typed', 5], ['del', up ? 3 : 0]]);
        return how === 'del' ? { op: 'deleteRow', ent: up.m.tag } : { op: 'insertRow', at: x.m.tag, where: 'above', typed: how === 'typed' ? { id: 'h' + (++n.hand), cells: like(cellsAt(x.sh, x.r), true).cells } : null };
      }
      case 'adopt': { const i = ui.plan ? ui.plan.dupes.findIndex(x => x.id === S.ctx.box && x.adopt) : -1; return i >= 0 ? { op: 'planAdopt', i } : null; }
      case 'delRow': { const x = cRow(); return x ? { op: R.chance(0.3) ? 'clearRow' : 'deleteRow', ent: x.m.tag } : null; }
      case 'clearOwn': { const x = cRow(); return x ? { op: 'clearRow', ent: x.m.tag } : null; }
      case 'typeInto': { const x = cEmpty() || (empties.length ? R.pick(empties) : null); return x ? { op: 'typeInto', at: x.m.tag, typed: { id: 'h' + (++n.hand), cells: R.chance(0.5) && S.ctx.cells ? like(S.ctx.cells, false).cells : brandNew(false).cells } } : null; }
      case 'retypeOwn': { const x = cRow(); return x ? { op: 'retypeRow', ent: x.m.tag, typed: { id: 'h' + (++n.hand), cells: (d.same || R.chance(0.7) ? like(cellsAt(x.sh, x.r), false) : brandNew(false)).cells } } : null; }   // (same: another pallet of the same delivery)
      case 'cutOnto': { const x = cRow(), same = x && filled.filter(z => z !== x && alnum(cellsAt(z.sh, z.r)[1]) === alnum(cellsAt(x.sh, x.r)[1])), y = x && (same.length && R.chance(0.6) ? R.pick(same) : R.pick(filled.filter(z => z !== x))); return y ? { op: 'cutCells', ent: y.m.tag, to: x.m.tag, cols: R.chance(0.7) ? 8 : 7 } : null; }
      case 'cutOwn': { const x = cRow(); return x ? Object.assign(cutOp(x), { to: '@free' }) : null; }
      case 'copyOwn': { const x = cRow(); return x ? copyOp(x) : null; }
      case 'sync': return d.maybe && R.chance(0.5) ? null : { op: 'sync' };
      case 'similar': { const src = (cCard() || {}).sent || S.ctx.cells; if (!src) return null; if (d.twin) return typedOp(src.slice(0, 7).map(String)); const c = like(src, true).cells; return R.chance(0.55) ? otherOp(c, d.photos || R.chance(0.4), R.chance(0.2)) : typedOp(c); }
      case 'typeOverOwn': { const x = cRow(); return x ? typeOver(x) : null; }
      case 'edit': { const c = cCard(); return c && (c.row || d.unsent) ? editOp(c) : null; }
      case 'update': { const c = cCard(); return c && c.row ? { op: 'update', ent: 'box:' + c.id, dlg, twice: twice() } : null; }
      case 'addPhoto': { const c = cCard(); return c && c.row ? photoOp(c) : null; }
      case 'insFirst': return filled.length ? { op: 'insertRow', at: '@first', where: 'above', typed: null } : null;
      case 'resend': { const c = cCard(); return c && c.st === 'gone' ? { op: 'resend', ent: 'box:' + c.id, dlg: true, twice: twice() } : null; }
      case 'resendOrSend': { const c = cCard(); if (!c) return null; if (c.st === 'gone' && R.chance(0.6)) return { op: 'resend', ent: 'box:' + c.id, dlg: true }; if (!c.row && c.view === 'ready') return { op: 'send', ent: 'box:' + c.id, dlg: true }; return R.chance(0.5) && c.row ? photoOp(c) : { op: 'sync' }; }
      case 'hint': { const c = cCard(); return c && c.hint ? { op: 'attachHint', ent: 'box:' + c.id, dlg: true, twice: twice() } : null; }
      case 'attach': { const c = cCard(); return c && (c.st === 'gone' || c.st === 'legacy' || c.mayBeIn) ? { op: 'attachOpen', ent: 'box:' + c.id } : null; }
      case 'attachRow': return ui.attach && !ui.attach.loading && ui.attach.rows.length ? { op: 'attachRow', i: R.chance(0.7) ? 0 : R.int(4), dlg: true, twice: twice() } : null;
      case 'keep': { const c = cCard(); return c && c.dups.some(r => r.cells) ? { op: 'keep', ent: 'box:' + c.id, i: R.int(3), twice: twice() } : null; }
      case 'still': { const c = cCard(); return c && c.st === 'check' ? { op: R.chance(0.65) ? 'still' : 'notThis', ent: 'box:' + c.id, twice: twice() } : null; }
      case 'sort': return filled.length > 1 ? { op: 'sortRows', by: R.pick([0, 1, 3]), part: R.chance(0.6) } : null;
      case 'codePaste': { const x = cRow(), y = filled.find(z => z !== x && z.sh.get(z.r, ID_COL)); return x && y ? { op: 'codeCell', ent: R.chance(0.5) ? x.m.tag : y.m.tag, how: 'paste', from: R.chance(0.5) ? y.m.tag : x.m.tag } : null; }
      case 'dateOwn': { const x = cRow(); return x ? { op: 'dateChange', ent: x.m.tag, days: -1 } : null; }
      case 'backend': return { op: 'backend', to: d.to };
      case 'otherClaimOwn': { const x = cRow(); return x ? { op: 'otherClaim', ent: x.m.tag, id: 'oc' + pad(++n.claim) + 'x', photo: Object.assign({ pid: 'oc' + n.claim + 'p' }, dims()) } : null; }
      case 'typeOverTyped': { const x = filled.find(y => typedC.some(c => entOfCard(w, c.id) === y.m.tag)); return x ? typeOver(x) : null; }
      case 'shotTyped': { const c = typedC.length ? R.pick(typedC) : myCards.find(x => x.st === 'typed'); if (!c || !w.net.held.length) return null; const d = dims(); return { op: 'shotDuringSync', ent: entOfCard(w, c.id), photo: { pid: c.id.slice(0, 12) + 'y' + n.photo, w: d.w, h: d.h, kind: 'item', item: item() } }; }
      case 'typedPhoto': { const c = typedC.length ? R.pick(typedC) : null; return c ? photoOp(c) : null; }
      case 'arm': return { op: 'arm', what: d.what, on: d.on };
      case 'raceUp': { const x = cRow(); if (!x) return null; const up = upOf(x); return { op: 'raceUpload', act: up && R.chance(0.5) ? { op: 'deleteRow', ent: up.m.tag } : { op: 'insertRow', at: x.m.tag, where: 'above', typed: R.chance(0.5) ? typed() : null } }; }
      case 'online': return w.net.offline ? { op: 'online' } : null;
      case 'syncHold': return w.net.held.length || w.net.offline ? null : { op: 'syncHold' };
      case 'release': return w.net.held.length ? { op: 'release' } : null;
      case 'checkpoint': return d.maybe && R.chance(0.5) ? null : { op: 'checkpoint' };
      case 'typedLike': { const src = (cCard() || {}).sent || S.ctx.cells; if (!src) return null; const c = src.slice(0, 7).map(String), it = item(); if (isReal(c[1]) && R.chance(0.5)) c[1] = real(); c[3] = String(++n.weight); c[6] = it + ' (1 TOTAL)'; const o = typedOp(c); S.ctx.typed = o.id; return o; }   // (typed by hand: the same delivery's next pallet, or one like it)
      case 'purge': return w.nPurge < 1 ? { op: 'purge' } : null;
      case 'removePhoto': { const c = cCard(); return c && c.photos.some(p => w.shot.has(p) && !w.removed.has(p)) ? { op: 'removePhoto', ent: 'box:' + c.id, i: R.int(4) } : null; }
      // a row of the open Attach list changes in the sheet before the operator taps it (retyped, or a field fixed)
      case 'raceListed': {
        const A = ui.attach; if (!A || A.loading || !A.rows.length) return null;
        // (mostly a row of a vendor's or a freight delivery: its next pallet, same customer and tracking, is the easy mix-up)
        const mine = S.ctx.typed && A.rows.find(q => { const y = liveRows(w).find(z => z.sh === w.sh && z.r === q.row); return y && y.m.tag === 'hand:' + S.ctx.typed; });   // (the pallet typed for this story, mostly)
        const weakR = A.rows.filter(q => !isReal(q.cells[1]) && q.cells[1]), r = mine && R.chance(0.6) ? mine : weakR.length && R.chance(0.7) ? R.pick(weakR) : R.pick(A.rows);
        const x = liveRows(w).find(y => y.sh === w.sh && y.r === r.row); if (!x || /^(sep|empty|pre:)/.test(x.m.tag)) return null;
        S.ctx.raced = r.row;
        if (R.chance(0.3)) return typeOver(x);
        const cur = cellsAt(x.sh, x.r), it = item(), pallet = !isReal(cur[1]) && R.chance(0.7);   // another pallet: same A and B, its own weight and contents
        return { op: 'retypeRow', ent: x.m.tag, typed: { id: 'h' + (++n.hand), cells: pallet ? [cur[0], cur[1], '1', String(++n.weight), cur[4], 'NO INVOICE', it + ' (1 TOTAL)'] : like(cur, false).cells } };
      }
      case 'attachRaced': return ui.attach && !ui.attach.loading && ui.attach.rows.length && S.ctx.raced ? { op: 'attachRow', i: 0, row: S.ctx.raced, dlg: true, twice: twice() } : null;
    }
    return null;
  };
  const stories = [
    [3, 'fresh-dup-adopt', () => [{ s: 'fresh' }, { s: 'dupBox' }, { s: 'send' }, { s: 'shiftAbove' }, { s: 'adopt' }, { s: 'sync' }]],
    [own.length ? 3 : 0, 'del-similar', () => [{ s: 'pickOwn', last: true }, { s: 'delRow' }, { s: 'sync', maybe: true }, { s: 'similar' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'sync' }]],
    [3, 'lost-append-shift', () => [{ s: 'arm', what: R.pick(['lose', 'loseOffline']), on: 'append' }, { s: 'newBox' }, { s: 'send' }, { s: R.pick(['shiftNear', 'typeOverOwn', 'shiftAbove']) }, { s: 'online' }, { s: 'sync' }, { s: 'sync' }]],
    [2, 'lost-save-similar', () => [{ s: 'arm', what: R.pick(['offlineAfter', 'offlineAfter', 'loseOffline']), on: R.pick(['append', 'photosId']) }, { s: 'newBox', weak: true }, { s: 'send' }, { s: 'similar', photos: true }, { s: 'delRow' }, { s: 'online' }, { s: 'sync' }, { s: 'sync' }]],
    [1, 'held-check-send', () => [{ s: 'syncHold' }, { s: 'newBox', weak: R.chance(0.6) }, { s: 'send' }, { s: 'release' }, { s: 'sync' }]],
    [own.length ? 3 : 0, 'edit-shift-update', () => [{ s: 'pickOwn', calmOk: true }, { s: 'edit' }, { s: 'shiftNear' }, { s: 'update' }, { s: 'still' }]],
    [own.length ? 2 : 0, 'shift-photo', () => [{ s: 'pickOwn', calmOk: true }, { s: 'shiftNear' }, { s: 'addPhoto' }, { s: 'sync' }]],
    [own.length && mode === 'v11' ? 2 : 0, 'upload-race-photo', () => [{ s: 'pickOwn', calmOk: true }, { s: 'raceUp' }, { s: 'addPhoto' }, { s: 'sync' }]],
    [own.length ? 2 : 0, 'typeover-still-edit', () => [{ s: 'pickOwn' }, { s: 'typeOverOwn' }, { s: 'sync', maybe: true }, { s: 'still' }, { s: 'edit' }, { s: 'update' }]],
    [own.length ? 2 : 0, 'del-resend', () => [{ s: 'pickOwn' }, { s: 'delRow' }, { s: 'insFirst' }, { s: 'sync' }, { s: 'resend' }, { s: 'sync' }]],
    // round 8: an emptied row typed again with another delivery (its old code stays), then the box finds "its" row again
    [2, 'lost-append-retype', () => [R.chance(0.5) ? { s: 'arm', what: 'lose', on: 'append' } : { s: 'arm', what: 'offlineAfter', on: 'append' }, { s: 'newBox', weak: R.chance(0.4) }, { s: 'send' }, { s: 'clearOwn' }, { s: 'online' }, { s: 'sync', maybe: true }, { s: 'typeInto' }, { s: 'resendOrSend' }, { s: 'sync' }, { s: 'sync' }]],
    [own.length ? 3 : 0, 'clear-retype-own', () => [{ s: 'pickOwn' }, { s: 'clearOwn' }, { s: 'sync' }, { s: 'typeInto' }, { s: 'resendOrSend' }, { s: 'sync' }]],
    // A:H cut and pasted lower (the code stays behind): GONE with a hint; meanwhile the emptied row typed again or a shift
    [own.length ? 3 : 0, 'cut-hint-attach', () => [{ s: 'pickOwn', weak: true }, { s: 'addPhoto' }, { s: 'cutOwn' }, { s: 'sync' }, { s: R.pick(['typeInto', 'shiftAbove', 'sync']) }, { s: 'hint' }, { s: 'attach' }, { s: 'attachRow' }, { s: 'sync' }]],
    // a whole row copied (as is, or as a template typed over): DUP, then Keep
    [own.length ? 3 : 0, 'copy-keep', () => [{ s: 'pickOwn' }, { s: 'copyOwn' }, { s: R.pick(['addPhoto', 'edit']) }, { s: 'update' }, { s: 'sync' }, { s: 'keep' }, { s: 'sync' }, { s: 'addPhoto' }]],
    // the day sorted (whole rows or A:H only), then the boxes checked
    [own.length > 1 ? 2 : 0, 'sort-check', () => [{ s: 'pickOwn' }, { s: 'addPhoto' }, { s: 'sort' }, { s: 'sync' }, { s: R.pick(['still', 'addPhoto', 'edit']) }, { s: 'sync' }, { s: 'attach' }, { s: 'attachRow' }]],
    // a box whose photos are saved (nothing waits): its row emptied and another delivery typed in, or another record cut onto
    // it, or the day sorted A:H; the sheet check comes; then a new photo or a change on the card
    [own.length ? 3 : 0, 'clear-retype-write', () => [{ s: 'pickOwn', linked: true }, { s: 'clearOwn' }, { s: 'sync', maybe: true }, { s: 'typeInto' }, { s: 'sync', maybe: true }, { s: R.pick(['addPhoto', 'addPhoto', 'edit']) }, { s: 'update' }, { s: 'sync' }]],
    [own.length && filled.length > 1 ? 2 : 0, 'cut-onto-write', () => [{ s: 'pickOwn', linked: true }, { s: 'cutOnto' }, { s: 'sync', maybe: true }, { s: 'addPhoto' }, { s: 'sync' }]],
    [own.length ? 3 : 0, 'retype-own-write', () => [{ s: 'pickOwn', linked: true, weak: R.chance(0.8) }, { s: 'retypeOwn', same: R.chance(0.85) }, { s: R.pick(['addPhoto', 'addPhoto', 'edit']) }, { s: 'update' }, { s: 'sync' }, { s: 'still' }, { s: 'sync' }]],
    [own.length > 1 ? 1 : 0, 'sort-then-photo', () => [{ s: 'pickOwn', linked: true }, { s: 'sort' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'sync' }]],
    [own.length ? 1 : 0, 'code-paste', () => [{ s: 'pickOwn' }, { s: 'codePaste' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'keep' }, { s: 'sync' }]],
    [own.length ? 1 : 0, 'date-move', () => [{ s: 'pickOwn' }, { s: 'dateOwn' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'sync' }]],
    // backend switches: a rollback with a hand-emptied coded row reused by v10, then the upgrade back
    [mode === 'v11' && own.length ? 2 : 0, 'rollback', () => [{ s: 'pickOwn', last: true }, { s: 'backend', to: 'rollback' }, { s: 'clearOwn' }, { s: 'newBox', strong: R.chance(0.6) }, { s: 'send' }, { s: 'backend', to: 'upgrade' }, { s: 'sync' }, { s: 'sync' }]],
    // sent below box codes (WAIT), setup(), and the other phone's typed card of that row gets a photo first
    [mode !== 'v11' ? 3 : 0, 'wait-setup', () => [{ s: 'newBox', strong: R.chance(0.6) }, { s: 'send' }, { s: 'addPhoto' }, ...(mode === 'v10' ? [{ s: 'backend', to: 'upgrade' }] : []), { s: 'backend', to: 'setup' }, ...(R.chance(0.5) ? [{ s: 'otherClaimOwn' }] : []), { s: 'sync' }, { s: 'attach' }, { s: 'attachRow' }, { s: 'sync' }]],
    // a typed row's card gets a photo (it is attached first)
    [2, 'typed-photo', () => [{ s: 'fresh' }, { s: 'sync' }, { s: 'typedPhoto' }, { s: 'sync' }]],
    // a box nobody in the office touches (calm): sent, a photo, a field fixed on the card and Update, the sheet checked
    [6, 'normal-day', () => [{ s: 'newBox', calm: true, strong: R.chance(0.4), weak: R.chance(0.4) }, { s: 'send' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'sync' }, { s: 'edit' }, { s: 'update' }, { s: 'sync' }, { s: 'checkpoint', maybe: true }]],
    // a field fixed by hand in the sheet, another on the card, Update (the hand fix must stay)
    [ownWild.length ? 2 : 0, 'handfix-update', () => [{ s: 'pickOwn', linked: true }, { s: 'typeOverOwn' }, { s: 'sync', maybe: true }, { s: 'edit' }, { s: 'update' }, { s: 'still' }, { s: 'update' }, { s: 'sync' }]],
    // the Attach list is open; a row of it is retyped (or a field fixed) in the sheet; the operator taps that row
    // (the card offers Attach only while something of the box waits: a photo or a change first)
    [ownWild.length ? 4 : 0, 'attach-race', () => [{ s: 'pickOwn', weak: R.chance(0.6) }, { s: R.pick(['clearOwn', 'cutOwn', 'delRow']) }, { s: 'typedLike' }, { s: 'sync' }, { s: R.pick(['addPhoto', 'edit']) }, { s: 'sync' }, { s: 'attach' }, { s: 'raceListed' }, { s: 'attachRaced' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'sync' }]],
    // moved by hand as cells, attached again (hint or list), then a week later the purge (stage-1 attach_purge)
    [ownWild.length ? 2 : 0, 'attach-purge', () => [{ s: 'pickOwn', linked: true }, { s: 'cutOwn' }, { s: 'sync' }, { s: 'edit' }, { s: 'sync' }, { s: R.pick(['hint', 'attach']) }, { s: 'attachRow' }, { s: 'sync' }, { s: 'purge' }]],
    // a box whose photos are saved loses its row (deleted, retyped), is copied, or nothing happens; a week later the purge
    [ownWild.length ? 3 : 0, 'purge-after-edit', () => [{ s: 'pickOwn', linked: true }, { s: R.pick(['delRow', 'retypeOwn', 'copyOwn', 'clearOwn', 'sync']) }, { s: 'sync' }, { s: 'purge' }]],
    // a photo removed from a saved box, then its row deleted and "Send as a new row" (stage-1 resend_removed)
    [ownWild.length ? 2 : 0, 'remove-resend', () => [{ s: 'pickOwn', linked: true }, { s: 'removePhoto' }, { s: 'sync' }, { s: 'delRow' }, { s: 'sync' }, { s: 'resend' }, { s: 'sync' }]],
    // a photo save whose answer is lost, then that photo removed (stage-1 photo_lost_removed)
    [ownWild.length ? 2 : 0, 'remove-lost-save', () => [{ s: 'pickOwn' }, { s: 'arm', what: R.pick(['lose', 'loseOffline']), on: 'photosId' }, { s: 'addPhoto' }, { s: 'removePhoto' }, { s: 'online' }, { s: 'sync' }, { s: 'checkpoint' }]],
    // a send's answer lost (below codes too), a correction typed on the card, Send again, "mark as sent" (stage-1 wait_mark_edit)
    [2, 'lost-send-edit-mark', () => [{ s: 'arm', what: 'lose', on: 'append' }, { s: 'newBox', strong: true }, { s: 'send' }, { s: 'edit', unsent: true }, { s: 'send' }, { s: 'adopt' }, { s: 'sync' }, { s: 'checkpoint', maybe: true }]],
    // a pallet of a freight delivery (BOL / PRO) in the sheet, its photos saved; the office types the delivery's next pallet
    // over its row (same customer and BOL) and the operator adds a photo before the next sheet check
    [mode === 'v11' ? 3 : 0, 'bol-pallet-retype', () => [{ s: 'newBox', bol: true }, { s: 'send' }, { s: 'sync' }, { s: 'retypeOwn', same: true }, { s: 'addPhoto' }, { s: 'sync' }, { s: 'still' }, { s: 'addPhoto' }]],   // (a photo save carries no read of the row before it: the backend's gate alone decides)
    [2, 'typed-shot-during-check', () => [{ s: 'fresh' }, { s: 'sync' }, { s: 'typeOverTyped' }, { s: 'syncHold' }, { s: 'shotTyped' }, { s: 'sync' }]],
    [own.length && w.cfg.twins ? 3 : 0, 'twins', () => [{ s: 'pickOwn' }, { s: 'similar', twin: true }, { s: 'sync' }, { s: 'delRow' }, { s: 'sync' }, { s: 'addPhoto' }, { s: 'sync' }]],
  ];
  if (!S.q.length && R.chance(0.45)) { const [nm, f] = R.weighted(stories.filter(([wt]) => wt > 0).map(([wt, nm, f]) => [[nm, f], (R10.has(nm) ? 2 : 1) * wt])); S.q = f(); w.stats.stories[nm] = (w.stats.stories[nm] || 0) + 1; }
  if (S.q.length && R.chance(0.8)) while (S.q.length) { const o = storyStep(S.q.shift()); if (o) return o; }

  // Otherwise: anything that can happen now.
  const table = [
    ['newBox', ownCards.filter(c => !c.row).length >= 3 ? 1 : ownCards.length >= 12 ? 3 : 11],
    ['send', ready.length ? 10 : 0], ['barSend', ui.bar === 'send' ? 4 : 0], ['barUpdate', ui.bar === 'update' ? 3 : 0], ['barPhotos', ui.bar === 'photos' ? 4 : 0],
    ['sync', 14], ['foreground', 1], ['reload', 2], ['offline', w.net.offline ? 0 : 2], ['online', w.net.offline ? 6 : 0], ['nextDay', 0.6],
    ['edit', inSheet.length ? 5 : 0], ['editUnsent', ownCards.some(c => !c.row) ? 1.5 : 0], ['update', dirty.length ? 8 : 0], ['undo', inSheet.some(c => c.undo) ? 15 : 0], ['addPhoto', inSheet.length ? 5 : 0],
    ['resend', gone.length ? 10 : 0], ['planAdopt', ui.plan && ui.plan.dupes.some(d => d.adopt) ? 14 : 0], ['planSkip', ui.plan ? 4 : 0], ['planCancel', ui.plan ? 8 : 0],
    ['still', checkC.length ? 9 : 0], ['notThis', checkC.length ? 3 : 0], ['keep', dupC.length ? 9 : 0], ['attachHint', hintC.length ? 7 : 0],
    ['attachOpen', attachable.length ? 6 : 0], ['attachRow', ui.attach && !ui.attach.loading && ui.attach.rows.length ? 14 : 0], ['attachClose', ui.attach ? 2 : 0],
    ['deleteCard', myCards.length ? 1 : 0], ['arm', 4], ['race', wild.length ? 2 : 0], ['raceLock', wild.length ? (mode === 'v11' ? 2 : 0.7) : 0], ['raceUpload', mode === 'v11' && wild.length ? 2 : 0],
    ['syncHold', w.net.held.length || w.net.offline ? 0 : 1], ['release', w.net.held.length ? 8 : 0],
    ['otherAppend', 6], ['otherPhotos', filled.some(x => /^other:/.test(x.m.tag)) ? 2 : 0], ['otherClaim', mode === 'v11' && filled.some(x => !x.sh.get(x.r, ID_COL)) ? 1 : 0],
    ['insertRow', wild.length ? 6 : 0], ['insertFirst', filled.length && orphan ? 6 : 0], ['deleteRow', wild.length ? 6 : 0], ['typeOver', wild.length ? 7 : 0], ['typeNew', 5],
    ['typeInto', empties.length ? 6 : 0], ['retypeRow', wild.length ? 2 : 0], ['moveRow', wild.length && filled.length > 1 ? 2 : 0], ['cutRow', wild.length ? 1 : 0], ['cutCells', wild.length ? 2 : 0], ['copyRow', wild.length ? 2 : 0],
    ['copyOld', oldMine.length ? 3 : 0], ['shotDuringSync', w.net.held.length && inSheet.length ? 6 : 0],
    ['sortRows', filled.length > 2 ? 1 : 0], ['clearRow', wild.length ? 2 : 0], ['codeCell', wild.length ? 0.5 : 0], ['dateChange', wildMine.length ? 0.5 : 0],
    ['setup', mode === 'v11off' ? 2 : 0], ['upgrade', mode === 'v10' ? 1.5 : 0], ['rollback', mode === 'v11' ? 0.3 : 0],
    ['checkpoint', 4],
    ['purge', w.nPurge < 1 && inSheet.length ? 1 : 0], ['removePhoto', inSheet.some(c => c.photos.some(p => w.shot.has(p) && !w.removed.has(p))) ? 2 : 0],
  ];
  // a card of this phone has no row any more (deleted, cleared, or the app says so): often a row like it comes in next
  const lostOwn = own.filter(c => c.sent && (c.st === 'gone' || !filled.some(x => x.m.tag === 'box:' + c.id)));
  if (lostOwn.length && R.chance(0.25)) { const c = like(R.pick(lostOwn).sent, true).cells; return empties.length && R.chance(0.3) ? { op: 'typeInto', at: R.pick(empties).m.tag, typed: { id: 'h' + (++n.hand), cells: c } } : R.chance(0.5) ? otherOp(c, R.chance(0.5), false) : typedOp(c); }
  const k = R.weighted(table.filter(([, wt]) => wt > 0));
  switch (k) {
    case 'newBox': {
      const id = boxId(); if (R.chance(0.35)) w.calm.add(id);
      // sometimes the very package another phone or the office already logged (the repeat bar comes up)
      const dup = filled.filter(x => !/^box:/.test(x.m.tag) && isReal(cellsAt(x.sh, x.r)[1])), fresh = dup.filter(x => !cards.some(c => c.row === x.r) && !linksAt(w, x.sh, x.r).size);
      if (dup.length && R.chance(fresh.length ? 0.4 : 0.12)) { const x = R.pick(fresh.length ? fresh : dup), cur = cellsAt(x.sh, x.r), it = item(); return boxOp(id, { cells: [cur[0], cur[1], '1', String(++n.weight), cur[4] || 'UPS', 'NO INVOICE', it + ' (1 TOTAL)'], item: it }); }
      return boxOp(id, cellsLike(false));
    }
    case 'send': return { op: 'send', ent: 'box:' + pickCard(ready).id, dlg };
    case 'barSend': return { op: 'bar', want: 'send', dlg };
    case 'barUpdate': return { op: 'bar', want: 'update', dlg };
    case 'barPhotos': return { op: 'bar', want: 'photos' };
    case 'edit': return editOp(pickCard(inSheet.filter(x => w.boxes.has(x.id)).length && R.chance(0.8) ? inSheet.filter(x => w.boxes.has(x.id)) : inSheet));
    case 'editUnsent': return editOp(pickCard(ownCards.filter(c => !c.row)));   // (a correction on a card not in the sheet: before its send, or after a send whose answer was lost)
    case 'update': return { op: 'update', ent: entOfCard(w, pickCard(dirty).id), dlg };
    case 'undo': return { op: 'undo', ent: entOfCard(w, R.pick(inSheet.filter(c => c.undo)).id), dlg };
    case 'addPhoto': return photoOp(pickCard(inSheet.filter(x => w.boxes.has(x.id)).length && R.chance(0.75) ? inSheet.filter(x => w.boxes.has(x.id)) : inSheet));
    case 'resend': return { op: 'resend', ent: 'box:' + R.pick(gone).id, dlg };
    case 'planAdopt': { const i = ui.plan.dupes.map((d, j) => (d.adopt ? j : -1)).filter(j => j >= 0); return { op: 'planAdopt', i: R.pick(i) }; }
    case 'still': return { op: 'still', ent: entOfCard(w, pickCard(checkC).id) };
    case 'notThis': return { op: 'notThis', ent: entOfCard(w, pickCard(checkC).id) };
    case 'keep': return { op: 'keep', ent: entOfCard(w, pickCard(dupC).id), i: R.int(3) };
    case 'attachHint': return { op: 'attachHint', ent: entOfCard(w, pickCard(hintC).id), dlg };
    case 'attachOpen': return { op: 'attachOpen', ent: entOfCard(w, pickCard(attachable).id) };
    case 'attachRow': return { op: 'attachRow', i: R.chance(0.6) ? 0 : R.int(5), dlg };
    case 'attachClose': return { op: 'attachClose', ent: entOfCard(w, ui.attach.id) || '' };
    case 'deleteCard': return { op: 'deleteCard', ent: entOfCard(w, R.pick(myCards).id) };
    case 'arm': return { op: 'arm', what: R.weighted([['lose', 4], ['offlineAfter', 3], ['loseOffline', 3]]), on: R.weighted([['append', 4], ['photosId', 5], ['updateId', 2], ['claim', 2], ['locate', 1]]) };
    case 'race': return { op: 'race', on: R.weighted([['photosId', 4], ['updateId', 3], ['append', 2], ['claim', 2]]), act: office(false) };
    case 'raceUpload': return { op: 'raceUpload', act: office(true) };
    case 'raceLock': return { op: 'raceLock', on: mode === 'v11' ? R.weighted([['photosId', 4], ['updateId', 3], ['claim', 3], ['append', 2]]) : 'append', act: office(true) };
    case 'otherAppend': return otherOp(cellsLike(true).cells, R.chance(0.5), R.chance(0.25));
    case 'otherPhotos': { const x = R.pick(filled.filter(y => /^other:/.test(y.m.tag))), d = dims(); return { op: 'otherPhotos', ent: x.m.tag, photos: [{ pid: x.m.tag.slice(6) + 'x' + n.photo, w: d.w, h: d.h, label: 'INSIDE 9' }] }; }
    case 'otherClaim': { const x = R.pick(filled.filter(y => !y.sh.get(y.r, ID_COL))); return { op: 'otherClaim', ent: x.m.tag, id: 'oc' + pad(++n.claim) + 'x', photo: Object.assign({ pid: 'oc' + n.claim + 'p' }, dims()) }; }
    case 'insertRow': { const x = pickRow(); return { op: 'insertRow', at: R.chance(0.2) ? '@first' : x.m.tag, where: R.pick(['above', 'above', 'below']), typed: R.chance(0.4) ? typed() : null }; }
    case 'insertFirst': return { op: 'insertRow', at: '@first', where: 'above', typed: null };
    case 'deleteRow': return { op: 'deleteRow', ent: (R.chance(0.15) && empties.length ? R.pick(empties) : pickRow() || R.pick(rows)).m.tag };
    case 'typeOver': return typeOver(pickRow());
    case 'typeNew': { const c = cellsLike(true).cells; if (R.chance(0.12)) c[1] = ''; return typedOp(c); }   // (sometimes a row typed without a tracking number)
    case 'typeInto': { const x = R.pick(empties), src = x.m.was && filled.find(y => y.m.tag === x.m.was); return { op: 'typeInto', at: x.m.tag, typed: { id: 'h' + (++n.hand), cells: (R.chance(0.5) ? cellsLike(true) : brandNew(false)).cells } }; void src; }
    case 'retypeRow': { const x = pickRow(); return { op: 'retypeRow', ent: x.m.tag, typed: { id: 'h' + (++n.hand), cells: (R.chance(0.6) ? like(cellsAt(x.sh, x.r), false) : brandNew(false)).cells } }; }
    case 'moveRow': { const x = pickRow(), y = R.pick(filled.filter(z => z.obj !== x.obj)); return { op: 'moveRow', ent: x.m.tag, before: y.m.tag }; }
    case 'cutRow': { const x = pickRow(); return { op: 'cutRow', ent: x.m.tag, to: R.chance(0.8) || filled.length < 2 ? '@free' : R.pick(filled.filter(y => y !== x)).m.tag, gap: R.int(2) }; }
    case 'cutCells': return cutOp(pickRow());
    case 'copyRow': return copyOp(pickRow());
    case 'copyOld': return copyOp(R.pick(oldMine));
    case 'shotDuringSync': { const c = R.pick(inSheet.filter(x => x.imported).length && R.chance(0.6) ? inSheet.filter(x => x.imported) : inSheet), d = dims(); return { op: 'shotDuringSync', ent: entOfCard(w, c.id), photo: { pid: c.id.slice(0, 12) + 'y' + n.photo, w: d.w, h: d.h, kind: 'item', item: item() } }; }
    case 'sortRows': return { op: 'sortRows', by: R.pick([0, 1, 3]), part: R.chance(0.5) };
    case 'clearRow': return { op: 'clearRow', ent: pickRow().m.tag };
    case 'codeCell': { const x = pickRow(), y = R.pick(wild); return { op: 'codeCell', ent: x.m.tag, how: R.weighted([['clear', 3], ['paste', 4], ['junk', 1]]), from: y.m.tag }; }
    case 'dateChange': return { op: 'dateChange', ent: R.pick(wildMine).m.tag, days: R.chance(0.7) ? -1 : 1 };
    case 'removePhoto': { const l = inSheet.filter(c => c.photos.some(p => w.shot.has(p) && !w.removed.has(p))), c = pickCard(l); return { op: 'removePhoto', ent: entOfCard(w, c.id), i: R.int(4) }; }
    case 'setup': return { op: 'backend', to: 'setup' };
    case 'upgrade': return { op: 'backend', to: 'upgrade' };
    case 'rollback': return { op: 'backend', to: 'rollback' };
    default: return { op: k };                          // sync, foreground, reload, offline, online, nextDay, planSkip, planCancel, syncHold, release, checkpoint
  }
}

/* ---------------------------------------------------------------- one sequence
   ops: a list to replay exactly, or null to make one (steps long) from the seed. stop(v): true ends the run at that
   violation. Always ends with a checkpoint. → { ops, violations, stats, steps } */
async function runSeq(cfg, ops, { steps = 40, stop = () => true, skip = new Set() } = {}) {
  const w = await openWorld(cfg), R = mulberry32(cfg.seed), done = [], out = [];
  const take = () => { for (const v of w.violations.splice(0)) { if (skip.has(v.inv)) { w.stats.inv['skipped:' + v.inv] = (w.stats.inv['skipped:' + v.inv] || 0) + 1; continue; } out.push(v); if (stop(v)) return true; } return false; };
  let ended = false;
  try {
    const n = ops ? ops.length : steps;
    // every run ends with a checkpoint, then a week later the purge (so purgeSafe meets every state the run left)
    for (let i = 0; i <= n + 1 && !ended; i++) {
      const o = i === n ? { op: 'checkpoint', final: true } : i === n + 1 ? { op: 'purge', final: true } : ops ? ops[i] : gen(w, R);
      if (i < n) done.push(o);
      try { await step(w, o, i); }
      catch (e) { if (!(e instanceof Hang)) throw e; w.violations.push({ inv: 'hang', msg: e.message, step: i }); ended = true; }
      if (take()) ended = true;
    }
  } finally { await closeWorld(w); }
  w.stats.mode = modeNow(w);
  return { ops: done, violations: out, stats: w.stats, counts: w.net.counts };
}
/* Delta debugging: the shortest list of the operations that still breaks the same invariant. */
async function shrink(cfg, ops, inv, { budgetMs = 60000, maxRuns = Infinity, log = () => {}, base = null } = {}) {
  const t0 = Date.now(), left = () => (runs >= maxRuns ? 0 : budgetMs - (Date.now() - t0));
  let cur = ops.slice(), runs = 0, last = null;
  // base (FUZZ_BASE): another copy of the repo — a shorter list counts only while that copy does NOT break the invariant with it
  const breaks = async (c, cand) => { runs++; const r = await runSeq(c, cand, { stop: v => v.inv === inv }); return r.violations.find(x => x.inv === inv) || null; };
  const fails = async cand => { const v = await breaks(cfg, cand); if (!v || (base && await breaks(Object.assign({}, cfg, { repo: base }), cand))) return false; last = v; return true; };
  let n = 2;
  while (cur.length >= 2 && left() > 0) {
    const size = Math.ceil(cur.length / n); let cut = false;
    for (let i = 0; i < n && left() > 0; i++) {
      const cand = cur.slice(0, i * size).concat(cur.slice((i + 1) * size));
      if (!cand.length || cand.length === cur.length) continue;
      if (await fails(cand)) { cur = cand; n = Math.max(2, n - 1); cut = true; log(`  shrink: ${cur.length} operations left (${runs} replays)`); break; }
    }
    if (!cut) { if (n >= cur.length) break; n = Math.min(cur.length, n * 2); }
  }
  return { ops: cur, runs, done: left() > 0 || (cur.length < 2), last };
}
/* A list saved by the fuzzer before round 8 (commit 3126e3b): its box ids were too short for a box code ('b1'), its
   backend was named by number. → {cfg, ops} for this version, or null when an operation can't be read. */
function adaptOld(saved) {
  const valid = id => /^[0-9a-z]{4,40}$/.test(String(id));
  const map = id => (valid(id) ? id : 'old' + String(id).toLowerCase().replace(/[^0-9a-z]/g, ''));
  const ent = e => (typeof e === 'string' ? e.replace(/^(box|other):(.+)$/, (m, k, id) => k + ':' + map(id)) : e);
  const ops = [];
  for (const o0 of saved.ops || []) {
    const o = JSON.parse(JSON.stringify(o0));
    if (!OPS[o.op]) return null;
    if (o.op === 'newBox' || o.op === 'otherAppend') o.id = map(o.id);
    for (const k of ['ent', 'at', 'before', 'from', 'to']) if (o[k]) o[k] = ent(o[k]);
    if (o.op === 'arm' || o.op === 'race') o.on = ({ photos: 'photosId', update: 'updateId' })[o.on] || o.on;
    if (o.act) for (const k of ['ent', 'at', 'before']) if (o.act[k]) o.act[k] = ent(o.act[k]);
    if (o.op === 'clearRow') o.oldClear = true;
    ops.push(o);
  }
  const cfg = Object.assign({}, saved.cfg); cfg.mode = modeOf(cfg); delete cfg.v;
  return { cfg, ops };
}
const SEVERITY = { 'write-foreign': 'high', 'write-own': 'high', 'write-stray': 'high', 'race-unsaid': 'high', 'code-invariant': 'high', 'cells-taken': 'high', 'two-rows': 'high', 'links-lost': 'high',
  'box-lost': 'high', 'photo-lost': 'high', hang: 'high', 'read-loop': 'high',
  'hand-edit-overwritten': 'medium', 'false-check': 'medium', 'live-bound': 'medium', 'live-photos': 'medium', bind: 'medium', 'lost-own-row': 'medium', 'two-cards': 'medium', 'own-row-second-card': 'medium',
  'links-foreign': 'medium', 'wait-told': 'medium', 'cards-pile-up': 'medium', 'page-error': 'medium', 'deleted-card-back': 'low', 'cells-taken-imported': 'low',
  'purge-unsafe': 'high', 'write-confirmed-other': 'medium', 'edit-lost': 'medium', 'live-mode': 'medium', 'removed-relinked': 'low', 'removed-linked': 'low' };
module.exports = { KEY, NAME, REPO, MODES, modeOf, mulberry32, runSeq, shrink, adaptOld, closeBrowser, SEVERITY, OPS, T0, SLOT };
