// Helpers for tests/v40_fuzz_reads.js (not a test itself): the invariant fuzzer "PAID READS AND LIVENESS".
//
// It drives the REAL app (index.html in Chromium, h.js's site copy) against the REAL backend/Code.gs (lib_g6's
// loadBackend: v11 from the repo, or the live v10 from git 258f790), with only Anthropic faked: Code.gs's own
// UrlFetchApp.fetch is replaced at run time by a fake Claude that answers from the photos it is sent. Every photo the
// harness gives the app has its own pixel size (never above 512 px, so the app never rescales it), which is how the
// fake backend knows WHICH photos a paid request carries, without any tag the app could read.
//
// Time is the browser's, but frozen (Playwright's clock): a timer fires only when the harness advances the clock, and
// the harness advances it timer by timer, waiting after each one until the page has no work left (no fetch the harness
// isn't holding on purpose, no IndexedDB transaction, no picture being encoded). So a run is a deterministic function of
// its operation list, and 3 minutes of read timeout cost a fraction of a second.
//
// The ORACLE is the harness's own model: which box it put each photo in, what it typed, which taps it made, which
// requests it answered, failed or is holding, what the fake AI answered (and which of its answers were wrong on
// purpose), what it typed into the sheet by hand as the office. The app's state is only ever OBSERVED and compared with it.
//
// Round 8 (box codes): the backend is Code.gs v11 with box codes on (ID_READY, the main case), v11 deployed without
// setup() ('11off': the app is in WAIT mode), or the live v10 from git 258f790 (WAIT), and in 'switch' plans it moves
// between them mid-run on the same sheet, Drive, script properties and cache (setup() run, a rollback to v10, v11
// deployed again). Which row is a box's is decided by the oracle from what it gave the box (its label's tracking, its
// items' names, the office's own text), never from box codes, so the oracle does not depend on HOW the app binds.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const H = require('./h.js'), G6 = require('./lib_g6.js');
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
class HarnessError extends Error {}

// ---------------------------------------------------------------- what the fake Claude answers (the oracle knows it)
const dimsOf = n => ({ w: 300 + (n % 200), h: 160 + Math.floor(n / 200) });
const hardLabel = n => n % 3 === 0;                       // read at medium effort its name is unreadable: the app re-reads at high
const trackingOf = n => 'TBA' + String(n).padStart(12, '0');
const weightOf = n => String(1 + n % 9);
// A freight label (look 'heavy') prints its weight with a thousands comma ("3,250"): the row must carry 3250.
const heavyPrinted = n => `${1 + n % 9},${String(100 + (n * 37) % 900).padStart(3, '0')}`;
const weightPrinted = p => (p && p.look === 'heavy' ? heavyPrinted(p.n) : weightOf(p ? p.n : 0));
const weightWant = p => (p.look === 'heavy' ? heavyPrinted(p.n).replace(',', '') : weightOf(p.n));
const customerOf = n => 'CUST ' + n;
const itemOf = n => 'ITEM ' + n;
const slipItemOf = n => 'SLIP ITEM ' + n;
// What ONE inside photo shows to any read: nothing (look 'blurry': an item on a floor, out of focus), its packing slip's
// line (look 'slip'), or its item. A slip is not an item: its line names no photo, and it may sit on no contents line.
const itemsOf = p => (!p || p.look === 'blurry' ? [] : [p.look === 'slip' ? slipItemOf(p.n) : itemOf(p.n)]);
const noteItem = note => { const t = String(note || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); return t ? 'NOTE ' + t : ''; };
const line = item => `${item} (1 TOTAL)`;
const noTotal = l => String(l).replace(/\s*\(\d+\s*TOTAL\)\s*$/i, '');
// The fake AI's mistakes when it COMBINES readings (aiMode; the merge call and the full reads): 'drop' leaves the last
// photo's line out, 'ghost' names a photo number that does not exist on it, 'twice' puts the first line's photo on it
// instead of its own (one photo on two lines, its own on none). Lines naming no photo (a slip's) are left alone.
function fault(lines, mode, nImages) {
  const withPh = lines.filter(c => c.photos.length);
  if (!withPh.length || !mode || mode === 'honest') return lines;
  const last = withPh[withPh.length - 1];
  if (mode === 'drop') return lines.filter(c => c !== last);
  if (mode === 'ghost') return lines.map(c => (c === last ? Object.assign({}, c, { photos: [nImages + 1] }) : c));
  if (mode === 'twice' && withPh.length >= 2) return lines.map(c => (c === last ? Object.assign({}, c, { photos: withPh[0].photos.slice(0, 1) }) : c));
  return lines;
}
// The contents a read of these photos and this note gives (items in box order, then what the note adds); mode 'drop':
// as the AI's 'drop' mistake gives them (the other mistakes give the same text). noTotals: the card's "No (TOTAL)".
function contentsFor(items, note, mode = 'honest', noTotals = false) {
  const lines = fault(items.flatMap(p => itemsOf(p).map(it => ({ item: it, photos: p.look === 'slip' ? [] : [p.n] }))), mode, 0);
  return [...lines.map(c => line(c.item)), ...(noteItem(note) ? [line(noteItem(note))] : [])].map(l => (noTotals ? noTotal(l) : l)).join(' ///\n');
}
const sortedLines = s => String(s || '').split(/\s*\/\/\/\s*\n?\s*/).map(x => x.trim()).filter(Boolean).sort().join('|');
// A card's words that flag a photo on no contents line ("nothing read: retake it or type it in", "photo 3 is on no line")
const PHOTO_FLAG = /nothing\s+(was\s+|could\s+be\s+)?read|retake|on no (contents )?line|not on (a|any) (contents )?line|no contents line|left out|not in (the )?contents/i;
const NOT_A_PHOTO_FLAG = /^No label photo|camera photos? didn.t arrive/i;

