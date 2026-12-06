// Helpers for v40_fuzz_photos.js (not a test itself): the invariant fuzzer "PHOTO DURABILITY AND LINKS", ported to round 8
// (box codes). It drives the REAL app (index.html in Chromium, through h.js) against the REAL backend code (backend/Code.gs
// v11 with box codes on, v11 deployed without setup() = WAIT, or the live v10 from git 258f790 = WAIT, run in Node by lib_g6
// over a fake sheet and a fake Drive), and keeps its own ground truth:
//   - every photo it gave the phone has its own picture size (WxH, at most 512 px, so the app never rescales it): the size
//     is the photo's identity on the phone (IndexedDB blobs), in every upload request and in every Drive file;
//   - every sheet row has an owner tag kept HERE (a Map moved along with every hand edit the harness makes: insert, delete,
//     drag, cut, copy, sort, clear, retype, overwrite), never in the sheet, the Drive or the phone: the app and the backend
//     cannot read it. It does not look at box codes to decide who owns a row: a code is only something the backend wrote;
//   - every backend write (this phone's and the other phone's) is judged at the moment it happens against that ownership:
//     a link it adds must be a photo of the row's owner, a link it removes must not be of a photo that owner still keeps,
//     a code or cells it writes must be on the requesting box's own row;
//   - what the phone holds is read from IndexedDB itself, what Drive holds from the fake Drive, what a row links from the
//     fake sheet's AV-BJ formulas. The app's own memory (S.*) is only used to WAIT (queues empty) and to find buttons.
'use strict';
const fs = require('fs'), path = require('path');
const H = require('./h.js'), G6 = require('./lib_g6.js');
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const NAME = 'v40_fuzz_photos', KEY = 'photos';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY8 = 8 * 86400000;
const MAIN = 'MAIN LOG (MBS)';

function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// 'WxH' of a JPEG (its SOF marker), from a Buffer / Uint8Array holding at least its first kilobyte or two.
function jpegDims(b) {
  let o = 2;
  while (o + 8 < b.length) {
    if (b[o] !== 0xFF) { o++; continue; }
    const m = b[o + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return ((b[o + 7] << 8) | b[o + 8]) + 'x' + ((b[o + 5] << 8) | b[o + 6]);
    o += 2 + ((b[o + 2] << 8) | b[o + 3]);
  }
  return null;
}
const dimsOfB64 = b64 => jpegDims(Buffer.from(String(b64 || '').slice(0, 4000), 'base64'));
let v10cache = null;
function v10src() {
  if (v10cache) return v10cache;
  if (process.env.FUZZ_V10_SRC) return (v10cache = fs.readFileSync(process.env.FUZZ_V10_SRC, 'utf8'));
  try { return (v10cache = G6.v10src()); } catch (e) {}
  for (const dir of [path.resolve(__dirname, '..'), 'C:/Users/wildr/SideProjects/fable-fuzz']) {
    try { return (v10cache = require('child_process').execFileSync('git', ['-C', dir, 'show', '258f790:backend/Code.gs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) {}
  }
  throw new Error('the live v10 Code.gs (git 258f790) could not be read: set FUZZ_V10_SRC to a copy of it');
}
// backend modes: 'v11' (box codes on: the main case), 'v11off' (v11 deployed without setup(): WAIT), 'v10' (the live
// 258f790: WAIT). Old replay files say 11 or 10.
const modeOf = x => { const s = String(x == null ? '' : x).toLowerCase(); return s === '10' || s === 'v10' ? 'v10' : /off/.test(s) ? 'v11off' : 'v11'; };
const idPart = s => String(s || '').split('.')[0];
const EMPTY8 = Array(8).fill('').join('');
const isSepRow = row8 => !String(row8[0] || '').trim() && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(String(row8[1] || ''));
const TOLD = /photos? wait|waiting to save|not saved|kept on this phone|changed in the sheet|ROW CHANGED|ROW COPIED|ROW NOT IN SHEET|CONFIRM ITS ROW|CHECK THIS CARD|more in the Drive photo folder|Nothing (is|was) (written|attached)|wait for the backend update/i;

/* ===================== in the page (runs before the app's own script, at every load) ===================== */
function pageInit() {
  if (window.__fz) return;
  let cfg = {}; try { cfg = JSON.parse(window.name || '{}') || {}; } catch (e) {}
  const fz = window.__fz = { inflight: 0, tx: 0, skew: +cfg.skew || 0, idbFail: cfg.idbFail || '', idbStyle: cfg.idbStyle || 'throw', idbDrop: 0, putFails: 0, drops: 0,
    intervals: [], log: [], logN: 0, dimCache: new Map() };
  fz.save = () => { window.name = JSON.stringify({ skew: fz.skew, idbFail: fz.idbFail, idbStyle: fz.idbStyle }); };
  // requests to the backend that have no answer yet
  const realFetch = window.fetch.bind(window);
  window.fetch = function (u, o) {
    if (!String((u && u.url) || u).startsWith('https://backend.test/')) return realFetch(u, o);
    fz.inflight++;
    return realFetch(u, o).finally(() => { fz.inflight--; });
  };
  // timers: the app's slow clocks (30-s sheet check and WAIT ping, 60-s day check, 3-min watch list) never fire by
  // themselves, the harness fires them (fz.fire); the waits between photo-save tries and before a sort are shortened.
  const realSI = window.setInterval.bind(window), realST = window.setTimeout.bind(window), realCI = window.clearInterval.bind(window);
  window.setInterval = function (fn, ms, ...a) {
    if (ms >= 30000) { fz.intervals.push({ fn, ms, off: false }); return -fz.intervals.length; }
    return realSI(fn, ms, ...a);
  };
  window.clearInterval = function (id) { if (id < 0 && fz.intervals[-id - 1]) { fz.intervals[-id - 1].off = true; return; } return realCI(id); };
  window.setTimeout = function (fn, ms, ...a) {
    if (ms >= 1000) {
      const st = String(new Error().stack || '');
      if (/\brunLinks\b/.test(st)) ms = Math.max(20, Math.round(ms / 100));
      else if (/\bpreSort\b/.test(st)) ms = Math.max(20, Math.round(ms / 12));
      else if (ms === 10000) ms = fz.longPurge ? 86400000 : 250;   // the purge button's "Tap again" window (a purge with
                                                             // something happening between its taps: held open until the 2nd)
    }
    return realST(fn, ms, ...a);
  };
  fz.fire = ms => { let n = 0; for (const it of fz.intervals) if (it.ms === ms && !it.off) { n++; try { it.fn(); } catch (e) {} } return n; };
  // time passes: the harness moves the app's clock forward (photo-save retries wait 2 minutes to an hour; the WAIT ping 5)
  const RealDate = Date;
  class FzDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + fz.skew); }
    static now() { return RealDate.now() + fz.skew; }
  }
  window.Date = FzDate;
  // phone storage: full (every write, or photo writes, refused) and a dropped connection (iPhone after sleep)
  const put = IDBObjectStore.prototype.put, txn = IDBDatabase.prototype.transaction;
  IDBObjectStore.prototype.put = function (v, ...a) {
    const mine = this.transaction && this.transaction.db && this.transaction.db.__fzOwn;
    if (!mine && (fz.idbFail === 'all' || (fz.idbFail === 'photos' && this.name === 'photos'))) {
      fz.putFails++;
      if (fz.idbStyle === 'abort') {                         // as a real quota failure ends: the transaction aborts
        const t = this.transaction, r = put.call(this, v, ...a);
        try { Object.defineProperty(t, 'error', { configurable: true, get: () => new DOMException('The quota has been exceeded.', 'QuotaExceededError') }); } catch (e) {}
        try { t.abort(); } catch (e) {}
        return r;
      }
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    return put.call(this, v, ...a);
  };
  IDBDatabase.prototype.transaction = function (...a) {
    if (this.__fzOwn) return txn.apply(this, a);
    if (fz.idbDrop > 0) { fz.idbDrop--; fz.drops++; try { this.close(); } catch (e) {} }
    const t = txn.apply(this, a);                            // (a closed connection throws InvalidStateError here)
    fz.tx++; let done = false; const end = () => { if (!done) { done = true; fz.tx--; } };
    t.addEventListener('complete', end); t.addEventListener('abort', end);
    return t;
  };
  // the camera: a canvas the harness sizes before each shot (the size is the photo's identity); preview frames only
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 240;
  let tick = 0;
  const paint = () => { const g = cv.getContext('2d'); g.fillStyle = '#d9c7a3'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#444'; g.fillRect(4 + (tick++ % 40), 4, 14, 14); };
  paint(); realSI(paint, 40);
  fz.cam = { set(w, h) { cv.width = w; cv.height = h; paint(); } };
  try { delete window.ImageCapture; } catch (e) {}
  if ('ImageCapture' in window) { try { Object.defineProperty(window, 'ImageCapture', { configurable: true, value: class { takePhoto() { return Promise.reject(new Error('no stills in the test camera')); } getPhotoCapabilities() { return Promise.reject(new Error('none')); } } }); } catch (e) {} }
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => cv.captureStream(25);
  // what the operator is shown (notices, the camera's message, the purge result)
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['notice', 'camMsg', 'storeInfo']) {
      const el = document.getElementById(id); if (!el) continue; let last = '';
      new MutationObserver(() => { const t = el.hidden ? '' : el.textContent; if (t && t !== last) fz.log.push({ id, t, n: fz.logN++ }); last = t; })
        .observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }
  });
  const jdims = b => {
    let o = 2;
    while (o + 8 < b.length) {
      if (b[o] !== 0xFF) { o++; continue; }
      const m = b[o + 1];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return ((b[o + 7] << 8) | b[o + 8]) + 'x' + ((b[o + 5] << 8) | b[o + 6]);
      o += 2 + ((b[o + 2] << 8) | b[o + 3]);
    }
    return null;
  };
  // the phone's storage as it is (IndexedDB), read on a connection of the harness's own
  fz.snap = async () => {
    const d = await new Promise((res, rej) => {
      const r = indexedDB.open('intake', 1);
      r.onupgradeneeded = () => { const x = r.result; x.createObjectStore('photos', { keyPath: 'id' }); x.createObjectStore('boxes', { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    d.__fzOwn = true;
    try {
      const all = s => new Promise((res, rej) => { const q = d.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
      const ph = await all('photos'), bx = await all('boxes'), photos = [];
      for (const p of ph) {
        let dims = null;
        if (p.blob) { const k = p.id + ':' + p.blob.size; dims = fz.dimCache.get(k); if (!dims) { dims = jdims(new Uint8Array(await p.blob.slice(0, 4000).arrayBuffer())); if (dims) fz.dimCache.set(k, dims); } }
        photos.push({ id: p.id, box: p.box || null, kind: p.kind || null, src: p.src || null, driveId: p.driveId || null, dims });
      }
      return { photos, boxes: bx.map(b => ({ id: b.id, seq: b.seq, day: b.day, photos: b.photos || [], sheetRow: b.sheetRow || null, imported: !!b.imported, linked: !!b.photosLinked, status: b.status,
        cells: (b.sentCells || []).slice(0, 7), state: b.rowState || '', why: (b.stateInfo || {}).why || '', purged: !!b.photosPurged, fullSave: !!b.fullSave, linkError: b.linkError || '',
        rowLinkIds: (b.rowLinkIds || []).length, savedIds: (b.savedIds || []).length, row: b.row ? [b.row.customer, b.row.tracking, b.row.weight, b.row.contents] : [] })) };
    } finally { d.close(); }
  };
  // what is on screen
  fz.view = () => {
    const q = s => document.querySelector(s), vis = el => !!el && !el.hidden, cards = {};
    for (const el of document.querySelectorAll('#boxes [data-id]')) {
      const st = el.querySelector('.st'), tg = el.querySelector('[data-act="toggle"]');
      cards[el.dataset.id] = { st: st ? st.className.replace(/^st\s*/, '') : '', ex: !!tg && tg.getAttribute('aria-expanded') === 'true',
        acts: [...el.querySelectorAll('[data-act]')].filter(b => !b.disabled).map(b => b.dataset.act), thumbs: [...el.querySelectorAll('[data-photo]')].map(b => b.dataset.photo),
        bad: [...el.querySelectorAll('.chip.bad')].map(c => c.textContent) };
    }
    const send = q('#sendBtn');
    return { cam: vis(q('#cam')), lb: vis(q('#lb')), settings: vis(q('#settings')), plan: vis(q('#plan')), adopt: document.querySelectorAll('#plan [data-adopt]').length,
      cur: vis(q('#curBar')) ? (q('#curNote').dataset.box || null) : null, bar: send && !send.disabled ? (send.dataset.mode || '') : '', barText: send ? send.textContent : '',
      notice: vis(q('#notice')) ? q('#notice').textContent : '', cards, one: !!q('#oneCopy') };
  };
  // one card as the operator reads it: its text, its red chips, its buttons (with the row a button names)
  fz.card = id => {
    const el = [...document.querySelectorAll('#boxes [data-id]')].find(x => x.dataset.id === id); if (!el) return null;
    return { text: el.textContent.replace(/\s+/g, ' '), bad: [...el.querySelectorAll('.chip.bad')].map(c => c.textContent),
      acts: [...el.querySelectorAll('[data-act]')].filter(b => !b.disabled).map(b => b.dataset.act + (b.dataset.row ? '@' + b.dataset.row : '')) };
  };
  fz.tap = sel => { const el = document.querySelector(sel); if (!el || el.disabled || el.closest('[hidden]')) return false; el.click(); return true; };
  // nothing reading, sorting, sending, syncing, saving, loading, claiming or writing; no request without an answer
  const IDLE = 'S.ready && !S.active.size && !S.readQ.length && !S.busy && !S.sending.size && !LINK.running && !LINK.q.length && !S.linking && !S.sortP.size && !(S.saving > 0) && !(S.ending > 0)'
    + ' && !sorting && !syncBusy && !picsLoading.size && !picsWait.size && !BOXWRITE.size && !photoLoads.size && !idModeBusy';
  const IDLE_HELD = IDLE.replace(' && !LINK.running && !LINK.q.length && !S.linking', '');
  fz.idle = held => {
    const ev = window.__ev; if (typeof ev !== 'function' || fz.inflight > (held ? 1 : 0) || fz.tx) return false;
    try {
      if (!ev(held ? IDLE_HELD : IDLE)) return !held && ev(IDLE_HELD + ' && !LINK.running && !S.linking && LINK.q.length > 0') ? 'stuck' : false;
      for (const name of ['CAM.queue', 'nativeQ']) {
        const q = ev(name), k = 'q:' + name;
        if (fz[k] !== q) { fz[k] = q; fz[k + ':d'] = false; const done = () => { if (fz[k] === q) fz[k + ':d'] = true; }; q.then(done, done); }
        if (!fz[k + ':d']) return false;
      }
    } catch (e) { return false; }
    return true;
  };
  fz.busy = () => { const ev = window.__ev; try { return JSON.stringify({ inflight: fz.inflight, tx: fz.tx, ready: ev('S.ready'), active: ev('S.active.size'), readQ: ev('S.readQ.length'), busy: ev('S.busy'), sending: ev('S.sending.size'), link: ev('LINK.running'), linkQ: ev('LINK.q.length'),
    linking: ev('S.linking'), sortP: ev('S.sortP.size'), saving: ev('S.saving'), ending: ev('S.ending'), sorting: ev('sorting'), sync: ev('syncBusy'), pics: ev('picsLoading.size'), picsWait: ev('picsWait.size'), boxw: ev('BOXWRITE.size'), loads: ev('photoLoads.size'), idMode: ev('idModeBusy'), camq: fz['q:CAM.queue:d'], natq: fz['q:nativeQ:d'] }); } catch (e) { return 'no app: ' + e.message; } };
}

/* ===================== one browser for the whole run ===================== */
async function openSession() {
  const sess = { world: null, jpegs: new Map() };
  const t = sess.t = await H.start({ repo: REPO, backend: (op, body, calls) => (sess.world ? sess.world.backend(op, body, calls) : 'ABORT') });
  sess.origin = new URL(t.page.url()).origin;
  t.page.on('dialog', d => { d.accept().catch(() => {}); });       // the operator answers OK to every question (Attach, Send as a new row)
  await t.page.addInitScript(`(${pageInit.toString()})()`);
  sess.gen = await t.ctx.newPage();
  sess.cdp = await t.ctx.newCDPSession(t.page);
  // a JPEG of exactly w x h (made in a blank page: a real, decodable photo)
  sess.jpeg = async (w, h) => {
    const k = w + 'x' + h; if (sess.jpegs.has(k)) return sess.jpegs.get(k);
    const b64 = await sess.gen.evaluate(async ([w, h]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.fillStyle = '#c9a36b'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.font = '22px sans-serif'; g.fillText(w + 'x' + h, 8, 30);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), u = new Uint8Array(await b.arrayBuffer());
      let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return btoa(s);
    }, [w, h]);
    const buf = Buffer.from(b64, 'base64');
    if (jpegDims(buf) !== k) throw new Error('harness: a generated photo is not ' + k);
    sess.jpegs.set(k, buf); return buf;
  };
  sess.close = async () => { try { await t.close(); } catch (e) {} };
  return sess;
}
// a new phone: storage wiped, the app started afresh against this world's backend
async function freshPhone(sess, W) {
  const page = sess.t.page;
  sess.world = null;
  await page.goto('about:blank');
  await sess.cdp.send('Storage.clearDataForOrigin', { origin: sess.origin, storageTypes: 'all' });
  await page.goto(sess.origin + '/icon-192.png');
  await page.evaluate(ls => { window.name = ''; localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }, { autoSend: W.cfg.autoSend ? '1' : '0' });
  sess.world = W; sess.t.errs.length = 0;
  await page.goto(sess.origin + '/index.html', { waitUntil: 'load' });
  await W.booted();
}

class Violation extends Error { constructor(inv, detail) { super(inv + ': ' + detail); this.inv = inv; this.detail = detail; } }
class HarnessError extends Error {}

const INVARIANTS = {
  'erased-unconfirmed': 'a photo the operator kept left the phone though Drive holds no file made from it (high)',
  'erased-unlinked': 'a photo left the phone; Drive holds it, but its box\u2019s own row (as the sheet was at that moment) does not link it and never did (high/medium: the purge trusted a link that is not there)',
  'erased-link-gone': 'a photo left the phone; Drive holds it and its box\u2019s own row linked it once, but not at that moment (the link or the row was cleared or retyped by hand since) (medium)',
  'cleared-without-purge': 'a photo left the phone without the purge\'s second tap (owner: cleared by hand only) (medium)',
  'write-wrong-row': 'a backend write put cells or a box code on a row that is not the requesting box\u2019s own \u2014 also a write answered OK while a row was inserted or deleted by hand inside it (MOVED must be said) (high)',
  'code-taken': 'a backend write took the box code of ANOTHER box off a row (that box loses its row: NO_ROW) \u2014 e.g. a write that only clears a code, with a row inserted or deleted by hand in that instant (stage-1 code_clear_race, low) (high by the rubric when it is another phone\u2019s)',
  'link-wrong-row': 'a backend write linked a photo on a row of another box, another phone or nobody (high)',
  'link-inherited': 'an append wrote a box into a row the office had emptied that still links another box\u2019s photos: the new box now "has" them (stage-1 reused_row_links / emptied_row_links, medium; was part of link-wrong-row)',
  'link-blanked': 'a backend write took a link off a row though that row\u2019s box still keeps the photo (high)',
  'heal-unlinked': 'after healing (and the operator answering every card that asks), on v11 with codes a kept photo of a box with its own row is not linked there (medium)',
  'attach-unlinked': 'after healing, a box the operator attached to its row (Attach: "Its photos and changes will go to that row") does not have its photos already in Drive linked on that row (medium)',
  'silent-wait': 'after healing, a kept photo of a box in the sheet is not linked on its own row and nothing on its card says it waits (medium)',
  'upload-loop': 'a photo was uploaded again and again (per step, or with nothing left to do) (high: paid loop)',
  'wrong-box': 'a photo given to one box is stored on the phone in another box (high: lost shots)',
  'shot-lost': 'a photo the operator took or imported is not on the phone and nothing told them so (high: lost shots)',
  'photo-hidden': 'a photo the operator kept is stored on the phone but listed in no card and not waiting to be sorted: the screen shows it nowhere (low; it comes back at the next start)',
  'no-settle': 'the app never came to rest (a hang or an endless loop) (high)',
  'stuck-queue': 'the photo-save queue holds a box but no save runs: its photos wait until another box is queued or the app is reopened (medium)',
  'stale-link': 'after healing, on v11 with codes, a box’s own row still links a photo the operator removed or moved away (a photo the old app v39 saved excepted: its file is unknown) (low)',
  'drive-dup': '[optional, FUZZ_EXTRA=drive-dup] v11 only: one photo of one box has two Drive files (uploaded again for nothing) (low)',
  'v39-replace': '[optional, FUZZ_EXTRA=v39-replace] a v39 phone\u2019s whole-set save took off a link another phone added to its row (known low: recheck-5 low 2)',
};
const OPTIONAL = new Set(['drive-dup', 'v39-replace']);
const WRITE_OPS = /^(append|photosId|updateId|claim|photos|update)$/;

/* ===================== one run: a backend, a phone, another phone, the oracle ===================== */
class World {
  constructor(sess, cfg, opts = {}) {
    this.sess = sess; this.t = sess.t; this.page = sess.t.page; this.cfg = cfg; this.opts = opts;
    this.mode = modeOf(cfg.backend); this.day = G6.today();
    this.muted = new Set(opts.skip || []); this.extra = new Set(opts.extra || []);
    this.evals = {}; this.opRan = {}; this.opSkip = {};
    // the oracle (never written anywhere the app or the backend can read)
    this.photos = new Map(); this.byDims = new Map(); this.ents = new Map(); this.appToEnt = new Map(); this.idToEnt = new Map();
    this.rowTag = new Map(); this.tagN = 0; this.appendSeq = 0;
    this.step = -1; this.purgeStep = -2; this.purgeSnap = null; this.everWait = this.mode !== 'v11';
    this.pendingV = [];
    // failures in force
    this.offline = false; this.net = 'ok'; this.drive = 'ok'; this.driveFailIn = 0; this.loseAppend = false; this.idb = ''; this.idbStyle = 'throw'; this.idbDropN = 0; this.skew = 0;
    this.triggers = 0; this.gate = null; this.pending = 0; this.nReq = {}; this.photoSends = 0; this.sendsStep = new Map(); this.driveFails = 0; this.lostAnswers = 0;
    this.stats = { left: 0, purged: 0, foreignLinks: 0, kills: 0, takeovers: 0, pageErrors: new Set(), unannouncedGallery: 0, refusals: {}, writes: 0, linkAdds: 0, linkDrops: 0, midEdit: 0, midJudged: 0, decisions: {}, told: 0, purgeJudged: 0, deploys: 0, setups: 0, splitPurges: 0, claimRaces: 0, refills: 0, keptOnly: 0 };
    this.syncTags = new Map();      // the owner tags as they were at the last sheet check the harness ran (what a card can show)
    this.lostEnts = new Set();      // boxes whose append answer was lost (the phone does not know their row yet)
    this.writeRace = null;          // a hand edit to make inside the next write of op `op` (moveRace, claimRace)
    this.fileDims = new Map(); this.last = null; this.logSeen = 0;
    const msToMidnight = (() => { const d = new Date(), e = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return e - d; })();
    this.maxSkew = Math.max(0, msToMidnight - 25 * 60000);     // the app's clock never passes midnight (the day would change under the run)
    this.makeBackend();
  }
  get v() { return this.mode === 'v10' ? 10 : 11; }
  get ids() { return this.mode === 'v11'; }
  count(inv, n = 1) { this.evals[inv] = (this.evals[inv] || 0) + n; }
  fail(inv, detail) { if (this.muted.has(inv) || (OPTIONAL.has(inv) && !this.extra.has(inv))) { this.mutedHits = (this.mutedHits || 0) + 1; return; } throw new Violation(inv, detail); }

  /* ---------- the backend: the real Code.gs over a fake sheet and Drive, watched from outside ---------- */
  makeBackend() {
    const props = { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day: this.day }) };
    if (this.mode === 'v11') props.ID_READY = '1';
    // backend/Code.gs (v11) is the sheet's script; the live v10 runs over the same sheet, Drive, cache and properties
    const be = this.be = G6.loadBackend({ file: path.join(REPO, 'backend', 'Code.gs'), props });
    if (be.version !== 11) throw new HarnessError('backend/Code.gs says v' + be.version + ', wanted v11');
    if (process.env.ID_READY === '1' && this.mode !== 'v11') be.props.delete('ID_READY');
    this.v10 = null;
    const libCall = be.call;                                 // lib_g6's doPost (with its harness invariant on every write)
    this.codeOf = mode => {
      if (mode !== 'v10') return libCall;
      if (!this.v10) {
        const b = G6.loadBackend({ src: v10src(), props });
        if (b.version !== 10) throw new HarnessError('258f790 says v' + b.version + ', wanted v10');
        b.ctx.SpreadsheetApp = { openById: () => be.ss, flush() {} }; b.ctx.DriveApp = be.drive; b.ctx.CacheService = { getScriptCache: () => be.cache };
        this.v10 = body => { for (const [k, x] of be.props) b.props.set(k, x); for (const k of [...b.props.keys()]) if (!be.props.has(k)) b.props.delete(k);
          try { return b.call(body); } finally { for (const [k, x] of b.props) be.props.set(k, x); for (const k of [...be.props.keys()]) if (!b.props.has(k)) be.props.delete(k); } };
      }
      return this.v10;
    };
    G6.sepRow(be.sh, 99, this.day);
    be.sh.set(9070, 2, 'ZED NOBODY');                       // a watch list with a name in it (auto-send waits for the list)
    // another phone on the same log: a linked device of the main log (its own device tag, so its codes are its own)
    this.other = G6.device(be, '', 'Other phone');
    const W = this;
    const realCall = body => W.codeOf(W.mode)(body);
    this.realCall = realCall;
    const judged = (body, who) => {
      const watch = WRITE_OPS.test(String(body && body.op)), before = watch ? W.rowSnap() : null;
      W.midEdit = false; W.midBefore = null;
      // A hand edit the office makes in the instant between the backend's read of the box code and its write (moveRace,
      // claimRace): armed for exactly this one request of this phone, never for another one running meanwhile.
      const wr = W.writeRace, race = !!(wr && !wr.used && who === (wr.who || 'app') && wr.op.test(String(body && body.op)) && (!wr.mode || wr.mode.test(String(body.mode || ''))));
      if (race) {
        wr.used = true;
        W.be.ss.beforeWrite = range => {
          W.midEdit = true; wr.hit = (wr.hit || 0) + 1;
          const r = range.getRow();
          if (wr.edit === 'deleteAbove' && r - 1 >= 100 && r - 1 < 9000) W.be.sh.deleteRows(r - 1, 1);       // the row below slides up into r
          else if (wr.edit === 'insertAbove' && r - 1 >= 100 && r - 1 < 9000) W.be.sh.insertRowsBefore(r - 1, 1);   // the row above slides down into r
          else W.be.sh.insertRowsBefore(r, 1);                                                             // r is a new blank row
          W.midBefore = W.rowSnap();                     // the write is judged against the sheet as the hand edit left it
        };
      }
      let out;
      try { out = realCall(body); } finally { if (race) W.be.ss.beforeWrite = null; }
      if (out && out.error && out.code) W.stats.refusals[out.code] = (W.stats.refusals[out.code] || 0) + 1;
      W.observe(body, out);
      // (an append of this phone whose answer the harness will now lose: its boxes are in the sheet, the phone doesn't know)
      if (who === 'app' && body.op === 'append' && out && !out.error && W.ctl.lose.append > 0) for (const p of out.placed || []) { const k = W.entOfId(p.id); if (k) W.lostEnts.add(k); }
      if (watch) W.judgeWrite(body, out, before, who);
      return out;
    };
    this.judged = judged;
    be.call = body => judged(body, 'app');
    const realFolder = be.drive.getFolderById;
    be.drive.getFolderById = id => {
      const f = realFolder(id), create = f.createFile;
      f.createFile = blob => {
        if (!W.direct && (W.drive === 'down' || (W.driveFailIn > 0 && --W.driveFailIn === 0))) { W.driveFails++; throw new Error('Drive is busy (test).'); }
        return create(blob);
      };
      return f;
    };
    // rows moved by hand: the owner tags move with them
    const sh = be.sh, ins = sh.insertRowsBefore.bind(sh), del = sh.deleteRows.bind(sh);
    sh.insertRowsBefore = (r, n) => { ins(r, n); const next = new Map(); for (const [k, v] of W.rowTag) next.set(k >= r ? k + n : k, v); W.rowTag = next; };
    sh.deleteRows = (r, n) => { del(r, n); const next = new Map(); for (const [k, v] of W.rowTag) { if (k < r) next.set(k, v); else if (k >= r + n) next.set(k - n, v); else v.gone = W.step; } W.rowTag = next; };
    this.ctl = {};
    const inner = G6.harnessBackend(be, this.ctl);
    this.ctl.hook = (op, body) => this.hook(op, body);
    this.backend = async (op, body, calls) => { this.pending++; try { return await inner(op, body, calls); } finally { this.pending--; } };
  }
  // box codes turned on (setup() run in the script editor): the real setup of backend/Code.gs
  setupIds() {
    if (this.be.props.get('ID_READY') === '1') return true;
    try { this.be.setup(); } catch (e) { throw new HarnessError('setup() threw: ' + e.message); }
    this.stats.setups++;
    return this.be.props.get('ID_READY') === '1';
  }
  async hook(op, body) {
    this.nReq[op] = (this.nReq[op] || 0) + 1;
    if (this.offline) return 'ABORT';
    if (op === 'claude') return this.claude(body);
    if (op === 'warm') return { ok: true };
    if (op === 'photos' || op === 'photosId') {
      for (const p of body.photos || []) { const P = this.byDims.get(dimsOfB64(p.b64)); if (P) { P.sends++; this.sendsStep.set(P.n, (this.sendsStep.get(P.n) || 0) + 1); } this.photoSends++; }
      if (this.gate && this.gate.op === 'photos' && !this.gate.hit) return this.gateHit(body);
      if (this.net === 'drop') return 'ABORT';
      if (this.net === 'lost') { this.ctl.lose[op] = 1; this.lostAnswers++; }
    }
    if (op === 'append') {
      if (this.gate && this.gate.op === 'append' && !this.gate.hit) return this.gateHit(body);
      if (this.loseAppend) { this.loseAppend = false; this.ctl.lose.append = 1; }
    }
    return undefined;
  }
  async gateHit(body) {
    const g = this.gate; g.hit = true;
    if (g.processed) { try { this.be.call(body); } catch (e) {} }   // the backend did it; its answer never arrives
    g.arrived(); await g.released;
    return g.pass ? undefined : 'ABORT';                          // (pass: only held back for a while, then it goes through)
  }
  // a new row written by an append: its box owns it (a row the same box had already keeps its tag)
  observe(body, out) {
    if (body.op === 'append' && out && Array.isArray(out.placed)) for (const p of out.placed) {
      const ent = this.idToEnt.get(p.id) || this.appToEnt.get(p.id) || ('?' + p.id), old = this.rowTag.get(+p.row);
      if (old && !old.husk && old.ent === ent) continue;
      this.rowTag.set(+p.row, { id: ++this.tagN, ent, seq: ++this.appendSeq, alias: [] });
      const E = this.ents.get(ent);
      if (E && E.resendPending) { E.resendPending = false; for (const P of this.photos.values()) if (P.ent === ent) P.confirmed = null; }
    }
  }
  // the sheet's rows as they are: A–H, the links (Drive ids) and the box code, by row number
  rowSnap() {
    const m = new Map(), sh = this.be.sh;
    for (const [r, row] of sh.rows) {
      if (r < 2 || r > 9000 || !row.size) continue;
      const links = [];
      for (let c = 48; c < 63; c++) { const v = row.get(c); if (typeof v === 'string' && v.startsWith('=')) { const x = v.match(/\/d\/([\w-]+)/); if (x) links.push(x[1]); } }
      m.set(r, { cells: sh.row(r).join('\u0001'), links, bk: sh.id(r) });
    }
    return m;
  }
  entOfId(id) { return this.idToEnt.get(id) || this.appToEnt.get(id) || null; }
  photoOfFile(id) { const d = this.dimsOfFile(id); return (d && this.byDims.get(d)) || null; }
  owns(tag, ent) { return !!tag && !tag.husk && !!ent && (tag.ent === ent || tag.alias.includes(ent)); }
  // A backend write, judged against who really owns each row (the oracle's tags) as they were the moment it happened.
  // What the write did is taken then; who the photos and codes belong to is looked at when the step ends (an app box id
  // the oracle learns only once its box op is over; a photo the operator moved or removed in that same tap).
  judgeWrite(body, out, before, who) {
    // A hand edit inside the write's lock window (spec risk 1): what the write did then may land on the wrong row, and the
    // backend must SAY so (MOVED, or any refusal: not judged). A write it answers as done is judged like any other, on the
    // sheet as the hand edit left it.
    // (Answered MOVED or refused, it is still judged for one thing: it never destroys ANOTHER box's code — the office can't
    // see the hidden code column, so "check rows N-1..N+1" can't make up for it.)
    let mid = false, codesOnly = false;
    const editName = this.writeRace ? ({ deleteAbove: 'deleted above', insertAbove: 'inserted above the row above' }[this.writeRace.edit] || 'inserted') : 'inserted';
    if (this.midEdit) {
      this.midEdit = false; before = this.midBefore || before;
      if (!out || out.error) { this.stats.midEdit++; codesOnly = true; } else { this.stats.midJudged++; mid = true; }
    }
    const after = this.rowSnap(), placed = new Set(((out && out.placed) || []).map(p => +p.row)), sh = this.be.sh;
    // the boxes this request writes for: a code of any OTHER box never comes off a row (keep, release, a resend's emptied
    // row and a claim's old emptied row take off only the requester's own)
    const reqIds = new Set(body.op === 'append' ? (body.rows || []).map(x => String(x.id || '')) : [body.boxId, idPart(body.stamp || '')].filter(Boolean).map(String));
    const v39whole = body.op === 'photos' && (body.photos || []).length > 0 && !(body.drop || []).length && (body.photos || []).every(p => !p.photoId);
    const by = who === 'other' ? 'the other phone' : who === 'legacy' ? 'this phone’s old app (v39)' : 'this phone', step = this.step, mode = this.mode;
    const tail = `by ${by}'s ${body.op}${body.mode ? ' ' + body.mode : ''} (backend ${mode}) at step ${step}${mid ? `, answered ${JSON.stringify(out).slice(0, 80)} though a row was ${editName} by hand inside that write` : ''}`;
    const lazy = f => this.pendingV.push({ lazy: f });
    this.stats.writes++;
    for (const r of new Set([...before.keys(), ...after.keys()])) {
      const none = { cells: EMPTY8, links: [], bk: '' }, b = before.get(r) || none, a = after.get(r) || none;
      if (b.cells === a.cells && b.bk === a.bk && b.links.join() === a.links.join()) continue;
      if (isSepRow(sh.row(r))) continue;
      if (placed.has(r)) {                             // a new box's row: the links it holds are that box's (a row emptied by hand may still hold another's)
        const t1 = this.rowTag.get(r);
        for (const id of a.links) { const P = this.photoOfFile(id); if (!P || !t1) continue; this.count('link-inherited');
          lazy(() => ([...P.owners].some(o => t1.ent === o || t1.alias.includes(o)) ? null : { inv: 'link-inherited', detail: `the append wrote box ${t1.ent} into row ${r}, which still links photo #${P.n} of box ${[...P.owners].join(',')} (Drive ${id}): ${a.cells.split('').slice(0, 4).join(' / ')} — ${tail}` })); }
        continue;
      }
      const t0 = this.rowTag.get(r), tag = t0 ? { live: t0, husk: !!t0.husk, alias: t0.alias.slice(), otherClaim: !!t0.otherClaim } : null;
      const owns = ent => !!tag && !tag.husk && !!ent && (tag.live.ent === ent || tag.alias.includes(ent));
      const whose = () => tag ? (tag.husk ? 'an emptied row of ' + tag.live.ent : 'the row of ' + tag.live.ent) : 'nobody’s row';
      const shown = s => s.split('').slice(0, 4).join(' / ');
      if (b.bk && b.bk !== a.bk) {
        this.count('code-taken');
        if (!reqIds.has(idPart(b.bk))) { const bk = b.bk; lazy(() => ({ inv: 'code-taken', detail: `row ${r} (${whose()}: ${shown(a.cells)}) lost the box code ${bk} of ${this.entOfId(idPart(bk)) || 'a box the harness does not know'}${a.bk ? ' (now ' + a.bk + ')' : ''}, though the write was for ${[...reqIds].join(',') || 'no box'} — ${tail}${codesOnly ? `, answered ${JSON.stringify(out).slice(0, 90)}; a row was ${editName} by hand inside that write` : ''}` })); }
      }
      if (codesOnly) continue;
      if (b.cells !== a.cells) {
        const stamp = body.stamp;
        this.count('write-wrong-row');
        if (!(body.op === 'update' && who !== 'app')) lazy(() => { const ent = body.op === 'updateId' ? this.entOfId(idPart(stamp)) : null; return ent && owns(ent) ? null : { inv: 'write-wrong-row', detail: `row ${r} (${whose()}) had its cells changed: ${shown(b.cells)} → ${shown(a.cells)} — ${tail}` }; });
      }
      if (a.bk && a.bk !== b.bk) {
        this.count('write-wrong-row');
        lazy(() => { const ent = this.entOfId(idPart(a.bk)); return owns(ent) || (who === 'other' && tag && tag.otherClaim) ? null : { inv: 'write-wrong-row', detail: `row ${r} (${whose()}: ${shown(a.cells)}) was given the box code ${a.bk} of ${ent || 'a box the harness does not know'} — ${tail}` }; });
      }
      for (const id of a.links) if (!b.links.includes(id)) {
        const P = this.photoOfFile(id);
        if (!P) { this.pendingV.push({ harness: true, detail: `row ${r} was given a link to Drive file ${id} (${this.dimsOfFile(id)}) that the harness does not know` }); continue; }
        this.count('link-wrong-row'); this.stats.linkAdds++;
        lazy(() => { if ([...P.owners].some(o => owns(o))) return null; this.stats.takeovers++; return { inv: 'link-wrong-row', detail: `row ${r} (${whose()}: ${shown(a.cells)}) was given a link to photo #${P.n} of box ${[...P.owners].join(',')} (Drive ${id}) — ${tail}` }; });
      }
      for (const id of b.links) if (!a.links.includes(id)) {
        const P = this.photoOfFile(id); if (!P || !tag || tag.husk) continue;
        this.stats.linkDrops++;
        if (a.links.some(x => this.photoOfFile(x) === P)) continue;            // the same photo, linked again (a v39 whole-set save)
        this.count('link-blanked');
        if (v39whole && who !== 'app') { const F = this.ent(tag.live.ent); if (F) F.disturbed = true; }
        lazy(() => {
          if (P.state !== 'kept' || !owns(P.ent)) return null;                  // removed or moved away by the operator: its link may go
          if (v39whole && who !== 'app') return { inv: 'v39-replace', detail: `row ${r} (${whose()}) lost its link to photo #${P.n} (Drive ${id}) — ${tail}` };
          return { inv: 'link-blanked', detail: `row ${r} (${whose()}) lost its link to photo #${P.n} of ${[...P.owners].join(',')} (Drive ${id}), which that box still keeps — ${tail}` };
        });
      }
    }
  }
  // the fake Claude: answers from the photos it is sent (told apart by their size), as lib_g1's does by their shape
  claude(body) {
    const p = String(body.prompt || ''), ps = (body.images || []).map(b => this.byDims.get(dimsOfB64(b)) || null);
    const isLab = P => !!(P && P.kind === 'label'), lab = P => (P && P.label) || {}, name = P => (P && P.item) || 'UNKNOWN ITEM';
    const head = L => ({ customer: L.customer || '', tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', shipper: L.shipper || '', invoice: false, label_photo: 1, label_box: null });
    let out = {};
    if (p.startsWith('This photo was taken while logging ONE package')) out = { kind: isLab(ps[0]) ? 'label' : 'inside', trk4: '', box: null };
    else if (/^These \d+ photos are all of ONE package/.test(p)) out = ps.map((P, i) => ({ n: i + 1, kind: isLab(P) ? 'label' : 'inside', trk4: '', box: null }));
    else if (/^Read (this photo|these \d+ photos) of the OUTSIDE/.test(p)) out = Object.assign(head(lab(ps.find(isLab))), { paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] });
    else if (p.startsWith('This is a shipping label or a bill of lading')) {      // the second reading: the number alone (freight: its BOL; a vendor delivery has none)
      const L = lab(ps[0]), t = String(L.tracking || ''), freight = /^(DELIVERED BY|PICK ?UP BY)/.test(t);
      out = { tracking: freight ? ((t.match(/BOL:\s*([A-Z0-9-]+)\s*$/) || [])[1] || '') : t, weight_printed: L.weight || '', weight_unit: 'lb', sure: true };
    }
    else if (p.startsWith('This ONE photo shows something that was INSIDE')) out = { items: [{ item: name(ps[0]), qty: 1 }], slip: false, invoice: false, flags: [] };
    else if (p.startsWith('The images are the INSIDE photos of ONE package')) {
      let arr = []; try { arr = JSON.parse(p.split('\n')[1]); } catch (e) {}
      const c = []; for (const e of arr) for (const it of e.items || []) { const h = c.find(o => o.item === it.item); if (h) h.photos.push(e.n); else c.push({ item: it.item, qty: 1, photos: [e.n] }); }
      out = { contents: c, flags: [] };
    } else if (/^Read these \d+ photos of ONE package/.test(p)) {
      const c = []; ps.forEach((P, i) => { if (!isLab(P)) c.push({ item: name(P), qty: 1, photos: [i + 1] }); });
      out = Object.assign(head(lab(ps.find(isLab))), { contents: c, flags: [], badges: [] });
    } else if (/^These \d+ photos show more of what was INSIDE/.test(p)) out = { contents: ps.map((P, i) => ({ item: name(P), qty: 1, photos: [i + 1] })), flags: [] };
    return { text: JSON.stringify(out) };
  }
  // a request of ANOTHER phone (who 'other', its own device code) or of this phone's old app (who 'legacy', the main
  // code): straight to the backend code, never through this phone's failures; judged like every write
  call(body, who = 'other') {
    this.direct = true;
    try { return this.judged(Object.assign(who === 'other' ? { token: this.other.token } : {}, body), who); } finally { this.direct = false; }
  }

  /* ---------- ground truth ---------- */
  sheetTruth() {
    const rows = new Map(), sh = this.be.sh;
    for (const [r, m] of sh.rows) {
      if (r < 100 || r > 9000) continue;
      const links = [];
      for (let c = 48; c < 63; c++) { const v = m.get(c); if (typeof v === 'string' && v.startsWith('=')) { const x = v.match(/\/d\/([\w-]+)[^"]*"\s*,\s*"([^"]*)"/); if (x) links.push({ id: x[1], label: x[2] }); } }
      const cells = sh.row(r);
      if (links.length || cells.slice(0, 7).some(Boolean)) rows.set(r, { cells, links, bk: sh.id(r) });
    }
    return rows;
  }
  dimsOfFile(id) {
    if (this.fileDims.has(id)) return this.fileDims.get(id);
    const f = this.be.drive.files.get(id); if (!f) return null;
    const d = jpegDims(Buffer.from(f.bytes.slice(0, 3000).map(b => (b + 256) % 256)));
    this.fileDims.set(id, d); return d;
  }
  // the box's own rows (not an emptied row its code was left on)
  rowsOf(key, sheet = this.sheetTruth()) {
    const out = [];
    for (const [r, tag] of this.rowTag) if (sheet.has(r) && !tag.husk && (tag.ent === key || tag.alias.includes(key))) out.push({ r, tag });
    return out.sort((a, b) => a.tag.seq - b.tag.seq);
  }
  // the rows that count as the box's own for a photo save: all of them, or after "Send as a new row" only the new ones
  ownRows(E, sheet) { const all = this.rowsOf(E.key, sheet), fresh = all.filter(x => x.tag.seq > (E.resendSeq || 0)); return E.resendSeq && fresh.length ? fresh : all; }
  // the last row the log holds (the day's block ends there)
  logEnd() { let end = 99; for (const [r, m] of this.be.sh.rows) if (r < 9000 && r > end && m.size && [...m.keys()].some(c => c <= 8)) end = r; return end; }
  snap() { return this.page.evaluate(() => window.__fz.snap()); }
  view() { return this.page.evaluate(() => window.__fz.view()); }
  cardOf(appId) { return this.page.evaluate(id => window.__fz.card(id), appId); }
  ev(s) { return this.t.ev(s); }
  tap(sel) { return this.page.evaluate(s => window.__fz.tap(s), sel); }
  async setFlags() { await this.page.evaluate(([f, st, sk]) => { const z = window.__fz; z.idbFail = f; z.idbStyle = st; z.skew = sk; z.save(); }, [this.idb, this.idbStyle, this.skew]); }
  // the owner tags as they are now: what the next sheet check shows on the cards (a card can show it later, stale)
  noteSync() { this.syncTags = new Map([...this.rowTag].map(([r, t]) => [r, { id: t.id, ent: t.ent, alias: t.alias.slice(), husk: !!t.husk }])); }
  // the app's 30-s sheet check (and the WAIT ping, the watch-list retry), fired now
  async fireSync() { this.noteSync(); await this.page.evaluate(() => window.__fz.fire(30000)); }
  async log() { const l = await this.page.evaluate(() => window.__fz.log.slice()); return l; }

  /* ---------- waiting: real conditions only ---------- */
  async booted() {
    const loaded = () => this.page.waitForFunction(() => typeof window.__ev === 'function' && !!window.__fz, null, { timeout: 20000 }).then(() => true, () => false);
    if (!(await loaded())) {
      // (seen once on the busy shared PC, never alone: the reloaded page had no script after 20 s — loaded once more; a
      // second miss is a harness error, not a verdict on the app)
      const why = await this.page.evaluate(() => location.href + ' ' + document.readyState + ' ' + (document.body ? document.body.innerText.slice(0, 120) : '')).catch(e => e.message);
      this.stats.reloadRetries = (this.stats.reloadRetries || 0) + 1;
      await this.page.reload({ waitUntil: 'load' }).catch(() => {});
      if (!(await loaded())) throw new HarnessError('the page did not load its script within 2 x 20 s: ' + why);
    }
    const t0 = Date.now();
    for (;;) {
      const ok = await this.page.evaluate(() => { try { return !!window.__ev('S.ready'); } catch (e) { return false; } }).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 20000) throw new Violation('no-settle', 'the app did not finish starting within 20 s');
      await sleep(30);
    }
    this.logSeen = 0;
  }
  async settle(ms = 25000) {
    const t0 = Date.now(); let ok = 0, stuck = 0;
    this.count('no-settle'); this.count('stuck-queue');            // (every wait for rest judges both)
    for (;;) {
      let idle = false;
      const held = !!(this.held && this.gate && this.gate.hit);     // (a photo save the harness holds back: see the race operation)
      if (this.pending === (held ? 1 : 0)) { try { idle = await this.page.evaluate(h => !!window.__fz && window.__fz.idle(h), held); } catch (e) { idle = false; } }
      // Everything is at rest except that the photo-save queue holds a box and no worker runs (for a full second).
      stuck = idle === 'stuck' ? stuck + 1 : 0; if (idle === 'stuck') idle = false;
      if (stuck >= 40) {
        if (!this.stuckSaid) { this.stuckSaid = true; this.fail('stuck-queue', `the photo-save queue holds ${await this.ev('JSON.stringify(LINK.q.map(id => { const b = S.boxes.get(id); return b ? "#" + b.seq + " row " + b.sheetRow : id; }))').catch(() => '?')} but no save is running: nothing saves it until another box is queued or the app is reopened (step ${this.step})`); }
        return;
      }
      ok = idle ? ok + 1 : 0;
      if (ok >= 3) return;
      if (Date.now() - t0 > ms) {
        let why = ''; try { why = await this.page.evaluate(() => window.__fz.busy()); } catch (e) { why = String(e.message); }
        throw new Violation('no-settle', `not at rest after ${ms / 1000} s: ${why}, backend requests waiting ${this.pending}`);
      }
      await sleep(25);
    }
  }
  async reload() {
    await this.page.reload({ waitUntil: 'load' });
    await this.booted();
  }
  async closeOverlays() {
    const v = await this.view();
    if (v.cam) { await this.tap('#camClose'); await this.page.waitForFunction(() => document.querySelector('#cam').hidden, null, { timeout: 20000 }).catch(() => {}); }
    if (v.lb) await this.tap('#lbClose');
    if (v.settings) await this.page.evaluate(() => { document.querySelector('#setClose').click(); });
    // the list as the operator left it: today's cards, no filter (the bar's "need checking" or "open that day" changes it)
    await this.page.evaluate(day => {
      const f = document.querySelector('[data-status-filter].active'); if (f) f.click();
      const s = document.querySelector('#daySel'); if (s && s.value !== day && [...s.options].some(o => o.value === day)) { s.value = day; s.dispatchEvent(new Event('change', { bubbles: true })); }
      const ac = document.querySelector('[data-act="attach-close"]'); if (ac) ac.click();
    }, this.day);
  }

  /* ---------- the oracle's records ---------- */
  ent(key) { return this.ents.get(key); }
  newPhoto(spec, entKey) {
    const dims = spec.w + 'x' + spec.h;
    if (this.byDims.has(dims)) return null;                   // (a replayed list that gives one photo twice: the second is not given)
    const P = { n: spec.n, dims, w: spec.w, h: spec.h, kind: spec.kind, label: spec.label || null, item: spec.item || ('ITEM ' + spec.n), ent: entKey, owners: new Set([entKey]), state: 'given', sends: 0, at: this.step, foreign: false };
    this.photos.set(P.n, P); this.byDims.set(dims, P); return P;
  }
  learnApp(E, appId) {
    if (!appId || E.appId === appId) return;
    E.appId = appId; this.appToEnt.set(appId, E.key);
    for (const tag of this.rowTag.values()) if (tag.ent === '?' + appId) tag.ent = E.key;
  }
  entPhotos(key, states = ['kept']) { return [...this.photos.values()].filter(P => P.ent === key && states.includes(P.state)); }
  // the box has a label photo (an operator never taps "Looks good" + Send on a box with no label, name or tracking)
  hasLabel(key) { return this.entPhotos(key, ['kept', 'drive']).some(P => P.kind === 'label' && P.label); }
  labelOf(E) { const P = [...this.photos.values()].find(P => P.owners.has(E.key) && P.kind === 'label' && P.label); return P ? P.label : null; }

  /* ---------- the invariants, after every step ---------- */
  async check(op, phase) {
    // lib_g6's own harness invariant on every Code.gs write (only the answered row, the placed rows and separators change)
    const lv = this.be.violations.length; this.count('write-wrong-row');
    if (lv > (this.libV || 0)) { const v = this.be.violations.slice(this.libV || 0); this.libV = lv; this.fail('write-wrong-row', `lib_g6 harness invariant at step ${this.step} (${op.op}): ${v.join(' | ')}`); }
    const phone = await this.snap(), sheet = this.sheetTruth(), files = this.be.drive.files;
    const onPhone = new Map(); for (const p of phone.photos) if (p.dims) { if (!onPhone.has(p.dims)) onPhone.set(p.dims, []); onPhone.get(p.dims).push(p); }
    const appBox = new Map(phone.boxes.map(b => [b.id, b]));
    const byFileDims = new Map(); for (const [id, f] of files) { if (f.trashed) continue; const d = this.dimsOfFile(id); if (!byFileDims.has(d)) byFileDims.set(d, []); byFileDims.get(d).push(id); }
    this.last = { phone, sheet, onPhone, appBox };
    // another phone's card (or a typed row's) on this phone: found by the cells its row holds
    for (const E of this.ents.values()) if (E.kind === 'foreign' && !E.appId && !E.cardDeleted) {
      const b = phone.boxes.find(x => x.imported && !this.appToEnt.has(x.id) && x.cells.length === 7 && x.cells.every((c, i) => String(c).toUpperCase() === String(E.cells[i]).toUpperCase()));
      if (b) this.learnApp(E, b.id);
    }
    // the backend writes made while the step ran, judged now that the oracle knows every box the step made or changed
    const pv = this.pendingV.splice(0);
    for (const x of pv) { if (x.harness) throw new HarnessError(x.detail); }
    for (const x of pv) { const v = x.lazy ? x.lazy() : x; if (v) this.fail(v.inv, v.detail); }
    const linkedIn = (sh, rows, fids) => rows.some(x => sh.has(x.r) && (sh.get(x.r).links || []).some(l => fids.includes(l.id)));
    const where = (P, sh = sheet, rowsF = null) => { const E = this.ent(P.ent) || {}, rs = (rowsF || this.rowsOf(P.ent, sh)).map(x => x.r); return `photo #${P.n} (${P.dims}, ${P.kind}) of box ${P.ent}${E.appId ? ' [' + E.appId + ']' : ''}; Drive files of it: ${JSON.stringify(byFileDims.get(P.dims) || [])}; the box's own rows: ${JSON.stringify(rs)} linking ${JSON.stringify(rs.map(r => (sh.get(r) || { links: [] }).links.map(l => l.id)))}; card ${JSON.stringify(appBox.get(E.appId) ? (b => ({ state: b.state, why: b.why, row: b.sheetRow, linked: b.linked, savedIds: b.savedIds, rowLinkIds: b.rowLinkIds }))(appBox.get(E.appId)) : null)}`; };

    for (const E of this.ents.values()) E.maxN = Math.max(E.maxN || 0, this.entPhotos(E.key, ['kept', 'drive']).length);
    // 1. a photo the operator kept is on the phone, or Drive holds exactly it AND its box's own row links it — judged on the
    //    sheet as it was when the purge ran (its second tap), and the box's own rows then
    const atPurge = this.purgeSnap && this.purgeSnap.step === this.step ? this.purgeSnap : null;
    // (a photo whose Move stopped half way — phone storage refused a write: the oracle no longer knows its box — still was
    // kept by the operator: it never leaves the phone unless Drive has it)
    for (const P of this.photos.values()) {
      if (P.state !== 'limbo') continue;
      this.count('erased-unconfirmed');
      if (onPhone.has(P.dims)) { P.gone = null; continue; }
      if (P.gone != null) continue;
      P.gone = this.step; this.stats.left++;
      if (!(byFileDims.get(P.dims) || []).length) this.fail('erased-unconfirmed', `photo #${P.n} (${P.dims}) — moved by the operator, the move stopped half way (storage full) — is gone from the phone at step ${this.step} (${op.op}) and Drive holds no file of it`);
    }
    for (const P of this.photos.values()) {
      if (P.state !== 'kept') continue;
      const E = this.ent(P.ent), fids = byFileDims.get(P.dims) || [], rows = E ? this.ownRows(E, sheet) : [];
      this.count('erased-unconfirmed');
      if (onPhone.has(P.dims)) { P.gone = null; if (fids.length && linkedIn(sheet, rows, fids)) P.confirmed = this.step; continue; }
      if (P.gone != null) continue;                                   // it left at an earlier step and was judged then
      P.gone = this.step; this.stats.left++;
      const shJ = atPurge ? atPurge.sheet : sheet, rowsJ = atPurge ? (atPurge.own.get(P.ent) || []) : rows;
      this.count('erased-unlinked'); this.count('erased-link-gone'); if (atPurge) this.stats.purgeJudged++;
      if (!fids.length) this.fail('erased-unconfirmed', `gone from the phone at step ${this.step} (${op.op}): ${where(P, shJ, rowsJ)}`);
      else if (!linkedIn(shJ, rowsJ, fids)) {
        if (P.confirmed != null) this.fail('erased-link-gone', `gone from the phone at step ${this.step} (${op.op}); Drive has it, its own row linked it until step ${P.confirmed} but not when it left${E && E.linksCleared != null ? ` (the office cleared that row's link cells at step ${E.linksCleared})` : ''}${E && E.attachedAt != null ? ` (the box was attached to a row by the operator at step ${E.attachedAt})` : ''}: ${where(P, shJ, rowsJ)}`);
        else this.fail('erased-unlinked', `gone from the phone at step ${this.step} (${op.op}); Drive has it, but no own row of its box ever linked it${E && E.attachedAt != null ? ` (the box was attached to a row at step ${E.attachedAt})` : ''}: ${where(P, shJ, rowsJ)}`);
      }
      // ... and then only by the purge's second tap (owner: no automatic clearing)
      this.count('cleared-without-purge');
      if (this.purgeStep !== this.step) this.fail('cleared-without-purge', `left the phone at step ${this.step} (${op.op}), which is no purge: ${where(P)}`); else { this.stats.purged++; if (E) E.purged = true; }
    }
    // 6. a photo on the phone is in its own box (or waiting to be sorted), never in another box
    for (const P of this.photos.values()) {
      if (P.state !== 'kept' || !onPhone.has(P.dims)) continue;
      const E = this.ent(P.ent); if (!E || !E.appId) continue;
      this.count('wrong-box');
      const recs = onPhone.get(P.dims), b = appBox.get(E.appId);
      if (recs.some(r => b && b.photos.includes(r.id))) continue;
      const others = phone.boxes.filter(x => x.id !== E.appId && recs.some(r => x.photos.includes(r.id))).map(x => [x.id, this.appToEnt.get(x.id) || '?']);
      if (others.length && !others.some(o => P.owners.has(o[1]) && P.limbo)) this.fail('wrong-box', `photo #${P.n} (${P.dims}) was given to box ${P.ent} [${E.appId}] but the phone lists it in ${JSON.stringify(others)}`);
    }
    // 6b. a kept photo stored on the phone is shown somewhere: in a card that lists it, or waiting to be sorted
    for (const P of this.photos.values()) {
      if (!['kept', 'limbo'].includes(P.state) || !onPhone.has(P.dims)) continue;
      this.count('photo-hidden');
      const recs = onPhone.get(P.dims);
      if (recs.some(r => !r.box || phone.boxes.some(b => b.photos.includes(r.id)))) continue;
      this.fail('photo-hidden', `photo #${P.n} (${P.dims}) of box ${P.ent} is stored on the phone (its record names box ${recs.map(r => r.box).join(',')}) but no card lists it and it is not waiting to be sorted (step ${this.step}, ${op.op})`);
    }
    // 5. bounded uploads per photo in one step (the app tries a failing save 4 times, then waits)
    const cap = 14 + 5 * this.triggers;      // (4 tries, 4 more when its row moved meanwhile, again after a restart inside the step)
    for (const [n, k] of this.sendsStep) { this.count('upload-loop'); if (k > cap) this.fail('upload-loop', `photo #${n} was uploaded ${k} times in step ${this.step} (${op.op}; ${this.triggers} sheet checks, restarts or Save-photos taps in it)`); }
    this.sendsStep = new Map(); this.triggers = 0;
    for (const e of this.t.errs.splice(0)) if (/^pageerror/.test(e)) this.stats.pageErrors.add(e.slice(0, 160));
    if (phase === 'heal') await this.checkHealed(phone, sheet, onPhone, byFileDims, where);
  }
  // 4. after healing: every kept photo of a box with its own row in the sheet is linked there (v11 with codes), or its
  //    card says why it waits (WAIT, a row to check, a row gone, more than 15 photos).
  async checkHealed(phone, sheet, onPhone, byFileDims, where) {
    if (this.extra.has('drive-dup') && !this.everWait) for (const P of this.photos.values()) {
      if (P.foreign || P.state === 'refused') continue;
      this.count('drive-dup');
      const n = (byFileDims.get(P.dims) || []).length;
      if (n > P.owners.size) this.fail('drive-dup', `photo #${P.n} of ${[...P.owners].join(',')} has ${n} Drive files: ${JSON.stringify(byFileDims.get(P.dims).map(id => this.be.drive.files.get(id).name))}`);
    }
    const keyOf = c => c.slice(0, 7).map((v, i) => i === 2 ? String(parseInt(v, 10) || 1) : String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '')).join('|');
    for (const E of this.ents.values()) {
      if (E.deleted || E.cardDeleted || !E.appId) continue;
      const rows = this.ownRows(E, sheet); if (!rows.length) continue;
      const kept = this.entPhotos(E.key).filter(P => !(E.kind === 'foreign' && P.foreign) && !P.limbo);
      const links = rows.flatMap(x => sheet.get(x.r).links), linkedP = new Set(links.map(l => this.photoOfFile(l.id)));
      if (this.ids && !E.disturbed && !E.codeBroken) {
        const cs = await this.cardOf(E.appId).catch(() => null);
        if (cs && !cs.bad.length) for (const l of links) {
          const P = this.photoOfFile(l.id); if (!P || P.v39saved) continue;
          this.count('stale-link');
          if ((P.state === 'removed' || P.ent !== E.key) && P.owners.has(E.key) && P.dropAt != null) this.fail('stale-link', `after healing, row ${rows.map(x => x.r).join(',')} of ${E.key} still links ${l.label} = photo #${P.n} (Drive ${l.id}), which the operator ${P.state === 'removed' ? 'removed' : 'moved to ' + P.ent} at step ${P.dropAt}; the card: ${JSON.stringify(cs.text.slice(0, 200))}`);
        }
      }
      const waiting = kept.filter(P => !linkedP.has(P) && P.unlinkedByOffice == null);
      this.count('heal-unlinked', kept.length); if (E.attachedAt != null) this.count('attach-unlinked', kept.length);   // (every kept photo is judged)
      if (!waiting.length) continue;
      // why the app may rightly keep them on the phone
      const row0 = sheet.get(rows[rows.length - 1].r), codeHere = rows.some(x => idPart((sheet.get(x.r) || {}).bk) === E.appId || (E.fid && idPart((sheet.get(x.r) || {}).bk) === E.fid));
      const twins = [...sheet.values()].filter(x => x !== row0 && x.cells[7] === row0.cells[7] && keyOf(x.cells) === keyOf(row0.cells)).length > 0;
      let excuse = '';
      if (this.mode !== 'v11') excuse = 'WAIT (backend ' + this.mode + ')';
      else if (E.codeBroken) excuse = 'its row\u2019s box code was typed over by hand';
      else if (twins && !codeHere) excuse = 'its row has an exact twin (claims refuse TWINS)';
      else if (E.disturbed) excuse = 'its row was written by a v39 phone';
      else if (!codeHere && rows.some(x => { const bk = (sheet.get(x.r) || {}).bk, F = bk && this.ent(this.idToEnt.get(idPart(bk)) || ''); return F && F.kind === 'foreign' && F.fid && !x.tag.otherClaim; })) excuse = 'its row carries another phone’s box code, moved there by a hand edit (only that phone can let go of it)';
      else if (!codeHere && row0.cells[7] !== G6.shownDay(this.day)) excuse = 'its row carries no code and was moved to another day by hand (Attach lists its own day only)';
      // the box's row lost its code by hand (deleted and typed again, its cells cut away from its links): the app cannot
      // know that row is the box's until the operator attaches it, and a card with nothing of its own waiting asks nothing
      // (its photos are kept on the phone and it says so)
      let quiet = null;
      if (!excuse && !codeHere) { quiet = await this.cardOf(E.appId).catch(() => null); if (quiet && !quiet.bad.length && !quiet.acts.some(a => /^(attach|still|keep|resend)/.test(a))) excuse = 'its row carries no box code (the office retyped or moved it) and its card asks nothing'; }
      const inDrive = P => (byFileDims.get(P.dims) || []).length > 0;
      // (more than 15 photos: 15 linked, the rest in Drive — counting the cells the office emptied by hand as taken)
      const byOffice = this.entPhotos(E.key).filter(P => P.unlinkedByOffice != null).length;
      const linkedN = new Set(links.map(l => l.id)).size;     // (distinct files: one file linked twice takes one photo's place)
      const unexcused = excuse ? [] : waiting.filter(P => !(linkedN + byOffice >= 15 && inDrive(P)));
      if (unexcused.length) {
        const P = unexcused[0], c = await this.cardOf(E.appId).catch(() => null);
        if (E.attachedAt != null && inDrive(P)) { this.fail('attach-unlinked', `after healing, box ${E.key} attached by the operator at step ${E.attachedAt}: ${where(P)} — in Drive but not linked on the row it was attached to; ${unexcused.length} of its photos wait; the card says: ${c ? JSON.stringify(c.text.slice(0, 300)) : '(no card on screen)'}`); }
        else this.fail('heal-unlinked', `after healing (online, retries run, queues empty, every card that asked answered) ${where(P)} — ${inDrive(P) ? 'in Drive but not linked on its row' : 'never saved to Drive'}; ${unexcused.length} of its photos wait; the card says: ${c ? JSON.stringify(c.text.slice(0, 400)) + ' buttons ' + JSON.stringify(c.acts) : '(no card on screen)'}`);
        continue;                                         // (muted: silent-wait judges only photos that wait for a reason)
      }
      // waiting for a reason: the card says so (a box the screen shows as not sent yet — its send's answer was lost — is
      // the send fuzzer's: its photos are not "waiting" there, the box is)
      const vst = ((await this.view()).cards[E.appId] || {}).st || '';
      if (vst && !/^(sent|dirty|wrong)$/.test(vst)) continue;
      this.count('silent-wait');
      let c = await this.cardOf(E.appId).catch(() => null);
      // (read open: a card already open is not closed by the tap that should open it)
      if (c && !TOLD.test(c.text) && !c.bad.length && !(((await this.view()).cards[E.appId] || {}).ex)) { await this.tap(`[data-id="${E.appId}"] [data-act="toggle"]`); await this.settle(); c = await this.cardOf(E.appId).catch(() => null); }
      const bar = (await this.view()).barText;
      if (c && (TOLD.test(c.text) || c.bad.length)) { this.stats.told++; continue; }
      if (TOLD.test(bar) && this.mode !== 'v11') { this.stats.told++; continue; }
      if (!c) {                                           // its card is not on today's screen: the bar must point to it
        if (/need(s)? checking|open that day|tap to see|tap to open|photos/i.test(bar)) { this.stats.told++; continue; }
        this.fail('silent-wait', `after healing ${waiting.length} kept photo(s) of box ${E.key} are not linked on its own row ${rows.map(x => x.r).join(',')} (${excuse || 'linked: ' + links.length}); its card is not on today's screen and the bar says nothing of it: "${bar}"`);
        continue;
      }
      this.fail('silent-wait', `after healing ${waiting.length} kept photo(s) of box ${E.key} are not linked on its own row ${rows.map(x => x.r).join(',')} (${excuse || 'linked: ' + links.length}) and its card says nothing of it: ${JSON.stringify(c.text.slice(0, 300))} … ${JSON.stringify((c.text.match(/✓ In the sheet[^.]*\./) || [''])[0])}; bar "${bar}"`);
    }
  }
}

/* ===================== operations (through the real screen, the real backend, the fake sheet as the office) ===================== */
const sel = (E, act) => `[data-id="${E.appId}"] [data-act="${act}"]`;
const NOT_SAVED = /NOT saved|couldn’t be saved|couldn’t be opened|was skipped|stopped answering|storage is full|Take it again/i;
async function jpegFiles(W, list) { const out = []; for (const P of list) out.push({ name: `p${P.n}.jpg`, mimeType: 'image/jpeg', buffer: await W.sess.jpeg(P.w, P.h) }); return out; }
async function openCam(W, selector) {
  if (!(await W.tap(selector))) return false;
  try { await W.page.waitForFunction(() => { try { const v = document.querySelector('#video'); return !!window.__ev('CAM.stream') && v.videoWidth > 0 && document.querySelector('#camMsg').hidden; } catch (e) { return false; } }, null, { timeout: 15000, polling: 30 }); }
  catch (e) { throw new HarnessError('the test camera did not start: ' + (await W.page.evaluate(() => document.querySelector('#camMsg').textContent).catch(() => '?'))); }
  return true;
}
async function shot(W, P) {
  await W.page.evaluate(([w, h]) => window.__fz.cam.set(w, h), [P.w, P.h]);
  try { await W.page.waitForFunction(([w, h]) => { const v = document.querySelector('#video'); return v.videoWidth === w && v.videoHeight === h; }, [P.w, P.h], { timeout: 10000, polling: 20 }); }
  catch (e) { throw new HarnessError(`the test camera did not show ${P.dims}`); }
  let ok = false;
  for (let i = 0; i < 50 && !ok; i++) { ok = await W.ev('(() => { const n0 = CAM.n; document.querySelector("#shutter").click(); return CAM.n > n0; })()'); if (!ok) await sleep(100); }
  if (!ok) throw new HarnessError('the shutter took no shot');
  await W.ev('CAM.queue.then(() => 1)');
}
const camHidden = W => W.page.waitForFunction(() => document.querySelector('#cam').hidden, null, { timeout: 30000, polling: 30 }).catch(() => { throw new Violation('no-settle', 'the camera did not close within 30 s of DONE / Close'); });
// What became of the photos just given: on the phone (kept), or not — then a storage failure must be in force AND the
// screen must have said so.
async function afterGive(W, E, given, isNew, ctx) {
  await W.settle();
  const phone = await W.snap(), have = new Map(phone.photos.filter(p => p.dims).map(p => [p.dims, p]));
  const shown = (ctx.pre || '') + (await W.log()).slice(ctx.log0).map(x => x.t).join(' | ') + ' | ' + (await W.view()).notice;
  const told = NOT_SAVED.test(shown);
  for (const P of given) {
    W.count('shot-lost');
    if (have.has(P.dims)) { P.state = 'kept'; continue; }
    P.state = 'refused';
    if (ctx.cut) { W.stats.unannouncedGallery += told ? 0 : 1; continue; }                 // (the app was killed while it saved: see the fuzzer's limits)
    if (!ctx.storageFail) W.fail('shot-lost', `photo #${P.n} (${P.dims}) given to box ${P.ent} (${ctx.via}) is not on the phone though its storage worked; shown: ${shown.slice(0, 300)}`);
    else if (!told) W.fail('shot-lost', `photo #${P.n} (${P.dims}) given to box ${P.ent} (${ctx.via}) is not on the phone (storage failing) and nothing on screen said it was NOT saved; shown: ${shown.slice(0, 300)}`);
  }
  const first = given.find(P => P.state === 'kept'), rec = first && have.get(first.dims);
  if (isNew) {
    if (!first) { W.ents.delete(E.key); return; }
    const other = rec.box && W.appToEnt.get(rec.box);
    // A box in progress left with no photo (its only ones were removed, or never stored) shows as no box in progress: the
    // app goes on with it, and so does the oracle (the new photos are that box's).
    if (other && other !== E.key && !W.ent(other).deleted && !W.entPhotos(other, ['kept', 'drive']).some(P => !given.includes(P)) && (ctx.empties ? ctx.empties.has(other) : !W.rowsOf(other).length)) {
      for (const P of given) { P.ent = other; P.owners = new Set([other]); }
      W.ents.delete(E.key); return;
    }
    if (other && other !== E.key) W.fail('wrong-box', `photo #${first.n} started a new box (none was in progress on screen) but the phone put it into box ${other} [${rec.box}]`);
    if (rec.box) W.learnApp(E, rec.box);
  }
}
async function armed(W) { return W.page.evaluate(() => window.__fz.idbDrop); }
async function card(W, E, expand = true) {
  if (!E || !E.appId) return null;
  let c = (await W.view()).cards[E.appId]; if (!c) return null;
  if (expand && !c.ex) { await W.tap(sel(E, 'toggle')); await W.settle(); c = (await W.view()).cards[E.appId]; }
  return c || null;
}
async function openLb(W, P) {
  const E = W.ent(P.ent), c = await card(W, E); if (!c) return null;
  const phone = await W.snap(), rec = phone.photos.find(p => p.dims === P.dims && c.thumbs.includes(p.id)); if (!rec) return null;
  await W.tap(`[data-id="${E.appId}"] [data-photo="${rec.id}"]`);
  if (!(await W.view()).lb) return null;
  if (await W.page.evaluate(() => document.querySelector('#lbTools').hidden)) { await W.tap('#lbClose'); return null; }
  return rec;
}
// waits until cond() or the app is at rest (whichever first); true when cond() held
async function until(W, cond, ms = 20000) {
  const t0 = Date.now(); let rest = 0;
  for (;;) {
    if (cond()) return true;
    let idle = false; if (W.pending === 0) { try { idle = await W.page.evaluate(() => !!window.__fz && window.__fz.idle()); } catch (e) {} }
    rest = idle ? rest + 1 : 0;
    if (rest >= 4 || Date.now() - t0 > ms) return cond();
    await sleep(25);
  }
}
function newGate(W, op, processed) { const g = W.gate = { op, processed, hit: false }; g.arrivedP = new Promise(r => { g.arrived = r; }); g.released = new Promise(r => { g.release = r; }); return g; }
const forget = (W, given) => given.forEach(P => { W.photos.delete(P.n); W.byDims.delete(P.dims); });
// the box's own row (its last one), or none
const ownRow = (W, key) => { const rs = W.rowsOf(key); return rs.length ? rs[rs.length - 1] : null; };
// a foreign row typed in the office (its tag and its oracle record)
function officeEnt(W, key, cells, extra = {}) { const E = Object.assign({ key, kind: 'foreign', office: true, cells: cells.slice(0, 7), fid: null, appId: null, mine: [] }, extra); W.ents.set(key, E); return E; }

const OPS = {
  // photos into the box in progress (the screen says which; none: the first photo starts a new box)
  async box(W, op) {
    await W.closeOverlays();
    const v = await W.view(); let E, isNew = false;
    if (v.cur) { const k = W.appToEnt.get(v.cur); if (!k) throw new HarnessError('the box in progress on screen is not one the oracle knows: ' + v.cur); E = W.ent(k); }
    else { let key = op.ent; while (W.ents.has(key)) key += '+'; E = { key, kind: 'own', appId: null }; W.ents.set(key, E); isNew = true; }
    const given = op.photos.map(s => W.newPhoto(s, E.key)).filter(Boolean);
    if (!given.length) { if (isNew) W.ents.delete(E.key); return 'skip'; }
    // (boxes left with no photo and no row before these photos: the app may go on with one of them as the box in progress)
    const empties = new Set([...W.ents.values()].filter(x => x.kind === 'own' && !x.deleted && x.key !== E.key && !W.entPhotos(x.key, ['kept', 'drive']).length && !W.rowsOf(x.key).length).map(x => x.key));
    const ctx = { via: op.via, storageFail: W.idb !== '' || (await armed(W)) >= 2, log0: (await W.log()).length, empties };
    if (op.via === 'gallery') await W.page.setInputFiles('#pickAll', await jpegFiles(W, given));
    else if (op.via === 'phone') for (const P of given) { await W.page.setInputFiles('#nativeCam', await jpegFiles(W, [P])); await W.ev('nativeQ.then(() => 1)'); }
    else {
      if (!(await openCam(W, '#camBtn'))) { forget(W, given); if (isNew) W.ents.delete(E.key); return 'skip'; }
      for (const P of given) await shot(W, P);
      if (op.end === 'next') { await W.tap('#newBoxBtn'); await W.ev('nativeQ.then(() => 1)'); }
      await W.tap(op.end === 'close' ? '#camClose' : '#camDone');
      await camHidden(W);
    }
    if (op.via !== 'quick' && op.end === 'finish') { await W.ev('nativeQ.then(() => 1)'); await W.tap('#curFinish'); }
    await afterGive(W, E, given, isNew, ctx);
  },
  async finish(W) { await W.closeOverlays(); if (!(await W.view()).cur) return 'skip'; await W.tap('#curFinish'); },
  // "Looks good" when it waits on Check, then "Send to sheet"
  async send(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent); if (!E || !W.hasLabel(E.key)) return 'skip';
    let c = await card(W, E); if (!c) return 'skip';
    if (c.st === 'check' && c.acts.includes('ok')) { await W.tap(sel(E, 'ok')); await W.settle(); c = await card(W, E); }
    if (!c || !c.acts.includes('send1')) return 'skip';
    await W.tap(sel(E, 'send1'));
  },
  // "+ Camera" on a card (sent or not, this phone's or another's), shots, then DONE or Close
  async camCard(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c || !c.acts.includes('cam')) return 'skip';
    const given = op.photos.map(s => W.newPhoto(s, E.key)).filter(Boolean); if (!given.length) return 'skip';
    const ctx = { via: '+ Camera', storageFail: W.idb !== '' || (await armed(W)) >= 2, log0: (await W.log()).length };
    if (!(await openCam(W, sel(E, 'cam')))) { forget(W, given); return 'skip'; }
    for (const P of given) await shot(W, P);
    await W.tap(op.end === 'close' ? '#camClose' : '#camDone');
    await camHidden(W);
    await afterGive(W, E, given, false, ctx);
  },
  async lbRemove(W, op) {
    await W.closeOverlays();
    const P = W.photos.get(op.photo); if (!P || !['kept', 'drive'].includes(P.state)) return 'skip';
    if (!(await openLb(W, P))) return 'skip';
    await W.tap('#lbDel');
    if (op.taps === 2) { await W.tap('#lbDel'); P.state = 'removed'; P.dropAt = W.step; } else await W.tap('#lbClose');
  },
  async lbMove(W, op) {
    await W.closeOverlays();
    const P = W.photos.get(op.photo); if (!P || !['kept', 'drive'].includes(P.state)) return 'skip';
    const from = W.ent(P.ent); if (!(await openLb(W, P))) return 'skip';
    const opts = await W.page.evaluate(() => [...document.querySelector('#lbMove').options].map(o => o.value));
    let T = op.to === 'new' ? null : W.ent(op.to);
    if (op.to !== 'new' && (!T || !T.appId || !opts.includes(T.appId))) { await W.tap('#lbClose'); return 'skip'; }
    await W.page.evaluate(v => { document.querySelector('#lbMove').value = v; }, T ? T.appId : '__new');
    await W.tap('#lbMoveBtn'); await W.settle();
    const phone = await W.snap(), rec = phone.photos.find(p => p.dims === P.dims);
    if (rec && rec.box === from.appId && (phone.boxes.find(b => b.id === from.appId) || { photos: [] }).photos.includes(rec.id)) return 'skip';   // the app said it couldn't (still loading): it stayed
    const listed = id => !!rec && !!id && (phone.boxes.find(b => b.id === id) || { photos: [] }).photos.includes(rec.id);
    if (!T) {
      const nb = phone.boxes.find(b => !W.appToEnt.has(b.id) && rec && b.photos.includes(rec.id));
      if (!nb) { P.state = 'limbo'; P.limbo = true; W.stats.limbo = (W.stats.limbo || 0) + 1; return; }       // (see below)
      let key = op.newEnt || ('M' + P.n); while (W.ents.has(key)) key += '+'; T = { key, kind: 'own', appId: null }; W.ents.set(key, T); W.learnApp(T, nb.id);
    }
    // In neither box (the move stopped half way: phone storage refused a write): the oracle stops following this photo.
    if (!listed(T.appId)) { P.state = 'limbo'; P.limbo = true; P.owners.add(T.key); W.stats.limbo = (W.stats.limbo || 0) + 1; return; }
    P.owners.add(T.key); P.ent = T.key; P.state = 'kept'; P.dropAt = W.step; P.foreign = false;
  },
  async lbKind(W, op) {
    await W.closeOverlays();
    const P = W.photos.get(op.photo); if (!P || !['kept', 'drive'].includes(P.state)) return 'skip';
    if (!(await openLb(W, P))) return 'skip';
    await W.tap('#lbKind');
  },
  // "Delete box" / "Delete card", then its second tap (Delete) or Keep
  async del(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c || !c.acts.includes('del')) return 'skip';
    await W.tap(sel(E, 'del'));
    if (op.taps !== 2) { await W.tap(sel(E, 'del-no')); return; }
    if (!(await W.tap(sel(E, 'del-yes')))) return 'skip';
    await W.settle();
    if (E.kind === 'own') E.deleted = true; else E.cardDeleted = true;
    for (const P of W.photos.values()) if (P.ent === E.key && P.state === 'kept') { P.state = 'removed'; P.dropAt = W.step; }
    W.appToEnt.delete(E.appId); E.appId = null;
  },
  // 8 days later: Settings, "Delete photos of boxes already in the sheet", and (taps 2) its second tap. The sheet as it is
  // at that tap is what invariant 1 judges the photos that leave by.
  async purge(W, op) {
    await W.closeOverlays();
    if (op.age !== false) await W.ev(`Promise.all(allBoxes().map(b => patchBox(b.id, x => { x.createdAt -= ${DAY8}; if (x.sentAt) x.sentAt -= ${DAY8}; }).catch(() => 0))).then(() => 1)`);
    await W.settle();
    if (op.fresh) { await W.fireSync(); await W.settle(); }   // (a sheet check just before, as the open app makes every 30 s)
    const split = op.taps === 2 && Array.isArray(op.split) && op.split.length;
    if (split) await W.page.evaluate(() => { window.__fz.longPurge = true; });     // (its "Tap again" window held open)
    try {
      await W.tap('#gearBtn'); await W.tap('#purgeBtn');
      if (split) {
        // Between the two taps (the button says "Tap again to delete N photos", for 10 s) the office changes the sheet and
        // the app's 30-s sheet check sees it: the second tap must delete only what is safe at THAT moment.
        W.stats.splitPurges++;
        for (const sub of op.split) {
          if (!OPS[sub.op] || !/^(office[A-Z]\w*|sync)$/.test(sub.op)) continue;   // (sheet edits and the sheet check only: the settings stay open)
          const r = await OPS[sub.op](W, sub); if (r !== 'skip') await W.settle();
        }
        if ((await W.view()).settings === false) await W.tap('#gearBtn');
      }
      if (op.taps === 2 && (!split || (await W.ev('S.purgeConfirm').catch(() => false)))) {
        W.purgeStep = W.step;
        const sheet = W.sheetTruth(); W.purgeSnap = { step: W.step, sheet, own: new Map([...W.ents.values()].map(E => [E.key, W.ownRows(E, sheet)])) };
        await W.tap('#purgeBtn'); await W.settle();
      }
      else await W.page.waitForFunction(() => { try { return !window.__ev('S.purgeConfirm'); } catch (e) { return false; } }, null, { timeout: 10000, polling: 30 }).catch(() => {});
    } finally {
      if (split) await W.page.evaluate(() => { window.__fz.longPurge = false; });
      await W.page.evaluate(() => { const b = document.querySelector('#setClose'); if (b) b.click(); });
    }
  },
  // "Send as a new row" on a card whose row the app says is gone
  async resend(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c || !c.acts.includes('resend')) return 'skip';
    E.resendSeq = W.appendSeq; E.resent = (E.resent || 0) + 1; E.resendPending = true;
    await W.tap(sel(E, 'resend'));
  },
  async plan(W, op) {
    const v = await W.view(); if (!v.plan) return 'skip';
    if (op.choice === 'adopt' && v.adopt) {
      const txt = await W.page.evaluate(() => document.querySelector('#plan [data-adopt]').textContent), m = txt.match(/#(\d+) is row (\d+)/), log0 = (await W.log()).length;
      // the operator says: this box IS that row (noted before the tap: the write it makes is judged as it happens)
      let key = null, tag = null, added = false;
      if (m) { const phone = await W.snap(), b = phone.boxes.find(x => String(x.seq) === m[1] && !x.sheetRow && x.day === W.day); key = b && W.appToEnt.get(b.id); tag = W.rowTag.get(+m[2]); if (key && tag && !W.owns(tag, key)) { tag.alias.push(key); added = true; } }
      await W.tap('#plan [data-adopt]'); await W.settle();
      const said = (await W.log()).slice(log0).map(x => x.t).join(' | ');
      if (m && /marked as sent/.test(said)) { if (key && !tag) W.rowTag.set(+m[2], { id: ++W.tagN, ent: key, seq: ++W.appendSeq, alias: [] }); }
      else if (added) tag.alias = tag.alias.filter(a => a !== key);
      return;
    }
    await W.tap(op.choice === 'cancel' ? '#planCancel' : '#planSkip');
  },
  // the operator answers a card that asks (its row changed, copied, gone, sent before codes): as the box really is — or,
  // op.wrong, says [Not this box] though it is
  async decide(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent); if (!E || !E.appId) return 'skip';
    if (!(await card(W, E))) return 'skip';
    let c = await W.cardOf(E.appId); if (!c) return 'skip';
    const acts = c.acts, rowsAct = a => acts.filter(x => x.startsWith(a + '@')).map(x => +x.split('@')[1]);
    const own = new Set(W.rowsOf(E.key).map(x => x.r)), ids = [E.appId, E.fid].filter(Boolean);
    const coded = [...W.be.sh.rows.keys()].filter(r => r >= 100 && r < 9000 && ids.includes(idPart(W.be.sh.id(r))));
    const note = k => { W.stats.decisions[k] = (W.stats.decisions[k] || 0) + 1; };
    if (acts.includes('still') && acts.includes('notthis')) {
      const isIt = coded.length === 1 && own.has(coded[0]);
      if (isIt && !op.wrong) { note('still'); await W.tap(sel(E, 'still')); }
      else { note(isIt ? 'notthis-wrong' : 'notthis'); await W.tap(sel(E, 'notthis')); }
      return;
    }
    const keep = rowsAct('keep');
    if (keep.length) {
      const tags = keep.map(r => [r, W.rowTag.get(r)]), orig = tags.find(([, t]) => W.owns(t, E.key) && !t.copy) || tags.find(([, t]) => W.owns(t, E.key));
      const copy = tags.find(([r, t]) => t && t.copy && orig && r !== orig[0]);
      if (op.how === 'office' && copy) { note('office-deletes-copy'); W.be.sh.deleteRows(copy[0], 1); return; }   // the office deletes the copied row
      if (!orig) return 'skip';
      const log0 = (await W.log()).length;
      note('keep'); await W.tap(`[data-id="${E.appId}"] [data-act="keep"][data-row="${orig[0]}"]`); await W.settle();
      // The operator said which row IS the box: the other rows that carried its code are copies now, no longer its own (a
      // photo or a code written there afterwards is written to a row that is not the box's).
      if (/keeps box/.test((await W.log()).slice(log0).map(x => x.t).join(' | '))) {
        for (const [r, t] of tags) if (t && r !== orig[0] && W.owns(t, E.key)) { if (t.ent === E.key) t.ent = '~copy of ' + E.key; t.alias = t.alias.filter(a => a !== E.key); t.copyOf = E.key; }
        W.stats.keptOnly++;
      }
      return;
    }
    // [Attach to row N] from the hint "Row N holds exactly this box": the operator trusts what the card shows — stale: as the
    // sheet was at the last sheet check (rows may have moved by hand since; nothing re-checks before the tap)
    const hint = rowsAct('attach-hint'), ownAtSync = r => { const t = W.syncTags.get(r); return !!t && !t.husk && (t.ent === E.key || t.alias.includes(E.key)); };
    // (the box counts as attached only once the app says so: a claim refused leaves it as it was)
    const attached = async (tapSel) => { const l0 = (await W.log()).length; await W.tap(tapSel); await W.settle(); if (/is attached to row/.test((await W.log()).slice(l0).map(x => x.t).join(' | '))) E.attachedAt = W.step; };
    if (hint.length && (own.has(hint[0]) || (op.stale && ownAtSync(hint[0])))) { note(own.has(hint[0]) ? 'attach-hint' : 'attach-hint-stale'); await attached(`[data-id="${E.appId}"] [data-act="attach-hint"][data-row="${hint[0]}"]`); return; }
    if (acts.includes('attach') && own.size) {
      await W.tap(sel(E, 'attach')); await W.settle();
      c = await W.cardOf(E.appId);
      const rows = c ? c.acts.filter(x => x.startsWith('attach-row@')).map(x => +x.split('@')[1]) : [];
      const pick = rows.find(r => own.has(r));
      if (pick) { note('attach'); await attached(`[data-id="${E.appId}"] [data-act="attach-row"][data-row="${pick}"]`); return; }
      note(rows.length ? 'attach-not-listed' : 'attach-none'); await W.tap(sel(E, 'attach-close'));
      return;
    }
    if (acts.includes('resend') && op.resend && !own.size) { note('resend'); E.resendSeq = W.appendSeq; E.resent = (E.resent || 0) + 1; E.resendPending = true; await W.tap(sel(E, 'resend')); return; }
    return 'skip';
  },
  async reload(W) { await W.reload(); },
  // the operator fixes the weight on a card (it then has a change of its own waiting: Update, and the card's buttons)
  async cardEdit(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c) return 'skip';
    const id = `[id="wt-${E.appId}"]`;
    if (!(await W.page.$(id))) return 'skip';
    await W.page.fill(id, String(op.weight)); await W.page.press(id, 'Tab');
  },
  // the office types a batch of rows in at the log's end (a desk's backlog): each is a "typed in sheet" card here
  async officeBulk(W, op) {
    const end = W.logEnd(), n = op.n || 40;
    for (let i = 0; i < n; i++) {
      const key = 'K' + op.k + '_' + i, cells = ['DESK ' + (op.k * 100 + i), '1Z999AA1' + String(1000000000 + op.k * 1000 + i), '1', String(5 + (i % 40)), 'UPS', 'NO INVOICE', 'THING ' + i + ' (1 TOTAL)'];
      G6.boxRow(W.be.sh, end + 1 + i, W.day, cells);
      W.rowTag.set(end + 1 + i, { id: ++W.tagN, ent: key, seq: ++W.appendSeq, alias: [] });
      officeEnt(W, key, cells);
    }
  },
  // + Camera open on a typed card while the office types a forgotten package in at the top of the day and fixes that
  // card's weight; the shutter is pressed while the 30-s sheet check that sees it runs (stage-1 typed_sync_shot)
  async camSync(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent); if (!E || !E.office) return 'skip';
    const c = await card(W, E); if (!c || !c.acts.includes('cam')) return 'skip';
    const P = W.newPhoto(op.photo, E.key); if (!P) return 'skip';
    const ctx = { via: '+ Camera during a sheet check', storageFail: W.idb !== '' || (await armed(W)) >= 2, log0: (await W.log()).length };
    if (!(await openCam(W, sel(E, 'cam')))) { forget(W, [P]); return 'skip'; }
    await W.page.evaluate(([w, h]) => window.__fz.cam.set(w, h), [P.w, P.h]);
    await W.page.waitForFunction(([w, h]) => { const v = document.querySelector('#video'); return v.videoWidth === w && v.videoHeight === h; }, [P.w, P.h], { timeout: 10000, polling: 20 });
    W.be.sh.insertRowsBefore(100, 1); G6.boxRow(W.be.sh, 100, W.day, op.cells);
    W.rowTag.set(100, { id: ++W.tagN, ent: op.newEnt, seq: ++W.appendSeq, alias: [] }); officeEnt(W, op.newEnt, op.cells);
    const x = ownRow(W, E.key); if (x) W.be.sh.set(x.r, 4, Number(op.weight));
    W.noteSync();
    const took = await W.page.evaluate(async () => {
      const z = window.__fz, ev = window.__ev, n0 = ev('CAM.n'), t0 = Date.now(), tick = () => new Promise(r => setTimeout(r, 0));
      z.fire(30000);
      while (Date.now() - t0 < 8000 && !(z.inflight > 0)) await tick();          // the sheet check's request is out …
      while (Date.now() - t0 < 8000 && z.inflight > 0) await tick();             // … and answered: the check runs now
      const busy = !!ev('syncBusy');
      document.querySelector('#shutter').click();
      return ev('CAM.n') > n0 ? (busy ? 'during' : 'after') : '';
    });
    if (!took) await shot(W, P); else await W.ev('CAM.queue.then(() => 1)');
    await W.tap('#camDone'); await camHidden(W);
    W.stats.camSync = (W.stats.camSync || 0) + (took === 'during' ? 1 : 0);
    await afterGive(W, E, [P], false, ctx);
  },
  // the app is killed while a save is on its way: a photo save (after + Camera on a sent card) or a row write
  async kill(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c) return 'skip';
    if (op.what === 'append') {
      if (!W.hasLabel(E.key)) return 'skip';
      if (c.st === 'check' && c.acts.includes('ok')) { await W.tap(sel(E, 'ok')); await W.settle(); }
      if (!((await card(W, E)) || { acts: [] }).acts.includes('send1')) return 'skip';
      const g = newGate(W, 'append', !!op.processed);
      await W.tap(sel(E, 'send1'));
      const hit = await until(W, () => g.hit);
      if (hit) { W.stats.kills++; await W.page.reload({ waitUntil: 'load' }); }
      W.gate = null; g.release();
      if (hit) await W.booted();
      return hit ? undefined : 'skip';
    }
    if (!c.acts.includes('cam')) return 'skip';
    const given = op.photos.map(s => W.newPhoto(s, E.key)).filter(Boolean); if (!given.length) return 'skip';
    const ctx = { via: '+ Camera (killed mid-save)', storageFail: W.idb !== '' || (await armed(W)) >= 2, log0: 0 };
    if (!(await openCam(W, sel(E, 'cam')))) { forget(W, given); return 'skip'; }
    for (const P of given) await shot(W, P);
    const g = newGate(W, 'photos', !!op.processed);
    await W.tap('#camDone'); await camHidden(W);
    const hit = await until(W, () => g.hit);
    ctx.pre = (await W.log()).map(x => x.t).join(' | ') + ' | ';        // (what the screen said before the app was killed)
    if (hit) { W.stats.kills++; await W.page.reload({ waitUntil: 'load' }); }
    W.gate = null; g.release();
    if (hit) await W.booted();
    await afterGive(W, E, given, false, ctx);
  },
  // A photo save is on its way (the harness holds it at the backend's door) while the operator, the office or the clock
  // does something else (op.then: operations run meanwhile); then the save goes through and its answer arrives.
  async race(W, op) {
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c || !c.acts.includes('cam') || !W.rowsOf(E.key).length) return 'skip';
    const given = op.photos.map(s => W.newPhoto(s, E.key)).filter(Boolean); if (!given.length) return 'skip';
    const ctx = { via: '+ Camera (its save held back)', storageFail: W.idb !== '' || (await armed(W)) >= 2, log0: (await W.log()).length };
    if (!(await openCam(W, sel(E, 'cam')))) { forget(W, given); return 'skip'; }
    for (const P of given) await shot(W, P);
    const g = newGate(W, 'photos', false); g.pass = true;
    await W.tap('#camDone'); await camHidden(W);
    const hit = await until(W, () => g.hit);
    try {
      if (hit) {
        W.stats.races = (W.stats.races || 0) + 1; W.held = true;
        await afterGive(W, E, given, false, ctx);
        for (const sub of op.then || []) { if (!OPS[sub.op] || ['race', 'kill', 'heal', 'reload', 'legacy', 'moveRace'].includes(sub.op)) continue; const r = await OPS[sub.op](W, sub); if (r !== 'skip') await W.settle(); }
      }
    } finally { W.held = false; W.gate = null; g.release(); }
    if (!hit) await afterGive(W, E, given, false, ctx);
    return hit ? undefined : 'skip';
  },
  // + Camera on a sent card, and the office inserts a row above the box's row in the instant between the backend's
  // code read and its write (the beforeWrite hook): MOVED (spec risk 1: caught afterwards, not prevented)
  async moveRace(W, op) {
    if (!W.ids) return 'skip';
    await W.closeOverlays();
    const E = W.ent(op.ent), c = await card(W, E); if (!c || !c.acts.includes('cam') || !ownRow(W, E.key)) return 'skip';
    const given = op.photos.map(s => W.newPhoto(s, E.key)).filter(Boolean); if (!given.length) return 'skip';
    const ctx = { via: '+ Camera (a row inserted mid-write)', storageFail: W.idb !== '' || (await armed(W)) >= 2, log0: (await W.log()).length };
    if (!(await openCam(W, sel(E, 'cam')))) { forget(W, given); return 'skip'; }
    for (const P of given) await shot(W, P);
    // (armed for this phone's next photo save only: the edit happens inside that request, between its read and its write)
    W.writeRace = { op: /^photosId$/, edit: /^(deleteAbove|insertAbove)$/.test(op.edit) ? op.edit : 'insert', used: false };
    try { await W.tap('#camDone'); await camHidden(W); await afterGive(W, E, given, false, ctx); if (W.writeRace.hit) W.stats.moveRaces = (W.stats.moveRaces || 0) + 1; }
    finally { W.writeRace = null; }
  },
  // A claim — the first photo on a typed card (claim attach), [Not this box] (release), [Keep row N] (keep), [Attach to
  // row N] — while the office inserts a row, or deletes the one above, in the instant between the backend's read and its
  // write: the backend must answer MOVED (or put things right), never write the code on another row or wipe one.
  async claimRace(W, op) {
    if (!W.ids || !op.then || !OPS[op.then.op] || !/^(camCard|decide)$/.test(op.then.op)) return 'skip';
    W.writeRace = { op: /^claim$/, edit: /^(deleteAbove|insertAbove)$/.test(op.edit) ? op.edit : 'insert', used: false };
    try {
      const r = await OPS[op.then.op](W, op.then); await W.settle();
      if (r === 'skip' || !W.writeRace.used) return 'skip';
      W.stats.claimRaces++; if (W.writeRace.hit) W.stats.claimRaceHits = (W.stats.claimRaceHits || 0) + 1;
    } finally { W.writeRace = null; }
  },
  // 30 seconds pass: the app's sheet check (and its watch-list retry, and the WAIT ping when its 5 minutes are up) fire
  async sync(W) { await W.fireSync(); },
  // minutes pass (photo saves that failed wait 2 minutes to an hour before they go again; the WAIT ping 5)
  async wait(W, op) {
    const ms = (op.min || 5) * 60000; if (W.skew + ms > W.maxSkew) return 'skip';
    W.skew += ms; await W.setFlags(); W.noteSync();
    await W.page.evaluate(() => { const z = window.__fz; z.fire(60000); z.fire(30000); z.fire(180000); });
  },
  async offline(W, op) {
    W.offline = !!op.on;
    if (!op.on) await W.page.evaluate(() => window.dispatchEvent(new Event('online')));
  },
  // uploads only: 'drop' (the request never arrives), 'lost' (saved, the answer is lost), 'ok'
  async net(W, op) { W.net = op.mode; if (op.mode === 'ok') { W.ctl.lose.photos = 0; W.ctl.lose.photosId = 0; } },
  // Drive: 'down' (every upload fails), 'failAt' k (the k-th file from now fails, once), 'ok'
  async drive(W, op) { if (op.mode === 'failAt') { W.driveFailIn = op.k || 1; W.drive = 'ok'; } else { W.drive = op.mode; W.driveFailIn = 0; } },
  async loseAppend(W) { W.loseAppend = true; },
  // phone storage: '' works, 'photos' (photo writes refused: full), 'all' (every write refused)
  async idb(W, op) { W.idb = op.mode || ''; W.idbStyle = op.style || 'throw'; await W.setFlags(); },
  // the storage connection drops n times (1: the app reconnects; 2: it can't)
  async idbDrop(W, op) { await W.page.evaluate(n => { window.__fz.idbDrop = n; }, op.n || 1); },
  // the bar's button: Send N / Update N / Save photos for N rows / N boxes need checking / open that day
  async barTap(W) { await W.closeOverlays(); if (!(await W.view()).bar) return 'skip'; await W.tap('#sendBtn'); },
  async expand(W, op) { await W.closeOverlays(); const E = W.ent(op.ent); if (!E || !E.appId || !(await W.view()).cards[E.appId]) return 'skip'; await W.tap(sel(E, 'toggle')); },
  /* ----- the office, by hand in the sheet (every edit moves the owner tags as the sheet moves the rows) ----- */
  async officeDelete(W, op) { const x = ownRow(W, op.ent); if (!x) return 'skip'; W.be.sh.deleteRows(x.r, 1); },
  async officeInsert(W, op) { const x = ownRow(W, op.ent); if (!x) return 'skip'; W.be.sh.insertRowsBefore(x.r, 1); },
  // a field fixed by hand (the weight: a real tracking number still passes the gate, any other box is CHECK)
  async officeEdit(W, op) { const x = ownRow(W, op.ent); if (!x) return 'skip'; W.be.sh.set(x.r, 4, Number(op.weight)); const E = W.ent(op.ent); if (E) E.edited = W.step; },
  async officeRedate(W, op) { const x = ownRow(W, op.ent); if (!x) return 'skip'; W.be.sh.set(x.r, 8, G6.dateOf(G6.daysAgo(1))); },
  // the row emptied: every cell but its box code (old fuzzer's), or only A:G (links, date and code stay): an emptied row
  async officeClear(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const r = x.r, m = W.be.sh.rows.get(r);
    if (op.cols === 'AG') W.be.sh.clearCells(r, 1, 7); else if (m) for (const c of [...m.keys()]) if (c <= 62) W.be.sh.set(r, c, '');
    x.tag.husk = true; x.tag.gone = W.step;
  },
  // the office clears link cells of the box's row after a save (one link, or all of them)
  async officeClearLinks(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const cs = []; for (let c = 48; c < 63; c++) { const v = W.be.sh.get(x.r, c); if (typeof v === 'string' && v.startsWith('=')) cs.push(c); }
    if (!cs.length) return 'skip';
    const which = op.all ? cs : [cs[(op.k || 0) % cs.length]];
    for (const c of which) { const P = W.photoOfFile((String(W.be.sh.get(x.r, c)).match(/\/d\/([\w-]+)/) || [])[1]); if (P && P.unlinkedByOffice == null) P.unlinkedByOffice = W.step; W.be.sh.set(x.r, c, ''); }
    const E = W.ent(op.ent); if (E) E.linksCleared = W.step;
  },
  // a whole row dragged to another place in the log (its code and links go with it)
  async officeMove(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const end = W.logEnd(), to = op.to === 'top' ? 100 : op.to === 'end' ? end : Math.max(100, Math.min(end, x.r + (op.by || 2)));
    if (to === x.r) return 'skip';
    const tag = x.tag; W.rowTag.delete(x.r);
    W.be.sh.moveRow(x.r, to); W.rowTag.set(to, tag);
  },
  // a whole row cut and pasted below the log's end (its old place left empty)
  async officeCutRow(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const to = W.logEnd() + 1; W.rowTag.delete(x.r); W.be.sh.cutRow(x.r, to); W.rowTag.set(to, x.tag);
  },
  // A:H cut and pasted below the log's end: the box's cells move, its links and box code stay on the emptied row
  async officeCutCells(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const to = W.logEnd() + 1; W.be.sh.cutCells(x.r, to, 1, 8);
    x.tag.husk = true; x.tag.gone = W.step;
    W.rowTag.set(to, { id: ++W.tagN, ent: x.tag.ent, seq: ++W.appendSeq, alias: x.tag.alias.slice(), moved: W.step });
  },
  // a whole row copied (Ctrl+C a row, insert copied row right below it): two rows, one code
  async officeCopy(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    W.be.sh.copyRow(x.r, x.r + 1);
    W.rowTag.set(x.r + 1, { id: ++W.tagN, ent: x.tag.ent, seq: x.tag.seq, alias: x.tag.alias.slice(), copy: true });
  },
  // the day's rows sorted by customer: whole rows (codes and links move with them), or only A:H selected (cols 8: the
  // cells move, each row's links and box code stay where they were — the owner tags follow the cells)
  async officeSort(W, op) {
    const end = W.logEnd(); if (end < 101) return 'skip';
    const sh = W.be.sh, key = row8 => String(row8[0] || ''), rs = [];
    for (let r = 100; r <= end; r++) rs.push({ r, k: key(sh.row(r)) });
    rs.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r - b.r));
    if (rs.every((x, i) => x.r === 100 + i)) return 'skip';
    sh.sortRows(100, end, key, op && op.cols ? op.cols : undefined);
    if (op && op.cols) { W.stats.partialSorts = (W.stats.partialSorts || 0) + 1; for (const F of W.ents.values()) if (F.kind === 'foreign' && W.rowsOf(F.key).length) F.overwrittenAt = W.step; }   // (cards follow codes, the cells moved: see officeOverwrite)
    const next = new Map(); for (const [k, v] of W.rowTag) if (k < 100 || k > end) next.set(k, v);
    rs.forEach((x, i) => { const t = W.rowTag.get(x.r); if (t) next.set(100 + i, t); });
    W.rowTag = next;
  },
  // the row deleted by mistake and typed in again at the same place (same cells and day; no code, no links)
  async officeRetype(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const cells = W.be.sh.row(x.r).slice(0, 7), day = W.day, r = x.r;
    W.be.sh.deleteRows(r, 1); W.be.sh.insertRowsBefore(r, 1); G6.boxRow(W.be.sh, r, day, cells);
    W.rowTag.set(r, { id: ++W.tagN, ent: x.tag.ent, seq: ++W.appendSeq, alias: x.tag.alias.slice(), retyped: W.step });
  },
  // another package typed over the box's row (A–G; its links and box code stay): the row is that package's now
  async officeOverwrite(W, op) {
    const x = ownRow(W, op.ent); if (!x || W.ents.has(op.newEnt)) return 'skip';
    G6.boxRow(W.be.sh, x.r, W.day, op.cells);
    x.tag.husk = true; x.tag.gone = W.step; W.rowTag.delete(x.r);
    // (another phone's card shows its row: with nothing of its own waiting it shows the new package now, so the operator
    // never takes it for the old one again; photos already shot on it stay that box's)
    { const F = W.ent(op.ent); if (F && F.kind === 'foreign') F.overwrittenAt = W.step; }
    W.rowTag.set(x.r, { id: ++W.tagN, ent: op.newEnt, seq: ++W.appendSeq, alias: [] });
    officeEnt(W, op.newEnt, op.cells);
  },
  // another package typed into a row the office had emptied (the box's code — and links, A:G cleared — still on it): the
  // row is that package's now (stage-1 again_no_gate case 3, bind-check-binds-resend, bind-again-resend)
  async officeRefill(W, op) {
    if (W.ents.has(op.newEnt)) return 'skip';
    const sh = W.be.sh, r = [...W.rowTag.entries()].filter(([n, t]) => t.husk && (t.ent === op.ent || t.alias.includes(op.ent)) && n >= 100 && n < 9000 && !sh.row(n).slice(0, 7).some(Boolean)).map(([n]) => n).sort((a, b) => a - b).pop();
    if (!r) return 'skip';
    G6.boxRow(sh, r, W.day, op.cells);
    W.rowTag.set(r, { id: ++W.tagN, ent: op.newEnt, seq: ++W.appendSeq, alias: [], refill: W.step });
    officeEnt(W, op.newEnt, op.cells); W.stats.refills++;
  },
  // the hidden box-code cell typed over by hand: a code pasted with its last character cut (style 'cut': its box's code
  // is gone from the sheet: NO_ROW), or — on a row with no code — the box's own id typed in with a bad tag (style 'own':
  // the only way a sheet edit makes the app send a malformed code: BAD_STAMP)
  async officeBK(W, op) {
    const x = ownRow(W, op.ent); if (!x) return 'skip';
    const bk = W.be.sh.id(x.r), E = W.ent(op.ent);
    if ((op.style === 'own') === !!bk) return 'skip';
    const base = bk || (E && (E.appId || E.fid) ? (E.appId || E.fid) + '.abcd' : '');
    if (!base) return 'skip';
    W.be.sh.set(x.r, 63, base.slice(0, -1));
    if (E) E.codeBroken = W.step;
  },
  // a row typed by hand at the end of the log (a pallet of a delivery already logged, a box logged at the desk)
  async officeType(W, op) {
    if (W.ents.has(op.ent)) return 'skip';
    const end = W.logEnd();
    G6.boxRow(W.be.sh, end + 1, W.day, op.cells);
    W.rowTag.set(end + 1, { id: ++W.tagN, ent: op.ent, seq: ++W.appendSeq, alias: [] });
    officeEnt(W, op.ent, op.cells);
    const T = op.twinOf && W.ent(op.twinOf); if (T) T.twinned = true;
  },
  /* ----- another phone on the same log (its own device code) ----- */
  async otherAppend(W, op) {
    if (W.ents.has(op.ent)) return 'skip';
    const id = 'oth' + op.ent.toLowerCase().replace(/[^0-9a-z]/g, '') + 'xq'; W.idToEnt.set(id, op.ent);
    const out = W.call(Object.assign({ op: 'append', rows: [{ id, day: W.day, cells: op.cells }], checkDupes: true }, op.style === 'v39' ? {} : { cv: 39 }));
    if (!out || !out.placed || !out.placed.length) { W.idToEnt.delete(id); return 'skip'; }
    W.ents.set(op.ent, { key: op.ent, kind: 'foreign', cells: op.cells.slice(), fid: id, stamp: out.placed[0].stamp || '', appId: null, mine: [] });
    const T = op.twinOf && W.ent(op.twinOf); if (T) T.twinned = true;
  },
  // it saves photos on its row: as app v40 does (by its box code: only on v11 with codes; WAIT otherwise) or as v39 does
  // (by row number, its whole set again each time)
  async otherLink(W, op) {
    const F = W.ent(op.ent); if (!F || F.kind !== 'foreign' || F.office) return 'skip';
    const x = ownRow(W, F.key); if (!x) return 'skip';
    if (op.style !== 'v39' && (!W.ids || !F.stamp)) return 'skip';
    const fresh = op.photos.map(s => W.photos.get(s.n) || W.newPhoto(s, F.key)).filter(Boolean);
    for (const P of fresh) if (P.state === 'given') { P.state = 'drive'; P.foreign = true; F.mine.push(P.n); }
    const set = op.style === 'v39' ? F.mine.map(n => W.photos.get(n)) : fresh, photos = [];
    let nl = 0, ni = 0; if (op.style !== 'v39') for (const n of F.mine) { const P = W.photos.get(n); if (!fresh.includes(P)) { if (P.kind === 'label') nl++; else ni++; } }
    for (const P of set) photos.push(Object.assign({ label: P.kind === 'label' ? `LABEL ${++nl}` : `INSIDE ${++ni}`, name: `intake ${F.fid} p${P.n}.jpg`, b64: (await W.sess.jpeg(P.w, P.h)).toString('base64') }, op.style === 'v39' ? {} : { photoId: 'p' + P.n }));
    if (!photos.length) return 'skip';
    const out = op.style === 'v39' ? W.call({ op: 'photos', row: x.r, expectTracking: F.cells[1], photos })
      : W.call({ op: 'photosId', stamp: F.stamp, tab: MAIN, row: x.r, expect: F.cells.slice(0, 7), photos, keep: [], drop: [] });
    if (out && out.error) return 'skip';
    W.stats.foreignLinks += photos.length;
  },
  // the other phone (app v40, its sheet check showing a row with no code as a "typed" card) attaches that row with its
  // first + Camera photo: claim attach, then the photo by its new code. The row may be one this phone sent while the
  // backend was below codes (stage-1 wait_taken).
  async otherClaim(W, op) {
    if (!W.ids) return 'skip';
    const sh = W.be.sh, cand = [...W.rowTag.entries()].filter(([r, t]) => !t.husk && r >= 100 && !sh.id(r) && sh.row(r).slice(0, 7).some(Boolean)).map(([r]) => r).sort((a, b) => a - b);
    if (!cand.length) return 'skip';
    const r = cand[(op.k || 0) % cand.length], tag = W.rowTag.get(r), c7 = sh.row(r).slice(0, 7), bid = 'othc' + W.step + 'k' + (op.k || 0) + 'q';
    const P = W.newPhoto(op.photo, 'C' + bid); if (!P) return 'skip';
    const C = { key: 'C' + bid, kind: 'foreign', fid: bid, appId: null, mine: [P.n], cells: c7 }; W.ents.set(C.key, C); W.idToEnt.set(bid, C.key);
    P.state = 'drive'; P.foreign = true;
    tag.alias.push(C.key); tag.otherClaim = true;           // (the other phone's operator decided that card is this row)
    // (op.edit: the office inserts a row, or deletes the one above, inside that claim's write — the backend must say MOVED)
    if (op.edit) W.writeRace = { op: /^claim$/, who: 'other', edit: op.edit, used: false };
    let res; try { res = W.call({ op: 'claim', mode: 'attach', tab: MAIN, boxId: bid, day: W.day, expectCells: c7 }); } finally { if (op.edit && W.writeRace && W.writeRace.hit) W.stats.claimRaceHits = (W.stats.claimRaceHits || 0) + 1; W.writeRace = null; }
    if (op.edit && res && res.error && res.code === 'MOVED') { tag.alias = tag.alias.filter(a => a !== C.key); W.stats.otherClaims = (W.stats.otherClaims || 0) + 1; return; }
    if (!res || res.error || !res.stamp) { tag.alias = tag.alias.filter(a => a !== C.key); return 'skip'; }
    W.call({ op: 'photosId', stamp: res.stamp, tab: MAIN, row: r, expect: (res.cells || c7).slice(0, 7), photos: [{ label: 'INSIDE 1', photoId: 'p' + P.n, name: `intake ${bid} p${P.n}.jpg`, b64: (await W.sess.jpeg(P.w, P.h)).toString('base64') }], keep: [], drop: [] });
    W.stats.otherClaims = (W.stats.otherClaims || 0) + 1;
  },
  // the backend deployed or rolled back while the phone stays as it is: v10 (rollback), v11 deployed without setup()
  // ('11off'), v11 with setup() run (box codes on; once on they stay on)
  async deploy(W, op) {
    const to = modeOf(op.to); if (to === W.mode) return 'skip';
    if (to === 'v11off' && W.be.props.get('ID_READY') === '1') return 'skip';
    let m = to;
    if (to === 'v11' && !W.setupIds()) m = 'v11off';
    if (to === 'v11off' || to === 'v11') { if (W.be.props.get('ID_READY') === '1') m = 'v11'; }
    if (m === W.mode) return 'skip';
    W.mode = m; if (m !== 'v11') W.everWait = true; W.stats.deploys++;
  },
  // A box the app before v40 (v39) left on this phone: sent by it (its row is in the sheet; on v11 with codes the backend
  // codes it), its first 15 photos saved by it (labels first; no Drive ids on the phone) — or that save cut off (saved:
  // false) — and maybe photos added with its "+ Camera" after the send (late: never saved). Written into the phone's
  // storage while the app is closed.
  async legacy(W, op) {
    const key = op.ent; if (W.ents.has(key)) return 'skip';
    const lab = op.photos[0].label, id = 'v39' + key.toLowerCase().replace(/[^0-9a-z]/g, '') + 'x' + W.step, given = op.photos.map(s => W.newPhoto(s, key)).filter(Boolean);
    if (given.length !== op.photos.length) { forget(W, given); return 'skip'; }
    const late = op.late ? given.slice(given.length - op.late) : [], early = given.filter(P => !late.includes(P));
    const contents = early.filter(P => P.kind !== 'label').map(P => P.item + ' (1 TOTAL)').join(' ///\n');
    const cells = [lab.customer, lab.tracking, '1', lab.weight, lab.shipper, 'NO INVOICE', contents];
    W.idToEnt.set(id, key);
    const out = W.call({ op: 'append', rows: [{ id, day: W.day, cells }], checkDupes: true }, 'legacy');
    if (!out || !out.placed || !out.placed.length) { W.idToEnt.delete(id); forget(W, given); return 'skip'; }
    const row = out.placed[0].row, E = { key, kind: 'own', appId: null, legacy: true }; W.ents.set(key, E);
    const first15 = [...early.filter(P => P.kind === 'label'), ...early.filter(P => P.kind !== 'label')].slice(0, 15);
    if (op.saved !== false) {
      let nl = 0, ni = 0; const photos = [];
      for (const P of first15) { const label = P.kind === 'label' ? `LABEL ${++nl}` : `INSIDE ${++ni}`; photos.push({ label, name: `${W.day} box 1 ${lab.customer} ${label}.jpg`, b64: (await W.sess.jpeg(P.w, P.h)).toString('base64') }); }
      const r = W.call({ op: 'photos', row, expectTracking: lab.tracking, photos }, 'legacy');
      if (r && r.error) throw new HarnessError('the photo save of the old app was refused: ' + r.error);
      for (const P of first15) P.v39saved = true;
    }
    const t0 = Date.now() - 3600000, G2 = require('./lib_g2.js'), recs = [];
    for (const [i, P] of given.entries()) recs.push({ id: id + 'p' + i, t: late.includes(P) ? t0 + 600000 + i : t0 + i, b64: (await W.sess.jpeg(P.w, P.h)).toString('base64'), w: P.w, h: P.h, kind: P.kind === 'label' ? 'label' : 'item' });
    const box = G2.sentBox({ id, day: W.day, seq: 0, coded: false, createdAt: t0, sentAt: t0 + 120000, sheetRow: row, photos: recs.map(r => r.id), photosLinked: op.saved !== false,
      row: { customer: lab.customer, tracking: lab.tracking, pieces: 1, weight: lab.weight, shipper: lab.shipper, invoice: false, contents } });
    box.proof = contents ? contents.split(' ///\n').map(line => ({ line, photos: [] })) : [];
    await W.page.goto(W.sess.origin + '/icon-192.png');
    await W.page.evaluate(async ([recs, box]) => {
      const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onupgradeneeded = () => { r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('boxes', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      d.__fzOwn = true;
      const seqs = await new Promise(res => { const q = d.transaction('boxes', 'readonly').objectStore('boxes').getAll(); q.onsuccess = () => res(q.result.filter(b => b.day === box.day).map(b => b.seq || 0)); });
      box.seq = 1 + Math.max(0, ...seqs);
      await new Promise((res, rej) => {
        const tx = d.transaction(['photos', 'boxes'], 'readwrite');
        for (const r of recs) { const u = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)); tx.objectStore('photos').put({ id: r.id, t: r.t, blob: new Blob([u], { type: 'image/jpeg' }), w: r.w, h: r.h, split: false, box: box.id, kind: r.kind, src: 'camera' }); }
        tx.objectStore('boxes').put(box);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
      });
      d.close();
    }, [recs, box]);
    for (const P of given) P.state = 'kept';
    W.learnApp(E, id); W.stats.legacy = (W.stats.legacy || 0) + 1;
    await W.page.goto(W.sess.origin + '/index.html', { waitUntil: 'load' });
    await W.booted();
  },
  // everything works again, time passes, the app is reopened once, "Save photos" is tapped, the operator answers every
  // card that asks: until nothing moves
  async heal(W) { await W.heal(); },
};
World.prototype.summary = async function () {
  const sheet = this.sheetTruth(), out = [], v = await this.view().catch(() => ({ cards: {} }));
  const why = await this.ev('JSON.stringify(allBoxes().map(b => [b.id, viewStatus(b), b.rowState || "", (b.stateInfo || {}).why || "", b.rid || "", !!b.photosLinked, (b.rowLinkIds || []).length, b.linkError || "", b.id === S.current]))').then(JSON.parse).catch(() => []);
  out.push(`    backend ${this.mode}; screen: bar=${v.bar} "${v.barText}" notice="${String(v.notice).slice(0, 200)}"; refusals ${JSON.stringify(this.stats.refusals)}`);
  for (const E of this.ents.values()) {
    const rows = this.rowsOf(E.key, sheet), ph = [...this.photos.values()].filter(P => P.ent === E.key);
    const linked = rows.map(x => x.r + ':' + sheet.get(x.r).links.map(l => '#' + ((this.photoOfFile(l.id) || {}).n)).join(',') + (sheet.get(x.r).bk ? '[' + sheet.get(x.r).bk + ']' : ''));
    out.push(`    ${E.key} [${E.appId || '-'}] ${E.kind}${E.deleted ? ' DELETED' : ''}${E.cardDeleted ? ' card-deleted' : ''}${E.disturbed ? ' disturbed' : ''}${E.purged ? ' purged' : ''} rows ${JSON.stringify(linked)} photos ${ph.map(P => '#' + P.n + ':' + P.state[0] + (P.gone != null ? '(gone)' : '')).join(' ')} app ${JSON.stringify((why.find(x => x[0] === E.appId) || []).slice(1))}`);
  }
  return out.join(String.fromCharCode(10));
};
// the operator looks at every card that asks (a red chip: row changed, copied, gone, sent before codes, typed card
// refused) and answers it as the box really is
World.prototype.answerCards = async function () {
  if (!this.ids) return 0;
  let n = 0;
  for (const E of [...this.ents.values()]) {
    if (!E.appId || E.deleted || E.cardDeleted) continue;
    const c = (await this.view()).cards[E.appId]; if (!c || !c.bad.length) continue;
    const r = await OPS.decide(this, { op: 'decide', ent: E.key, how: 'office' });
    if (r !== 'skip') { n++; await this.settle(); await this.fireSync(); await this.settle(); }
  }
  return n;
};
World.prototype.heal = async function () {
  await this.closeOverlays();
  const wasOff = this.offline;
  this.offline = false; this.net = 'ok'; this.ctl.lose.photos = 0; this.ctl.lose.photosId = 0; this.ctl.lose.append = 0; this.loseAppend = false; this.drive = 'ok'; this.driveFailIn = 0; this.idb = ''; await this.setFlags();
  await this.page.evaluate(() => { window.__fz.idbDrop = 0; });
  if (wasOff) await this.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await this.settle();
  const fire = async () => { this.triggers++; await this.fireSync(); await this.settle(); };
  let sig = '';
  for (let round = 0; round < 6; round++) {
    await fire();
    if (this.skew + 65 * 60000 <= this.maxSkew) { this.skew += 65 * 60000; await this.setFlags(); await fire(); }
    if ((await this.view()).bar === 'photos') { this.triggers++; await this.tap('#sendBtn'); await this.settle(); }
    if (round === 1) { this.triggers++; await this.reload(); await this.settle(); }
    await fire();
    const answered = round >= 1 ? await this.answerCards() : 0;
    const sheet = this.sheetTruth(), s = JSON.stringify([[...sheet].map(([r, x]) => [r, x.links.map(l => l.id), x.bk]), this.be.drive.files.size, this.photoSends, (await this.snap()).photos.length]);
    if (round >= 2 && s === sig && !answered) break;
    sig = s;
  }
  await this.closeOverlays();
  // at rest: two more sheet checks must not upload any photo again
  const n0 = this.photoSends, r0 = Object.assign({}, this.nReq), tot = o => Object.values(o).reduce((a, b) => a + b, 0);
  await fire(); await fire();
  this.count('upload-loop');
  if (this.photoSends > n0) this.fail('upload-loop', `healed and at rest, two more sheet checks uploaded ${this.photoSends - n0} photos again`);
  if ((this.nReq.claude || 0) > (r0.claude || 0)) this.fail('upload-loop', `healed and at rest, two more sheet checks made ${(this.nReq.claude || 0) - (r0.claude || 0)} paid reads`);
  if (tot(this.nReq) - tot(r0) > 24) this.fail('upload-loop', `healed and at rest, two more sheet checks made ${tot(this.nReq) - tot(r0)} backend requests: ${JSON.stringify(Object.keys(this.nReq).map(k => [k, this.nReq[k] - (r0[k] || 0)]).filter(x => x[1]))}`);
};