function jpegDims(b64) {
  const b = Buffer.from(String(b64 || ''), 'base64'); let o = 2;
  while (o + 8 < b.length) {
    if (b[o] !== 0xFF) { o++; continue; }
    const m = b[o + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: b.readUInt16BE(o + 5), w: b.readUInt16BE(o + 7) };
    o += 2 + b.readUInt16BE(o + 2);
  }
  return null;
}
let v10src = null;
function liveV10() {
  if (v10src) return v10src;
  if (process.env.FUZZ_V10_SRC) return (v10src = fs.readFileSync(process.env.FUZZ_V10_SRC, 'utf8'));
  const tries = [REPO, path.resolve(__dirname, '..'), process.env.FUZZ_GIT_REPO].filter(Boolean);   // (a private copy of the repo has no git: FUZZ_GIT_REPO)
  for (const dir of tries) { try { return (v10src = cp.execFileSync('git', ['-C', dir, 'show', '258f790:backend/Code.gs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) {} }
  throw new HarnessError('the live v10 Code.gs (git 258f790) could not be read: set FUZZ_GIT_REPO or FUZZ_V10_SRC');
}

// ---------------------------------------------------------------- in the page, before the app's own script
function INIT() {
  if (window.__Z) return;
  const real = (window.__pwClock && window.__pwClock.builtin) || window;
  // 1) work the page has on its way that no timer and no held request explains
  const Z = window.__Z = { fetch: 0, body: 0, blob: 0, bmp: 0, idb: 0, ab: 0, dec: 0 };
  const track = (k, p) => { Z[k]++; const d = () => { Z[k]--; }; p.then(d, d); return p; };
  const oFetch = window.fetch; window.fetch = function () { return track('fetch', oFetch.apply(this, arguments)); };
  for (const m of ['json', 'text', 'blob', 'arrayBuffer']) { const o = Response.prototype[m]; Response.prototype[m] = function () { return track('body', o.apply(this, arguments)); }; }
  const oToBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { Z.blob++; let done = false; return oToBlob.call(this, b => { if (!done) { done = true; Z.blob--; } cb(b); }, ...a); };
  if (window.createImageBitmap) { const oBmp = window.createImageBitmap; window.createImageBitmap = function () { return track('bmp', oBmp.apply(this, arguments)); }; }
  const oAb = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = function () { return track('ab', oAb.apply(this, arguments)); };
  const oDec = HTMLImageElement.prototype.decode; if (oDec) HTMLImageElement.prototype.decode = function () { return track('dec', oDec.apply(this, arguments)); };
  const once = (target, evs) => { Z.idb++; let done = false; const d = () => { if (!done) { done = true; Z.idb--; } }; for (const e of evs) target.addEventListener(e, d); };
  const oTx = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function () { const tx = oTx.apply(this, arguments); once(tx, ['complete', 'abort']); return tx; };
  const oOpen = IDBFactory.prototype.open; IDBFactory.prototype.open = function () { const r = oOpen.apply(this, arguments); once(r, ['success', 'error']); return r; };
  // 2) the timers the app has waiting (on Playwright's frozen clock): the harness steps from one to the next
  const T = window.__T = { m: new Map() };
  const st = window.setTimeout, si = window.setInterval, ct = window.clearTimeout, ci = window.clearInterval;
  window.setTimeout = function (fn, ms, ...a) { ms = Math.max(0, +ms || 0); let id; id = st(function () { T.m.delete(id); return typeof fn === 'function' ? fn.apply(this, a) : undefined; }, ms); T.m.set(id, { due: Date.now() + ms, ms, rep: false }); return id; };
  window.setInterval = function (fn, ms, ...a) { ms = Math.max(1, +ms || 0); const rec = { due: Date.now() + ms, ms, rep: true }; const id = si(function () { rec.due = Date.now() + ms; return fn.apply(this, a); }, ms); T.m.set(id, rec); return id; };
  window.clearTimeout = function (id) { T.m.delete(id); return ct(id); };
  window.clearInterval = function (id) { T.m.delete(id); return ci(id); };
  // the next timer that can change anything (the once-a-second "Reading… 12 s" counter can't)
  T.next = () => { let due = null; for (const r of T.m.values()) { if (r.rep && r.ms === 1000) continue; if (due == null || r.due < due) due = r.due; } return { due, now: Date.now() }; };
  // 3) QUICK CAM's camera: a canvas the harness sizes for each shot (a phone without ImageCapture, as iPhone Safari is)
  window.ImageCapture = class { constructor() {} takePhoto() { return Promise.reject(new Error('no still camera')); } getPhotoCapabilities() { return Promise.reject(new Error('none')); } };
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 240;
  let trk = null, loop = 0, tick = 0;
  const paint = () => { const g = cv.getContext('2d'); g.fillStyle = '#c9a36b'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = (tick++ & 1) ? '#444' : '#888'; g.fillRect(6, 6, 24, 24); if (trk && trk.requestFrame) try { trk.requestFrame(); } catch (e) {} };
  window.__cam = { size(w, h) { cv.width = w; cv.height = h; paint(); } };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { paint(); const s = cv.captureStream(0); trk = s.getVideoTracks()[0]; paint(); if (!loop) loop = real.setInterval(paint, 50); return s; };
  // 4) a JPEG of an exact size (the phone camera's and the gallery's photos)
  window.__mk = (w, h, txt) => new Promise((res, rej) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#c9a36b'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.font = '48px sans-serif'; g.fillText(txt, 12, Math.min(h - 12, 80));
    oToBlob.call(c, b => { if (!b) return rej(new Error('no blob')); const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(b); }, 'image/jpeg', 0.9);
  });
}

// What the harness looks at after every step (the app's state as it stands, never the oracle's source of truth).
const OBS = `JSON.stringify({
  ready: S.ready, cur: S.current || null, busy: !!S.busy, plan: !!S.plan, notLinked: S.notLinked || '', watch: Array.isArray(S.watch), bv: S.bv, bvWait: !S.bv && !!bvP,
  act: [...S.active], q: S.readQ.map(j => j.id), again: [...S.again.keys()], sortP: [...S.sortP.keys()], saving: S.saving, ending: S.ending,
  iw: itemReadWait.map(e => e.p.box), pics: [...picsWait.keys()], sending: [...S.sending], sendAfter: [...S.sendAfter.keys()], linkQ: LINK.q.length + (LINK.running ? 1 : 0), sync: !!syncBusy,
  cam: { open: !document.querySelector('#cam').hidden, target: CAM.target || null, n: CAM.n, closing: !!CAM.closing },
  lb: !document.querySelector('#lb').hidden,
  notice: document.querySelector('#notice').hidden ? '' : document.querySelector('#notice').textContent,
  bar: document.querySelector('#sendBtn').dataset.mode || '', idMode: typeof idMode === 'function' ? idMode() : null, bvNow: S.bv || 0,   // (null: an app before round 8)
  boxes: allBoxes().map(b => ({ id: b.id, seq: b.seq, status: b.status, vs: viewStatus(b), sheetRow: b.sheetRow || null, err: b.readError || '', note: b.note || '', readNote: (b.read || {}).note,
    row: b.row, ok: !!b.ok, pend: b.readPending || null, slow: !!b.slowRetry, flags: b.flags || [], exp: S.expanded.has(b.id), sendError: b.sendError || '', held: S.held.has(b.id), lost: b.lostShots || 0,
    proofPh: (b.proof || []).map(c => (c.photos || []).slice()), rs: reasons(b), noTotals: !!b.noTotals, rowState: b.rowState || '', imported: !!b.imported, read: !!b.read,
    // (round 8: what the card tells the operator about its row — needs checking, WAIT — and what still waits on the phone)
    needs: typeof needsCheck === 'function' ? !!needsCheck(b) : false, waitsNow: typeof waits === 'function' ? !!waits(b) : false, linked: !!b.photosLinked, coded: !!b.rid,
    stateWhy: (b.stateInfo || {}).why || '', purged: !!b.photosPurged, typedKey: b.typedKey || '',
    photos: b.photos.map(pid => { const p = S.photos.get(pid); return p ? [pid, p.w, p.h, p.kind || ''] : [pid, 0, 0, 'missing']; }) }))
})`;

// ---------------------------------------------------------------- one browser for the whole session
async function openSession() {
  const t = await H.start({ repo: REPO, backend: async () => ({ ok: true }) });
  const url = t.page.url();
  await t.page.goto('about:blank').catch(() => {});
  return { t, url, browser: t.browser, jpegs: new Map(), close: () => t.close() };
}

// ok; hold: reads are held until 'release' (they answer late); hang: reads are received and never answered; stall: no
// request of any kind is ever answered (a connection that hangs); offline: nothing arrives; error: Claude answers with an
// error (itemerr: only for the read of one contents photo); lost: a read is done (paid) and its answer is lost on the way back;
// refused: the access code is refused.
// mergeerr: Claude is busy only for the merge call (the app falls back to a full read).
const NETS = ['ok', 'hold', 'hang', 'stall', 'offline', 'error', 'itemerr', 'mergeerr', 'lost', 'refused'];
const INVS = ['I0-photos', 'I0-pageerror', 'I0-sheet-write', 'I0-row-links', 'I0-purge', 'I1-identical', 'I2-unprompted', 'I2-full-read', 'I2-paid-on-unload', 'I2-bound', 'I3-loop', 'I4-liveness', 'I5-stale', 'I5-edit-lost', 'I5-office-fix',
  'I5-gate', 'I6-fast-not-waiting', 'I7-read-while-shooting', 'I8-send-lost', 'I9-two-rows', 'I10-photo-on-line'];
// (audit, round 8) the office's hand edits of whole rows, and the state buttons a card offers for its row
const ROWEDITS = ['insert', 'typed', 'delete', 'clear', 'track', 'copy', 'retype'];
const STATEBTNS = ['still', 'resend', 'attach', 'keep'];
const WRITE_OPS = /^(append|photosId|updateId|claim|photos|update)$/;
const LINK_COLS = [48, 62], CODE_COL = 63;
const isStrongTrk = t => /^TBA\d{12}$/.test(String(t || '').trim());
const o2s = a => (Array.isArray(a) ? a.join(' | ') : String(a || ''));
// A Drive file's bytes (the fake Drive keeps them as signed bytes) → the harness photo it is, by its exact pixel size
function driveDims(f) { try { return jpegDims(Buffer.from((f.bytes || []).map(x => (x + 256) % 256)).toString('base64')); } catch (e) { return null; } }
const linkIdsOf = formula => { const m = String(formula || '').match(/\/d\/([\w-]{10,})/); return m ? m[1] : ''; };
// The sheet as cells (A–BK, display values), for the before/after of a write the live v10 answers (lib_g6's own write
// invariant runs only through v11's call)
function snapSheets(ss) {
  const o = new Map();
  for (const [name, sh] of ss.sheets) { const m = new Map(); for (const [r, row] of sh.rows) if (row.size) m.set(r, JSON.stringify([...row].sort((a, c) => a[0] - c[0]).map(([c, v]) => [c, v instanceof Date ? 'D' + v.getTime() : v]))); o.set(name, m); }
  return o;
}
const AIMODES = ['honest', 'drop', 'ghost', 'twice'];
const SKIP = new Set(String(process.env.FUZZ_SKIP || '').split(',').map(s => s.trim()).filter(Boolean));

// ---------------------------------------------------------------- one run: a fresh phone, a fresh backend, one op list
class Run {
  constructor(sess, cfg) {
    this.sess = sess; this.cfg = cfg;
    this.stats = { ops: {}, skipped: {}, inv: {}, paid: 0, requests: {}, kinds: {}, backends: {} };
    this.ev = 0; this.step = -1; this.opName = 'boot'; this.violation = null;
    this.photos = new Map();                         // n -> { n, w, h, kind0, kind, box, gone }
    this.byDims = new Map(); this.boxes = []; this.current = null;
    this.cam = { open: false, target: null, n: 0, i7: [] }; this.focus = null;
    this.net = 'ok'; this.held = []; this.paid = []; this.reloads = []; this.netChanges = 0;
    this.vnow = 0; this.obs = null; this.map = new Map(); this.pageErrors = []; this.dups = []; this.fulls = [];
    this.anth = []; this.ai = 'honest'; this.code = 'v11'; this.backendLog = [];
    // (audit) who really owns each sheet row: the box the backend's own append (or the operator's Attach) put there, kept
    // through the office's own row edits (the harness makes them, so it moves its record with them) — never a box code
    this.owner = new Map();                          // 'tab|row' -> k
    this.copies = new Map();                         // 'tab|row' -> k: a row the office copied from box k's (not the box's own)
    this.placedWait = [];                            // {tab, row, id}: rows an append placed for an app box not yet mapped
    this.gates = [];                                 // {tab, row, k, snap, step, why}: rows changed by hand the app must not write until Still this box
    this.officeRows = 0; this.driveSeen = new Map(); this.acceptDialogs = false; this.everSent = new Set();
  }
  count(kind, name) { this.stats[kind][name] = (this.stats[kind][name] || 0) + 1; }
  fail(inv, msg) {
    this.count('inv', inv + ':VIOLATED');
    if (this.violation || [...SKIP].some(x => inv === x || inv.startsWith(x + ':'))) return;   // FUZZ_SKIP: an id, or one of its classes
    this.violation = { inv, msg, step: this.step, op: this.opName };
  }
  checked(inv) { this.count('inv', inv); }

  async init() {
    const { sess, cfg } = this;
    // The log as the office has it: yesterday's block (its date row and 6 boxes of other people), rows 90–96. Its rows
    // carry no box codes (written before codes were set up), as on the day setup() is run.
    const yesterday = G6.daysAgo(1), props = { NEXT_ROW: '97', LAST_SEP: JSON.stringify({ row: 90, day: yesterday }) };
    // The sheet, Drive, script properties and cache belong to the deployment (base: Code.gs from this repo); the live
    // v10 runs on the same ones (a rollback keeps them, as Apps Script does).
    const base = this.base = G6.loadBackend({ file: path.join(REPO, 'backend', 'Code.gs'), props: Object.assign({}, props, cfg.backend === 'v11' ? { ID_READY: '1' } : {}) });
    if (cfg.backend !== 'v11') base.props.delete('ID_READY');                 // (also with ID_READY=1 in the environment)
    if (base.version !== 11) throw new HarnessError('backend/Code.gs answers version ' + base.version + ', not 11');
    G6.fillLog(base.sh, 90, [yesterday], 6);
    base.ctx.UrlFetchApp.fetch = (url, o) => this.anthropic(url, o);
    this.code = cfg.backend === 'v10' ? 'v10' : 'v11';
    this.be = this.code === 'v10' ? this.v10() : base;
    this.backendLog.push(this.mode());
    const ctx = this.ctx = await sess.browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['camera'] });
    const day = new Date(); day.setHours(8, 0, 0, 0);
    await ctx.clock.install({ time: day });
    await ctx.clock.pauseAt(day.getTime() + 1000);
    await ctx.addInitScript(c => {
      localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', 'tok');
      if (localStorage.getItem('noTotals') == null) localStorage.setItem('noTotals', '0');                     // contents with their (N TOTAL) counts
      if (c.autoSend === false && localStorage.getItem('autoSend') == null) localStorage.setItem('autoSend', '0');    // the Settings switches, as the operator left them
      if (c.alwaysHigh && localStorage.getItem('alwaysHigh') == null) localStorage.setItem('alwaysHigh', '1');
    }, { autoSend: cfg.autoSend, alwaysHigh: !!cfg.alwaysHigh });
    await ctx.addInitScript(INIT);
    const page = this.page = await ctx.newPage();
    page.on('pageerror', e => this.pageErrors.push(String(e && e.message || e)));
    page.on('dialog', d => (this.acceptDialogs && d.type() === 'confirm' ? d.accept() : d.dismiss()).catch(() => {}));   // (Cancel, except the state buttons' own questions)
    page.on('requestfailed', req => this.onFailed(req));
    this.doc = 0; page.on('framenavigated', fr => { if (fr === page.mainFrame()) this.doc++; });
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
    await page.route('https://backend.test/**', route => { try { this.onRoute(route); } catch (e) { this.harnessFault = this.harnessFault || e; route.abort().catch(() => {}); } });
    await page.goto(sess.url, { waitUntil: 'load' });
    await this.booted();
    await this.flush();
    await this.checkStep();
  }
  async close() { try { await this.ctx.close(); } catch (e) {} }
  // The backend as deployed now: 'v11' (box codes on), '11off' (v11, setup() not run: WAIT), 'v10' (WAIT).
  mode() { return this.code === 'v10' ? 'v10' : this.base.props.get('ID_READY') === '1' ? 'v11' : '11off'; }
  // The live v10 (git 258f790) on the deployment's own sheet, Drive, properties, cache and lock: its own script context
  // with the same Apps Script services (what a rollback in the Apps Script editor gives).
  v10() {
    if (this.be10) return this.be10;
    const B = this.base.ctx, ctx = {};
    for (const k of ['console', 'PropertiesService', 'SpreadsheetApp', 'LockService', 'CacheService', 'DriveApp', 'Utilities', 'ContentService', 'Logger', 'UrlFetchApp']) ctx[k] = B[k];
    require('vm').createContext(ctx);
    require('vm').runInContext(liveV10() + '\n;this.__api = { doPost, doGet };', ctx, { filename: 'Code-258f790.gs' });
    const be = { ctx, call: body => JSON.parse(ctx.__api.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: 'tok' }, body)) } }).s) };
    be.version = JSON.parse(ctx.__api.doGet().s).v;
    if (be.version !== 10) throw new HarnessError('git 258f790:backend/Code.gs answers version ' + be.version + ', not 10');
    return (this.be10 = be);
  }
  // Moving the deployment: 'setup' (setup() run on v11: box codes on), 'v10' (rolled back to 258f790), 'v11' (this
  // repo's Code.gs deployed again: box codes on if setup() was ever run). Returns false when it changes nothing.
  switchBackend(to) {
    if (to === 'setup') { if (this.code !== 'v11' || this.mode() === 'v11') return false; this.base.setup(); if (this.mode() !== 'v11') throw new HarnessError('setup() did not turn box codes on: ' + this.base.logged.slice(-2).join(' | ')); }
    else if (to === 'v10') { if (this.code === 'v10') return false; this.code = 'v10'; this.be = this.v10(); }
    else if (to === 'v11') { if (this.code === 'v11') return false; this.code = 'v11'; this.be = this.base; }
    else throw new HarnessError('unknown backend move ' + to);
    this.backendLog.push(this.mode());
    return true;
  }
  evalApp(s) { return this.page.evaluate(s2 => window.__ev(s2), s); }
  async booted() {
    await this.page.waitForFunction(() => typeof window.__ev === 'function' && window.__ev('S.ready'), null, { timeout: 20000 });
    await this.settle();
  }

  // ------------------------------------------------------------ the fake backend: Code.gs for real, Anthropic faked
  anthropic(url, o) {
    const body = JSON.parse(o.payload);
    const reply = (code, j) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(j) });
    if (body.max_tokens === 0) { this.count('requests', 'anthropic:warm'); return reply(200, { content: [], usage: {} }); }
    this.anth.push({ model: body.model, speed: body.speed || '', effort: (body.output_config || {}).effort || '' }); this.anthSpeed = body.speed || '';
    if (this.anthErr) return reply(429, { error: { message: 'rate limited (test)' } });
    this.anthPaid = true;
    return reply(200, { content: [{ type: 'text', text: JSON.stringify(this.anthAnswer) }], stop_reason: 'end_turn', model: body.model, usage: {} });
  }
  photoOf(b64) { const d = jpegDims(b64); return d ? this.byDims.get(d.w + 'x' + d.h) || null : null; }
  fakeClaude(body) {
    const p = String(body.prompt || ''), ph = (body.images || []).map(x => this.photoOf(x));
    const note = (p.match(/The operator's note[^"]*"([^"]*)"/) || [])[1] || '';
    const n = i => (ph[i] ? ph[i].n : 0);
    const lab = (i, effort) => ({ customer: hardLabel(n(i)) && effort !== 'high' ? '' : customerOf(n(i)), tracking: trackingOf(n(i)), weight_printed: weightPrinted(ph[i]), weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null });
    const noteLine = noteItem(note) ? [{ item: noteItem(note), qty: 1, photos: [] }] : [];
    // the lines of these inside photos (image numbers from `first`), with the AI's current mistake (aiMode) applied
    const lines = (list, first, nImages) => { const c = list.flatMap((x, i) => itemsOf(x).map(it => ({ item: it, qty: 1, photos: x && x.look === 'slip' ? [] : [first + i] }))); const f = fault(c, this.ai, nImages); return { c: f, faulted: f !== c ? this.ai : '' }; };
    if (p.startsWith('This photo was taken while logging ONE package')) return { kind: 'sortOne', inKey: false, out: { kind: ph[0] && ph[0].kind0 === 'label' ? 'label' : 'inside', trk4: '', box: null } };
    if (/^These \d+ photos are all of ONE package/.test(p)) return { kind: 'classify', inKey: false, out: ph.map((x, i) => ({ n: i + 1, kind: x && x.kind0 === 'label' ? 'label' : 'inside', trk4: '', box: null })) };
    if (/^Read (this photo|these \d+ photos) of the OUTSIDE/.test(p)) return { kind: 'label', inKey: true, note, out: Object.assign(lab(0, body.effort), { paperwork_items: [], carton_items: [], note_items: noteLine.map(c => ({ item: c.item, qty: 1 })), flags: [], badges: [] }) };
    if (p.startsWith('This is a shipping label or a bill of lading')) return { kind: 'verify', inKey: false, out: { tracking: trackingOf(n(0)), weight_printed: weightPrinted(ph[0]), weight_unit: 'lb', sure: true } };
    if (p.startsWith('This ONE photo shows something that was INSIDE')) return { kind: 'item', inKey: false, out: { items: itemsOf(ph[0]).map(it => ({ item: it, qty: 1 })), slip: !!ph[0] && ph[0].look === 'slip', invoice: false, flags: [] } };
    if (p.startsWith('The images are the INSIDE photos of ONE package')) {
      // the readings the app sent (one per photo, as each was read alone) combined: each item its own line with its photo
      let arr = []; try { arr = JSON.parse(p.split('\n')[1]); } catch (e) {}
      const c = []; for (const e of arr) for (const it of (e.items || [])) c.push({ item: it.item, qty: 1, photos: e.slip ? [] : [e.n] });
      const f = fault(c, this.ai, arr.length);
      return { kind: 'merge', inKey: true, note, faulted: f !== c ? this.ai : '', out: { contents: f.concat(noteLine), flags: [] } };
    }
    if (/^Read these \d+ photos of ONE package/.test(p)) {
      const nL = +((p.match(/Images 1–(\d+) show the OUTSIDE/) || [])[1] || 0), L = lines(ph.slice(nL), nL + 1, ph.length);
      return { kind: 'main', inKey: true, note, faulted: L.faulted, out: Object.assign(nL ? lab(0, body.effort) : { customer: '', tracking: '', weight_printed: '', weight_unit: 'lb', shipper: '', invoice: false, label_photo: null, label_box: null }, { contents: L.c.concat(noteLine), flags: [], badges: [] }) };
    }
    if (/^These \d+ photos show more of what was INSIDE/.test(p)) { const L = lines(ph, 1, ph.length); return { kind: 'more', inKey: true, note, faulted: L.faulted, out: { contents: L.c, flags: [] } }; }
    return { kind: '?', inKey: true, note, out: {} };
  }
  // gate: requests wait at the door for a moment (a second tap lands while the first tap's read is surely still running)
  // (audit) requests the page sends together (a label read and its tracking check go out in parallel) reach the route in
  // an order real time decides: each is put in an inbox with what was true when it arrived (the page being reloaded or not),
  // and the inbox is answered, sorted by the request itself, once the page has nothing else to do — so a run is the same
  // every time.
  onRoute(route) { const it = { route, doc: this.doc, reloading: !!this.reloading }; if (this.gate) this.gate.push(it); else (this.inbox = this.inbox || []).push(it); }
  ungate() { const g = this.gate || []; this.gate = null; (this.inbox = this.inbox || []).push(...g); }
  flushInbox(only) {
    const all = this.inbox || [], take = only ? all.filter(only) : all.slice();
    this.inbox = only ? all.filter(it => !only(it)) : [];
    const list = take.map(it => Object.assign(it, { sortKey: String(it.route.request().postData() || '') }));
    list.sort((a, c) => (a.sortKey < c.sortKey ? -1 : a.sortKey > c.sortKey ? 1 : 0));
    for (const it of list) { try { this.arrive(it.route, it); } catch (e) { this.harnessFault = this.harnessFault || e; it.route.abort().catch(() => {}); } }
  }
  arrive(route, at = {}) {
    this.arriving = at;
    const req = route.request(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
    const op = body.op || '?';
    this.count('requests', op);
    if (this.net === 'offline') {                                                       // never reaches the backend: not paid
      if (op === 'claude') { const p0 = this.photoOf((body.images || [])[0]), b0 = p0 && this.boxes[p0.box]; if (b0) b0.fails++; }
      route.abort().catch(() => {}); return;
    }
    const rec = op === 'claude' ? this.paidArrive(body) : null;
    // (sent by a page being reloaded, into a backend that holds its answers: received and paid, and gone with that page —
    // as a held request is when the page goes)
    const dying = !!at.reloading && at.doc === this.docAtReload;
    if (dying && (this.net === 'stall' || (rec && (this.net === 'hold' || this.net === 'hang')))) { if (rec) { rec.status = 'gone'; rec.paid = true; this.stats.paid++; } route.abort().catch(() => {}); return; }
    if (this.net === 'stall') { this.held.push({ route, req, body, rec, forever: true }); return; }
    if (rec && (this.net === 'hold' || this.net === 'hang')) { this.held.push({ route, req, body, rec, forever: this.net === 'hang' }); return; }
    this.answer(route, body, rec, this.net);
  }
  answer(route, body, rec, net) {
    let reply;
    this.anthErr = !!rec && (net === 'error' || (net === 'itemerr' && rec.kind === 'item') || (net === 'mergeerr' && rec.kind === 'merge')); this.anthPaid = false; this.anthAnswer = rec ? rec.answer : null;
    const wr = !rec && WRITE_OPS.test(String(body.op || '')), before = wr && this.code === 'v10' ? snapSheets(this.base.ss) : null;
    try { reply = this.be.call(body); } catch (e) { reply = { error: String(e && e.message || e) }; }
    this.anthErr = false;
    if (before) this.v10Write(body, reply, before);
    if (wr && reply && !reply.error) this.noteWrite(body, reply);
    if (rec) {                                        // (6) on the backend's side too: Anthropic's fast speed (2x price) only for a request the app marked waiting
      rec.speed = this.anthSpeed || ''; this.anthSpeed = '';
      this.checked('I6-fast-not-waiting');
      // (the live v10 pays fast speed for every Opus read whatever the app asks: v11 changed that, so only v11 is judged)
      if (this.code === 'v11' && rec.speed === 'fast' && !rec.waiting && !rec.dying) this.fail('I6-fast-not-waiting:backend', `a paid ${this.show(rec)} request the app did not mark waiting went to Anthropic at fast speed (2x price)${rec.box != null ? ' for box ' + this.name(rec.box) : ''}`);
    }
    if (!rec && (this.base.violations || []).length > (this.sheetViol || 0)) {   // (none before round 8's lib_g6)       // lib_g6's harness invariant on every Code.gs write
      const v = this.base.violations.slice(this.sheetViol || 0); this.sheetViol = this.base.violations.length;
      this.sheetBreach = (this.sheetBreach || []).concat(v);
    }
    if (+process.env.FUZZ_TRACE >= 2) console.log(`      ${body.op}${rec ? ' ' + rec.kind : ''} -> ${JSON.stringify(reply).slice(0, 110)}`);
    if (rec) {
      rec.paid = this.anthPaid; if (rec.paid) this.stats.paid++;
      rec.status = rec.dying ? 'gone' : reply && reply.error ? 'err' : 'ok';
      if (net === 'lost' && rec.status === 'ok') { rec.status = 'lost'; this.failedReq(rec); route.abort().catch(() => {}); return; }
      if (rec.status !== 'ok') this.failedReq(rec);
    }
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) }).catch(() => {});
  }
  // (audit) lib_g6's write invariant runs only through v11's call: a write the live v10 answers is judged here the same
  // way — only the rows the answer names (placed, or the row a v39-style request named) and separator rows may change.
  // And below box codes app v40 only sends: a v39-style photos / update by row number from it is a breach of WAIT.
  v10Write(body, out, before) {
    const after = snapSheets(this.base.ss), ok = new Set(), why = [];
    for (const p of (out && out.placed) || []) if (+p.row >= 2) ok.add(+p.row);
    if (out && +out.row >= 2) ok.add(+out.row);
    if ((body.op === 'photos' || body.op === 'update') && +body.row >= 2) ok.add(+body.row);
    for (const [name, sh] of this.base.ss.sheets) {
      const b = before.get(name) || new Map(), a = after.get(name) || new Map();
      for (const r of new Set([...b.keys(), ...a.keys()])) {
        if (b.get(r) === a.get(r) || ok.has(r)) continue;
        const row8 = sh.row(r); if (!String(row8[0] || '').trim() && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(String(row8[1] || ''))) continue;   // a separator
        why.push(`${body.op} answered by the live v10: ${name} row ${r} changed but the answer names ${[...ok].join(',') || 'no row'}`);
      }
    }
    if (body.op === 'photos' || body.op === 'update') why.push(`app v40 sent v39's ${body.op} by row number (row ${body.row}) to the live v10: below box codes it only sends (WAIT)`);
    this.v10Writes = (this.v10Writes || 0) + 1;
    if (why.length) this.sheetBreach = (this.sheetBreach || []).concat(why);
  }
  // (audit) the rows a write really placed: an append's answer names each box's row (v11 and v10 alike); its owner is the
  // harness box whose photos that app box holds (mapped at the end of the step). An Attach the operator tapped: the row
  // the harness chose is the box's own from now on.
  noteWrite(body, out) {
    const tab = out.tab || body.tab || this.base.sh.name;
    if (body.op === 'append') for (const p of out.placed || []) { if (+p.row >= 2 && !p.again && p.id) this.placedWait.push({ tab, row: +p.row, id: p.id, tries: 0 }); }
    if (body.op === 'claim' && body.mode === 'attach' && this.attaching && +out.row >= 2) this.owner.set(tab + '|' + (+out.row), this.attaching.k);
  }
  // The office inserted (n = 1) or deleted (n = -1) a row at `at`: every record of a row number moves as the sheet did.
  shiftRows(tab, at, n) {
    const mv = r => (n > 0 ? (r >= at ? r + n : r) : (r > at ? r - 1 : r === at ? null : r));
    const remap = m => { const o = new Map(); for (const [key, v] of m) { const i = key.lastIndexOf('|'), t = key.slice(0, i), r = +key.slice(i + 1); const nr = t === tab ? mv(r) : r; if (nr != null) o.set(t + '|' + nr, v); } return o; };
    this.owner = remap(this.owner); this.copies = remap(this.copies);
    for (const w of this.placedWait) if (w.tab === tab) w.row = mv(w.row) || 0;
    this.gates = this.gates.filter(g => { if (g.tab !== tab) return true; const nr = mv(g.row); if (nr == null) return false; g.row = nr; return true; });
    for (const b of this.boxes) for (const f of Object.keys(b.office)) { const o = b.office[f]; if (o.tab !== tab) continue; const nr = mv(o.row); if (nr == null) o.cleared = true; else o.row = nr; }
  }
  ownRows(k) { const out = []; for (const [key, v] of this.owner) if (v === k) { const i = key.lastIndexOf('|'); out.push({ tab: key.slice(0, i), row: +key.slice(i + 1) }); } return out; }
  // The row of box k as the office sees it (its own, by the harness's record or its content), or null
  rowOfBox(k) {
    const b = this.boxes[k]; if (!b) return null;
    const rows = this.sheetRows().filter(r => this.rowIsOf(b, r));
    return rows.length === 1 ? rows[0] : null;
  }
  // A row's cells the gate looks at (A–G as shown) and its photo links (AV–BJ)
  rowSnap(tab, row) { const sh = this.base.ss.getSheetByName(tab); if (!sh) return ''; const out = []; for (let c = 1; c <= 7; c++) out.push(sh.disp(row, c)); for (let c = LINK_COLS[0]; c <= LINK_COLS[1]; c++) out.push(String(sh.get(row, c) || '')); return JSON.stringify(out); }
  // Drive file id -> the harness photo it holds (by its exact pixel size), cached
  drivePhoto(id) {
    if (this.driveSeen.has(id)) return this.driveSeen.get(id);
    const f = this.base.drive.files.get(id); if (!f) return undefined;          // (not in Drive: no entry cached)
    const d = driveDims(f), p = d ? this.byDims.get(d.w + 'x' + d.h) || null : null;
    this.driveSeen.set(id, p); return p;
  }
  failedReq(rec) { const b = this.boxes[rec.box]; if (b) { b.allow += 3; b.fails++; } }   // (its own retry, or the full read the app falls back to: a read and its tracking check)
  onFailed(req) {                                     // the page gave a held request up (its own time limit), or was reloaded
    const i = this.held.findIndex(h => h.req === req); if (i < 0) return;
    const h = this.held.splice(i, 1)[0];
    if (h.rec) { h.rec.status = this.reloading ? 'gone' : 'aborted'; h.rec.paid = true; this.stats.paid++; this.failedReq(h.rec); }   // the backend got it: paid for all the same
  }
  release() {
    const list = this.held.filter(h => !h.forever).sort((a, c) => (a.rec.key < c.rec.key ? -1 : a.rec.key > c.rec.key ? 1 : a.rec.seq - c.rec.seq));
    this.held = this.held.filter(h => h.forever);
    for (const h of list) this.answer(h.route, h.body, h.rec, 'ok');
    return list.length;
  }

  // ------------------------------------------------------------ a paid request arrives: who is it for, was it owed
  paidArrive(body) {
    const f = this.fakeClaude(body), ph = (body.images || []).map(x => this.photoOf(x));
    const rec = { seq: this.paid.length + 1, ev: ++this.ev, step: this.step, op: this.opName, kind: f.kind, imgs: ph.map(x => (x ? x.n : 0)), note: f.note || '', effort: body.effort || 'low', careful: !!body.careful,
      waiting: !!body.waiting, fast: !!body.fast, status: 'held', paid: false, answer: f.out, box: null, faulted: f.faulted || '' };
    // (a full read's prompt also says which images are the OUTSIDE: images 1–nL; the rest are inside photos)
    const nL = rec.kind === 'main' ? +((String(body.prompt || '').match(/Images 1–(\d+) show the OUTSIDE/) || [])[1] || 0) : '';
    rec.key = [rec.kind + (rec.kind === 'main' ? '/' + nL : ''), rec.effort, rec.careful ? 'c' : '', f.inKey ? rec.note : '', rec.imgs.join(',')].join('|');
    this.paid.push(rec); this.count('kinds', rec.kind);
    // A page being reloaded: the requests it had on their way fail, and what the app does about a failed request it still
    // does on its way out. A request sent then is received whole by the server (checked against a real HTTP server in
    // Chromium: the page's catch handler runs and its new fetch arrives) — paid, and nobody is left to get the answer.
    if ((this.arriving || {}).reloading && this.arriving.doc === this.docAtReload) {
      rec.dying = true; this.count('kinds', '(sent by a page being reloaded)');
      this.checked('I2-paid-on-unload');
      const p0 = ph.find(Boolean);
      this.fail('I2-paid-on-unload', `a paid ${this.show(rec)} request${p0 && p0.box != null ? ` for box k${p0.box}` : ''} was sent by the page while it was being reloaded: the read it had on its way failed, the app fell back to another request, and nobody is left to get that answer (the box is read again after the reload)`);
      return rec;
    }
    this.checked('I0-photos');
    if (ph.some(x => !x)) { this.fail('I0-photos', `a paid ${rec.kind} request carries a picture the harness never gave the app (${(body.images || []).map(x => { const d = jpegDims(x); return d ? d.w + 'x' + d.h : '?'; }).join(',')})`); return rec; }
    const ks = [...new Set(ph.map(x => x.box))];
    if (ks.length !== 1 || ks[0] == null) { if (ph.length) this.fail('I0-photos', `a paid ${rec.kind} request mixes photos of boxes ${JSON.stringify(ks)} (photos ${rec.imgs.join(',')})`); return rec; }
    const k = rec.box = ks[0], b = this.boxes[k];
    if (rec.faulted) b.faults.add(rec.faulted);       // (the contents this box may show now include the AI's mistake)
    rec.i7 = this.cam.open && this.cam.target === k && !!this.cam.quietAtOpen;   // sent while + Camera is open on its card
    rec.sigLab = b.sigLab; rec.sigVer = b.sigVer; rec.sigAll = b.sigAll;
    b.reqs++;
    // (2) only a box the operator's actions left owed a read is read
    this.checked('I2-unprompted');
    if (b.owed !== 'auto') this.fail('I2-unprompted', `box ${this.name(k)}: a paid ${this.show(rec)} request with no operator action that needs a read (the box was ${b.owed === 'none' ? 'read and at rest' : 'left to the operator after an error'}; last trigger: ${(b.triggers[b.triggers.length - 1] || {}).why || 'none'})`);
    this.checked('I2-bound');
    if (b.reqs > b.allow) this.fail('I2-bound', `box ${this.name(k)}: ${b.reqs} paid requests, more than the ${b.allow} its ${b.triggers.length} operator actions and ${b.added} photos can need`);
    // (2) a full read of every photo at normal effort is what the app falls back to when a request of the read failed
    // (read ahead couldn't be used); with nothing failed since the box was last read, it pays for the photos twice
    if (rec.kind === 'main' && rec.effort === 'medium' && !rec.careful) {
      this.checked('I2-full-read');
      // (the request the app gave up on may be reported after this one: looked at when the step is over — dupChecks)
      if (!b.fails) this.fulls.push({ k, rec, msg: `box ${this.name(k)}: a full read of all its photos (${this.show(rec)}) was paid although no request of this box failed since it was last read: the reads made ahead (label, each contents photo) were thrown away` });
    }
    // (1) the same request twice
    this.checked('I1-identical');
    const prev = b.keys.get(rec.key); b.keys.set(rec.key, rec);
    if (prev) {
      const between = e => e > prev.ev && e < rec.ev;
      const okWhy = prev.status !== 'ok' && prev.status !== 'held' ? 'the first one failed'
        : b.rereads.some(between) ? 'Read again'
        : this.reloads.some(between) ? 'reload'
        : rec.kind === 'merge' && b.triggers.some(t => between(t.ev)) ? 'a new read was asked for'
        : prev.i7 && b.triggers.some(t => between(t.ev)) ? 'the first one was sent while + Camera was open on the card (I7 says so)'
        : (rec.kind === 'label' || rec.kind === 'main' || rec.kind === 'more') && b.hist.some(h => between(h.ev) && (rec.kind === 'label' ? h.sigLab !== prev.sigLab : h.sigAll !== prev.sigAll)) ? 'inputs changed and came back'
        : rec.kind === 'verify' && b.hist.some(h => between(h.ev) && h.sigVer !== prev.sigVer) ? 'labels changed and came back' : '';
      const lastT = [...b.triggers].reverse().find(t => t.ev < prev.ev);
      const sub = rec.kind === 'classify' && prev.status === 'held' ? ':slow-sort'      // the sort still on its way after 8 s is asked again
        : ['merge', 'main', 'label'].includes(rec.kind) && lastT && lastT.busy ? ':during-read' : '';   // a note left (a photo flipped…) while the box was being read, before that read took it: that read has it, and the box is read again
      const msg = `box ${this.name(k)}: the paid ${this.show(rec)} request was sent twice (requests #${prev.seq} at step ${prev.step} [${prev.status}] and #${rec.seq}) with no Read again, reload or failure between them`;
      // (a tracking check: whether a full read sent it is known once the requests around it are in — see dupChecks)
      if (!okWhy && rec.kind === 'verify') this.dups.push({ k, rec, prev, msg });
      else if (!okWhy) this.fail('I1-identical:' + rec.kind + sub, msg);
    }
    // (6) fast mode (2x price) only when the worker waits on the card
    this.checked('I6-fast-not-waiting');
    if (rec.waiting && !b.waitOK) this.fail('I6-fast-not-waiting', `box ${this.name(k)}: a paid ${this.show(rec)} request at waiting (fast) speed, but nobody waits on this box (it was shot or finished with NEXT BOX and its card never opened)`);
    // (7) a card being shot with + Camera is read at DONE, not in the middle
    if (this.cam.open && this.cam.target === k) {
      this.checked('I7-read-while-shooting');
      // at-open: the tap on + Camera itself left the note field, and that note's read started under the camera; later: a
      // read the app started by itself (a retry at a sheet check or 'online') while the card was being shot
      const last = b.triggers[b.triggers.length - 1], atOpen = !!last && /^note/.test(last.why) && last.ev > this.cam.ev0 && last.ev < this.cam.ev1;
      // (judged at the next shot on that card: DONE after a shot reads the box again; DONE with no shot does not)
      if ((rec.kind === 'merge' || rec.kind === 'main') && this.cam.quietAtOpen) this.cam.i7.push({ now: this.cam.n > 0, inv: 'I7-read-while-shooting:' + (atOpen ? 'at-open' : 'later'), msg: `box ${this.name(k)}: a full read (${this.show(rec)}, step ${this.step}) was paid while + Camera is open on its card, and a shot followed: DONE reads the box again${atOpen ? ' — the read of the note the + Camera tap left' : ''}` });
      if (this.cam.i7.length && this.cam.i7[this.cam.i7.length - 1].now) { const x = this.cam.i7.pop(); this.fail(x.inv, x.msg); }
    }
    return rec;
  }
  show(rec) { return `${rec.kind}[photos ${rec.imgs.join(',')}${rec.note ? '; note "' + rec.note + '"' : ''}; ${rec.effort}${rec.careful ? ' careful' : ''}${rec.waiting ? ' waiting' : ''}]`; }
  name(k) { const a = this.map.get(k); return `#${a ? a.seq : '?'}(k${k})`; }

  // ------------------------------------------------------------ the oracle's boxes
  newBox() {
    const k = this.boxes.length;
    this.boxes.push({ k, photos: [], note: '', typed: null, okNotes: new Set(['']), readNote: '', owed: 'none', triggers: [], rereads: [], rereadPending: false, hist: [], keys: new Map(), reqs: 0, allow: 4, added: 0,
      waitOK: false, edits: {}, sendTap: null, finished: false, trackings: new Set(), sigLab: '', sigVer: '', sigAll: '', fails: 0, faults: new Set(), noTotals: false, office: {}, sentEv: null });
    return k;
  }
  live(b) { return b.photos.map(n => this.photos.get(n)).filter(p => !p.gone); }
  sig(k) {
    const b = this.boxes[k], ph = this.live(b), labs = ph.filter(p => p.kind === 'label');
    const sigVer = labs.map(p => p.n).join(','), sigLab = sigVer + '|' + b.note, sigAll = ph.map(p => p.n + (p.kind || '?')[0]).join(',') + '|' + b.note;
    if (sigLab !== b.sigLab || sigAll !== b.sigAll) { Object.assign(b, { sigLab, sigVer, sigAll }); b.hist.push({ ev: ++this.ev, sigLab, sigVer, sigAll }); }
    if (labs.length) b.trackings.add(trackingOf(labs[0].n));
  }
  trig(k, why, o = {}) {                              // an operator action that needs a read of box k
    const b = this.boxes[k];
    b.triggers.push({ ev: ++this.ev, why, step: this.step });
    const busy = b.owed === 'auto' && b.need === 'read';
    b.triggers[b.triggers.length - 1].busy = busy;     // asked while a read of the box was already owed or running
    b.owed = 'auto'; b.allow += 8 + this.live(b).length;
    // ahead: only sorted and read ahead while it is shot; a photo that came after the last read was asked for is not in it
    if (!o.ahead) { b.need = 'read'; b.later = false; b.laterN = null; b.askNote = b.note; b.aheadBefore = false; } else if (b.need !== 'read') b.need = 'ahead'; else b.later = true;
    if (o.wait) b.waitOK = true;
    if (!o.keepNotes) b.okNotes = new Set([b.note]);
    if (!o.reread) b.rereadPending = false;
  }
  addPhoto(op, k) {
    const d = dimsOf(op.n), p = { n: op.n, w: d.w, h: d.h, kind0: op.kind, kind: op.kind, box: k, gone: false, look: op.look || '' };
    this.photos.set(op.n, p); this.byDims.set(d.w + 'x' + d.h, p);
    const b = this.boxes[k]; b.photos.push(op.n); b.added++; b.allow += 3;
    this.sig(k);
    this.trig(k, 'photo', { keepNotes: true, ahead: true });      // read ahead while shooting (sorted, label and item read)
    if (b.later) (b.laterN = b.laterN || new Set()).add(op.n); else b.laterN = null;   // (shot after the owed read was asked for)
  }
  targetBox() { if (this.current == null) this.current = this.newBox(); return this.current; }
  setNote(k, v) { const b = this.boxes[k]; if (v === b.note) return false; b.note = v; b.okNotes.add(v); this.sig(k); return true; }
  // The field that has the focus loses it (any tap elsewhere): what was typed is the box's note now, and a card's note
  // that isn't the one its last read took is read (the box in progress: its label is read ahead with it).
  commitFocus() {
    const f = this.focus; if (!f) return; this.focus = null;
    if (f.kind === 'field') { this.typedField(this.boxes[f.k], f.field, f.raw); return; }   // (a card field typed with pauses: what was typed is the field now)
    const b = this.boxes[f.k]; if (!b || b.typed == null) return;
    const v = b.typed.trim(); b.typed = null;
    if (f.kind === 'cur') { if (f.k === this.current && f.vals.length > 1) { this.setNote(f.k, v); this.trig(f.k, 'note of the box in progress', { keepNotes: true, ahead: true }); } return; }
    this.setNote(f.k, v);
    if (f.k === this.current) return;                 // read when it is finished
    if (this.live(b).length && this.noteNew(b, v) && !this.noReadNote(b)) this.trig(f.k, 'note');
  }
  // What a field typed by hand must hold: the typed text as the app shows a field (caps; contents one line each, joined by
  // ///; a weight as a whole number of pounds: "2,400" is 2400, never 2)
  typedField(b, field, raw) {
    if (!b) return;
    const v = field === 'weight' ? String(Math.floor(parseFloat(raw.replace(/,(\d{3})\b/g, '$1')) + 0.5))
      : field === 'contents' ? raw.split('\n').map(s => s.replace(/\s+/g, ' ').trim().toUpperCase()).filter(Boolean).map(l => l.replace(/\s*\/\/\/$/, '')).join(' ///\n') : raw.trim().toUpperCase();
    b.edits[field] = v; (b.typedRaw = b.typedRaw || {})[field] = raw;
    if (field === 'contents') (b.editTokens = b.editTokens || {})[field] = v.split(' ///\n')[0];
    if (b.office[field]) b.office[field].cleared = true;   // the operator's own value for that field now
  }
  // (audit) a box in the sheet whose photos the purge cleared: a note change is not read (a read of the photos left would
  // put only their lines over the row's contents — the app's rule since recheck-4 #5); Read again still reads it
  noReadNote(b) { return !!b.sent && this.purgedBox(b); }
  // Is this note one no read has, and none is on its way with?
  noteNew(b, v) { return b.owed === 'auto' && b.need === 'read' ? v !== b.askNote : (b.readNote == null || v !== b.readNote); }
  finishCurrent(why, wait) {
    const k = this.current; if (k == null) return;
    const b = this.boxes[k];
    if (this.live(b).length) { b.finished = true; this.trig(k, why, { wait }); }
    this.current = null;
  }

  // ------------------------------------------------------------ time and rest
  async settle(limit = 30000) {
    const t0 = Date.now(); let streak = 0;
    for (;;) {
      if (this.harnessFault) throw this.harnessFault;
      let z = null; try { z = await this.page.evaluate(() => (window.__Z ? [window.__Z.fetch, window.__Z.body + window.__Z.blob + window.__Z.bmp + window.__Z.idb + window.__Z.ab + window.__Z.dec] : null)); } catch (e) {}
      // (requests a page being reloaded sent: answered at once — nobody is left to wait for them, and the new page's
      // count of requests on their way does not include them)
      if (this.inbox && this.inbox.some(it => it.doc !== this.doc)) this.flushInbox(it => it.doc !== this.doc);
      if (z && z[1] === 0 && z[0] === this.held.length + (this.gate ? this.gate.length : 0) + (this.inbox ? this.inbox.length : 0)) {
        if (this.inbox && this.inbox.length) { this.flushInbox(); streak = 0; continue; }
        if (++streak >= 2) return; continue;
      }
      streak = 0;
      if (Date.now() - t0 > limit) throw new HarnessError(`the page did not come to rest: ${JSON.stringify(z)} with ${this.held.length} requests held`);
      await sleep(2);
    }
  }
  // What is typed is saved 0.7 s after the last key (the box's note from then on); a card's note left alone with the
  // focus still in it is read NOTE_IDLE_MS (8 s) after that save. Both happen while the clock is advanced to `target`.
  noteClock(target) {
    const f = this.focus; if (!f) return;
    const b = this.boxes[f.k]; if (!b || b.typed == null) return;
    for (;;) {
      const save = f.saveAt != null && f.saveAt <= target ? f.saveAt : null, idle = f.idleAt != null && f.idleAt <= target ? f.idleAt : null;
      if (save == null && idle == null) return;
      if (save != null && (idle == null || save <= idle)) {
        f.saveAt = null; f.saved = b.typed.trim();
        if (f.kind === 'cur' ? f.k === this.current : true) this.setNote(f.k, f.saved);
        if (f.kind === 'note') f.idleAt = save + 8000;
      } else {
        f.idleAt = null;
        if (f.k !== this.current && this.live(b).length && this.noteNew(b, f.saved) && !this.noReadNote(b)) this.trig(f.k, 'note left alone');
      }
    }
  }
  async advance(ms) {
    await this.settle();
    let nd = await this.page.evaluate(() => window.__T.next());
    const target = nd.now + ms;
    this.noteClock(target);
    for (let guard = 0; ; guard++) {
      if (guard > 4000) throw new HarnessError('the clock does not get past its timers');
      // (fastForward: each timer due fires once — the once-a-second counter once per hop, not once per second)
      if (nd.due == null || nd.due > target) { if (target > nd.now) await this.page.clock.fastForward(target - nd.now); break; }
      await this.page.clock.fastForward(Math.max(1, nd.due - nd.now));
      await this.settle();
      nd = await this.page.evaluate(() => window.__T.next());
    }
    await this.settle();
    this.vnow = (await this.page.evaluate(() => Date.now()));
  }
  flush() { return this.advance(20); }               // what a tap leaves for "right after" (0 ms timers)

  trace() {
    if (!process.env.FUZZ_TRACE) return;
    const o = this.obs, from = this.traced || 0; this.traced = this.paid.length;
    const reqs = this.paid.slice(from).map(r => `${r.kind}(${r.imgs.join(',')}${r.note ? ';' + r.note : ''};${r.effort[0]}${r.careful ? 'c' : ''}${r.waiting ? 'w' : ''})=${r.status}`).join(' ');
    console.log(`    [${this.step}] ${this.opName} net=${this.net} held=${this.held.length} cur=${this.current} | ` + this.boxes.map(b => { const a = this.map.get(b.k); return `k${b.k}:${a ? a.vs : '-'}${a && a.err ? '!' : ''}/${b.owed}${b.sent ? '/sent' : ''}${a && a.rowState ? '/' + a.rowState + (a.stateWhy ? ':' + a.stateWhy : '') + (a.waitsNow ? '+w' : '') : ''}`; }).join(' ') + (reqs ? ' | ' + reqs : '') + (o && o.notice ? ' | notice: ' + o.notice.slice(0, 90) : ''));
  }
  // ------------------------------------------------------------ after every step: observe, compare
  async checkStep() { await this.checkStep1(); this.trace(); }
  // A full read (main) always pays its own tracking check, whatever was checked before: its own class.
  dupChecks() {
    for (const d of this.fulls.splice(0)) if (!this.boxes[d.k].fails) this.fail('I2-full-read', d.msg);
    for (const d of this.dups.splice(0)) {
      const full = [d.rec, d.prev].some(x => this.paid.some(r => r.box === d.k && r.kind === 'main' && Math.abs(r.seq - x.seq) <= 4 && r.step === x.step));
      // ...and so does a label read whose label photos are not the same ones (another label photo was sorted in since):
      // the check reads the same first label again
      const lab = x => this.paid.filter(r => r.box === d.k && r.kind === 'label' && Math.abs(r.seq - x.seq) <= 4).sort((a, c) => Math.abs(a.seq - x.seq) - Math.abs(c.seq - x.seq))[0];
      const l1 = lab(d.prev), l2 = lab(d.rec), around = this.paid.filter(r => r.box === d.k && r.kind === 'label' && r.seq >= d.prev.seq - 4 && r.seq <= d.rec.seq + 4);
      const grew = (!!l1 && !!l2 && l1.imgs.join() !== l2.imgs.join()) || new Set(around.map(r => r.imgs.join())).size > 1;   // (label reads of other label sets around the two checks)
      this.fail('I1-identical:verify' + (full ? ':full-read' : grew ? ':labels-grew' : ''), d.msg);
    }
  }
  async checkStep1() {
    this.dupChecks();
    const o = this.obs = JSON.parse(await this.evalApp(OBS));
    this.checked('I0-pageerror');
    const errs = this.pageErrors.splice(0).filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) this.fail('I0-pageerror', 'the app threw: ' + errs.join(' | '));
    // every photo the harness gave is in the box it gave it to
    this.checked('I0-photos');
    const map = this.map = new Map();
    for (const ab of o.boxes) {
      const ks = new Set();
      for (const [pid, w, h, kind] of ab.photos) {
        const p = this.byDims.get(w + 'x' + h);
        if (!p || p.gone) { this.fail('I0-photos', `app box #${ab.seq} lists a photo (${w}x${h}, ${kind}) that ${p ? 'was removed' : 'the harness never gave'}`); continue; }
        p.id = pid; p.appKind = kind; ks.add(p.box);
      }
      if (ks.size > 1) this.fail('I0-photos', `app box #${ab.seq} holds photos of ${ks.size} different boxes`);
      else if (ks.size === 1) { const k = [...ks][0]; if (map.has(k)) this.fail('I0-photos', `two app boxes (#${map.get(k).seq}, #${ab.seq}) hold the photos of one box`); else map.set(k, ab); }
    }
    // (a box whose photos the purge cleared holds none: it is still the app box it was)
    this.appIds = this.appIds || new Map();
    for (const [k, id] of this.appIds) if (!map.has(k)) { const ab = o.boxes.find(x => x.id === id && !x.photos.length); if (ab) map.set(k, ab); }
    for (const [k, ab] of map) this.appIds.set(k, ab.id);
    if (this.purgeCheck) { this.purgeCheck = false; this.checkPurge(map); }
    for (const b of this.boxes) {
      const ab = map.get(b.k), ph = this.live(b).filter(p => !p.purged);       // (cleared by the purge: judged by I0-purge)
      if (!ph.length) continue;
      const have = new Set(ab ? ab.photos.map(x => x[1] + 'x' + x[2]) : []);
      const miss = ph.filter(p => !have.has(p.w + 'x' + p.h));
      if (miss.length) this.fail('I0-photos', `box k${b.k}: photo${miss.length > 1 ? 's' : ''} ${miss.map(p => p.n).join(',')} given to it ${ab ? `are not in app box #${ab.seq}` : 'are in no app box'}`);
    }
    if (this.violation) return;
    // (audit) the rows the backend placed for an app box: owned by the harness box whose photos it holds
    if (this.placedWait.length) {
      const byId = new Map([...map].map(([k, a]) => [a.id, k]));
      this.placedWait = this.placedWait.filter(w => { if (!w.row) return false; const k = byId.get(w.id); if (k != null) { this.owner.set(w.tab + '|' + w.row, k); return false; } return ++w.tries < 4; });
    }
    // lib_g6's harness invariant on every Code.gs write: only the answered row (carrying the request's box code), the rows
    // placed and separator rows change (and, audit: the same on every write the live v10 answers)
    this.checked('I0-sheet-write');
    if ((this.sheetBreach || []).length) this.fail('I0-sheet-write', 'a write changed rows it does not answer for: ' + this.sheetBreach.splice(0).join(' | '));
    const rows = this.sheetRows();
    this.checkLinks();
    this.checkGates();
    // (5) a cell the office fixed by hand in the sheet is never written over without the operator's OK (every question
    // the app asks is answered Cancel here) — unless the operator typed that field on the card since
    for (const b of this.boxes) for (const f of Object.keys(b.office)) {
      const o = b.office[f]; if (o.cleared) continue;
      this.checked('I5-office-fix');
      const now = this.base.ss.getSheetByName(o.tab).disp(o.row, o.col);
      if (now !== o.value) { this.fail('I5-office-fix', `box ${this.name(b.k)}: the office fixed ${f} in the sheet (${o.tab} row ${o.row}) to ${JSON.stringify(o.value)} at step ${o.step}; it now reads ${JSON.stringify(now)} — written over without the operator's OK (every question was answered Cancel; ${f} was never typed on the card)`); o.cleared = true; }
    }
    for (const b of this.boxes) {
      const ab = map.get(b.k); if (!ab || !this.live(b).length) continue;
      const mine = rows.filter(r => this.rowIsOf(b, r));
      const was = this.everSent.has(b.k);
      b.sent = mine.length > 0; if (b.sent) this.everSent.add(b.k);
      // (audit, recheck-4 #17) a box whose card field is being typed on is not sent meanwhile (auto-send waits for the edit)
      if (b.sent && !was && this.focus && this.focus.kind === 'field' && this.focus.k === b.k) { this.checked('I5-edit-lost'); this.fail('I5-edit-lost:sent-mid-edit', `box ${this.name(b.k)} went into the sheet (row ${mine.map(r => r.row).join(',')}: ${JSON.stringify(mine[0].cells[6])}) while its ${this.focus.field} was still being typed on its card (${JSON.stringify(this.focus.raw)} so far, since step ${this.focus.step})`); }
      if (b.sent && b.sentEv == null) b.sentEv = this.ev;          // (first seen in the sheet: after every trigger so far)
      this.checked('I9-two-rows');
      if (mine.length > 1) this.fail('I9-two-rows', `box ${this.name(b.k)} has ${mine.length} rows in the sheet (${mine.map(r => r.row).join(', ')})`);
      const rest = this.atRest(b, ab, o), shooting = b.k === this.current || (this.cam.open && this.cam.target === b.k);
      if (b.owed === 'auto' && rest) {
        if (b.need !== 'read') { if ((shooting && !(this.cam.open && this.cam.target === b.k && b.aheadBefore)) || !b.finished) { b.owed = 'none'; b.need = null; } }   // read ahead is done; the box is read when it is finished (shots it already had unread before + Camera opened on it again stay owed: DONE with no shot reads nothing)
        else if (!(this.cam.open && this.cam.target === b.k)) {
          const readOk = !ab.err && (ab.sheetRow ? !ab.pend : ab.status === 'read');
          if (readOk && b.later) { b.need = 'ahead'; b.later = false; b.rereadPending = false; }   // its newer photos still wait for their read (DONE, Close)
          else if (readOk) {
            b.owed = 'none'; b.need = null; b.rereadPending = false; b.readNote = b.okNotes.size === 1 ? b.note : null; b.fails = 0;
          } else if (ab.err) {
            b.rereadPending = false;
            b.owed = /No connection to the backend|isn.t connected|Set up the backend|Wrong access code|no longer in the Script property LOGS|Couldn.t check the backend version/.test(ab.err) ? 'auto'
              : /took too long again/.test(ab.err) ? 'operator' : /took too long/.test(ab.err) ? 'auto' : 'operator';
          }
        }
      }
      if (b.owed === 'none' && rest && !shooting && b.finished) { this.checkFields(b, ab); this.checkOnLines(b, ab); }
      if (b.sendTapAny != null && (ab.sendError || ab.err)) b.sendTold = true;   // (the card said why it did not go)
      if (b.sendTap) this.checkSend(b, ab, o, rest);
    }
  }
  // (10) the owner's report of 6 Dec: at rest after a read, every inside photo that is not a packing slip is on a contents
  // line, or the card flags that photo ("nothing read: retake it or type it in") and the box waits on a check — it never
  // goes into the sheet by itself with the photo loose. (Contents typed by hand are the operator's: not judged.)
  checkOnLines(b, ab) {
    if (b.edits.contents != null || ab.imported || !ab.read || ab.err || !['read', 'sent'].includes(ab.status) || this.purgedBox(b)) return;
    if (this.focus && this.focus.kind === 'field' && this.focus.k === b.k && this.focus.field === 'contents') return;   // (contents being typed)
    if (b.office.contents && !b.office.contents.cleared && ab.row.contents === b.office.contents.value) return;   // (the office's own text, taken over from the sheet)
    const inside = this.live(b).filter(p => p.kind !== 'label' && p.look !== 'slip');
    if (!inside.length) return;
    this.checked('I10-photo-on-line');
    const on = new Set(ab.proofPh.flat()), loose = inside.filter(p => !on.has(p.id));
    if (!loose.length) return;
    const words = [...ab.rs, ...ab.flags].filter(t => !NOT_A_PHOTO_FLAG.test(t)), flagged = words.some(t => PHOTO_FLAG.test(t));
    const last = b.triggers[b.triggers.length - 1], sentBefore = b.sentEv != null && !!last && b.sentEv < last.ev;
    const what = loose.map(p => `${p.n}${p.look ? ' (' + p.look + ')' : ''}`).join(', ');
    const lines = `contents ${JSON.stringify(ab.row.contents)}; the AI's answers for it: ${[...b.faults].join(', ') || 'honest'}`;
    if (!flagged) this.fail('I10-photo-on-line', `box ${this.name(b.k)} ("${ab.vs}"${ab.sheetRow ? ', row ' + ab.sheetRow : ''}): inside photo${loose.length > 1 ? 's' : ''} ${what} ${loose.length > 1 ? 'are' : 'is'} on no contents line and the card says nothing about ${loose.length > 1 ? 'them' : 'it'} (${lines})`);
    else if (!ab.ok && !sentBefore && ab.vs !== 'check') this.fail('I10-photo-on-line:not-held', `box ${this.name(b.k)}: inside photo${loose.length > 1 ? 's' : ''} ${what} on no contents line ${loose.length > 1 ? 'are' : 'is'} flagged, but the box is "${ab.vs}" — it does not wait on a check (${lines})`);
  }
  atRest(b, ab, o) {
    if (this.held.some(h => h.rec && h.rec.box === b.k)) return false;
    const ids = new Set(ab.photos.map(x => x[0]));
    return !(o.act.includes(ab.id) || o.q.includes(ab.id) || o.again.includes(ab.id) || o.sortP.some(id => ids.has(id)) || o.iw.includes(ab.id) || o.pics.includes(ab.id) || o.bvWait || o.saving || o.ending);
  }
  sheetRows() {
    const out = [];
    for (const sh of this.base.ss.sheets.values()) for (const r of [...sh.rows.keys()]) { const c = sh.row(r); if (c[0] || c[1] || c[6]) out.push({ tab: sh.name, row: r, cells: c }); }
    return out;
  }
  rowIsOf(b, r) {
    const key = r.tab + '|' + r.row;
    if (this.copies.has(key)) return false;           // (a copy the office made of the box's row: not the box's own)
    if (this.owner.has(key)) return this.owner.get(key) === b.k;   // (the row the backend placed for it, or the operator attached it to)
    if (r.cells[1] && b.trackings.has(r.cells[1])) return true;
    const g = ' ' + String(r.cells[6] || '').replace(/\s+/g, ' ') + ' ';
    return b.photos.some(n => g.includes(' ' + itemOf(n) + ' (')) || [...Object.values(b.editTokens || {}), ...Object.values(b.office).map(o => o.token)].some(t => t && g.includes(' ' + t + ' '));
  }
  // (audit, ground truth) every photo link in the sheet points to a Drive file; a file that is one of the harness's photos
  // is linked only in that photo's own box's row (the row the backend placed for it, or the office's copy of that row) —
  // a write by the wrong box code, or to a row number, puts a box's photos into another box's row.
  checkLinks() {
    for (const [name, sh] of this.base.ss.sheets) for (const r of sh.rows.keys()) {
      for (let c = LINK_COLS[0]; c <= LINK_COLS[1]; c++) {
        const f = sh.get(r, c); if (typeof f !== 'string' || !f.startsWith('=')) continue;
        const id = linkIdsOf(f); if (!id) continue;
        this.checked('I0-row-links');
        const p = this.drivePhoto(id);
        if (p === undefined) { if (/drivefileid/.test(id)) this.fail('I0-row-links', `${name} row ${r} links Drive file ${id}, which is not in the photo folder`); continue; }
        if (!p || p.gone) continue;                     // (another phone's photo; a photo removed since: its link leaves with the next save)
        const key = name + '|' + r, own = this.owner.get(key), cp = this.copies.get(key);
        if (own === p.box || cp === p.box) continue;
        if (own == null && cp == null) { const row = { tab: name, row: r, cells: sh.row(r) }; if (this.rowIsOf(this.boxes[p.box], row)) continue; }
        this.fail('I0-row-links', `${name} row ${r} (${JSON.stringify(sh.row(r).slice(0, 2))}${own != null ? ', box ' + this.name(own) + '’s own row' : ''}) links photo ${p.n} of box ${this.name(p.box)} (Drive file ${id}): a box's photo in another row`);
        return;
      }
    }
  }
  // (audit, the gate) a row the office changed by hand in a way that may make it another package (a real tracking number
  // changed; for a box without one, any of A–G) takes no write from the app — A–G or photo links — until the operator taps
  // "Still this box" on that box's card. The harness made the change, so it knows; it never asks the app.
  checkGates() {
    for (const g of this.gates) {
      if (g.done) continue;
      this.checked('I5-gate');
      const now = this.rowSnap(g.tab, g.row);
      if (now === g.snap) continue;
      g.done = true;
      const a = JSON.parse(g.snap), z = JSON.parse(now), what = [];
      a.forEach((v, i) => { if (v !== z[i]) what.push(i < 7 ? `${'ABCDEFG'[i]} ${JSON.stringify(v)} → ${JSON.stringify(z[i])}` : `link ${i - 6} ${v ? 'replaced' : 'added'}`); });
      this.fail('I5-gate', `box ${this.name(g.k)}: the office changed its row (${g.tab} row ${g.row}: ${g.why}) at step ${g.step}; the app then wrote to that row (${what.slice(0, 4).join('; ')}) with no "Still this box" tap in between`);
    }
  }
  // (audit, ground truth) a photo the purge took off the phone: Drive holds its bytes AND a row of its own box (a box row
  // in the sheet, not one the office emptied or copied) links that Drive file. Anything else erased a photo the sheet does
  // not have (round 8's purgeSafe: savedIds ∩ rowLinkIds of a coded 'ok' box).
  checkPurge(map) {
    const sh = this.base.sh;
    for (const b of this.boxes) {
      const ab = map.get(b.k), seen = (this.purgeSeen || new Map()).get(b.k); if (!seen) continue;
      const have = new Set(ab ? ab.photos.map(x => x[1] + 'x' + x[2]) : []);
      const gone = this.live(b).filter(p => !p.purged && seen.has(p.w + 'x' + p.h) && !have.has(p.w + 'x' + p.h));
      if (!gone.length) continue;
      const own = this.sheetRows().filter(r => this.rowIsOf(b, r)), links = new Set();
      for (const r of own) { const s = this.base.ss.getSheetByName(r.tab) || sh; for (let c = LINK_COLS[0]; c <= LINK_COLS[1]; c++) { const id = linkIdsOf(s.get(r.row, c)); const p = id && this.drivePhoto(id); if (p) links.add(p.n); } }
      for (const p of gone) {
        p.purged = true; p.purgedAt = this.step; this.purgedN = (this.purgedN || 0) + 1;
        this.checked('I0-purge');
        if (!links.has(p.n)) this.fail('I0-purge' + (own.length ? ':unlinked' : ':no-row'), `box ${this.name(b.k)}: the purge erased photo ${p.n} from the phone, but ${own.length ? `its row${own.length > 1 ? 's' : ''} (${own.map(r => r.row).join(', ')}) link${own.length > 1 ? '' : 's'} no Drive file of it` : 'it has no row in the sheet'}${b.rowGone != null ? ` (the office deleted or emptied its row at step ${b.rowGone})` : ''} — the card is "${ab ? ab.vs : '?'}"${ab && ab.rowState ? ' (' + ab.rowState + ')' : ''}`);
      }
    }
    this.purgeSeen = null;
  }
  purgedBox(b) { return b.photos.some(n => this.photos.get(n).purged); }
  gateRow(k, row, why) {                              // the office made a change the gate must stop (see checkGates)
    this.gates.push({ tab: row.tab, row: row.row, k, snap: this.rowSnap(row.tab, row.row), step: this.step, why });
  }
  reGate(tab, r) { for (const g of this.gates) if (!g.done && g.tab === tab && g.row === r) g.snap = this.rowSnap(tab, r); }   // (the office's own next change of that row)
  // (5) at rest the card shows what a read of the box's photos and note AS THEY ARE NOW gives, and every field typed by
  // hand still holds what was typed: no late answer, older read or lost read stands in its place.
  checkFields(b, ab) {
    const ph = this.live(b), labels = ph.filter(p => p.kind === 'label'), items = ph.filter(p => p.kind !== 'label');
    this.checked('I5-stale');
    const wrongKind = ph.find(p => p.appKind !== p.kind);
    if (wrongKind) { this.fail('I5-stale:kind', `box ${this.name(b.k)}: photo ${wrongKind.n} is sorted as ${wrongKind.appKind || 'nothing'}, it should be ${wrongKind.kind} (Claude said ${wrongKind.kind0}${wrongKind.flips ? ', flipped ' + wrongKind.flips + 'x' : ''})`); return; }
    const got = String(ab.row.contents || ''), O = f => (b.office[f] && !b.office[f].cleared ? b.office[f].value : null);
    // (a field still being typed on the card — editType — holds what is typed so far: not judged until it is left)
    const typing = this.focus && this.focus.kind === 'field' && this.focus.k === b.k ? this.focus.field : null;
    const E = Object.assign({}, b.edits); if (typing) E[typing] = '\u0000typing';
    for (const f of Object.keys(E)) {
      if (f === typing) continue;
      this.checked('I5-edit-lost');
      // typed contents with their counts: "No (TOTAL)" shows them without, "Add (TOTAL)" brings the typed counts back
      const want = f === 'contents' && b.noTotals ? E[f].split(/\s*\/\/\/\s*\n?\s*/).map(s => noTotal(s.trim())).filter(Boolean).join(' ///\n') : E[f];
      if (String(ab.row[f] ?? '') !== want) this.fail('I5-edit-lost' + (f === 'contents' && b.totalsTaps ? ':totals' : f === 'weight' && /,/.test(b.typedRaw && b.typedRaw.weight || '') ? ':weight-typed' : ''), `box ${this.name(b.k)}: ${f} was typed by hand as ${JSON.stringify(b.typedRaw && b.typedRaw[f] || E[f])} and now reads ${JSON.stringify(ab.row[f])}${b.totalsTaps ? ` (after ${b.totalsTaps} taps on No/Add (TOTAL); it should read ${JSON.stringify(want)})` : ''}`);
    }
    if (E.contents == null && O('contents') !== got && !this.purgedBox(b)) {   // (photos purged: what a read gives is not judged)
      const notes = new Set(b.okNotes); if (this.focus && this.focus.k === b.k && b.typed != null) notes.add(b.typed.trim());
      // a read of what it holds now — as the AI answered it: honest, or (its 'drop' mistake was made for this box) without
      // the last photo's line; a fixed app may add that line back (in another place): the lines are compared as a set
      const modes = b.faults.has('drop') ? ['honest', 'drop'] : ['honest'];
      const want = [...notes].flatMap(nt => modes.map(m => contentsFor(items, nt, m, b.noTotals)));
      if (!(b.sent && want.includes('')) && !want.some(w => w === got || sortedLines(w) === sortedLines(got)))   // (in the sheet: a read that gives nothing leaves what the row has)
        this.fail('I5-stale:contents', `box ${this.name(b.k)} is at rest (${ab.vs}) but its contents are not what its photos${b.note ? ' and note "' + b.note + '"' : ''} give: shown ${JSON.stringify(got)}, a read of what it holds now gives ${JSON.stringify(want[0])} (photos ${ph.map(p => p.n + (p.kind || '?')[0] + (p.look ? '/' + p.look : '')).join(',')}; card note ${JSON.stringify(ab.note)}, last read's note ${JSON.stringify(ab.readNote)}${b.faults.size ? '; AI mistakes: ' + [...b.faults].join(',') : ''})`);
    }
    if (labels.length) {
      const p0 = labels[0], n = p0.n;
      if (E.tracking == null && ab.row.tracking !== trackingOf(n)) this.fail('I5-stale:tracking', `box ${this.name(b.k)} is at rest but its tracking ${JSON.stringify(ab.row.tracking)} is not its label's (photo ${n}: ${trackingOf(n)})`);
      if (E.weight == null && O('weight') !== String(ab.row.weight) && String(ab.row.weight) !== weightWant(p0)) this.fail('I5-stale:weight', `box ${this.name(b.k)} is at rest but its weight ${JSON.stringify(ab.row.weight)} is not its label's (photo ${n}: printed ${JSON.stringify(weightPrinted(p0))} lb = ${weightWant(p0)})`);
      if (E.customer == null && O('customer') !== ab.row.customer && !hardLabel(n) && ab.row.customer !== customerOf(n)) this.fail('I5-stale:customer', `box ${this.name(b.k)} is at rest but its customer ${JSON.stringify(ab.row.customer)} is not its label's (photo ${n}: ${customerOf(n)})`);
    }
  }
  // (8) a tap on Send is never lost: with the backend answering, the box goes in, or its card says why not.
  checkSend(b, ab, o, rest) {
    const t = b.sendTap;
    if (t.netChanges !== this.netChanges || this.net !== 'ok' || t.reloads !== this.reloads.length) { b.sendTap = null; return; }
    if (b.sent) { this.checked('I8-send-lost'); b.sendTap = null; return; }
    if (!rest || b.owed === 'auto' || o.busy || o.sending.length || o.plan || o.sync || o.act.length || o.q.length) return;   // still on its way
    this.checked('I8-send-lost');
    if (ab.vs === 'ready' && !o.sendAfter.includes(ab.id)) this.fail('I8-send-lost', `box ${this.name(b.k)}: Send was tapped at step ${t.step}; the backend answers, nothing is on its way, and the box is still Ready and not in the sheet (notice: ${JSON.stringify(o.notice)})`);
    b.sendTap = null;
  }

  // ------------------------------------------------------------ operations
  async jpeg(n) {
    const d = dimsOf(n), key = d.w + 'x' + d.h;
    if (!this.sess.jpegs.has(key)) this.sess.jpegs.set(key, Buffer.from(await this.page.evaluate(([w, h, t]) => window.__mk(w, h, t), [d.w, d.h, 'P' + n]), 'base64'));
    return { name: `p${n}.jpg`, mimeType: 'image/jpeg', buffer: this.sess.jpegs.get(key) };
  }
  ab(k) { return this.map.get(k) || null; }
  async click(sel, o) { await this.page.click(sel, Object.assign({ timeout: 8000 }, o || {})); }
  async has(sel) { return (await this.page.locator(sel).count()) > 0; }
  async openCard(k) {
    const a = this.ab(k); if (!a) return null;
    const sel = `[data-id="${a.id}"]`;
    if (!(await this.has(sel))) return null;
    if (!(await this.evalApp(`S.expanded.has(${JSON.stringify(a.id)})`))) {
      this.commitFocus(); this.boxes[k].waitOK = true; this.count('ops', '(open card)'); this.touched = true;
      await this.click(`${sel} [data-act="toggle"]`); await this.flush();
    }
    return sel;
  }
  // Returns false when the operation can't be done in the state the app is in (it is then skipped, also in a replay).
  async exec(op) {
    const cam = this.cam, card = ['camOnCard', 'noteType', 'notePhrase', 'reread', 'send', 'flip', 'remove', 'ok', 'edit', 'totals', 'update', 'stateBtn'].includes(op.op);
    if (card) { if (cam.open || op.box == null || !this.boxes[op.box] || !this.ab(op.box)) return false; }
    const b = card ? this.boxes[op.box] : null;
    switch (op.op) {
      case 'phone': {
        if (cam.open) return false;
        const file = await this.jpeg(op.n);
        this.addPhoto(op, this.targetBox());
        await this.page.setInputFiles('#nativeCam', file);
        // back from the phone's camera app: the page comes back on screen (as on a phone, after every PHONE CAMERA shot)
        if (op.back) { await this.flush(); await this.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); }
        break;
      }
      case 'gallery': {
        if (cam.open) return false;
        const files = []; for (const x of op.shots) files.push(await this.jpeg(x.n));
        const k = this.targetBox(); for (const x of op.shots) this.addPhoto(x, k);
        await this.page.setInputFiles('#pickAll', files); break;
      }
      case 'camOpen': case 'camOnCard': {
        if (cam.open) return false;
        let sel = '#camBtn';
        if (op.op === 'camOnCard') { const c = await this.openCard(op.box); if (!c) return false; sel = `${c} [data-act="cam"]`; if (!(await this.has(sel))) return false; }
        cam.ev0 = ++this.ev;
        if (op.op === 'camOnCard') { const t = this.boxes[op.box]; t.aheadBefore = t.owed === 'auto' && t.need === 'ahead' && t.finished; }
        this.commitFocus();
        Object.assign(cam, { open: true, target: op.op === 'camOnCard' ? op.box : null, n: 0, quietAtOpen: false, ev1: ++this.ev, i7: [] });
        await this.click(sel);
        await this.page.waitForFunction(() => { const v = document.querySelector('#video'), m = document.querySelector('#camMsg'); return !document.querySelector('#cam').hidden && v.videoWidth > 0 && m.hidden; }, null, { timeout: 15000 });
        await this.settle();
        if (cam.target != null) { const a = this.ab(cam.target), o = JSON.parse(await this.evalApp(OBS)); cam.quietAtOpen = this.atRest(this.boxes[cam.target], a, o); }
        break;
      }
      case 'camShot': {
        if (!cam.open) return false;
        const d = dimsOf(op.n);
        await this.page.evaluate(([w, h]) => window.__cam.size(w, h), [d.w, d.h]);
        await this.page.waitForFunction(([w, h]) => { const v = document.querySelector('#video'); return v.videoWidth === w && v.videoHeight === h; }, [d.w, d.h], { timeout: 15000 });
        const k = cam.target != null ? cam.target : this.targetBox();
        this.addPhoto(op, k); cam.n++;
        for (const x of (cam.i7 || []).splice(0)) this.fail(x.inv, x.msg);
        const n0 = await this.evalApp('CAM.n');
        await this.click('#shutter');
        if ((await this.evalApp('CAM.n')) !== n0 + 1) throw new HarnessError('the camera did not take the shot');
        break;
      }
      case 'camNext': {
        if (!cam.open || cam.target != null) return false;
        this.finishCurrent('NEXT BOX', false);
        await this.click('#newBoxBtn'); break;
      }
      case 'camDone': case 'camClose': {
        if (!cam.open) return false;
        const k = cam.target, shot = cam.n > 0;
        if (op.op === 'camDone') {
          if (k == null) this.finishCurrent('DONE', true);
          else {
            const was = k === this.current, t = this.boxes[k];
            if (was) this.current = null;
            if (shot || (was && !t.sent && this.live(t).length)) { t.finished = true; this.trig(k, 'DONE after + Camera', { wait: true }); }
          }
        } else if (k != null && shot && k !== this.current) { this.boxes[k].finished = true; this.trig(k, 'Close after + Camera', { wait: true }); }
        Object.assign(cam, { open: false, target: null, n: 0, i7: [] });
        const sel = op.op === 'camDone' ? '#camDone' : '#camClose';
        if (op.dbl) await this.page.evaluate(q => { const el = document.querySelector(q); el.click(); el.click(); }, sel); else await this.click(sel);   // dbl: both taps while the camera is still up
        await this.page.waitForFunction(() => document.querySelector('#cam').hidden, null, { timeout: 15000 });
        break;
      }
      case 'finish': {
        if (cam.open || this.current == null || !this.live(this.boxes[this.current]).length) return false;
        if (!(await this.page.locator('#curFinish').isVisible()) || !(await this.page.locator('#curFinish').isEnabled())) return false;
        this.commitFocus();
        this.finishCurrent('Finish', true);
        await this.click('#curFinish'); break;
      }
      case 'curNote': {
        if (cam.open || this.current == null || !(await this.page.locator('#curNote').isVisible())) return false;
        const t = this.boxes[this.current];
        if (!(this.focus && this.focus.kind === 'cur')) { this.commitFocus(); await this.click('#curNote'); await this.page.keyboard.press('End'); t.typed = await this.page.inputValue('#curNote'); this.focus = { kind: 'cur', k: this.current, vals: [t.typed.trim()], saved: t.note }; }
        await this.page.keyboard.type(op.text); t.typed += op.text; this.focus.vals.push(t.typed.trim()); this.focus.saveAt = this.vnow + 700;
        break;
      }
      case 'noteType': {
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-field="note"]`; if (!(await this.has(sel))) return false;
        if (!(this.focus && this.focus.kind === 'note' && this.focus.k === op.box)) {
          this.commitFocus(); await this.click(sel); await this.page.keyboard.press('End');
          b.typed = await this.page.inputValue(sel); this.focus = { kind: 'note', k: op.box, vals: [b.typed.trim()], saved: b.note };
          this.checked('I5-edit-lost');
          if (b.typed.trim() !== b.note) this.fail('I5-edit-lost:card-note-field', `box ${this.name(op.box)}${op.box === this.current ? ' (in progress)' : ''}: its note is ${JSON.stringify(b.note)} but the note field of its card, tapped to type on, shows ${JSON.stringify(b.typed)} — what is typed there next goes over the rest`);
        }
        await this.page.keyboard.type(op.text); b.typed += op.text; this.focus.vals.push(b.typed.trim()); this.focus.saveAt = this.vnow + 700;
        break;
      }
      case 'noteLeave': {
        if (!this.focus) return false;
        this.commitFocus(); await this.click('#listTitle'); break;
      }
      case 'notePhrase': {
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-act="notephrase"][data-phrase="${op.i}"]`; if (!(await this.has(sel))) return false;
        const cur = (await this.page.inputValue(`${c} [data-field="note"]`)).trim();
        this.commitFocus();                           // (the tap takes the focus: what was typed is the note, then the phrase joins it)
        const v = [cur, ['Damaged box', 'Count by colour', 'Opened by customs'][op.i]].filter(Boolean).join(cur ? '; ' : '');
        b.note = v; this.sig(op.box);
        if (op.box === this.current) b.okNotes = new Set([v]); else if (this.live(b).length && !this.noReadNote(b)) this.trig(op.box, 'note phrase');
        await this.click(sel); break;
      }
      case 'reread': {
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-act="reread"]`; if (!(await this.has(sel)) || !(await this.page.locator(sel).isEnabled())) return false;
        this.commitFocus();
        // A tap while that same Read again still runs, nothing changed since, asks for nothing new.
        if (!b.rereadPending) { this.trig(op.box, 'Read again', { wait: true, reread: true }); b.rereads.push(this.ev); b.rereadPending = true; b.finished = true; if (op.box === this.current) this.current = null; }
        else this.count('ops', '(Read again tapped again while it runs)');
        if (!op.dbl) { await this.click(sel); break; }
        // a double tap: the second one while the first one's read is on its way
        this.gate = [];
        try {
          await this.click(sel); await this.settle();
          if ((await this.has(sel)) && (await this.page.locator(sel).isEnabled())) { this.count('ops', '(Read again tapped again while it runs)'); await this.click(sel); await this.settle(); }
        } finally { this.ungate(); }
        break;
      }
      case 'send': {
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-act="send1"]`; if (!(await this.has(sel))) return false;
        if (op.box === this.current) return false;
        this.commitFocus();
        b.waitOK = true; b.sendTap = { step: this.step, netChanges: this.netChanges, reloads: this.reloads.length }; b.sendTapAny = this.step; b.sendTapNet = this.net; b.sendTold = false;
        await this.click(sel); break;
      }
      case 'sendBar': {
        if (cam.open || (await this.page.locator('#sendBtn').getAttribute('data-mode')) !== 'send' || !(await this.page.locator('#sendBtn').isEnabled())) return false;
        this.commitFocus();
        for (const t of this.boxes) { const a = this.ab(t.k); if (a && a.vs === 'ready' && !a.sheetRow && t.k !== this.current) { t.waitOK = true; t.sendTap = { step: this.step, netChanges: this.netChanges, reloads: this.reloads.length }; t.sendTapAny = this.step; t.sendTapNet = this.net; t.sendTold = false; } }
        await this.click('#sendBtn'); break;
      }
      case 'flip': case 'remove': {
        const p = this.photos.get(op.n); if (!p || p.gone || p.box !== op.box || !p.id) return false;
        if (op.op === 'remove' && this.live(b).length < 2) return false;
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-photo="${p.id}"]`; if (!(await this.has(sel))) return false;
        this.commitFocus();
        await this.click(sel);
        await this.page.waitForFunction(() => !document.querySelector('#lb').hidden, null, { timeout: 8000 });
        if (op.op === 'flip') {
          const now = await this.evalApp(`(S.photos.get(${JSON.stringify(p.id)}) || {}).kind || ''`);
          p.kind = now === 'label' ? 'item' : 'label'; p.flips = (p.flips || 0) + 1;
          this.sig(op.box); this.trig(op.box, 'photo flipped');
          await this.click('#lbKind');
        } else {
          p.gone = true; this.sig(op.box); this.trig(op.box, 'photo removed');
          await this.click('#lbDel'); await this.click('#lbDel');
        }
        break;
      }
      case 'ok': {
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-act="ok"]`; if (!(await this.has(sel))) return false;
        this.commitFocus(); await this.click(sel); break;
      }
      case 'edit': {
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-field="${op.field}"]`; if (!(await this.has(sel))) return false;
        this.commitFocus();
        await this.click(sel); await this.page.keyboard.press('Control+A'); await this.page.keyboard.type(op.value);   // a real tap (a field filled without one is drawn again under the typing)
        this.typedField(b, op.field, op.value);
        await this.click('#listTitle'); break;
      }
      case 'editType': {                               // (audit, recheck-4 #17) a card field typed with pauses; the field keeps the focus
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-field="${op.field}"]`; if (!(await this.has(sel))) return false;
        if (!(this.focus && this.focus.kind === 'field' && this.focus.k === op.box && this.focus.field === op.field)) {
          this.commitFocus(); await this.click(sel);
          await this.page.keyboard.press(op.clear ? 'Control+A' : 'Control+End');
          this.focus = { kind: 'field', k: op.box, field: op.field, raw: op.clear ? '' : await this.page.inputValue(sel), step: this.step };
        }
        await this.page.keyboard.type(op.text); this.focus.raw += op.text;
        break;
      }
      case 'totals': {                                 // "No (TOTAL)" / "Add (TOTAL)" (MORE)
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-act="totals"]`; if (!(await this.has(sel))) return false;
        this.commitFocus(); b.noTotals = !b.noTotals; b.totalsTaps = (b.totalsTaps || 0) + 1;
        await this.click(sel); break;
      }
      case 'update': {                                 // "Update sheet row" (every question answered Cancel)
        const c = await this.openCard(op.box); if (!c) return false;
        const sel = `${c} [data-act="upd"]`; if (!(await this.has(sel))) return false;
        this.commitFocus(); await this.click(sel); break;
      }
      case 'office': {                                 // the office fixes a cell of the box's row by hand in the sheet
        const t = this.boxes[op.box]; if (!t || !t.sent || t.office[op.field]) return false;
        const rows = this.sheetRows().filter(r => this.rowIsOf(t, r)); if (rows.length !== 1) return false;
        const r = rows[0], col = { customer: 1, weight: 4, contents: 7 }[op.field], sh = this.base.ss.getSheetByName(r.tab);
        const strong = isStrongTrk(sh.disp(r.row, 2));
        sh.set(r.row, col, op.field === 'weight' ? Number(op.value) : op.value);
        t.office[op.field] = { value: sh.disp(r.row, col), tab: r.tab, row: r.row, col, step: this.step, token: op.field === 'contents' ? String(op.value).split(' ///')[0].trim() : '' };
        t.officeTouched = true; this.reGate(r.tab, r.row);
        if (!strong) this.gateRow(op.box, r, `${op.field} fixed by hand on a box with no real tracking number`);   // (the gate: any of A–G, for such a box)
        break;
      }
      case 'officeRow': {                              // (audit) the office edits whole rows by hand: the box's row moves, goes, or changes
        const t = this.boxes[op.box]; if (!t || !t.sent || !ROWEDITS.includes(op.kind)) return false;
        const r = this.rowOfBox(op.box); if (!r) return false;
        const sh = this.base.ss.getSheetByName(r.tab), n = ++this.officeRows;
        t.officeTouched = true;
        if (op.kind === 'insert' || op.kind === 'typed') {   // a row inserted above the box's (a forgotten package typed in: no box code)
          sh.insertRowsBefore(r.row, 1); this.shiftRows(r.tab, r.row, 1);
          if (op.kind === 'typed') G6.boxRow(sh, r.row, G6.today(), [`OFFICE ROW ${n}`, 'OFC' + String(n).padStart(9, '0'), '1', '5', 'UPS', 'NO INVOICE', `OFFICE THING ${n} (1 TOTAL)`]);
        } else if (op.kind === 'delete') { sh.deleteRows(r.row, 1); this.shiftRows(r.tab, r.row, -1); t.rowGone = this.step; }
        else if (op.kind === 'clear') { this.reGate(r.tab, r.row); sh.clearCells(r.row, 1, 7); t.rowGone = this.step; }   // (its links stay: I0-row-links judges what lands there next)
        else if (op.kind === 'track') { sh.set(r.row, 2, 'TBA9' + String(n).padStart(11, '0')); this.reGate(r.tab, r.row); this.gateRow(op.box, r, 'its tracking changed by hand'); }
        else if (op.kind === 'retype') {             // deleted by mistake and typed in again: the same cells, no box code, no links
          const c7 = sh.row(r.row).slice(0, 7);
          sh.deleteRows(r.row, 1); this.shiftRows(r.tab, r.row, -1); sh.insertRowsBefore(r.row, 1); this.shiftRows(r.tab, r.row, 1);
          G6.boxRow(sh, r.row, G6.today(), c7); t.rowGone = this.step;
        }
        else if (op.kind === 'copy') { sh.copyRow(r.row, r.row + 1); this.shiftRows(r.tab, r.row + 1, 1); this.copies.set(r.tab + '|' + (r.row + 1), op.box); }
        break;
      }
      case 'purge': {                                  // (audit) "Delete photos of boxes already in the sheet", tapped twice
        if (cam.open) return false;
        // (the boxes are a week old: the purge only clears boxes older than 7 days — their age is set, nothing else)
        this.purgeSeen = new Map([...this.map].map(([k, a]) => [k, new Set(a.photos.map(x => x[1] + 'x' + x[2]))]));
        await this.evalApp('(() => { for (const b of S.boxes.values()) b.createdAt = Math.min(b.createdAt || 0, Date.now() - 8 * 86400000); return 1; })()');
        await this.page.evaluate(() => document.querySelector('#purgeBtn').click());
        await this.flush();
        await this.page.evaluate(() => document.querySelector('#purgeBtn').click());
        await this.settle();
        this.purgeCheck = true; this.purges = (this.purges || 0) + 1;
        break;
      }
      case 'stateBtn': {                               // (audit) a button of the card's row panel: Still this box, Send as a new row, Attach, Keep row N
        const c = await this.openCard(op.box); if (!c) return false;
        let sel = `${c} [data-act="${op.act}"]`;
        if (op.act === 'attach' && (await this.has(`${c} [data-act="attach-hint"]`))) sel = `${c} [data-act="attach-hint"]`;
        if (!STATEBTNS.includes(op.act) || !(await this.has(sel))) return false;
        this.commitFocus();
        this.acceptDialogs = true;                     // (its own question — "OK sends it as a new row", "Attach box #1 to row N?" — answered OK)
        try {
          if (op.act === 'keep') {                     // keep the box's own row, not the office's copy
            const own = this.ownRows(op.box).map(x => x.row), btns = await this.page.locator(sel).evaluateAll(els => els.map(e => +e.dataset.row));
            const row = btns.find(x => own.includes(x)) || btns[0]; await this.click(`${sel}[data-row="${row}"]`);
          } else if (op.act === 'attach') {
            // the operator attaches only to a row that IS this box (its label's tracking, its items' names): the harness knows
            const isMine = rw => { const sh = this.base.sh; return this.rowIsOf(this.boxes[op.box], { tab: sh.name, row: rw, cells: sh.row(rw) }) && !this.owner.has(sh.name + '|' + rw); };
            if (sel.endsWith('"attach-hint"]')) { const rw = +(await this.page.locator(sel).first().getAttribute('data-row')); if (!isMine(rw)) return false; this.attaching = { k: op.box, row: rw }; await this.click(sel); }
            else {
              await this.click(sel); await this.flush();
              const rs = `${c} [data-act="attach-row"]`, rows = await this.page.locator(rs).evaluateAll(els => els.map(e => +e.dataset.row));
              const rw = rows.find(isMine);
              if (rw == null) { if (await this.has(`${c} [data-act="attach-close"]`)) await this.click(`${c} [data-act="attach-close"]`); this.count('ops', '(attach: no row of it in the list)'); break; }
              this.attaching = { k: op.box, row: rw }; await this.click(`${rs}[data-row="${rw}"]`);
            }
          } else await this.click(sel);
          await this.flush();
        } finally { this.acceptDialogs = false; }
        if (op.act === 'still') for (const g of this.gates) if (g.k === op.box) g.done = true;   // the operator says the row is still this box
        break;
      }
      case 'aiMode': { if (op.m === this.ai) return false; this.ai = op.m; break; }   // how the fake AI combines readings from now on
      case 'backend': { if (!this.switchBackend(op.to)) return false; break; }
      case 'net': {
        if (op.mode === this.net) return false;
        if (this.net === 'refused') this.base.props.set('INTAKE_TOKEN', 'tok');
        if (op.mode === 'refused') this.base.props.set('INTAKE_TOKEN', 'another-code');
        this.net = op.mode; this.netChanges++; break;
      }
      case 'release': { if (!this.release()) return false; break; }
      case 'wait': await this.advance(op.ms); break;
      case 'online': await this.page.evaluate(n => { for (let i = 0; i < n; i++) window.dispatchEvent(new Event('online')); }, op.n || 1); break;
      case 'visible': await this.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); break;
      case 'reload': if (this.focus && this.focus.kind === 'field') return false; await this.reload(); break;   // (a field half typed: not judged across a reload)
      case 'quiet': await this.quiet(); break;
      default: throw new HarnessError('unknown operation ' + op.op);
    }
    return true;
  }
  async reload() {
    // What was typed and not left is saved on the way out (pagehide) and belongs to the box, read or not.
    const f = this.focus; this.focus = null;
    let typed = null;
    if (f) { const t = this.boxes[f.k]; if (t && t.typed != null) { typed = { k: f.k, was: t.note, now: t.typed.trim() }; t.typed = null; } }
    Object.assign(this.cam, { open: false, target: null, n: 0, i7: [] });
    for (const t of this.boxes) {
      t.waitOK = false; if (t.owed === 'auto') t.allow += 8 + 2 * this.live(t).length; t.rereadPending = false;
      // A box owed a read, with photos shot after that read was asked for (+ Camera still open on it, so not judged yet):
      // its read already ended well → those photos wait for DONE / Close, which the reload takes away; its read still on
      // its way (or failed) → it starts again after the reload, from scratch, with every photo stored by then.
      if (t.owed === 'auto' && t.need === 'read' && t.later) {
        // (the read itself: none of the box's reads running, waiting, asked again or held — the later shots' own sort and
        // read ahead may still be on their way)
        const ab = this.ab(t.k), o = this.obs, idle = !!ab && !!o && ![o.act, o.q, o.again, o.pics].some(l => l.includes(ab.id)) && !this.held.some(h => h.rec && h.rec.box === t.k && h.rec.imgs.some(n => !(t.laterN || new Set()).has(n)));
        const done = idle && !ab.err && (ab.sheetRow ? !ab.pend : ab.status === 'read');
        if (done) t.need = 'ahead';
        t.later = false; t.laterN = null;
      }
    }
    this.reloads.push(++this.ev);
    this.reloading = true; this.docAtReload = this.doc;
    await this.page.reload({ waitUntil: 'load' });
    for (const h of this.held.splice(0)) if (h.rec) { h.rec.status = 'gone'; h.rec.paid = true; this.stats.paid++; }
    this.reloading = false;
    await this.booted();
    if (typed && typed.now !== typed.was) {            // saved before the page went (its 0.7 s pause, or on the way out), or not
      const t = this.boxes[typed.k], d = this.live(t)[0] || { w: -1, h: -1 };
      const got = !this.live(t).length ? typed.now : await this.evalApp(`(b => b ? b.note || '' : null)([...S.boxes.values()].find(b => b.photos.some(id => { const p = S.photos.get(id); return p && p.w === ${d.w} && p.h === ${d.h}; })))`);
      this.checked('I5-edit-lost');
      if (got !== typed.was && got !== typed.now) this.fail('I5-edit-lost', `box k${typed.k}: after the reload its note is ${JSON.stringify(got)} (it was ${JSON.stringify(typed.was)}, then ${JSON.stringify(typed.now)} was typed)`);
      else if (this.setNote(typed.k, got)) { t.readNote = null; if (t.owed === 'none' && typed.k !== this.current && !this.noReadNote(t)) t.owed = 'auto'; }   // (a Ready box with a note not read yet is read before it is sent)
    }
  }
  // (3) no read loop: left alone, the app stops paying. The signal coming back ('online', twice) and the app coming back
  // on screen may start the retries the app allows itself (a read that took too long goes again once; one that found no
  // connection, three times per app start): each round is given all the time those can take (per box owed a read: two
  // full time limits and the sheet checks between them), and must end in silence — 8 sheet checks (4 minutes: longer than
  // any time limit plus the check after it) without one paid request. A round in which nothing at all was paid ends the
  // check; six rounds in a row that each paid for something is a loop.
  async quiet() {
    const nudge = () => this.page.evaluate(() => { window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
    const say = r => `${this.show(r)} for box ${r.box == null ? '?' : this.name(r.box)}`;
    this.checked('I3-loop');
    let total = 0;
    for (let round = 0; round < 6; round++) {
      const n0 = this.paid.length, max = 26 + 14 * (this.boxes.filter(b => b.owed === 'auto').length + 2);
      await nudge();
      let last = n0, calm = 0, ticks = 0;
      for (; ticks < max && calm < 8; ticks++) { await this.advance(31000); if (this.paid.length > last) { last = this.paid.length; calm = 0; } else calm++; }
      total += ticks;
      if (calm < 8) return this.fail('I3-loop', `left alone for ${Math.round(total * 31 / 60)} minutes (backend: ${this.net}) the app never stopped paying: no 4 minutes without a request (${this.paid.length - n0} in that time, the last one ${say(this.paid[this.paid.length - 1])})`);
      if (this.paid.length === n0) return;
    }
    this.fail('I3-loop', `left alone (backend: ${this.net}), every time the signal came back ('online') and the app came back on screen it paid again, 6 times in a row: the last one ${say(this.paid[this.paid.length - 1])}`);
  }
  async doOp(op, i) {
    this.step = i; this.opName = op.op; this.touched = false;
    this.count('backends', this.mode());
    const done = await this.exec(op);
    this.count(done ? 'ops' : 'skipped', op.op + (op.op === 'officeRow' ? ':' + op.kind : op.op === 'stateBtn' ? ':' + op.act : ''));
    if (done || this.touched) { await this.flush(); await this.checkStep(); }
    this.attaching = null;
    return done;
  }
  // (4) liveness: the backend heals, time passes, and every box with photos is read, or shows an error the operator can
  // act on — and acting on it (Read again) reads it. Nothing stays Reading… or Waiting.
  async finale(i) {
    const step = async (name, fn) => { this.step = i; this.opName = 'finale:' + name; await fn(); await this.flush(); await this.checkStep(); return !this.violation; };
    if (this.cam.open && !(await step('DONE', () => this.exec({ op: 'camDone' })))) return;
    if (this.focus && !(await step('leave the field', () => this.exec({ op: 'noteLeave' })))) return;
    if (this.current != null && !(await step('Finish', () => this.exec({ op: 'finish' })))) return;
    if (this.net !== 'ok' && this.net !== 'refused' && !(await step('left alone, backend still ' + this.net, () => this.quiet()))) return;
    if (!(await step('backend heals', async () => { if (this.net !== 'ok') await this.exec({ op: 'net', mode: 'ok' }); this.release(); }))) return;
    if (!(await step('online', () => this.exec({ op: 'online', n: 1 })))) return;
    let checks = 0;
    for (const [i, ms] of [31000, 31000, 190000, 31000, 190000, 31000, 31000].entries()) { if (i === 4) checks = this.stats.requests.dayRows || 0; if (!(await step('time passes', () => this.advance(ms)))) return; }
    const stuck = () => {
      for (const b of this.boxes) {
        const ab = this.ab(b.k); if (!ab || !this.live(b).length || b.k === this.current) continue;
        this.checked('I4-liveness');
        const rest = this.atRest(b, ab, this.obs);
        if (ab.vs === 'sending') { this.fail('I4-liveness:sending-stuck', `box ${this.name(b.k)}: the backend has answered again for ${Math.round(535 / 60)} minutes and the box still says "Sending…" (the request that hung has no time limit: no send, sheet check or Update can run until the app is restarted)`); if (this.violation) return; continue; }
        if (['reading', 'queued', 'unread'].includes(ab.vs) || !rest)
          { this.fail('I4-liveness:stuck', `box ${this.name(b.k)}: the backend has answered again for ${Math.round(535 / 60)} minutes and the box is still "${ab.vs}"${ab.err ? ' with error ' + JSON.stringify(ab.err) : ' with no error shown'} (${rest ? 'nothing on its way' : 'a read that never ends'}; status ${ab.status}${ab.pend ? ', a read owed' : ''})`); if (this.violation) return; continue; }
        // a read that failed for want of a connection goes again by itself once the backend answers (readWaiting; recheck-4 #15)
        if (b.owed !== 'none' && ab.err && /No connection to the backend/.test(ab.err)) { this.fail('I4-liveness:offline-stays', `box ${this.name(b.k)}: the backend has answered again for ${Math.round(535 / 60)} minutes (the phone back online, sheet checks answered) and the box still shows ${JSON.stringify(ab.err)}: it is not read by itself any more (only Read again or a restart reads it)`); if (this.violation) return; continue; }
        if (b.owed !== 'none' && !ab.err) { this.fail('I4-liveness:' + ((b.triggers[b.triggers.length - 1] || {}).why === 'photo' ? 'shots-unread' : 'unread'), `box ${this.name(b.k)} is owed a read (${(b.triggers[b.triggers.length - 1] || {}).why || '?'} at step ${(b.triggers[b.triggers.length - 1] || {}).step}) that never came, ${Math.round(535 / 60)} minutes after the backend answered again, and its card ("${ab.vs}") shows no error to act on${ab.pend ? ' (the app still has the read marked as owed)' : ''}`); if (this.violation) return; continue; }
      }
    };
    stuck(); if (this.violation) return;
    this.checked('I4-liveness');
    if (this.obs.busy) { this.fail('I4-liveness:sending-stuck', `the backend has answered again for ${Math.round(535 / 60)} minutes and the app is still busy sending (its button says "${await this.page.locator('#sendBtn').textContent()}"): a request of the send that hung has no time limit`); if (this.violation) return; }
    this.checked('I4-liveness');
    if ((this.stats.requests.dayRows || 0) === checks && !this.obs.notLinked) { this.fail('I4-liveness:sheet-check-dead', `the backend has answered again for ${Math.round(535 / 60)} minutes, but in the last 4 of them the app never asked the sheet for the day's rows (its 30-second sheet check): a sheet check that hung has no time limit, so no other one starts until the app is restarted`); if (this.violation) return; }
    for (const b of this.boxes.filter(x => x.owed !== 'none' && this.ab(x.k) && this.live(x).length && x.k !== this.current)) if (!(await step('Read again on the error', () => this.exec({ op: 'reread', box: b.k })))) return;
    for (const b of this.boxes) {
      const ab = this.ab(b.k); if (!ab || !this.live(b).length || b.k === this.current) continue;
      this.checked('I4-liveness');
      if (b.owed !== 'none') { this.fail('I4-liveness:error-stays', `box ${this.name(b.k)}: after the backend healed and Read again was tapped on its error, it is still not read ("${ab.vs}", error ${JSON.stringify(ab.err)})`); if (this.violation) return; }
    }
    if (!(await step('left alone', () => this.quiet()))) return;
    // (audit) every other seed, once liveness is judged: the answers are lost on the way back (each request is paid, the
    // app sees no connection), a card is read again, and the app is left alone with nudges — the retry cap for a read
    // without a connection is what stops a paid loop there (I3-loop; the author's M5). Then the backend answers again.
    const k0 = this.boxes.find(b => this.ab(b.k) && this.live(b).length && b.k !== this.current && !this.purgedBox(b));
    if ((this.cfg.seed >>> 0) % 2 === 1 && k0 && this.net === 'ok' && !this.held.length && !this.cam.open) {
      if (!(await step('answers lost', () => this.exec({ op: 'net', mode: 'lost' })))) return;
      if (!(await step('Read again, answers lost', () => this.exec({ op: 'reread', box: k0.k })))) return;
      if (!(await step('left alone, answers lost', () => this.quiet()))) return;
      if (!(await step('backend answers again', () => this.exec({ op: 'net', mode: 'ok' })))) return;
    }
    // (audit) WAIT ends: v11 is deployed again and setup() run (box codes on). The phone sees it at its next ping or sheet
    // check: its boxes sent meanwhile are claimed by their real tracking numbers and their photos (and every box's photos
    // that waited) go to Drive by themselves.
    if (this.mode() !== 'v11' && !(await step('codes on (v11 deployed, setup() run)', async () => { if (this.code === 'v10') this.switchBackend('v11'); if (this.mode() !== 'v11') this.switchBackend('setup'); }))) return;
    if (!(await step('online', () => this.exec({ op: 'online', n: 1 })))) return;
    for (const ms of [31000, 31000, 301000, 31000, 31000, 301000, 31000]) if (!(await step('time passes, codes on', () => this.advance(ms)))) return;
    this.step = i; this.opName = 'finale:photos and sends';
    this.finalPhotos(); if (this.violation) return;
    this.finalSends();
  }
  // (audit, ground truth) every box in the sheet has its photos in Drive and linked in its own row, once the backend has
  // answered with box codes on for 12 minutes — or its card says why not (its row changed, gone, copied, to confirm).
  // A box with a real tracking number whose row the office never touched needs no tap at all (spec P5: a WAIT box is
  // claimed by its tracking; P2: photos go by the box's code).
  finalPhotos() {
    for (const b of this.boxes) {
      const ab = this.ab(b.k); if (!ab || !b.sent || !ab.sheetRow) continue;
      const ph = this.live(b).filter(p => !p.purged); if (!ph.length) continue;
      const own = this.sheetRows().filter(r => this.rowIsOf(b, r)), links = new Set();
      for (const r of own) { const s = this.base.ss.getSheetByName(r.tab); for (let c = LINK_COLS[0]; c <= LINK_COLS[1]; c++) { const id = linkIdsOf(s.get(r.row, c)); const p = id && this.drivePhoto(id); if (p) links.add(p.n); } }
      // (a photo the operator removed from the box: its link leaves the row — also from a row "Send as a new row" made)
      const removed = this.live(b).length < b.photos.length ? b.photos.map(n => this.photos.get(n)).filter(p => p.gone && links.has(p.n)) : [];
      this.checked('I0-row-links');
      if (removed.length) { this.fail('I0-row-links:removed', `photo${removed.length > 1 ? 's' : ''} ${removed.map(p => p.n).join(',')}, removed from box ${this.name(b.k)} on its card, ${removed.length > 1 ? 'are' : 'is'} still linked in its row ${own.map(r => r.row).join(',')} 12 minutes after box codes came on`); return; }
      const loose = ph.filter(p => !links.has(p.n));
      this.checked('I4-liveness');
      if (!loose.length) continue;
      const strong = [...b.trackings].some(isStrongTrk) && own.some(r => isStrongTrk(r.cells[1])), untouched = !b.officeTouched && !this.purgedBox(b);
      const told = ab.needs || ['check', 'dup', 'gone', 'legacy', 'otherlog'].includes(ab.rowState) || !!ab.sendError || /didn.t save|not saved/i.test(o2s(ab.rs));
      const what = `photo${loose.length > 1 ? 's' : ''} ${loose.map(p => p.n).join(',')} of box ${this.name(b.k)} (row ${own.map(r => r.row).join(',') || '?'}, card "${ab.vs}"${ab.rowState ? ', ' + ab.rowState + (ab.stateWhy ? '/' + ab.stateWhy : '') : ''}${ab.coded ? '' : ', no box code'}${ab.linked ? ', marked saved' : ''})`;
      if (strong && untouched) this.fail('I4-liveness:photos-unsaved', `${what} ${loose.length > 1 ? 'are' : 'is'} not linked in its row 12 minutes after box codes came on (backends ${this.backendLog.join('>')}): the box has a real tracking number and its row was never touched by hand, so nothing should wait for a tap${told ? ' — the card asks the operator to check its row instead' : ''}`);
      else if (!told) this.fail('I4-liveness:photos-silent', `${what} ${loose.length > 1 ? 'are' : 'is'} not linked in its row 12 minutes after box codes came on, and the card says nothing about it`);
      if (this.violation) return;
    }
  }
  // (8, audit) a Send tap made at any time: once the backend has answered for 20 minutes, the box is in the sheet (or was:
  // the office deleted its row), or its card says why not — never back to Ready without a word
  finalSends() {
    for (const b of this.boxes) {
      if (b.sendTapAny == null || b.sendTapNet !== 'ok' || b.sendTold) continue;   // (tapped while the backend answered; the card never said why not)
      const ab = this.ab(b.k); if (!ab || !this.live(b).length) continue;
      this.checked('I8-send-lost');
      if (this.everSent.has(b.k)) continue;
      if (ab.vs === 'ready' && !ab.sendError && !(this.obs.sendAfter || []).includes(ab.id)) this.fail('I8-send-lost:finale', `box ${this.name(b.k)}: Send was tapped at step ${b.sendTapAny}; 20 minutes after the backend answered again the box is still Ready, never in the sheet, and its card says nothing (notice: ${JSON.stringify(this.obs.notice)})`);
      if (this.violation) return;
    }
  }
}

// ---------------------------------------------------------------- the generator: a weighted choice per state
// (audit) the buttons a card's row panel offers for its row state (looked up only to aim the tap; the tap checks the button)
function stateActs(W, b) {
  const a = W.ab(b.k); if (!a || !a.waitsNow || !(W.obs && W.obs.idMode)) return [];
  return a.rowState === 'check' ? ['still'] : a.rowState === 'gone' ? ['resend', 'resend', 'attach'] : a.rowState === 'dup' ? ['keep'] : a.rowState === 'legacy' || a.stateWhy ? ['attach'] : [];
}
function pick(rnd, list) {
  const tot = list.reduce((s, x) => s + x[0], 0); let r = rnd() * tot;
  for (const x of list) { if ((r -= x[0]) < 0) return x[1]; }
  return list[list.length - 1][1];
}
function generate(W, rnd, g) {
  if (g.queue && g.queue.length) return g.queue.shift();
  const op = generate1(W, rnd, g);
  if (Array.isArray(op)) { g.queue = op.slice(1); return op[0]; }
  return op;
}
function generate1(W, rnd, g) {
  const cam = W.cam, cur = W.current != null ? W.boxes[W.current] : null, focus = W.focus;
  const cards = W.boxes.filter(b => W.ab(b.k) && W.live(b).length && b.k !== W.current);
  // a shot: its kind (a box's first photos are mostly its label) and how it looks to any read — a freight label printed
  // with a thousands comma, an inside photo that is blurry (nothing in it can be read) or a packing slip
  const shot = (k, kind) => {
    const b = k != null ? W.boxes[k] : null, hasLab = !!b && W.live(b).some(p => p.kind0 === 'label');
    kind = kind || (rnd() < (hasLab ? 0.12 : 0.6) ? 'label' : 'item');
    const r = rnd(), look = kind === 'label' ? (r < 0.07 ? 'heavy' : '') : r < 0.1 ? 'blurry' : r < 0.17 ? 'slip' : '';
    return Object.assign({ n: g.n++, kind }, look ? { look } : {});
  };
  const heldN = W.held.length, broken = W.net !== 'ok';
  const netOp = () => ({ op: 'net', mode: broken ? pick(rnd, [[6, 'ok'], [1, 'hold'], [0.5, 'offline'], [0.5, 'error']].filter(x => x[1] !== W.net)) : pick(rnd, [[4, 'hold'], [2, 'hang'], [2, 'offline'], [1.5, 'error'], [1.2, 'lost'], [1.2, 'refused'], [1.3, 'stall'], [1.2, 'itemerr'], [0.8, 'mergeerr']]) });
  const waitOp = () => ({ op: 'wait', ms: pick(rnd, [[2, 500], [3, 1500], [1, 3000], [2.5, 9000], [3, 31000], [0.7, 61000], [heldN ? 2.5 : 0.7, 181000]]) });
  const aiOp = () => ({ op: 'aiMode', m: pick(rnd, [[3, 'honest'], [1, 'drop'], [1, 'ghost'], [1, 'twice']].filter(x => x[1] !== W.ai)) });
  const moves = W.cfg.switches ? (W.code === 'v10' ? ['v11'] : W.mode() === '11off' ? ['setup', 'v10'] : ['v10']) : [];
  const env = [[broken ? 3 : 1.6, netOp], [heldN ? 4 : 0, () => ({ op: 'release' })], [3.5, waitOp], [1, () => ({ op: 'online', n: 1 + Math.floor(rnd() * 3) })], [0.4, () => ({ op: 'visible' })], [heldN ? 1.6 : 0.8, () => ({ op: 'reload' })], [0.25, () => ({ op: 'quiet' })],
    [0.6, aiOp], [moves.length ? 0.7 : 0, () => ({ op: 'backend', to: moves[Math.floor(rnd() * moves.length)] })]];
  if (cam.open) {
    const full = cam.target != null ? W.live(W.boxes[cam.target]).length >= 6 : !!cur && W.live(cur).length >= 6;
    return pick(rnd, [[full ? 0.5 : 7, () => Object.assign({ op: 'camShot' }, shot(cam.target != null ? cam.target : W.current))], [3.5, () => ({ op: 'camDone', dbl: rnd() < 0.2 })], [1.3, () => ({ op: 'camClose', dbl: rnd() < 0.2 })],
      [cam.target == null ? 2.5 : 0, () => ({ op: 'camNext' })], ...env.map(x => [x[0] * 0.35, x[1]])])();
  }
  const list = [];
  const curN = cur ? W.live(cur).length : 0;
  list.push([curN >= 5 ? 0.5 : 5, () => Object.assign({ op: 'phone', back: rnd() < 0.7 }, shot(W.current))]);
  list.push([curN >= 3 ? 0 : 1, () => ({ op: 'gallery', shots: [shot(W.current), shot(W.current, 'item')] })]);
  list.push([1.8, () => ({ op: 'camOpen' })]);
  if (curN) { list.push([4.5, () => ({ op: 'finish' })]); list.push([1, () => ({ op: 'curNote', text: (cur.typed || cur.note ? ' ' : '') + 'c' + g.t++ })]); }
  if (focus) list.push([4, () => ({ op: 'noteLeave' })]);
  // a count typed on the card's contents (the first line's count made 5), as the read gave them
  const countEdit = b => { const c = String((W.ab(b.k) || { row: {} }).row.contents || ''), ls = c.split(' ///\n').filter(Boolean); if (!ls.length || !/\(\d+ TOTAL\)$/.test(ls[0])) return null; ls[0] = ls[0].replace(/\(\d+ TOTAL\)$/, '(5 TOTAL)'); return { op: 'edit', box: b.k, field: 'contents', value: ls.join(' ///\n') }; };
  if (cards.length) {
    // the card being typed on, a box whose read is held, or any card
    const hot = cards.filter(b => W.held.some(h => h.rec && h.rec.box === b.k));
    const one = () => (focus && focus.kind === 'note' && rnd() < 0.7 && W.boxes[focus.k] && cards.includes(W.boxes[focus.k]) ? W.boxes[focus.k] : hot.length && rnd() < 0.6 ? hot[Math.floor(rnd() * hot.length)] : cards[Math.floor(rnd() * cards.length)]);
    const photoOf = b => { const ph = W.live(b); return ph[Math.floor(rnd() * ph.length)].n; };
    list.push([3.2, () => { const b = one(); return { op: 'noteType', box: b.k, text: (b.typed != null ? b.typed : b.note) ? ' q' + g.t++ : 'q' + g.t++ }; }]);
    list.push([0.9, () => ({ op: 'notePhrase', box: one().k, i: Math.floor(rnd() * 3) })]);
    list.push([2.4, () => ({ op: 'reread', box: one().k, dbl: rnd() < 0.2 })]);
    list.push([2.2, () => ({ op: 'camOnCard', box: one().k })]);
    // (which card shows Send, Looks good or Update is only looked up to aim the tap; the tap itself checks the button is there)
    const vsOf = b => (W.ab(b.k) || {}).vs, ready = cards.filter(b => vsOf(b) === 'ready'), check = cards.filter(b => vsOf(b) === 'check'), dirty = cards.filter(b => vsOf(b) === 'dirty'), sent = cards.filter(b => b.sent && !Object.keys(b.office).length);
    list.push([ready.length ? 3 : 0.3, () => ({ op: 'send', box: (ready.length ? ready[Math.floor(rnd() * ready.length)] : one()).k })]);
    list.push([0.5, () => ({ op: 'sendBar' })]);
    list.push([1.1, () => { const b = one(); return { op: 'flip', box: b.k, n: photoOf(b) }; }]);
    list.push([0.8, () => { const b = one(); return { op: 'remove', box: b.k, n: photoOf(b) }; }]);
    list.push([check.length ? 1.6 : 0.1, () => ({ op: 'ok', box: (check.length ? check[Math.floor(rnd() * check.length)] : one()).k })]);
    list.push([0.9, () => { const b = one(), f = pick(rnd, [[2, 'contents'], [1, 'customer'], [1, 'weight']]); return { op: 'edit', box: b.k, field: f, value: f === 'weight' ? (rnd() < 0.2 ? `${1 + g.t % 9},${String(100 + (g.t++ * 7) % 900).padStart(3, '0')}` : String(11 + (g.t++ % 80))) : (f === 'contents' ? 'HAND FIX ' : 'TYPED NAME ') + g.t++ }; }]);
    list.push([0.3, () => countEdit(one()) || { op: 'totals', box: one().k }]);
    list.push([0.4, () => ({ op: 'totals', box: one().k })]);
    list.push([dirty.length ? 1.5 : 0.1, () => ({ op: 'update', box: (dirty.length ? dirty[Math.floor(rnd() * dirty.length)] : one()).k })]);
    if (sent.length) list.push([0.6, () => { const b = sent[Math.floor(rnd() * sent.length)], f = pick(rnd, [[3, 'contents'], [1, 'weight'], [1, 'customer']]); return { op: 'office', box: b.k, field: f, value: f === 'contents' ? `OFFICE FIX ${g.t++} (3 TOTAL)` : f === 'weight' ? String(40 + g.t++ % 50) : 'OFFICE NAME ' + g.t++ }; }]);
    // (audit, round 8) the office edits whole rows; the card's row panel offers its buttons; the purge
    const inSheet = cards.filter(b => b.sent);
    if (inSheet.length) list.push([0.9, () => ({ op: 'officeRow', box: inSheet[Math.floor(rnd() * inSheet.length)].k, kind: pick(rnd, [[2, 'insert'], [2, 'typed'], [1, 'delete'], [0.6, 'clear'], [1.2, 'track'], [0.6, 'copy'], [0.8, 'retype']]) })]);
    const panel = cards.map(b => [b, stateActs(W, b)]).filter(x => x[1].length);
    if (panel.length) list.push([2.5, () => { const [b, acts] = panel[Math.floor(rnd() * panel.length)]; return { op: 'stateBtn', box: b.k, act: acts[Math.floor(rnd() * acts.length)] }; }]);
    if (inSheet.length && W.obs && W.obs.idMode) list.push([0.35, () => ({ op: 'purge' })]);
  }
  // (audit, round 8) boxes go into the sheet now and then (Looks good, Send), and once some are there: the office's hand
  // edits of their rows, the gate, the purge, WAIT ending
  if (cards.length && W.net === 'ok' && !W.held.length && rnd() < (cards.filter(b => b.sent).length < 2 ? 0.3 : 0.1)) {
    const vs = b => (W.ab(b.k) || {}).vs, can = cards.filter(b => ['ready', 'check'].includes(vs(b)));
    const weak = can.filter(b => !W.live(b).some(p => p.kind === 'label')), from = weak.length && rnd() < 0.5 ? weak : can;
    if (can.length) { const b = from[Math.floor(rnd() * from.length)]; return [...(vs(b) === 'check' ? [{ op: 'ok', box: b.k }] : []), { op: 'send', box: b.k }, { op: 'wait', ms: 1500 }]; }
  }
  const sentAll = cards.filter(x => x.sent && !x.officeTouched);
  if (sentAll.length && W.net === 'ok' && !W.held.length && rnd() < 0.3) {
    const sentAny = sentAll[Math.floor(rnd() * sentAll.length)];
    const weakSent = sentAll.find(x => !W.live(x).some(p => p.kind === 'label') && ![...x.trackings].some(isStrongTrk)) || null;
    return pick(rnd, [
      // (audit, the gate) the office changes the row (a box with no real tracking number: any cell; else its tracking), and
      // at once — before the next sheet check — a photo is added with + Camera: its save must wait for "Still this box"
      [sentAny ? 2.5 : 0, () => { const t = sentAny; return [weakSent ? { op: 'office', box: weakSent.k, field: pick(rnd, [[2, 'contents'], [1, 'customer']]), value: 'OFFICE FIX ' + g.t++ + ' (2 TOTAL)' } : { op: 'officeRow', box: t.k, kind: 'track' }, { op: 'camOnCard', box: (weakSent || t).k }, Object.assign({ op: 'camShot' }, shot((weakSent || t).k, 'item')), { op: 'camDone' }, { op: 'wait', ms: 9000 }, { op: 'wait', ms: 31000 }, rnd() < 0.6 ? { op: 'stateBtn', box: (weakSent || t).k, act: 'still' } : { op: 'wait', ms: 1500 }, { op: 'wait', ms: 31000 }]; }],
      // (audit, box codes) a row typed in above the box's row (every row below moves), and a photo added at once: the save
      // goes by the box's code, never the row number it had
      [sentAny ? 2 : 0, () => [{ op: 'officeRow', box: sentAny.k, kind: rnd() < 0.6 ? 'typed' : 'insert' }, { op: 'camOnCard', box: sentAny.k }, Object.assign({ op: 'camShot' }, shot(sentAny.k, 'item')), { op: 'camDone' }, { op: 'wait', ms: 1500 }, { op: 'wait', ms: 31000 }]],
      // (audit, purgeSafe) the office deletes (or empties) the box's row; the sheet check sees it; the purge; Send as a new row
      [sentAny ? 2 : 0, () => [{ op: 'officeRow', box: sentAny.k, kind: rnd() < 0.75 ? 'delete' : 'clear' }, { op: 'wait', ms: 31000 }, { op: 'purge' }, { op: 'wait', ms: 31000 }, { op: 'stateBtn', box: sentAny.k, act: 'resend' }, { op: 'wait', ms: 31000 }]],
      // (audit, Attach) the box's row deleted by mistake and typed in again by the office; the card offers it: Attach; the purge
      [sentAny ? 1.5 : 0, () => [{ op: 'officeRow', box: sentAny.k, kind: 'retype' }, { op: 'wait', ms: 31000 }, { op: 'edit', box: sentAny.k, field: 'weight', value: String(11 + (g.t++ % 80)) }, { op: 'wait', ms: 31000 }, { op: 'stateBtn', box: sentAny.k, act: 'attach' }, { op: 'wait', ms: 31000 }, { op: 'purge' }, { op: 'wait', ms: 31000 }]],
      // (audit, WAIT and claims) a box sent below box codes is changed on its card (+ Camera: a new read), then setup() is run
      // (or v11 deployed again): it is claimed by its tracking as it was written, and its photos go
      // (without switches in the plan: the finale ends WAIT)
      [sentAny && W.mode() !== 'v11' ? 3 : 0, () => [{ op: 'camOnCard', box: sentAny.k }, Object.assign({ op: 'camShot' }, shot(sentAny.k, 'item')), { op: 'camDone' }, { op: 'wait', ms: 9000 },
        ...(W.cfg.switches ? [{ op: 'backend', to: W.code === 'v10' ? 'v11' : 'setup' }, { op: 'backend', to: 'setup' }, { op: 'online', n: 1 }, { op: 'wait', ms: 31000 }, { op: 'wait', ms: 301000 }, { op: 'wait', ms: 31000 }] : [{ op: 'wait', ms: 31000 }])]],
    ])();
  }
  if (cards.length && W.net === 'ok' && !W.held.length && rnd() < 0.2) {
    const rdy0 = cards.filter(x => (W.ab(x.k) || {}).vs === 'ready'), withItems = rdy0.filter(x => W.live(x).some(q => q.kind === 'item')), rdy = withItems.length ? withItems : rdy0;
    const b = rdy.length && rnd() < 0.5 ? rdy[Math.floor(rnd() * rdy.length)] : cards[Math.floor(rnd() * cards.length)], k = b.k, txt = () => ((b.typed != null ? b.typed : b.note) ? ' ' : '') + 'q' + g.t++, hold = { op: 'net', mode: 'hold' }, ok = { op: 'net', mode: 'ok' }, rel = { op: 'release' };
    const ask = () => pick(rnd, [[2, () => ({ op: 'reread', box: k })], [2, () => [{ op: 'noteType', box: k, text: txt() }, { op: 'noteLeave' }]], [1, () => ({ op: 'flip', box: k, n: W.live(b)[0].n })]])();
    const sentOne = cards.find(x => x.sent && !Object.keys(x.office).length);
    return pick(rnd, [
      // a note typed and left alone is being read; Send is tapped on the card as it stands
      [rdy.length ? 3 : 0.3, () => { const r = rdy.length ? rdy[Math.floor(rnd() * rdy.length)] : b; return [hold, { op: 'noteType', box: r.k, text: ((r.typed != null ? r.typed : r.note) ? ' ' : '') + 'q' + g.t++ }, { op: 'wait', ms: 9000 }, { op: 'send', box: r.k }, rel, ok]; }],
      // a contents photo's read fails; later reads of the card must start it again, not fall back to a full read each time
      [1.5, () => [{ op: 'net', mode: pick(rnd, [[2, 'itemerr'], [1, 'error'], [1, 'lost']]) }, { op: 'camOnCard', box: k }, { op: 'camShot', n: g.n++, kind: 'item' }, { op: 'wait', ms: 1500 }, ok, { op: 'camDone' }, { op: 'wait', ms: 31000 }, { op: 'noteType', box: k, text: txt() }, { op: 'noteLeave' }, { op: 'reread', box: k }]],
      // Read again, and again while it runs
      [1.5, () => [hold, { op: 'reread', box: k }, { op: 'reread', box: k }, rel, ok]],
      // the operator fixes a field (or the note) while a read of the card is on its way; its answer comes late
      [2, () => [hold].concat(ask(), [pick(rnd, [[2, { op: 'edit', box: k, field: 'contents', value: 'HAND FIX ' + g.t++ }], [1, { op: 'edit', box: k, field: 'customer', value: 'TYPED NAME ' + g.t++ }], [1, { op: 'noteType', box: k, text: txt() }], [1, { op: 'remove', box: k, n: W.live(b)[W.live(b).length - 1].n }]]), { op: 'noteLeave' }, rel, ok])],
      // a read that hangs: the time limit, the sheet checks after it, the limit again
      [1.5, () => [{ op: 'net', mode: 'hang' }].concat(ask(), [{ op: 'wait', ms: 181000 }, { op: 'wait', ms: 31000 }, { op: 'wait', ms: 181000 }, { op: 'wait', ms: 31000 }, pick(rnd, [[1, ok], [1, { op: 'quiet' }]])])],
      // the app is reloaded with the read on its way, then the signal comes back several times
      [1.5, () => [hold].concat(ask(), [{ op: 'reload' }, ok, { op: 'online', n: 2 }, { op: 'wait', ms: 31000 }, { op: 'online', n: 1 }])],
      // no signal for a read, then + Camera on that card while the signal comes back
      [1.2, () => [{ op: 'net', mode: pick(rnd, [[1, 'offline'], [1, 'lost']]) }].concat(ask(), [ok, { op: 'camOnCard', box: k }, { op: 'camShot', n: g.n++, kind: 'item' }, { op: 'wait', ms: 31000 }, { op: 'camDone' }])],
      // typing a note with pauses, then leaving it
      [1.5, () => [{ op: 'noteType', box: k, text: txt() }, { op: 'wait', ms: 1500 }, { op: 'noteType', box: k, text: ' q' + g.t++ }, { op: 'wait', ms: 3000 }, { op: 'noteType', box: k, text: ' q' + g.t++ }, pick(rnd, [[2, { op: 'noteLeave' }], [1, { op: 'wait', ms: 9000 }], [1, { op: 'send', box: k }]])]],
      // (audit, recheck-4 #17) a count fixed on the card with pauses while auto-send may run: typed, a pause, typed on, left
      [1.2, () => [{ op: 'editType', box: k, field: rnd() < 0.7 ? 'contents' : 'customer', text: 'HAND FIX ' + g.t++, clear: true }, { op: 'wait', ms: pick(rnd, [[1, 1500], [1, 3000], [1, 9000], [1, 31000]]) }, { op: 'editType', box: k, field: 'contents', text: ' (4 TOTAL)' }, { op: 'wait', ms: 1500 }, { op: 'noteLeave' }, { op: 'wait', ms: 3000 }]],
      // the access code is refused, then accepted again
      [1, () => [{ op: 'net', mode: 'refused' }].concat(ask(), [{ op: 'wait', ms: 31000 }, ok, { op: 'wait', ms: 31000 }])],
      // + Camera on the card: DONE with nothing shot; shots, then Close
      [1, () => [{ op: 'camOnCard', box: k }, { op: 'camDone', dbl: rnd() < 0.5 }, { op: 'camOnCard', box: k }, { op: 'camShot', n: g.n++, kind: 'item' }, { op: 'camClose' }]],
      // + Camera on the card, a shot stored, and the page reloaded before DONE (iPhone reloads it when memory runs short)
      [1, () => [{ op: 'camOnCard', box: k }, Object.assign({ op: 'camShot' }, shot(k, 'item')), { op: 'reload' }, { op: 'wait', ms: 31000 }]],
      // a count typed into Contents, then No (TOTAL) and Add (TOTAL)
      [0.8, () => { const e = countEdit(b); return e ? [e, { op: 'totals', box: k }, { op: 'totals', box: k }] : [{ op: 'totals', box: k }, { op: 'totals', box: k }]; }],
      // the office fixes the row's Contents in the sheet; the sheet check shows it; a photo is added with + Camera (a
      // new read); the operator taps Update sheet row (every question answered Cancel)
      [sentOne ? 2.5 : 0, () => [{ op: 'office', box: sentOne.k, field: 'contents', value: `OFFICE FIX ${g.t++} (3 TOTAL)` }, { op: 'wait', ms: 31000 }, { op: 'camOnCard', box: sentOne.k }, Object.assign({ op: 'camShot' }, shot(sentOne.k, 'item')), { op: 'camDone' }, { op: 'wait', ms: 9000 }, { op: 'update', box: sentOne.k }]],
    ])();
  }
  // a new box shot in one go, in a way that once broke: the merge call refused (the full read falls back), the AI's own
  // mistakes when it combines readings, or no signal at the back of the warehouse (PHONE CAMERA: back on screen each time)
  if (!cur && W.net === 'ok' && !W.held.length && rnd() < 0.2) {
    const box = kinds => kinds.map(kd => Object.assign({ op: 'phone', back: true }, shot(null, kd)));
    return pick(rnd, [
      [1, () => [{ op: 'net', mode: 'mergeerr' }, ...box(['label', 'item', 'item']), { op: 'finish' }, { op: 'wait', ms: 9000 }, { op: 'net', mode: 'ok' }]],
      [1.5, () => [{ op: 'aiMode', m: pick(rnd, [[1, 'drop'], [1, 'ghost'], [1, 'twice']]) }, ...box(['label', 'item', 'item', 'item']), { op: 'finish' }, { op: 'wait', ms: 3000 }, { op: 'aiMode', m: 'honest' }]],
      [1, () => [{ op: 'net', mode: 'offline' }, ...box(['label', 'item']), { op: 'finish' }, ...box(['label', 'item', 'item']), { op: 'finish' }, { op: 'net', mode: 'ok' }, { op: 'online', n: 1 }, { op: 'wait', ms: 31000 }]],
      // a photo's kind fixed by hand (the viewer's label / inside switch) while the box's sort is still on its way (the
      // read's own sort after 8 s): the late answer must not undo the operator's choice
      [2.5, () => { const k = W.boxes.length, sh = box(['label', 'item']); return [{ op: 'net', mode: 'hold' }, ...sh, { op: 'finish' }, { op: 'wait', ms: 9000 }, { op: 'flip', box: k, n: sh[1 + Math.floor(rnd() * (sh.length - 1))].n }, { op: 'release' }, { op: 'net', mode: 'ok' }]; }],
    ])();
  }
  if (cur && W.ab(W.current) && rnd() < 0.08) return pick(rnd, [[1, () => ({ op: 'reread', box: W.current })], [1, () => ({ op: 'camOnCard', box: W.current })], [1, () => ({ op: 'noteType', box: W.current, text: 'q' + g.t++ })]])();
  return pick(rnd, list.concat(env))();
}