// One run of an operation list on a fresh phone and backend. opts.gen (optional): called before each step to make the
// next operation (the list grows). → { ops, violation: {inv, detail, step} | null, harness: Error | null, W }
async function runList(sess, cfg, list, opts = {}) {
  const W = new World(sess, cfg, opts), ops = [];
  let violation = null, harness = null, i = 0;
  const guard = async (fn, step) => { try { await fn(); return true; } catch (e) { if (e instanceof Violation) violation = { inv: e.inv, detail: e.detail, step }; else harness = Object.assign(e, { step }); return false; } };
  const healOp = { op: 'heal', final: true };
  await guard(async () => { await freshPhone(sess, W); await W.settle(); await W.check({ op: 'start' }); }, -1);
  for (; !violation && !harness; i++) {
    let op = null;
    if (opts.gen) { if (i >= opts.steps) break; if (!(await guard(async () => { op = await opts.gen(W, i); }, i))) break; }
    else { if (i >= list.length) break; op = list[i]; }
    if (!op) break;
    ops.push(op); W.step = i;
    await guard(async () => {
      if (!OPS[op.op]) throw new HarnessError('unknown operation ' + op.op);
      const r = opts.off && opts.off.has(op.op) ? 'skip' : await OPS[op.op](W, op);
      if (r === 'skip') W.opSkip[op.op] = (W.opSkip[op.op] || 0) + 1; else W.opRan[op.op] = (W.opRan[op.op] || 0) + 1;
      if (opts.trace) console.log(`  ${String(i).padStart(3)} ${r === 'skip' ? '(skip) ' : ''}${JSON.stringify(op).slice(0, 170)}`);
      await W.settle();
      await W.check(op, op.op === 'heal' ? 'heal' : '');
    }, i);
  }
  if (!violation && !harness && !opts.noHeal) { W.step = i; await guard(async () => { await OPS.heal(W, healOp); await W.settle(); await W.check(healOp, 'heal'); W.opRan.heal = (W.opRan.heal || 0) + 1; }, i); }
  if (opts.debug) { try { console.log(await W.summary()); } catch (e) { console.log('summary failed: ' + e.message); } }
  sess.world = null;
  return { ops, violation, harness, W };
}

module.exports = { OPS, runList, NAME, KEY, REPO, sleep, mulberry32, jpegDims, dimsOfB64, v10src, openSession, freshPhone, World, Violation, HarnessError, INVARIANTS, OPTIONAL, DAY8, G6, modeOf, MAIN };