// ---------------------------------------------------------------- run, replay, shrink
// plan: { seed, backend, autoSend, ops } (ops given: replayed exactly; else generated from the seed as the run goes).
// backend: 'v11' (box codes on) | '11off' (v11 without setup(): WAIT) | 'v10' (258f790: WAIT) | 'switch' (starts as
// '11off'; the generator also moves the deployment: setup() run, a rollback to v10, v11 deployed again).
async function runPlan(sess, plan, o = {}) {
  const W = new Run(sess, { seed: plan.seed, backend: plan.backend === 'switch' ? '11off' : plan.backend, switches: plan.backend === 'switch', autoSend: plan.autoSend, alwaysHigh: !!plan.alwaysHigh });
  const ops = plan.ops ? plan.ops.slice() : [], gen = !plan.ops, rnd = mulberry32(plan.seed >>> 0), g = { n: 1, t: 1 };
  let harness = null, i = 0;
  try {
    await W.init();
    const steps = gen ? (plan.steps || 40) : ops.length;
    for (; (i < steps || (gen && g.queue && g.queue.length && i < steps + 12)) && !W.violation; i++) {   // (a scenario begun is finished)
      if (gen) ops.push(generate(W, rnd, g));
      await W.doOp(ops[i], i);
      if (W.harnessFault) throw W.harnessFault;
    }
    if (!W.violation && o.finale !== false) await W.finale(i);
    W.dupChecks();
  } catch (e) { harness = e; }
  if (o.inspect) { try { await o.inspect(W); } catch (e) { console.log('inspect failed: ' + e.message); } }
  W.stats.v10Writes = W.v10Writes || 0; W.stats.purged = W.purgedN || 0; W.stats.officeRows = W.officeRows || 0;
  await W.close();
  return { violation: W.violation, harness, stats: W.stats, ops: gen ? ops : plan.ops, done: i, paid: W.paid.length, modes: W.backendLog };
}
// Delta debugging: the smallest operation list that still breaks the same invariant (each try is a full replay).
async function shrink(sess, plan, inv, o = {}) {
  const until = Date.now() + (o.budgetMs || 60000), fam = inv.split(':')[0], finale = !!o.inFinale;   // broken before the end: no need for the ending
  let ops = plan.ops.slice(), tries = 0, last = null;
  const breaks = async cand => {
    if (Date.now() > until) return false;
    tries++;
    const r = await runPlan(sess, Object.assign({}, plan, { ops: cand }), { finale });
    if (r.violation && (r.violation.inv === inv || (o.family && r.violation.inv.split(':')[0] === fam))) { last = r.violation; return true; }
    return false;
  };
  let n = 2;
  while (ops.length >= 2 && Date.now() < until) {
    const size = Math.ceil(ops.length / n); let cut = false;
    for (let s = 0; s < ops.length && Date.now() < until; s += size) {
      const cand = ops.slice(0, s).concat(ops.slice(s + size));
      if (cand.length && await breaks(cand)) { ops = cand; n = Math.max(n - 1, 2); cut = true; break; }
    }
    if (!cut) { if (size <= 1) break; n = Math.min(ops.length, n * 2); }
  }
  return { ops, tries, violation: last, timedOut: Date.now() >= until };
}
module.exports = { openSession, runPlan, shrink, mulberry32, HarnessError, INVS, NETS, AIMODES, REPO, generate };
