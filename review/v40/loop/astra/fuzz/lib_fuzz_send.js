// Helpers for the invariant fuzzer EXACTLY-ONCE SEND (tests/v40_fuzz_send.js; not a test itself).
//
// The REAL app (index.html, in Chromium, started by h.js) against the REAL backend/Code.gs (lib_g6) over lib_g6's fake
// sheet and Drive. The backend can be any of the three the phones meet, and can change in the middle of a run on the SAME
// sheet, script properties, cache and Drive (as a redeploy does):
//   v11     backend/Code.gs with box codes on (setup() ran: ID_READY) — the main case
//   v11off  backend/Code.gs deployed without setup() (no box codes: the app is in WAIT mode)
//   v10     the live backend, git 258f790 (WAIT mode)
// A second phone on app v39 (git 3f893b5's index.html, lib_g6.v39html) can share the log on the same day.
// Only three things are faked:
//   - Claude: a "label reader" that answers from the photo it is sent (every photo has its own width x height, and the
//     harness knows what it printed on each one);
//   - the network between the phones and the backend (this file answers every request, and can drop it, lose its
//     answer, hold it, or answer it late);
//   - the phones' clocks and timers (a clock in each page that only moves when the harness says so: one timer at a time,
//     the app left to finish what that timer started before the next one — so a run is the same every time).
// The ORACLE (class World, "this.O" and the box records) is kept here in Node, built only from what the harness did:
// which box it shot, what it printed on its label, what the operator typed last and tapped, which backend ran each
// request and what it really wrote, where it moved the device, what the office did in the sheet. It reads the fake
// sheet directly. Every box carries its own code (ZQ007; ZV007 on the v39 phone) in its contents line, so a row's box is
// told from the row's own cells — never from the app's idea of which row is whose, and never from the box codes in BK
// (how the app binds is not the oracle's business). A photo's box is told from the picture itself (its size); a Drive
// file's box from its bytes. The app's own records are only used as handles (which card to tap) and to wait.
//
// OPERATIONS (World.op_…; each is one step of a sequence, recorded with every random choice already made, so a saved
// list replays exactly and any sub-list is still a valid sequence — an operation whose moment is not there is skipped):
//   box      one package: label photo (and maybe an inside photo) through the phone-camera input, then "Finish this box"
//            (kind: clean | noWeight | countUnsure | watch-list name; tracking: its own TBA, a freight BOL, a vendor's
//            name typed by hand, none, the same as another box, or the same as a row already in a log; or left in
//            progress), finish (the box in progress)
//   auto     the auto-send switch in Settings; bar: the big bottom button (Send / Update / open that day / need checking);
//   cardSend "Send to sheet" on a card; looksGood; resend ("Send as a new row" on a box whose row is gone); plan: the
//            repeat bar ("mark as sent" / "mark as that box" / Skip / Cancel); confirm: what the operator answers when
//            the app asks (OK or Cancel)
//   resolve  the operator does what a card that needs checking asks, honestly (looking at the sheet): Keep row N,
//            "Attach to a row…" / "This is its row…" / "Already in the sheet: attach…" on the row that holds the box,
//            Still this box / Not this box, Send as a new row when no row holds it
//   edit     a field typed and left; begin / more / done: an edit spread over steps (the finger stays in the field while
//            other things happen); count: "+" taps on a contents line a moment apart; note
//   offline  every request fails / the signal is back; arm: the next n requests of a kind are dropped, answered with the
//            backend's "busy" error, done-with-the-answer-lost (optionally only an answer of one kind: placed, again,
//            gone, twoRows, elsewhere, dupes), or held (done by the backend at once or only when let go; then answered,
//            lost or dropped); release; wait (the phone's own time passes: 3 s … 200 s)
//   reload   the app closed and opened again (also in the middle of a send); second / takeover: a second copy of the
//            app in the same browser, and "Use it here"; midnight: the phone sleeps into the next day
//   deploy   the backend changes under the phones: rollback to v10, v11 deployed (without setup: WAIT), setup() run
//   moveTab  the device's log changed in Linked devices (from another phone); logs: its log taken out of / put back
//            into the backend's LOGS; tabFull: Marc's tab has no free row; evict: Google dropped the resend cache
//   other    another phone writes a row (maybe with a tracking this phone has, maybe with photo links); office…: rows
//            inserted, deleted, typed over (a field, or the whole row retyped as another delivery), copied (the whole
//            row with its code: two rows of one box; or A:H only: an exact twin with no code), dragged, cut (A:H moved
//            to a new row, the code left behind), emptied (A:G cleared), sorted (whole rows, or A:H only) by hand
//   p39 / v39box / v39reload   a phone still on app v39 linked to the same log: it logs its own boxes (auto-send on, as
//            v39 does), syncs, saves photos by row number; arm with who:'v39' drops / loses / holds its requests
//   heal     the world calms down (signal back, nothing held, LOGS and the tab as they were), auto-send off: the
//            operator taps Send; two sheet checks pass; the operator resolves what the cards ask; then the invariants
//            that need calm are judged
// LIMITS: see the end of tests/v40_fuzz_send.js.
'use strict';
const path = require('path'), fs = require('fs'), cp = require('child_process'), vm = require('vm');
const H = require('./h.js'), G6 = require('./lib_g6.js');
const NAME = 'v40_fuzz_send', KEY = 'send';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const LAB = 'C:\\Users\\wildr\\SideProjects\\fable-fuzz';   // (a private copy made with git archive has no git: the lab's)
const MAIN = 'MAIN LOG (MBS)', MARC = 'MARC';
const T0 = new Date(2027, 2, 10, 14, 0, 0).getTime();      // the phone's clock at the start (far from the real date)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const pad3 = n => String(n).padStart(3, '0');
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayBefore = k => { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, m - 1, d - 1, 12).getTime()); };
const dayOfShown = s => { const m = String(s || '').trim().match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/); if (!m) return null; const i = G6.MONS.findIndex(x => x.toUpperCase() === m[2].toUpperCase()); return i < 0 ? null : `${m[3]}-${pad(i + 1)}-${pad(+m[1])}`; };
const caps = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
const alnum = s => caps(s).replace(/[^A-Z0-9]/g, '');
const dupKey = s => H.trackingKey(s);                     // Code.gs dupKey_ (h.js keeps a copy)
const strongTrk = t => !!dupKey(t) && !/^(DELIVERED BY|PICK ?UP BY|PICKED UP)/.test(caps(t));   // Code.gs strongTrk_
const CODE_RE = /\b((?:ZQ|ZV|OT|OF)\d{3})\b/;
const codeIn = s => (CODE_RE.exec(String(s || '')) || [])[1] || '';
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
class HarnessError extends Error {}
// what the card itself calls a tracking to check (index.html reasons)
const trkDefect = t => { const a = alnum(t); return !a ? 'noTrack' : (/^1Z/.test(a) && a.length !== 18) || (/^TBA/.test(a) && a.length !== 15) || /\?|NOT IN FRAME/.test(String(t)) ? 'badTrack' : null; };
function gitShow(spec, env) {
  if (process.env[env]) return fs.readFileSync(process.env[env], 'utf8');
  for (const dir of [path.resolve(__dirname, '..'), REPO, LAB]) {
    try { return cp.execFileSync('git', ['-C', dir, 'show', spec], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); } catch (e) {}
  }
  throw new HarnessError(`${spec} is not reachable: set ${env} to a copy of it`);
}
let srcCache = {};
const v10src = () => srcCache.v10 || (srcCache.v10 = gitShow('258f790:backend/Code.gs', 'FUZZ_V10_SRC'));
function v39page() {                                        // app v39 as the harness serves it (h.js's two changes)
  if (srcCache.v39) return srcCache.v39;
  let html = gitShow('3f893b5:index.html', 'FUZZ_V39_SRC').split(String.fromCharCode(13)).join('');
  const end = html.lastIndexOf('})();\n</script>');
  if (end < 0) throw new HarnessError('could not find the end of app v39\'s script');
  html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
  return (srcCache.v39 = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')"));
}
function jpegDims(b64) {
  const b = Buffer.isBuffer(b64) ? b64 : Buffer.from(String(b64 || ''), 'base64'); let o = 2;
  while (o + 8 < b.length) {
    if (b[o] !== 0xFF) { o++; continue; }
    const m = b[o + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: b.readUInt16BE(o + 5), w: b.readUInt16BE(o + 7) };
    o += 2 + b.readUInt16BE(o + 2);
  }
  return null;
}

/* ---------------- in the page: the clock, and counters that say when the app has gone quiet ---------------- */
// Runs before the app's own script on every page of the run. Timers and Date are the harness's; fetch to the backend
// and IndexedDB transactions are counted (open ones), so "quiet" is a real condition and not a sleep. Playwright's own
// waits keep the real timers (it looks for __pwClock.builtin).
function clockInit(cfg) {
  if (window.__fz || !/index\.html$/.test(location.pathname)) return;
  const RealDate = Date, realST = window.setTimeout.bind(window), realCT = window.clearTimeout.bind(window), realSI = window.setInterval.bind(window), realCI = window.clearInterval.bind(window);
  const realRAF = window.requestAnimationFrame.bind(window), realCAF = window.cancelAnimationFrame.bind(window);
  window.__pwClock = { builtin: { setTimeout: realST, clearTimeout: realCT, setInterval: realSI, clearInterval: realCI, requestAnimationFrame: realRAF, cancelAnimationFrame: realCAF, performance: window.performance, Date: RealDate } };
  const F = window.__fz = { now: 0, seq: 1000, timers: new Map(), act: 0, idb: 0, busy: 0, open: new Set(), n: 0, pid: 0, fired: 0, errs: [] };
  const sget = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, lget = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  F.now = +sget('fz:now') || +lget('fz:now') || cfg.t0;
  F.pid = (+lget('fz:pid') || 0) + 1; try { localStorage.setItem('fz:pid', String(F.pid)); } catch (e) {}
  const keep = () => { try { sessionStorage.setItem('fz:now', String(F.now)); } catch (e) {} };
  keep();
  function FakeDate(...a) { if (!new.target) return new RealDate(F.now).toString(); return Reflect.construct(RealDate, a.length ? a : [F.now], new.target); }
  FakeDate.prototype = RealDate.prototype; FakeDate.now = () => F.now; FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;
  window.setTimeout = (fn, ms, ...args) => { const id = ++F.seq; F.timers.set(id, { id, at: F.now + Math.max(0, +ms || 0), fn, args, every: 0 }); return id; };
  window.setInterval = (fn, ms, ...args) => { const id = ++F.seq, every = Math.max(1, +ms || 0); F.timers.set(id, { id, at: F.now + every, fn, args, every }); return id; };
  window.clearTimeout = window.clearInterval = id => { F.timers.delete(id); };
  let s = (cfg.seed ^ Math.imul(F.pid, 0x9E3779B1)) | 0;      // the app's ids (uid) are the same in every run of a seed
  Math.random = function () { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  if (window.crypto && crypto.getRandomValues) {                // (round 8's uid() draws from crypto: seeded too)
    const grv = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = a => { if (a && typeof a.length === 'number' && !(a instanceof Float32Array || a instanceof Float64Array)) { const max = a.BYTES_PER_ELEMENT ? 2 ** (8 * a.BYTES_PER_ELEMENT) : 256; for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * max); return a; } return grv(a); };
  }
  const mc = new MessageChannel(); let waiting = [];
  mc.port1.onmessage = () => { const w = waiting; waiting = []; for (const r of w) r(); };
  const turn = () => new Promise(r => { waiting.push(r); mc.port2.postMessage(0); });   // one turn of the page's task queue
  const run = t => { try { if (typeof t.fn === 'function') t.fn.apply(window, t.args); } catch (e) { F.errs.push(String((e && e.stack) || e)); realST(() => { throw e; }, 0); } F.fired++; };
  const next = to => { let n = null; for (const t of F.timers.values()) if (t.at <= to && (!n || t.at < n.at || (t.at === n.at && t.id < n.id))) n = t; return n; };
  // Time moves to `to`, one timer at a time; it stops as soon as a timer started work (a request, a storage write) so
  // the harness can let that work finish first.
  F.advance = async to => {
    for (let fired = 0; ; fired++) {
      const t = next(to);
      if (!t) { if (to > F.now) { F.now = to; keep(); } return { now: F.now, done: true }; }
      if (t.at > F.now) { F.now = t.at; keep(); }
      if (t.every) t.at += t.every; else F.timers.delete(t.id);
      const a0 = F.act;
      run(t); await turn();
      if (F.act !== a0 || F.idb > 0 || F.busy > 0 || fired >= 400) return { now: F.now, done: false };
    }
  };
  // The phone slept until `to`: every timer that was due fires once, repeating ones start again from now.
  F.jump = async to => {
    if (to > F.now) { F.now = to; keep(); }
    const due = [...F.timers.values()].filter(t => t.at <= F.now).sort((a, b) => a.at - b.at || a.id - b.id);
    for (const t of due) { if (!F.timers.has(t.id)) continue; if (t.every) t.at = F.now + t.every; else F.timers.delete(t.id); run(t); await turn(); }
    return { now: F.now };
  };
  F.quiet = async () => { await turn(); await turn(); return { open: [...F.open], idb: F.idb + F.busy, act: F.act, now: F.now }; };
  const realFetch = window.fetch.bind(window);
  window.fetch = function (url, opts) {
    if (typeof url !== 'string' || url.indexOf('https://backend.test/') !== 0) return realFetch(url, opts);
    const id = F.pid + '.' + (++F.n); F.open.add(id); F.act++;
    return realFetch(url + (url.includes('?') ? '&' : '?') + 'fz=' + id, opts).then(async r => {
      const text = await r.text(); F.open.delete(id); F.act++;
      return { ok: r.ok, status: r.status, json: async () => JSON.parse(text), text: async () => text };
    }, e => { F.open.delete(id); F.act++; throw e; });
  };
  // other work the browser does off the page's own thread (decoding and encoding pictures, reading files, opening the
  // database): counted as well, or the clock would move on in the middle of it
  const track = pr => { F.busy++; F.act++; const end = () => { F.busy--; F.act++; }; pr.then(end, end); return pr; };
  if (window.createImageBitmap) { const f = window.createImageBitmap.bind(window); window.createImageBitmap = (...a) => track(f(...a)); }
  const tb0 = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { F.busy++; F.act++; return tb0.call(this, b => { F.busy--; F.act++; cb(b); }, ...a); };
  for (const m of ['arrayBuffer', 'text']) { const f = Blob.prototype[m]; Blob.prototype[m] = function (...a) { return track(f.apply(this, a)); }; }
  const dec0 = HTMLImageElement.prototype.decode; if (dec0) HTMLImageElement.prototype.decode = function (...a) { return track(dec0.apply(this, a)); };
  const open0 = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...a) { const r = open0.apply(this, a); F.busy++; F.act++; let over = false; const end = () => { if (over) return; over = true; F.busy--; F.act++; }; r.addEventListener('success', end); r.addEventListener('error', end); return r; };
  const tx0 = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...a) {
    const t = tx0.apply(this, a); F.idb++; F.act++;
    let over = false; const done = () => { if (over) return; over = true; F.idb--; F.act++; };
    t.addEventListener('complete', done); t.addEventListener('abort', done);
    return t;
  };
}

/* ---------------- the lab: one browser and one served copy of the app (h.js), fresh phones per run ---------------- */
async function openLab() {
  const t = await H.start({ repo: REPO, linked: false, fakeCam: false });
  const base = t.page.url().replace(/index\.html.*$/, '');
  await t.page.goto('about:blank').catch(() => {});
  return { browser: t.browser, base, close: () => t.close() };
}

// Nothing reading, sorting, sending, syncing, saving or uploading (v40; and app v39, which has fewer of these).
const IDLE = '!S.busy && !S.sending.size && !S.active.size && !S.readQ.length && !(S.saving > 0) && !(S.ending > 0) && !syncBusy && !sorting && !S.sortP.size && BOXWRITE.size === 0 && !LINK.running && !LINK.q.length && !S.linking && !picsLoading.size';
const IDLE39 = '!S.busy && !S.sending.size && !S.active.size && !S.readQ.length && !syncBusy && !sorting && !S.sortP.size && !LINK.running && !LINK.q.length && !S.linking && !picsLoading.size';
const NAMES = ['ANNA LEE', 'BOB RAY', 'CARL DOE', 'DINA FOX', 'EVE ZED', 'FAY MOSS'];
const NAMES39 = ['GUS OAK', 'HAL PINE', 'IDA ROSE', 'JON TEAL'];
const VENDORS = ['DELIVERED BY ACME TRUCK', 'DELIVERED BY ISLAND FREIGHT'];
// The invariants (what is counted as evaluated). A violation's name may carry what came before it (see World.cause):
// I2_twice_moved, I2_twice_tab, I2_twice_tab_unheard, I2_twice_tab_old_cards, I2_twice_shrunk, I2_twice_wait,
// I1_own_row_unknown_…, I5_untold_repeat, I5_untold_moved, I5_untold_pause, I5_untold_other_day, …_v39 (the v39 phone).
const INV = ['I0_page_error', 'I1_missing', 'I1_own_row_unknown', 'I1_wrong_values', 'I1_wrong_day', 'I1_v39_false_sent', 'I2_twice', 'I2_repeat_written', 'I3_wrong_tab', 'I3_wrong_row', 'I3_harness',
  'I4_half_typed', 'I4_stale_send', 'I5_untold', 'I5_untold_pause', 'I5_slow', 'I5_stuck', 'I5_loop', 'I5_dead_end', 'I5_wrong_text', 'I5_bar_covers', 'I6_sent_unchecked', 'I7_two_copies'];

class World {
  // cfg: { seed, backend: 'v11' | 'v11off' | 'v10', cacheKeep (the backend's resend cache survives; else Google dropped it) }
  constructor(lab, cfg) {
    Object.assign(this, { lab, cfg, now: T0, pages: [], page: null, inflight: 0, chain: Promise.resolve(), parked: [], failed: null,
      net: { offline: false, armed: [] }, pageErrs: [], dialogs: [], dialogAccept: true, dialogBoxes: [], viols: [], evals: {}, ran: {}, skipped: {},
      photoMap: new Map(), byCode: new Map(), trace: [], lockFail: false, curWrites: null, refusedSinceLoad: 0, requests: 0, moves: 0, heardTab: null, heardIds: false, deleted: {}, otherKeys: new Set(), others: 0, offices: 0, step: -1, full: false, typedN: 0, p39: null, deploys: [] });
    this.O = { boxes: new Map(), current: null, editing: null, autoSend: true, day: dayKey(T0), tab: MAIN, midnights: 0 };
  }
  count(inv) { this.evals[inv] = (this.evals[inv] || 0) + 1; }
  viol(inv, msg) { this.viols.push({ inv, msg, step: this.step }); }

  /* ----- the backend: Code.gs (v11) loaded once, the live v10 beside it on the same services; this phone linked ----- */
  async open() {
    const d0 = dayKey(T0), d1 = dayBefore(d0);
    // (WATCH_RANGE set as on the live sheet: v11 then keeps the watch list as a named range that follows rows inserted or
    // deleted above it — v40_rows_backend_watch_range)
    const be = this.be = G6.loadBackend({ file: path.join(REPO, 'backend', 'Code.gs'), props: { LOGS: MARC, NEXT_ROW: '9', 'NEXT_ROW:MARC': '8', LAST_SEP: JSON.stringify({ row: 6, day: d0 }), WATCH_RANGE: 'B9070:B9110' } });
    if (be.version !== 11) throw new HarnessError('backend/Code.gs is v' + be.version + ', wanted 11');
    // one script lock that can be busy, for every version
    be.ctx.LockService = { getScriptLock: () => ({ waitLock: () => { if (this.lockFail) throw new Error('Lock timeout: another process was holding the lock for too long.'); }, tryLock: () => !this.lockFail, releaseLock() {} }) };
    this.apis = { v11: be.ctx.__api, v10: this.otherApi(v10src()) };
    this.ctxOf = { v11: be.ctx, v10: this.apis.v10.ctx };
    this.ver = 'v11';
    const main = be.sh, marc = be.ss.getSheetByName(MARC);
    const other = n => [`OTHER PHONE ${n}`, `1Z999AA10${String(1000000 + n * 7717).padStart(9, '0')}`, '1', String(3 + n), 'UPS', 'NO INVOICE', `OT${pad3(n)} THING (1 TOTAL)`];
    this.seedTrk = {};
    const put = (sh, row, day, n, name) => { G6.boxRow(sh, row, day, other(n)); this.seedTrk[name] = other(n)[1]; this.otherKeys.add(dupKey(other(n)[1])); this.others = Math.max(this.others, n); };
    G6.sepRow(main, 2, d1); put(main, 3, d1, 1, MAIN + ':earlier'); put(main, 4, d1, 2, 'x'); put(main, 5, d1, 3, 'x');
    G6.sepRow(main, 6, d0); put(main, 7, d0, 4, MAIN + ':today'); put(main, 8, d0, 5, 'x');
    G6.sepRow(marc, 2, d1); put(marc, 3, d1, 6, MARC + ':earlier'); put(marc, 4, d1, 7, 'x');
    G6.sepRow(marc, 5, d0); put(marc, 6, d0, 8, MARC + ':today'); put(marc, 7, d0, 9, 'x');
    for (let r = 8; r <= 400; r++) { marc.set(r, 3, 1); marc.set(r, 6, 'NO INVOICE'); marc.set(r, 8, G6.dateOf(d1)); }   // Marc's tab is prepared that way
    main.set(9070, 2, 'WATCHED PERSON (CALL OFFICE)');
    be.ss.setNamedRange('WATCH_LIST', main.getRange('B9070:B9110'));   // (as v11 leaves it after its first watch-list read: it follows rows the office inserts or deletes above)
    const link = (name, tab) => { const s = this.call({ op: 'pairStart', name }); this.call({ op: 'pairApprove', code: s.code, tab }); return this.call({ op: 'pairPoll', pairId: s.pairId }).token; };
    this.link = link;
    this.token = link('Fuzz phone', MAIN); this.devId = this.token.split('_')[1]; this.marcToken = link('Marc phone', MARC);
    if (!/^dev_/.test(this.token || '') || !/^dev_/.test(this.marcToken || '')) throw new HarnessError('could not link the devices');
    // writes are watched where they land: every cell the backend sets while it answers a request
    for (const sh of be.ss.sheets.values()) { const set = sh.set.bind(sh); sh.set = (r, c, v) => { if (this.curWrites) this.curWrites.push({ tab: sh.name, r, c }); return set(r, c, v); }; }
    const max = marc.getMaxRows.bind(marc); marc.getMaxRows = () => (this.full ? this.full : max());
    // the backend the phones meet at the start
    if (this.cfg.backend === 'v11') { if (!this.runSetup()) throw new HarnessError('setup() did not turn box codes on: ' + be.logged.slice(-2).join(' | ')); }
    else if (this.cfg.backend === 'v10') this.setApi('v10');
    else if (this.cfg.backend !== 'v11off') throw new HarnessError('unknown backend ' + this.cfg.backend);
    this.startMode = this.mode();
    // the phone
    const ctx = this.ctx = await this.lab.browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['camera'] });
    await ctx.addInitScript(clockInit, { seed: this.cfg.seed, t0: T0 });
    await this.routes(ctx);
    const page = await ctx.newPage(); this.hook(page, 'v40');
    await page.goto(this.lab.base + 'icon-192.png');       // the app's origin without the app: its storage is set first
    await page.evaluate(([tok, t0]) => { localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', tok); localStorage.setItem('fz:now', String(t0)); }, [this.token, T0]);
    this.pages.push(page); this.page = page;
    await page.goto(this.lab.base + 'index.html', { waitUntil: 'load' });
    await this.findActive();
    await this.settle(3000);
  }
  async routes(ctx, v39) {
    await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await ctx.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
    await ctx.route('https://script.google.com/**', r => r.abort());
    await ctx.route('https://backend.test/**', r => this.onRoute(r));
    if (v39) await ctx.route(u => /\/index\.html$/.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'text/html', body: v39page() }));
  }
  // The live v10 in its own script context, on the same spreadsheet, properties, cache, Drive and lock as Code.gs v11.
  otherApi(src) {
    const c0 = this.be.ctx, ctx = {};
    for (const k of ['console', 'PropertiesService', 'SpreadsheetApp', 'CacheService', 'DriveApp', 'Utilities', 'ContentService', 'Logger', 'UrlFetchApp']) ctx[k] = c0[k];
    ctx.LockService = { getScriptLock: () => c0.LockService.getScriptLock() };
    vm.createContext(ctx);
    vm.runInContext(src + '\n;this.__api = { doPost, doGet, setup: typeof setup === "function" ? setup : null, ctx: this };', ctx, { filename: 'Code-v10.gs' });
    const v = JSON.parse(ctx.__api.doGet().s).v;
    if (v !== 10) throw new HarnessError('git 258f790 is v' + v + ', wanted 10');
    return Object.assign({}, ctx.__api, { ctx });
  }
  setApi(v) { this.ver = v; this.be.ctx.__api = this.apis[v]; }
  runSetup() { if (this.ver !== 'v11') return false; try { vm.runInContext('mainTabV_ = null; logTabsV_ = null;', this.be.ctx); } catch (e) {} this.be.ctx.__api.setup(); return this.be.props.get('ID_READY') === '1'; }
  // what the backend answering now really is: box codes on (ids), or not (wait)
  mode() { return this.ver === 'v11' && this.be.props.get('ID_READY') === '1' ? 'ids' : 'wait'; }
  modeName() { return this.ver === 'v10' ? 'v10' : this.mode() === 'ids' ? 'v11' : 'v11off'; }
  async close() { try { await this.ctx.close(); } catch (e) {} if (this.p39) try { await this.p39.ctx.close(); } catch (e) {} }
  hook(page, who) {
    page.on('pageerror', e => this.pageErrs.push(`pageerror${who === 'v39' ? ' (v39 phone)' : ''}: ` + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) this.pageErrs.push(`console${who === 'v39' ? ' (v39 phone)' : ''}: ` + m.text()); });
    page.on('dialog', d => {
      const msg = d.message(), accept = who === 'v39' ? true : this.dialogAccept; this.dialogs.push({ msg, accept, who });
      if (who !== 'v39') this.onDialog(msg, accept);
      (accept ? d.accept() : d.dismiss()).catch(() => {});
    });
  }
  onDialog(msg, accept) {
    // which box it asks about: its number is the day's, so among the boxes of the day on screen (or the card tapped)
    const m = /Box #(\d+)/.exec(msg) || /box #(\d+)/.exec(msg), same = m ? this.dialogBoxes.map(b => this.O.boxes.get(b)).filter(x => x && x.seq === +m[1]) : [], k = same.find(x => x.day === this.lastDay) || same[0];
    if (/OK sends it as a new row/.test(msg) && k) { if (accept) { k.newRowOK++; for (const a of k.attempts) a.settled = true; } else k.setAside = true; }
    const t = /its tracking \(([^)]*)\) has no number/.exec(msg);
    if (t) { this.count('I5_wrong_text'); if (dupKey(t[1])) this.viol('I5_wrong_text', `the app asks ${JSON.stringify(msg.slice(0, 150))}, but tracking ${t[1]} is a real number`); }
    this.olderText(msg, k);
  }
  // Every box of this phone was sent by this app (v40): a text that says an older version of the app sent it is false.
  olderText(msg, k) {
    if (!/An older version of the app sent it/.test(msg)) return;
    this.count('I5_wrong_text');
    const m = /Box #(\d+)/.exec(msg), b = k || (m && [...this.O.boxes.values()].find(x => x.seq === +m[1] && x.day === this.lastDay));
    if (b && b.tries) this.viol('I5_wrong_text', `the app says ${JSON.stringify(msg.slice(0, 140))} about box ${b.code}, which this app (v40) sent (backend ${this.modeName()})`);
  }
  // doPost as the web app runs it: each request is a new execution (nothing cached from the one before). lib_g6's
  // harness invariant runs on every write (only the answered row, placed rows and separators change): kept as I3_harness.
  call(body) {
    try { vm.runInContext('mainTabV_ = null; logTabsV_ = null;', this.ctxOf[this.ver]); } catch (e) {}
    const log = console.log, code = process.exitCode;
    console.log = (...a) => { if (/^FAIL invariant/.test(String(a[0]))) return; log(...a); };
    let out;
    try { out = this.be.call(body); } finally { console.log = log; process.exitCode = code; }
    if (/^(append|photosId|updateId|claim|photos|update)$/.test(String(body && body.op))) this.count('I3_harness');
    for (const v of this.be.violations.splice(0)) this.viol('I3_harness', `(${this.modeName()}) ${v}`);
    return out;
  }
  deviceTab() { const r = JSON.parse(this.be.props.get('DEV_' + this.devId) || 'null'); return r ? (r.log || MAIN) : null; }
  tabOf(token) { if (token === 'tok') return MAIN; const id = String(token || '').split('_')[1]; const r = JSON.parse(this.be.props.get('DEV_' + id) || 'null'); return r ? (r.log || MAIN) : null; }
  whoOf(token) { return token === this.token ? 'v40' : this.p39 && token === this.p39.token ? 'v39' : 'other'; }
  sheet(tab) { return this.be.ss.getSheetByName(tab); }
  rows(tab) { const sh = this.sheet(tab); return [...sh.rows.keys()].filter(r => r >= 2 && r < 9000).sort((a, b) => a - b).map(r => ({ tab, row: r, cells: sh.row(r) })); }
  allRows() { return [...this.rows(MAIN), ...this.rows(MARC)]; }
  codeOf(cells) { return codeIn((cells || [])[6]); }
  rowsOf(code) { return this.allRows().filter(r => this.codeOf(r.cells) === code); }
  codeSnap() { const m = new Map(); for (const r of this.allRows()) { const c = this.codeOf(r.cells); if (c) m.set(r.tab + '|' + r.row, c); } return m; }
  lastRow(tab) { let L = 1; for (const r of this.rows(tab)) if (String(r.cells[1]).trim()) L = r.row; return L; }
  rowDay(r) {                                               // as Code.gs reads it: the main log by H, another log by the separator above
    if (r.tab === MAIN) return dayOfShown(r.cells[7]);
    let d = null; for (const x of this.rows(r.tab)) { if (x.row >= r.row) break; if (!String(x.cells[0]).trim() && dayOfShown(x.cells[1])) d = dayOfShown(x.cells[1]); }
    return d;
  }
  alias(code) { const k = this.byCode.get(code); return k ? k.alias : new Set(); }
  owns(code, rowCode) { return !!code && (code === rowCode || this.alias(code).has(rowCode)); }

  /* ----- the network: every request of the phones comes through here, one at a time, in the order they arrive ----- */
  onRoute(route) {
    const req = route.request(); let body = {}, fz = '';
    try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
    try { fz = new URL(req.url()).searchParams.get('fz') || ''; } catch (e) {}
    this.requests++;
    this.queue(() => this.process({ fz, op: String(body.op || ''), body, route, who: this.whoOf(body.token) }));
  }
  queue(job) { this.inflight++; this.chain = this.chain.then(job).catch(e => { this.failed = this.failed || (e instanceof HarnessError ? e : new HarnessError('backend harness: ' + ((e && e.stack) || e))); }).then(() => { this.inflight--; }); }
  fateFor(it) {
    if (this.net.offline && it.who !== 'v39') return { kind: 'drop' };
    const cls = it.op === 'claude' || it.op === 'warm' ? 'claude' : it.op;
    for (const a of this.net.armed) {
      if (!(a.n > 0) || (a.who || 'v40') !== it.who) continue;
      if (a.match === cls || (a.match === 'any' && cls !== 'claude') || (a.match === 'write' && /^(photosId|updateId|claim|photos|update)$/.test(cls))) {
        if (a.when) return { kind: a.fate, then: a.then || 'answer', exec: a.exec || 'late', when: a.when, arm: a };   // (used only when the answer is of that kind)
        a.n--; return { kind: a.fate, then: a.then || 'answer', exec: a.exec || 'late' };
      }
    }
    return { kind: 'ok' };
  }
  // an append answer of that kind (lose only that one: placed, again, gone, twoRows, elsewhere, dupes)
  kindOf(reply, when) {
    if (!reply || reply.error) return false;
    if (when === 'placed') return (reply.placed || []).some(p => !p.again);
    if (when === 'again') return (reply.placed || []).some(p => p.again);
    if (when === 'gone') return !!(reply.gone || []).length;
    if (when === 'twoRows') return !!Object.keys(reply.twoRows || {}).length;
    if (when === 'elsewhere') return !!Object.keys(reply.elsewhere || {}).length;
    if (when === 'dupes') return !!Object.keys(reply.dupes || {}).length;
    return true;
  }
  async process(it) {
    const fate = this.fateFor(it);
    const tag = it.op + (it.op === 'append' ? ':' + (it.body.rows || []).map(r => this.codeOf(r.cells)).join('+') : '') + (it.who === 'v39' ? '@v39' : it.who === 'other' ? '@other' : '');
    if (it.who !== 'other') this.intent(it);
    if (fate.kind === 'drop') { this.trace.push(tag + '!drop'); this.unanswered(it); return this.abort(it); }
    if (fate.kind === 'park') { this.trace.push(tag + '!park'); const p = { it, then: fate.then }; if (fate.exec === 'now' && fate.then !== 'drop') { p.reply = this.backendCall(it, false); p.done = true; } this.parked.push(p); return; }
    const reply = this.backendCall(it, fate.kind === 'busy');
    if (fate.kind === 'lose' && (!fate.when || this.kindOf(reply, fate.when))) {
      if (fate.arm) fate.arm.n--;
      this.trace.push(tag + '!lose'); this.unanswered(it); return this.abort(it);
    }
    this.trace.push(tag + (fate.kind === 'busy' ? '!busy' : ''));
    this.delivered(it, reply); return this.fulfill(it, reply);
  }
  // What was held now goes its way: answered, or done by the backend with the answer lost, or never arrived.
  // gone: the page that asked is no longer there (reloaded, taken over), so no answer reaches anyone — and a request
  // that had not reached the backend yet (held "late") never does: the page took it along when it went. (Otherwise the
  // backend would run it after the new page's retry, a race only the backend's own resend cache covers.)
  release(gone, who) {
    const mine = this.parked.filter(p => !who || p.it.who === who);
    this.parked = this.parked.filter(p => !mine.includes(p));
    for (const p of mine) this.queue(async () => {
      if (p.then === 'drop' || (gone && !p.done)) { this.unanswered(p.it); return this.abort(p.it); }
      const reply = p.done ? p.reply : this.backendCall(p.it, false);
      if (p.then === 'lose' || gone) { this.unanswered(p.it); return this.abort(p.it); }
      this.delivered(p.it, reply); return this.fulfill(p.it, reply);
    });
  }
  unanswered(it) { if (it.op === 'append') for (const r of it.body.rows || []) { const k = this.byCode.get(this.codeOf(r.cells)); if (k) k.lostAnswers = (k.lostAnswers || 0) + 1; } }
  // The phone got its answer. Placed / again / gone / twoRows / elsewhere: it knows where these boxes are from now on (the
  // app's try mark goes). A repeat: of its own row (WAIT: the operator marks it) or of another box's (the operator
  // decides). An error: the box may rightly wait for the operator from now on, and three errors may pause auto-send.
  delivered(it, reply) {
    if (!reply) return;
    if (it.who === 'v40') {
      if (reply.tab && !reply.error) this.heardTab = reply.tab;   // (every answer about the sheet names the device's log)
      if ((it.op === 'ping' || it.op === 'dayRows') && !reply.error) this.heardIds = +reply.v >= 11 && +reply.ids === 1;
    }
    if (it.op !== 'append') return;
    const got = new Set((reply.placed || []).map(p => p.id)), dupes = reply.dupes && Object.keys(reply.dupes).length ? reply.dupes : null;
    const settled = new Set([...got, ...(reply.gone || []), ...Object.keys(reply.twoRows || {}), ...Object.keys(reply.elsewhere || {})]);
    if (reply.error && it.who === 'v40') this.refusedSinceLoad++;
    for (const r of it.body.rows || []) {
      const k = this.byCode.get(this.codeOf(r.cells)); if (!k) continue;
      if (got.has(r.id)) k.answered = true;
      const hit = dupes && Object.keys(dupes).find(t => alnum(t) === alnum(r.cells[1])), info = hit && reply.dupeInfo && reply.dupeInfo[hit];
      const own = !!info && (reply.dupeOwn || {})[hit] === k.code;   // (whose row it was when the backend read it: see after)
      if (!reply.error && (settled.has(r.id) || hit)) for (const a of k.attempts) a.settled = true;
      if (reply.error || (dupes && hit && !own)) { k.refused = true; k.refusedBy = reply.error ? 'error' : 'repeat'; }
      else if (hit && own) k.ownRepeat = true;
      if ((reply.gone || []).includes(r.id)) k.goneAnswer = true;
      if (reply.elsewhere && reply.elsewhere[r.id]) k.elsewhere = true;
    }
  }
  async abort(it) { try { await it.route.abort(); } catch (e) {} }
  async fulfill(it, reply) { try { const { dupeOwn, ...out } = reply || {}; await it.route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) }); } catch (e) {} }
  backendCall(it, busy) {
    const b = it.body, op = it.op;
    if (op === 'claude') return this.claude(b);
    if (op === 'warm') return { ok: true };
    const mine = it.who !== 'other', pre = mine ? this.before(op, b, it.who) : null;
    this.curWrites = []; this.lockFail = !!busy;
    let reply; try { reply = this.call(b); } finally { this.lockFail = false; }
    const writes = this.curWrites; this.curWrites = null;
    if (!this.cfg.cacheKeep) this.evict();
    if (mine) this.after(op, b, reply, writes, pre, it.who);
    return reply;
  }
  evict() { for (const k of [...this.be.cache.store.keys()]) if (k.startsWith('sent:')) this.be.cache.store.delete(k); }

  /* ----- Claude: reads what the harness printed on the photo it is shown ----- */
  claude(body) {
    const p = String(body.prompt || ''), who = (body.images || []).map(b64 => { const d = jpegDims(b64); return (d && this.photoMap.get(d.w + 'x' + d.h)) || null; });
    const J = o => ({ text: JSON.stringify(o) }), lab = who.find(x => x && x.kind === 'label'), any = who.find(Boolean);
    const L = ((lab || any) && (this.byCode.get((lab || any).code) || {}).label) || {};
    const kind = x => (x && x.kind === 'label' ? 'label' : 'inside');
    if (p.startsWith('This photo was taken while logging ONE package')) return J({ kind: kind(who[0]), trk4: '', box: null });
    if (/^These \d+ photos are all of ONE package/.test(p)) return J(who.map((x, i) => ({ n: i + 1, kind: kind(x), trk5: '', box: null })));
    const label = { customer: L.customer || '', tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null, flags: L.flags || [], badges: [] };
    if (/^Read (this photo|these \d+ photos) of the OUTSIDE/.test(p)) return J(Object.assign({ paperwork_items: lab && L.paper ? [{ item: L.item, qty: 1 }] : [], carton_items: [], note_items: [] }, lab ? label : {}));
    if (p.startsWith('This is a shipping label or a bill of lading')) return J({ tracking: L.verify || '', weight_printed: L.weight || '', weight_unit: 'lb', sure: true });
    if (p.startsWith('This ONE photo shows something that was INSIDE')) return J({ items: [{ item: L.item || 'UNKNOWN ITEM', qty: 1 }], slip: false, invoice: false, flags: [] });
    if (p.startsWith('The images are the INSIDE photos of ONE package')) {
      let arr = []; try { arr = JSON.parse(p.split('\n')[1]); } catch (e) {}
      const c = []; for (const e of arr) for (const x of e.items || []) { const h = c.find(o => o.item === x.item); if (h) h.photos.push(e.n); else c.push({ item: x.item, qty: 1, photos: [e.n] }); }
      if (!c.length && L.item) c.push({ item: L.item, qty: 1, photos: [1] });
      return J({ contents: c, flags: [] });
    }
    if (/^Read these \d+ photos of ONE package/.test(p)) return J(Object.assign({}, lab ? label : { customer: '', tracking: '', weight_printed: '', weight_unit: 'lb', shipper: '', invoice: false, label_photo: null, label_box: null, flags: [], badges: [] },
      { contents: L.item ? [{ item: L.item, qty: 1, photos: [who.findIndex(x => x && x.kind !== 'label') + 1 || 1] }] : [] }));
    if (/^These \d+ photos show more of what was INSIDE/.test(p)) return J({ contents: [], flags: [] });
    return J({});
  }

  /* ----- the oracle at the wire: what a phone asks for, and what the backend then really wrote ----- */
  needsCheck(k) { return k.defects.size > 0 && !k.okTapped && !k.ambiguous; }
  typedDiff(k, cells) {                                     // the operator's last typed values against A–G
    const bad = [], t = k.typed, u = k.unchecked;
    if (t.customer != null && !u.has('customer') && caps(cells[0]) !== caps(t.customer)) bad.push(`customer ${JSON.stringify(cells[0])} ≠ typed ${JSON.stringify(t.customer)}`);
    if (t.tracking != null && !u.has('tracking') && alnum(cells[1]) !== alnum(t.tracking)) bad.push(`tracking ${JSON.stringify(cells[1])} ≠ typed ${JSON.stringify(t.tracking)}`);
    if (t.weight != null && !u.has('weight') && String(cells[3]).trim() !== String(t.weight)) bad.push(`weight ${JSON.stringify(cells[3])} ≠ typed ${JSON.stringify(t.weight)}`);
    if (t.count != null && !u.has('count')) { const m = new RegExp(k.code + ' GADGET \\((\\d+) TOTAL\\)').exec(String(cells[6])); if (!m || +m[1] !== t.count) bad.push(`contents ${JSON.stringify(cells[6])} ≠ count ${t.count}`); }
    return bad.join('; ');
  }
  curTrk(k) { return k.typed.tracking != null ? k.typed.tracking : k.label.tracking; }
  // the watch list the backend serves now has the name (the app can only know the names it is given)
  watchListed() { try { const cw = this.curWrites; this.curWrites = null; const r = this.call({ op: 'watch', token: 'tok' }); this.curWrites = cw; return (r.names || []).some(n => /WATCHED PERSON/.test(n)); } catch (e) { return true; } }
  // the moment a request leaves a phone (whatever becomes of it on the way): what it tries to put into the sheet
  intent(it) {
    const b = it.body, rows = it.op === 'append' ? (b.rows || []).map(r => ({ cells: r.cells, day: r.day })) : [];
    for (const r of rows) {
      const k = this.byCode.get(this.codeOf(r.cells)); if (!k) continue;
      // each try: which log it went to, whether the backend really had box codes and the phone could know it, its tracking
      k.attempts.push({ ids: this.mode() === 'ids' && (k.phone === 'v39' || this.heardIds), tab: this.tabOf(b.token), trk: r.cells[1], settled: false, step: this.step });
      if (k.phone === 'v39') { k.tries++; continue; }
      if (!k.tries++) { k.shrunk = !!this.deleted[this.deviceTab()]; k.unheard = this.heardTab !== this.deviceTab(); k.afterMove = this.moves > 0; }   // the log already ended lower than this phone had seen it end; the phone had not heard of its new log yet
      k.triedTab = this.deviceTab();
      this.count('I6_sent_unchecked');
      if (this.O.current === k.b) this.viol('I6_sent_unchecked', `box ${k.code} (#${k.seq}) was sent while it is still being shot (not finished)`);
      else if (k.watch && !k.tapped && k.typed.customer == null && this.watchListed()) this.viol('I6_sent_unchecked', `box ${k.code} (#${k.seq}) is for a name on the watch list and was sent without a tap on Send`);
      else if (this.needsCheck(k)) this.viol('I6_sent_unchecked', `box ${k.code} (#${k.seq}) was sent while it needs checking (${[...k.defects].join(', ')})`);
      this.count('I1_wrong_day');
      if (r.day !== k.day) this.viol('I1_wrong_day', `box ${k.code} of ${k.day} was sent with day ${r.day}`);
      this.count('I4_half_typed');
      if (this.O.editing && this.O.editing.b === k.b) { this.viol('I4_half_typed', `${it.op} for box ${k.code} (#${k.seq}) while the operator is typing its ${this.O.editing.field} (so far ${JSON.stringify(this.O.editing.text)}): sent ${JSON.stringify(r.cells)}`); continue; }
      this.count('I4_stale_send');
      const bad = this.typedDiff(k, r.cells);
      if (bad) this.viol('I4_stale_send', `${it.op} for box ${k.code} (#${k.seq}) does not carry what the operator typed last: ${bad}`);
    }
  }
  // Whose box a write by code is for: the box whose app id is the code's first part (the app's own handle of it).
  boxOfId(id) { const i = String(id || '').split('.')[0]; for (const k of this.byCode.values()) if (k.appId && k.appId === i) return k; return null; }
  ownersOf(b) {                                              // whose photos a save carries: told by the pictures (and kept Drive files) themselves
    const own = d => { const x = d && this.photoMap.get(d.w + 'x' + d.h); return x ? x.code : '?'; };
    const ps = (b.photos || []).map(p => own(jpegDims(p.b64)));
    const ks = (b.keep || []).map(k => { const f = this.be.drive.files.get(k.id); return f ? own(jpegDims(Buffer.from(f.bytes.map(x => (x + 256) % 256)))) : '?'; });
    return [...new Set([...ps, ...ks])].filter(c => c !== '?');
  }
  before(op, b, who) {
    const tab = this.tabOf(b.token), codes = this.codeSnap();
    if (op === 'append') return { tab, codes, rows: (b.rows || []).map(r => { const code = this.codeOf(r.cells); return { code, k: this.byCode.get(code), had: code ? this.rowsOf(code).length : 0 }; }) };
    return { tab, codes, owners: /^(photos|photosId)$/.test(op) ? this.ownersOf(b) : [], stampBox: this.boxOfId(b.stamp || b.boxId), sender: /^(update|updateId)$/.test(op) ? this.codeOf(b.cells) : '' };
  }
  after(op, b, reply, writes, pre, who) {
    const sfx = who === 'v39' ? '_v39' : '';
    if (!writes.length && !['append', 'updateId', 'photosId', 'claim', 'update', 'photos'].includes(op)) return;
    this.count('I3_wrong_tab');
    const stray = writes.find(w => w.tab !== pre.tab);
    if (stray) this.viol('I3_wrong_tab' + sfx, `${op} of the ${who} phone (its log: ${pre.tab}; backend ${this.modeName()}) wrote ${stray.tab} row ${stray.r}`);
    if (op === 'append') {
      // who was where when the backend read the repeat (for the oracle's own record of it: see delivered)
      if (reply && reply.dupeInfo) { reply.dupeOwn = {}; for (const [t, i] of Object.entries(reply.dupeInfo)) { const sh = this.sheet(i.tab); reply.dupeOwn[t] = sh ? this.codeOf(sh.row(+i.row)) : ''; } }
      const placed = new Map(((reply && reply.placed) || []).filter(p => !p.again).map(p => [p.id, +p.row])), wrote = new Set(writes.filter(w => w.c <= 8).map(w => w.r));
      (b.rows || []).forEach((r, i) => {
        const x = pre.rows[i], k = x.k; if (!k) return;
        const row = placed.get(r.id), fresh = row != null && wrote.has(row);
        this.count('I2_twice');
        if (fresh) {
          k.appends.push({ tab: pre.tab, row, step: this.step, mode: this.modeName() });
          const key = dupKey(r.cells[1]), logs = [MAIN, ...String(this.be.props.get('LOGS') || '').split('|')];
          this.count('I2_repeat_written');
          const twin = key && this.allRows().find(q => logs.includes(q.tab) && dupKey(q.cells[1]) === key && this.codeOf(q.cells) !== k.code && !this.owns(k.code, this.codeOf(q.cells)) && String(q.cells[0]).trim());
          if (twin) this.viol('I2_repeat_written' + sfx, `box ${k.code} (#${k.seq}) was written (${pre.tab} row ${row}; backend ${this.modeName()}) though its tracking ${r.cells[1]} is already in ${twin.tab} row ${twin.row} (${this.codeOf(twin.cells)})`);
          if (x.had >= 1 + k.newRowOK + k.officeCopies) this.viol(this.twice(k), `box ${k.code} (#${k.seq}) was written again (backend ${this.modeName()}): ${pre.tab} row ${row}, and it already was in ${this.rowsOf(k.code).filter(q => !(q.tab === pre.tab && q.row === row)).map(q => q.tab + ' row ' + q.row).join(', ')}`);
        }
      });
      // a row already in the sheet that got a code (again for a box sent before codes): it must hold that box
      for (const w of writes.filter(w => w.c === 63 && ![...placed.values()].includes(w.r))) {
        const st = String(this.sheet(w.tab).get(w.r, 63) || ''), k = st && this.boxOfId(st), holds = pre.codes.get(w.tab + '|' + w.r) || '';
        this.count('I3_wrong_row');
        if (k && !this.owns(k.code, holds)) this.viol('I3_wrong_row' + sfx, `append (again) put box ${k.code}'s code on ${w.tab} row ${w.r}, which holds ${holds || 'no box'} (backend ${this.modeName()})`);
      }
      return;
    }
    if (!writes.length) return;
    this.count('I3_wrong_row');
    const rowsW = [...new Set(writes.filter(w => w.tab === pre.tab).map(w => w.r))];
    if (op === 'photosId' || op === 'photos') {
      for (const r of rowsW) {
        const holds = pre.codes.get(pre.tab + '|' + r) || '', foreign = pre.owners.filter(c => !this.owns(c, holds));
        if (foreign.length) this.viol('I3_wrong_row' + sfx, `${op} of box ${foreign.join('+')} wrote ${pre.tab} row ${r}, which holds ${holds || 'no box'} (backend ${this.modeName()})`);
      }
      return;
    }
    if (op === 'updateId' || op === 'update') {
      const k = pre.stampBox || this.byCode.get(pre.sender);
      for (const r of rowsW) {
        const holds = pre.codes.get(pre.tab + '|' + r) || '';
        if (k && !this.owns(k.code, holds)) this.viol('I3_wrong_row' + sfx, `${op} of box ${k.code} (#${k.seq}) wrote ${pre.tab} row ${r}, which holds ${holds || 'no box'} (backend ${this.modeName()})`);
        else if (!k && pre.sender && holds && pre.sender !== holds && !this.owns(pre.sender, holds)) this.viol('I3_wrong_row' + sfx, `${op} carrying ${pre.sender}'s cells wrote ${pre.tab} row ${r}, which holds ${holds}`);
      }
      if (k && k.phone !== 'v39' && who === 'v40') {
        this.count('I4_half_typed'); this.count('I4_stale_send');
        const bad = this.typedDiff(k, b.cells || []);
        if (this.O.editing && this.O.editing.b === k.b) this.viol('I4_half_typed', `Update for box ${k.code} (#${k.seq}) while the operator is typing its ${this.O.editing.field}: wrote ${JSON.stringify(b.cells)}`);
        else if (bad && this.codeOf(b.cells) === k.code) this.viol('I4_stale_send', `Update for box ${k.code} (#${k.seq}) does not carry what the operator typed last: ${bad}`);
      }
      return;
    }
    if (op === 'claim') {                                    // a code put on a row (attach, byTracking): that row must hold the box
      const k = pre.stampBox;
      for (const r of rowsW) {
        const st = String(this.sheet(pre.tab).get(r, 63) || ''); if (!st) continue;   // (keep, release: a code taken off)
        const kk = this.boxOfId(st) || k, holds = pre.codes.get(pre.tab + '|' + r) || '';
        if (kk && !this.owns(kk.code, holds)) this.viol('I3_wrong_row' + sfx, `claim ${b.mode} put box ${kk.code}'s code (#${kk.seq}) on ${pre.tab} row ${r}, which holds ${holds || 'no box'} (backend ${this.modeName()})`);
        else if (kk && holds !== kk.code) kk.marked = true;   // (the row the operator said is this box now carries its code)
      }
    }
  }

  /* ----- time: the pages' clocks move only here, and only while the apps are quiet ----- */
  allPages() { return [...this.pages, ...(this.p39 ? [this.p39.page] : [])]; }
  async quiesce() {
    let last = null; const r0 = this.requests, t0 = this.trace.length;
    for (let i = 0; i < 8000; i++) {
      if (this.failed) throw this.failed;
      if (this.inflight === 0) {
        const parked = new Set(this.parked.map(p => p.it.fz)); let sig = '', ok = true;
        for (const p of this.allPages()) {
          let q = null; try { q = await p.evaluate(() => (window.__fz ? window.__fz.quiet() : 'none')); } catch (e) { ok = false; break; }
          if (q === 'none') continue;
          if (q.idb > 0 || q.open.some(id => !parked.has(id))) { ok = false; break; }
          sig += q.act + ':' + q.open.join(',') + '|';
        }
        if (ok && this.inflight === 0) { if (sig === last) return; last = sig; continue; }
        last = null;
      }
      if (this.requests - r0 > 150) break;
      await sleep(2);
    }
    if (this.requests - r0 > 150) {                           // it is not waiting for anything: it keeps asking
      const tr = this.trace.slice(t0, t0 + 60), v39 = tr.filter(x => /@v39/.test(x)).length > tr.length / 2;
      this.count('I5_loop'); this.viol('I5_loop' + (v39 ? '_v39' : ''), `${v39 ? 'the v39 phone' : 'the app'} keeps asking the backend without a pause (backend ${this.modeName()}): ${this.requests - r0} requests with no timer in between (${[...new Set(tr)].slice(0, 12).join(' ')} …)`);
      throw (this.failed = new HarnessError('request loop'));
    }
    throw new HarnessError('the app never went quiet (a request or a storage write stays open)');
  }
  async advanceTo(to) {
    for (let guard = 0; guard < 20000; guard++) {
      let all = true;
      for (const p of [this.page, ...this.allPages().filter(x => x !== this.page)]) {
        let r = null; try { r = await p.evaluate(t => (window.__fz ? window.__fz.advance(t) : null), to); } catch (e) { r = null; }
        if (r && !r.done) { all = false; await this.quiesce(); }
      }
      if (all) break;
    }
    if (to > this.now) { this.be.cache.skew += to - this.now; this.now = to; }
  }
  async appIdle() { return this.page.evaluate(s => { try { return typeof window.__ev !== 'function' || !!document.querySelector('#oneCopy') || !!window.__ev(s); } catch (e) { return true; } }, IDLE).catch(() => true); }
  // The app is given `min` ms of its own time, then as long as it is still working (at most `extra` more).
  async settle(min = 4000, extra = 60000) {
    const end = this.now + min, cap = end + extra;
    await this.quiesce(); await this.advanceTo(end); await this.quiesce();
    for (;;) {
      const idle = await this.appIdle();
      if (idle || this.parked.length || this.now >= cap) {
        if (!idle && !this.parked.length && !this.net.offline) {   // a minute on, nothing in flight, and it still says it is sending
          this.count('I5_stuck');
          const bar = await this.page.evaluate(() => (document.querySelector('#sendBtn') || {}).textContent || '').catch(() => '');
          if (/^Sending/.test(bar)) this.viol('I5_stuck', `the bar still says ${JSON.stringify(bar)} a minute after the last request ended: nothing is in flight`);
        }
        break;
      }
      await this.advanceTo(this.now + 1000); await this.quiesce();
    }
  }
  async nudge(ms = 40) { await this.advanceTo(this.now + ms); await this.quiesce(); }
  async until(fn, what, ms = 15000) { const t = Date.now(); for (;;) { let v = false; try { v = await fn(); } catch (e) {} if (v) return v; if (this.failed) throw this.failed; if (Date.now() - t > ms) throw new HarnessError('timed out: ' + what); await sleep(5); } }
  ev(s, page) { return (page || this.page).evaluate(x => window.__ev(x), s); }
  isUp(p) { return p.evaluate(() => typeof window.__ev === 'function' && !document.querySelector('#oneCopy') && !!window.__ev('S.ready && (PACE.ready || PACE.off)')).catch(() => false); }
  // which copy of the app runs (after a start, a reload, a take-over): the lock decides, on the app's own clock
  async findActive() {
    for (let i = 0; i < 600; i++) {
      for (const p of this.pages) if (await this.isUp(p)) { this.page = p; this.refusedSinceLoad = 0; return; }
      if (this.failed) throw this.failed;
      await sleep(8); if (i % 4 === 3) await this.advanceTo(this.now + 400);
    }
    throw new HarnessError('no copy of the app is running');
  }
  // A finger's tap (real pointer and mouse events at a point of the screen). What is tapped is first brought to where a
  // finger can reach it: between the header that stays on top and the bar that stays at the bottom (the repeat bar
  // makes that one tall), or inside the panel that covers the screen.
  async tap(sel, page) {
    const pg = page || this.page; let skipped = false;
    for (let i = 0; ; i++) {
      const r = await pg.evaluate(sel => {
        const el = document.querySelector(sel); if (!el) return { gone: true };
        const over = el.closest('.sheet, .bar, #oneCopy, .pp, .lb, .cam');
        if (over) el.scrollIntoView({ block: 'center' });
        else {
          const top = (document.querySelector('.top') || el).getBoundingClientRect().bottom, bar = document.querySelector('.bar'), bottom = bar ? bar.getBoundingClientRect().top : innerHeight;
          let b = el.getBoundingClientRect();
          if (bottom - top < 24) return { covered: `the bottom bar leaves ${Math.round(bottom - top)} px of the list` };
          if (b.top < top + 4 || b.top + Math.min(b.height, 40) > bottom - 4) window.scrollBy(0, b.top - top - Math.max(6, Math.min(60, (bottom - top - b.height) / 2)));
        }
        const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + Math.min(b.height / 2, 22);
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(el === hit || el.contains(hit) || hit.contains(el))) return { covered: hit ? (hit.id ? '#' + hit.id : hit.className || hit.tagName) : 'nothing there', x, y };
        return { x, y };
      }, sel);
      if (r.gone) throw new HarnessError('nothing to tap: ' + sel);
      if (!r.covered) { await pg.mouse.click(r.x, r.y); return; }
      // The bar at the bottom (the repeat bar inside it) covers the list: what the operator came to tap can't be reached.
      // That is said (a fault of the screen), and the operator closes the repeat bar (Skip) to get on.
      if (!skipped && /the bottom bar leaves/.test(r.covered) && sel !== '#planSkip' && pg === this.page && (await pg.evaluate(() => { const p = document.querySelector('#plan'); return !!p && !p.hidden; }).catch(() => false))) {
        skipped = true;
        const h = await pg.evaluate(() => Math.round(document.querySelector('.bar').getBoundingClientRect().height)).catch(() => 0);
        this.count('I5_bar_covers'); this.viol('I5_bar_covers', `the bottom bar with the repeat bar open is ${h} px tall on a ${await pg.evaluate(() => innerWidth + ' x ' + innerHeight)} screen: ${r.covered}, so ${sel} can't be tapped (${await pg.evaluate(() => document.querySelectorAll('#plan [data-adopt]').length)} mark buttons)`);
        const ids = JSON.parse(await this.ev('JSON.stringify(S.plan ? S.plan.dupes.map(d => d.b.id) : [])').catch(() => '[]'));
        for (const k of this.O.boxes.values()) if (ids.includes(k.appId)) k.setAside = true;   // (set aside by the operator's own tap)
        await this.tap('#planSkip', pg); await this.nudge(); i = -1; continue;
      }
      if (i >= 3) throw new HarnessError(`cannot tap ${sel}: ${r.covered}`);
      await sleep(20);
    }
  }
  async click(sel, page) { await this.tap(sel, page); await this.nudge(); }

  /* ----- what the operator sees (the DOM only) ----- */
  async screen() { const s = await this.screenNow(); this.lastDay = s.day; return s; }
  screenNow() {
    return this.page.evaluate(() => {
      const q = s => document.querySelector(s), vis = el => !!el && !el.hidden, sb = q('#sendBtn'), n = q('#notice'), pl = q('#plan');
      return { notice: vis(n) ? n.textContent : '', plan: vis(pl), planText: vis(pl) ? pl.textContent : '', adopt: vis(pl) ? pl.querySelectorAll('[data-adopt]').length : 0, bar: sb ? sb.textContent : '', mode: sb && !sb.disabled ? sb.dataset.mode || '' : '',
        link: vis(q('#linkBar')) ? q('#linkBarMsg').textContent : '', watchMsg: vis(q('#watchMsg')), day: (q('#daySel') || {}).value || '', cur: vis(q('#curBar')), settings: vis(q('#settings')), one: !!q('#oneCopy') };
    });
  }
  card(id) {
    return this.page.evaluate(id => {
      const el = document.querySelector(`[data-id="${id}"]`); if (!el) return null;
      const q = s => el.querySelector(s), f = n => (q(`[data-field="${n}"]`) || {}).value, all = s => [...el.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
      const acts = [...el.querySelectorAll('[data-act]')].map(e => e.dataset.act);
      return { open: q('.card-top').getAttribute('aria-expanded') === 'true', st: (q('.st') || {}).textContent || '', err: all('.err'), reasons: all('.reasons').join(' | '), muted: all('.detail > .muted').join(' | '), chips: (q('.chips') || {}).textContent || '',
        send: acts.includes('send1'), ok: acts.includes('ok'), upd: acts.includes('upd'), resend: acts.includes('resend'), plus: !!q('[data-act="lineqty"][data-d="1"]'), weight: f('weight'), tracking: f('tracking'), customer: f('customer'),
        acts, focus: el.contains(document.activeElement) && document.activeElement.dataset ? document.activeElement.dataset.field || '' : '' };
    }, id);
  }
  async expand(id) { const c = await this.card(id); if (!c) return null; if (!c.open) await this.click(`[data-id="${id}"] [data-act="toggle"]`); return this.card(id); }
  box(b) { const k = this.O.boxes.get(b); return k && k.appId ? k : null; }
  async showDay(day) { if ((await this.screen()).day !== day) { await this.page.selectOption('#daySel', day).catch(() => {}); await this.nudge(); await this.settle(1500, 20000); } return (await this.screen()).day === day; }

  /* ----- the operator's hands ----- */
  // The edit in progress ends: by a tap elsewhere (tap), or because the op that follows taps something itself.
  async endEdit(how) {
    const e = this.O.editing; if (!e) return;
    const k = this.O.boxes.get(e.b);
    if (how === 'lost') { k.unchecked.add(e.field); k.ambiguous = true; }   // the page went away mid-word: what was kept is not known
    else { this.commitTyped(k, e.field, e.text); if (how === 'tap') { await this.click('#listTitle'); } }
    this.O.editing = null;
  }
  commitTyped(k, field, text) {
    if (field === 'count') { k.typed.count = text; k.defects.delete('countUnsure'); return; }
    k.typed[field] = text; if (field === 'tracking') k.trks.add(text);
    if (field === 'weight') { if (text === '') k.defects.add('noWeight'); else k.defects.delete('noWeight'); }
    if (field === 'tracking') { k.defects.delete('noTrack'); k.defects.delete('badTrack'); const d = trkDefect(text); if (d) k.defects.add(d); }
  }
  async typeField(k, field, text) {                          // into the card's field, the way a finger and a keyboard do it
    const c = await this.expand(k.appId); if (!c) return false;
    await this.tap(`[data-id="${k.appId}"] [data-field="${field}"]`);
    await this.page.keyboard.press('Control+A');
    this.O.editing = { b: k.b, field, text: '' };
    await this.page.keyboard.press('Delete');
    if (text) await this.page.keyboard.type(text);
    this.O.editing.text = text;
    await this.nudge();
    return true;
  }
  async shoot(page, k, kind, n0expr) {                      // a photo through the phone-camera input: its size says whose it is
    const w = k.w, h = (kind === 'label' ? 96 : 128) + (k.phone === 'v39' ? 4 : 0);   // (under 512 px: the sort reads a copy scaled to 512)
    this.photoMap.set(w + 'x' + h, { code: k.code, kind });
    const b64 = await page.evaluate(async ([w, h, txt]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.fillStyle = '#c9a36b'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.font = '18px sans-serif'; g.fillText(txt, 6, h / 2);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), u = new Uint8Array(await b.arrayBuffer());
      let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s);
    }, [w, h, k.code + ' ' + kind]);
    const n0 = await this.ev('S.photos.size', page);
    await page.setInputFiles('#nativeCam', { name: kind + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
    await this.until(async () => (await this.ev(n0expr, page)) > n0, 'the photo is stored');
    await this.quiesce();
  }
  async photo(k, kind) { return this.shoot(this.page, k, kind, '!(S.saving > 0) && S.photos.size'); }
  newBox(o) {
    const k = { phone: 'v40', b: o.b, code: o.code, kind: o.kind, trk: o.trk, day: dayKey(this.now), appId: null, seq: 0, finished: false, defects: new Set(), okTapped: false, ambiguous: false, watch: o.kind === 'watch', w: o.w,
      label: o.label, typed: {}, trks: new Set([o.label.tracking]), unchecked: new Set(), setAside: false, newRowOK: 0, marked: false, alias: new Set(), refused: false, ownRepeat: false, tries: 0, attempts: [], triedTab: null, appends: [],
      officeDeleted: 0, officeCopies: 0, officeGone: false, disturbed: false, rowDisturbed: false };
    this.byCode.set(k.code, k);
    return k;
  }

  /* ----- operations (each: true when it ran, false when its moment was not there) ----- */
  async exec(o) {
    this.dialogAccept = o.confirm !== false; this.dialogBoxes = o.b != null && ['cardSend', 'resend', 'resolve'].includes(o.op) ? [o.b] : [...this.O.boxes.keys()];
    const fn = this['op_' + o.op]; if (!fn) throw new HarnessError('unknown operation ' + o.op);
    const ui = !['arm', 'offline', 'release', 'moveTab', 'logs', 'tabFull', 'other', 'evict', 'wait', 'more', 'done', 'heal', 'deploy', 'p39', 'v39box', 'v39reload', 'otherClaim'].includes(o.op) && !/^office/.test(o.op);
    if (ui) { if (!(await this.isUp(this.page))) await this.findActive(); if (this.O.editing && !['reload', 'takeover', 'midnight'].includes(o.op)) await this.endEdit(o.op === 'cardSend' || o.op === 'bar' ? 'click' : 'tap'); }
    const ran = await fn.call(this, o);
    (ran ? this.ran : this.skipped)[o.op] = ((ran ? this.ran : this.skipped)[o.op] || 0) + 1;
    return ran;
  }
  // One package: its label (and maybe a photo of what is inside) with the phone's camera, then "Finish this box".
  async op_box(o) {
    const O = this.O; if (O.current != null || O.boxes.has(o.b) || o.b > 290) return false;
    const code = 'ZQ' + pad3(o.b), item = code + ' GADGET', tab = this.deviceTab() || MAIN;
    let tracking = 'TBA' + String(100000000000 + o.b * 104729 + (this.cfg.seed % 9973) * 1000003).slice(0, 12), typeTrk = null; const defects = new Set(o.kind === 'noWeight' ? ['noWeight'] : o.kind === 'countUnsure' ? ['countUnsure'] : []);
    if (o.trk === 'bol') tracking = 'DELIVERED BY XPO BOL: ' + String(40000000 + o.b * 7919);
    else if (o.trk === 'vendor') { tracking = ''; typeTrk = VENDORS[o.b % VENDORS.length]; }   // a vendor's truck has no number on its paper: the operator types the row's tracking
    else if (o.trk === 'none') tracking = '';
    else if (o.trk === 'dupBox') { const d = this.box(o.dup), t = d && this.curTrk(d); if (t && dupKey(t)) tracking = t; else if (t) { tracking = ''; typeTrk = t; } }
    else if (o.trk === 'dupSheet') tracking = this.seedTrk[(o.which === 'other' ? (tab === MAIN ? MARC : MAIN) : tab) + (o.which === 'earlier' ? ':earlier' : ':today')];
    else if (o.trk === 'dup39') { const z = this.p39 && [...this.p39.boxes.values()].find(x => x.n === o.dup); if (!z) return false; tracking = z.label.tracking; }
    if (tracking == null) return false;
    const td = trkDefect(tracking); if (td) defects.add(td);
    const verify = (/BOL:\s*(\S+)$/.exec(tracking) || [])[1] || tracking;   // the close-up read gives the number alone
    const k = this.newBox({ b: o.b, code, kind: o.kind, trk: o.trk, w: 200 + o.b,
      label: { customer: o.kind === 'watch' ? 'WATCHED PERSON' : NAMES[o.b % NAMES.length], tracking, verify, weight: o.kind === 'noWeight' ? '' : String(2 + o.b % 40), item, paper: o.photos !== 2,
        flags: o.kind === 'countUnsure' ? [`COUNT UNSURE — ${item}: SAME ITEM OR MORE?`] : [] } });
    k.defects = defects;
    O.boxes.set(o.b, k);
    await this.photo(k, 'label');
    const cur = JSON.parse(await this.ev('JSON.stringify((b => b && { id: b.id, seq: b.seq, day: b.day, n: b.photos.length })(S.current && S.boxes.get(S.current)))'));
    if (!cur || cur.n !== 1) throw new HarnessError('the label photo did not start a new box: ' + JSON.stringify(cur));
    Object.assign(k, { appId: cur.id, seq: cur.seq, day: cur.day }); O.current = o.b;
    if (o.photos === 2) await this.photo(k, 'item');
    if (o.finish === false) { await this.settle(2000); return true; }
    await this.op_finish({});
    if (typeTrk && this.box(o.b) && (await this.card(k.appId)) && (await this.typeField(k, 'tracking', typeTrk))) { await this.endEdit('tap'); await this.settle(); }
    return true;
  }
  async op_finish() {
    const O = this.O; if (O.current == null) return false;
    const k = O.boxes.get(O.current), s = await this.screen();
    O.current = null;
    if (!s.cur) { k.ambiguous = true; return false; }
    k.finished = true;
    await this.click('#curFinish'); await this.settle();
    return true;
  }
  async op_auto(o) {
    await this.click('#gearBtn'); await this.settle(500, 5000);
    if ((await this.page.isChecked('#setAutoSend')) !== !!o.on) await this.click('#setAutoSend');
    this.O.autoSend = !!o.on;
    await this.click('#setBack'); await this.settle();
    return true;
  }
  async op_bar() {                                           // the big button at the bottom, whatever it offers
    const s = await this.screen(); if (!s.mode) return false;
    if (s.mode === 'send') for (const k of this.O.boxes.values()) if (k.day === s.day) { k.setAside = false; k.tapped = true; }   // the operator sends them all
    await this.click('#sendBtn'); await this.settle();
    if (s.mode === 'send') { const n = (await this.screen()).notice; for (const k of this.O.boxes.values()) if (k.day === s.day) k.tapNotice = n; }
    if (s.mode === 'check') { await this.page.evaluate(() => { try { window.__ev("statusFilter = ''; render()"); } catch (e) {} }); await this.nudge(); }   // (the list filter the tap set: back to all, as the operator would after looking)
    return true;
  }
  async op_cardSend(o) {
    const k = this.box(o.b); if (!k) return false;
    const c = await this.expand(k.appId); if (!c || !c.send) return false;
    k.setAside = false; k.tapped = true;
    await this.click(`[data-id="${k.appId}"] [data-act="send1"]`); await this.settle();
    k.tapNotice = (await this.screen()).notice;
    return true;
  }
  async op_looksGood(o) {
    const k = this.box(o.b); if (!k) return false;
    const c = await this.expand(k.appId); if (!c || !c.ok) return false;
    await this.click(`[data-id="${k.appId}"] [data-act="ok"]`); k.okTapped = true; await this.settle();
    return true;
  }
  // "Send as a new row" (offered only on a box whose row the backend said is gone): the operator asks for a second row
  async op_resend(o) {
    const k = this.box(o.b); if (!k) return false;
    const c = await this.expand(k.appId); if (!c || !c.resend) return false;
    k.newRowOK++; k.setAside = false; for (const a of k.attempts) a.settled = true;
    await this.click(`[data-id="${k.appId}"] [data-act="resend"]`); await this.settle();
    return true;
  }
  // The repeat bar: "mark as sent" / "mark as that box" (when it is offered), Skip or Cancel. The row the button names
  // (its cells shown, its contents' code among them) is what the operator takes for this box from now on.
  async op_plan(o) {
    const s = await this.screen(); if (!s.plan) return false;
    const ids = JSON.parse(await this.ev('JSON.stringify(S.plan ? S.plan.dupes.map(d => d.b.id) : [])')), ks = [...this.O.boxes.values()].filter(k => ids.includes(k.appId));
    if (o.choice === 'mark' && s.adopt) {
      const btn = await this.page.evaluate(() => { const b = document.querySelector('#plan [data-adopt]'); return b ? { i: +b.dataset.adopt, text: b.textContent } : null; });
      const k = btn && ks.find(x => x.appId === ids[btn.i]);
      const before = k ? await this.card(k.appId) : null, shown = btn ? codeIn(btn.text) : '';
      if (k) { k.marked = true; if (shown) k.alias.add(shown); }   // the operator says: that row is this box (its photos may go there from now on)
      await this.click('#plan [data-adopt]'); await this.settle();
      const after = k ? await this.card(k.appId) : null;
      const inSheet = c => !!c && /^(✓|Changed)/.test(c.st);   // (marked: "✓ Row N", or "Changed" when its own values differ from the row it took)
      if (k && !(inSheet(after) && !inSheet(before))) k.marked = false;   // (not marked now: refused, or its claim is still on its way — the operator's word on that row stands: see after)
      return true;
    }
    for (const k of ks) k.setAside = true;                    // set aside by the operator's own tap
    await this.click(o.choice === 'cancel' ? '#planCancel' : '#planSkip'); await this.settle();
    return true;
  }
  // The operator does what the card asks, honestly: looks at the sheet for the row that holds this box (its code in the
  // contents) and taps that one — Keep, Attach / This is its row, Still this box — or says Not this box, or, when no row
  // holds it, Send as a new row. → what was done ('' when the card asks nothing the operator can answer).
  async op_resolve(o) {
    const k = this.box(o.b); if (!k || !k.finished || this.O.current === k.b) return false;
    if (!(await this.showDay(k.day))) return false;
    const c = await this.expand(k.appId); if (!c) return false;
    const did = await this.resolveCard(k, c, o);
    return !!did;
  }
  async resolveCard(k, c, o = {}) {
    const sel = (act, row) => `[data-id="${k.appId}"] [data-act="${act}"]${row ? `[data-row="${row}"]` : ''}`;
    const tab = this.deviceTab(), mine = this.rows(tab).filter(r => this.codeOf(r.cells) === k.code || k.alias.has(this.codeOf(r.cells)));
    const btns = await this.page.evaluate(id => [...document.querySelectorAll(`[data-id="${id}"] [data-act]`)].map(e => ({ act: e.dataset.act, row: e.dataset.row || '', text: e.textContent.replace(/\s+/g, ' ').trim() })), k.appId);
    const has = a => btns.filter(x => x.act === a);
    if (has('keep').length) {                                // two rows carry its code: keep one that holds this box
      const b = has('keep').find(x => codeIn(x.text) === k.code || k.alias.has(codeIn(x.text))) || has('keep')[0];
      await this.click(sel('keep', b.row)); await this.settle(3000); return 'keep';
    }
    if (has('still').length) {
      const m = /Row (\d+) was changed in the sheet/.exec(c.reasons) || /Row (\d+)/.exec(c.reasons), row = m ? +m[1] : 0;
      const holds = row ? this.codeOf(this.sheet(tab).row(row)) : '';
      if (holds && this.owns(k.code, holds)) { await this.click(sel('still')); await this.settle(3000); return 'still'; }
      await this.click(sel('notthis')); await this.settle(3000); return 'notthis';
    }
    const attach = has('attach')[0] || has('attach-hint')[0];
    if (attach && mine.length) {                             // its row is in the sheet: attach it there
      if (attach.act === 'attach-hint') { const r = this.sheet(tab).row(+attach.row); if (!this.owns(k.code, this.codeOf(r))) return ''; }
      await this.click(sel(attach.act, attach.act === 'attach-hint' ? attach.row : '')); await this.settle(2000, 20000);
      if (attach.act === 'attach') {
        const list = await this.page.evaluate(id => [...document.querySelectorAll(`[data-id="${id}"] [data-act="attach-row"]`)].map(e => ({ row: e.dataset.row, text: e.textContent })), k.appId);
        const pick = list.find(x => this.owns(k.code, codeIn(x.text)));
        if (!pick) {                                         // its row is not offered: the operator can't attach it
          if (await this.page.$(sel('attach-close'))) await this.click(sel('attach-close'));
          return 'no-row:' + list.length;
        }
        this.dialogBoxes = [k.b]; this.dialogAccept = true;
        await this.click(sel('attach-row', pick.row)); await this.settle(3000);
      } else await this.settle(3000);
      const shown = codeIn(attach.text); if (shown) k.alias.add(shown);
      for (const r of mine) k.alias.add(this.codeOf(r.cells));
      k.marked = k.marked || !this.rowsOf(k.code).length;
      return 'attach';
    }
    if (has('resend').length && !mine.length && !this.rowsOf(k.code).length && o.resend !== false) {   // no row holds it: a new row
      k.newRowOK++; k.setAside = false; for (const a of k.attempts) a.settled = true; k.officeGone = false; k.resent = true;
      this.dialogBoxes = [k.b]; this.dialogAccept = true;
      await this.click(sel('resend')); await this.settle(); return 'resend';
    }
    return '';
  }
  async op_edit(o) {                                        // a whole edit: type the value, then tap elsewhere
    const k = this.box(o.b); if (!k || !(await this.card(k.appId))) return false;
    if (!(await this.typeField(k, o.field, o.text))) return false;
    await this.endEdit('tap'); await this.settle();
    return true;
  }
  async op_begin(o) {                                       // the first part of an edit: the finger stays in the field
    const k = this.box(o.b); if (!k || !(await this.card(k.appId))) return false;
    if (!(await this.typeField(k, o.field, o.text))) return false;
    await this.settle(o.pause || 300, 30000);
    return true;
  }
  async op_more(o) {                                        // types on (no tap): time passes between the keys
    const e = this.O.editing; if (!e) return false;
    const k = this.O.boxes.get(e.b), c = await this.card(k.appId);
    if (!c || c.focus !== e.field) {                         // the field lost the finger by itself (the card was drawn again, the page reloaded)
      if (!c) { await this.endEdit('lost'); return false; }
      await this.tap(`[data-id="${k.appId}"] [data-field="${e.field}"]`); await this.page.keyboard.press('End');
    }
    await this.page.keyboard.type(o.text); e.text += o.text;
    await this.settle(o.pause || 300, 30000);
    return true;
  }
  async op_done() { if (!this.O.editing) return false; await this.endEdit('tap'); await this.settle(); return true; }
  async op_count(o) {                                       // "+" on the contents line, a few taps a moment apart (the hold lasts 3.5 s)
    const k = this.box(o.b); if (!k) return false;
    const c = await this.expand(k.appId); if (!c || !c.plus) return false;
    const n0 = k.typed.count || 1;
    this.O.editing = { b: k.b, field: 'count', text: n0 };
    for (let i = 0; i < o.taps; i++) {
      if (!(await this.card(k.appId) || {}).plus) break;
      await this.tap(`[data-id="${k.appId}"] [data-act="lineqty"][data-d="1"]`);
      this.O.editing.text = n0 + i + 1;
      if (o.release === i && this.parked.length) { await this.nudge(); this.release(false, 'v40'); await this.quiesce(); }   // what was held answers in the middle of the fix
      if (i < o.taps - 1) await this.settle(o.gap || 600, 0); else await this.nudge();
    }
    this.commitTyped(k, 'count', this.O.editing.text); this.O.editing = null;
    await this.settle();
    return true;
  }
  async op_note(o) {
    const k = this.box(o.b); if (!k || !(await this.card(k.appId))) return false;
    if (k.okTapped || k.defects.size) k.ambiguous = true;    // its read starts again: what "Looks good" covered is open again
    const c = await this.expand(k.appId); if (!c) return false;
    await this.tap(`[data-id="${k.appId}"] [data-field="note"]`);
    await this.page.keyboard.type(o.text); await this.nudge();
    await this.click('#listTitle'); await this.settle();
    return true;
  }
  async op_offline(o) {
    if (this.net.offline === !!o.on) return false;
    this.net.offline = !!o.on;
    if (!o.on) { await this.page.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {}); await this.settle(); }
    return true;
  }
  async op_arm(o) { this.net.armed.push({ match: o.match, fate: o.fate, then: o.then, exec: o.exec, n: o.n || 1, when: o.when, who: o.who }); if (this.net.armed.length > 6) this.net.armed.shift(); return true; }
  async op_release() { if (!this.parked.length) return false; this.release(); await this.settle(); return true; }
  async op_wait(o) { await this.settle(o.ms, 0); return true; }
  async orphans() { if (this.parked.some(p => p.it.who === 'v40')) { this.release(true, 'v40'); await sleep(1); while (this.inflight) await sleep(2); } }   // the page they belonged to is gone
  // the app closed and opened again (a navigation the page started itself at that moment — the other copy taking over —
  // can cut this one off: then the page is opened again)
  async reloadPage() {
    const p = this.page;
    try { await p.reload({ waitUntil: 'load' }); } catch (e) { await sleep(50); await p.goto(this.lab.base + 'index.html', { waitUntil: 'load' }).catch(() => {}); }
  }
  async op_reload() {
    await this.endEdit('lost');
    await this.reloadPage();
    await this.orphans();
    await this.findActive(); await this.settle();
    return true;
  }
  async op_second() {                                        // the app opened a second time on the same phone
    if (this.pages.length > 1) return false;
    await this.page.evaluate(now => localStorage.setItem('fz:now', String(now)), this.now);
    const p2 = await this.ctx.newPage(); this.hook(p2, 'v40');
    await p2.goto(this.lab.base + 'index.html', { waitUntil: 'load' });
    this.pages.push(p2);
    await this.settle(2500);
    this.count('I7_two_copies');
    if ((await this.isUp(p2)) && (await this.isUp(this.page))) this.viol('I7_two_copies', 'the second copy of the app started beside the first (both run)');
    return true;
  }
  async op_takeover() {                                      // "Use it here" on the copy that waits
    if (this.pages.length < 2) return false;
    const to = this.pages.find(p => p !== this.page), from = this.page;
    if (!(await to.evaluate(() => !!document.querySelector('#oneUseHere')).catch(() => false))) return false;
    await this.endEdit('lost');
    await this.tap('#oneUseHere', to);
    for (let i = 0; ; i++) {
      await this.advanceTo(this.now + 500); await this.quiesce();
      if ((await this.isUp(to)) && !(await this.isUp(from))) break;
      if (i > 120) throw new HarnessError('the take-over never finished');
      await sleep(5);
    }
    this.page = to; await this.orphans(); await this.settle();
    return true;
  }
  async op_midnight() {
    const O = this.O; if (O.midnights >= 2) return false;
    await this.endEdit('tap');
    const d = new Date(this.now), to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 6, 0).getTime();
    await this.quiesce();
    for (const p of this.allPages()) await p.evaluate(t => (window.__fz ? window.__fz.jump(t) : null), to).catch(() => {});
    this.be.cache.skew += to - this.now; this.now = to; O.midnights++; O.day = dayKey(to);
    if (O.current != null) { const k = O.boxes.get(O.current); k.finished = true; k.defects.add('leftOpen'); k.okTapped = false; O.current = null; }   // left in progress overnight: the app finishes it, and it waits for a check
    await this.settle();
    return true;
  }
  // --- the backend under the phones: rollback to v10, v11 deployed again (codes on only if setup() ran), setup() ---
  async op_deploy(o) {
    const was = this.modeName();
    if (o.to === 'v10') { if (this.ver === 'v10') return false; this.setApi('v10'); }
    else if (o.to === 'v11') { if (this.ver === 'v11') return false; this.setApi('v11'); }
    else if (o.to === 'setup') { if (this.ver !== 'v11' || this.mode() === 'ids') return false; if (!this.runSetup()) { this.deploys.push({ step: this.step, from: was, to: 'setup refused' }); return true; } }
    else return false;
    this.deploys.push({ step: this.step, from: was, to: this.modeName() });
    await this.settle(500, 0);
    return true;
  }
  // --- the office, other phones, Google ---
  async op_moveTab() { const to = this.deviceTab() === MAIN ? MARC : MAIN; const r = this.call({ op: 'setTab', id: this.devId, tab: to }); if (r.error) return false; this.O.tab = to; this.moves++; for (const k of this.O.boxes.values()) if (k.tries && !this.confirmed(k)) k.disturbed = 'tab'; await this.settle(500, 0); return true; }
  confirmed(k) { return !!k.answered; }
  // written twice: after the office moved rows or typed in its row while its answer was missing (moved), after the device
  // was moved to another log meanwhile (tab) or just before its first try, the phone not having heard yet (tab_unheard),
  // on a phone moved to another log earlier, which still keeps the old log's cards (tab_old_cards), in a log the office
  // had made shorter before its first try (shrunk), with a try made below box codes (wait), or with nothing of the kind
  cause(k) { return k.disturbed === 'tab' ? '_tab' : k.unheard ? '_tab_unheard' : k.disturbed ? '_moved' : k.shrunk ? '_shrunk' : k.afterMove ? '_tab_old_cards' : k.attempts.some(a => !a.ids) ? '_wait' : ''; }
  twice(k) { return 'I2_twice' + this.cause(k) + (k.phone === 'v39' ? '_v39' : ''); }
  async op_logs(o) { this.be.props.set('LOGS', o.on ? MARC : 'KEVIN'); return true; }        // Marc's tab taken out of the backend's LOGS, or put back
  async op_tabFull(o) { this.full = o.on ? Math.max(8, this.lastRow(MARC)) : false; return true; }
  async op_other(o) {                                       // another phone logs a box (maybe one this phone also has)
    const tab = o.own ? this.deviceTab() : (this.deviceTab() === MAIN ? MARC : MAIN); if (!tab) return false;
    const n = ++this.others, dup = o.dup != null && this.box(o.dup);
    const trk = dup ? this.curTrk(dup) : `1Z999AA10${String(1000000 + n * 7717).padStart(9, '0')}`;
    if (!trk) return false;
    const cells = [`OTHER PHONE ${n}`, trk, '1', String(3 + n % 30), 'UPS', 'NO INVOICE', `OT${pad3(n)} THING (1 TOTAL)`];
    const r = this.call({ op: 'append', token: tab === MAIN ? 'tok' : this.marcToken, rows: [{ id: 'oth' + pad3(n) + 'x', day: this.O.day, cells }], checkDupes: true, cv: 39 });
    const p = (r.placed || [])[0], row = p && p.row;
    if (row) this.otherKeys.add(dupKey(trk));
    if (row && o.pics) {                                     // its photo: by code on v11 with codes (as v40 does), else by row (v39)
      const photo = { label: 'LABEL 1', name: `other ${n}.jpg`, b64: Buffer.from('not a real photo ' + n).toString('base64') };
      if (this.mode() === 'ids' && p.stamp) this.call({ op: 'photosId', token: tab === MAIN ? 'tok' : this.marcToken, stamp: p.stamp, tab, expect: cells, photos: [Object.assign({ photoId: 'oph' + n }, photo)] });
      else this.call({ op: 'photos', token: tab === MAIN ? 'tok' : this.marcToken, row, expectTracking: trk, photos: [photo] });
    }
    if (!this.cfg.cacheKeep) this.evict();
    return !!row;
  }
  // Another phone on this log attaches a card of its own (a row it shows as typed) to a row: its code goes on that row.
  async op_otherClaim(o) {
    if (this.mode() !== 'ids') return false;
    const r = this.pickRow(o); if (!r || this.sheet(r.tab).get(r.row, 63)) return false;
    const n = ++this.others, tok = r.tab === MAIN ? 'tok' : r.tab === MARC ? this.marcToken : null; if (!tok) return false;
    const res = this.call({ op: 'claim', mode: 'attach', token: tok, tab: r.tab, boxId: 'othcard' + pad3(n), day: this.rowDay(r) || this.O.day, expectCells: r.cells.slice(0, 7) });
    if (!this.cfg.cacheKeep) this.evict();
    return !res.error;
  }
  pickRow(o) {                                              // a box row for the office's hands: a box of this phone, or the nth row of the log
    const tab = o.tab === 'other' ? (this.deviceTab() === MAIN ? MARC : MAIN) : (this.deviceTab() || MAIN);
    const data = this.rows(tab).filter(r => String(r.cells[0]).trim() && this.codeOf(r.cells));
    if (o.b != null) { const k = this.box(o.b); return k ? this.rowsOf(k.code)[0] || null : null; }
    if (o.v39 != null) { const z = this.p39 && [...this.p39.boxes.values()].find(x => x.n === o.v39); return z ? this.rowsOf(z.code)[0] || null : null; }
    if (o.last) return data[data.length - 1] || null;
    return data.length ? data[Math.floor((o.pos || 0) * data.length) % data.length] : null;
  }
  disturb() { for (const k of this.byCode.values()) { if (k.tries && !this.confirmed(k)) k.disturbed = k.disturbed || 'moved'; if (k.appends.length) k.rowDisturbed = true; } }
  gone(r, why) { const k = this.byCode.get(this.codeOf(r.cells)); if (k) { k.officeGone = why; k.rowDisturbed = true; if (why === 'deleted') k.officeDeleted++; } return k; }
  async op_officeInsert(o) { const r = this.pickRow(o); if (!r) return false; this.sheet(r.tab).insertRowsBefore(r.row, 1); this.disturb(); return true; }
  async op_officeDelete(o) {
    const r = this.pickRow(o); if (!r) return false;
    this.gone(r, 'deleted');
    this.sheet(r.tab).deleteRows(r.row, 1); this.disturb(); this.deleted[r.tab] = true;
    return true;
  }
  async op_officeEdit(o) {
    const r = this.pickRow(o); if (!r) return false;
    const k = this.byCode.get(this.codeOf(r.cells)); if (k) { if (k.unchecked) k.unchecked.add(o.field); k.disturbed = k.disturbed || 'typed'; k.rowDisturbed = true; }
    if (o.field === 'weight') this.sheet(r.tab).set(r.row, 4, 50 + (o.n || 0)); else this.sheet(r.tab).set(r.row, 1, 'OFFICE FIX ' + (o.n || 0));
    return true;
  }
  // the row typed over as another delivery (its box code in BK stays: the office doesn't see it)
  async op_officeRetype(o) {
    const r = this.pickRow(o); if (!r) return false;
    this.gone(r, 'retyped'); const n = ++this.offices;
    const cells = [`OFFICE TYPED ${n}`, `1Z777BB10${String(2000000 + n * 3331).padStart(9, '0')}`, '1', String(20 + n), 'FEDEX', 'NO INVOICE', `OF${pad3(n)} PARCEL (1 TOTAL)`];
    this.otherKeys.add(dupKey(cells[1]));
    const sh = this.sheet(r.tab);
    [caps(cells[0]), cells[1], 1, Number(cells[3]), cells[4], cells[5], cells[6]].forEach((v, i) => sh.set(r.row, i + 1, v));
    this.disturb();
    return true;
  }
  // the whole row copied below itself (its code too: two rows of one box), or only A:H (an exact twin with no code)
  async op_officeCopy(o) {
    const r = this.pickRow(o); if (!r) return false;
    const sh = this.sheet(r.tab), k = this.byCode.get(this.codeOf(r.cells));
    if (o.whole) sh.copyRow(r.row, r.row + 1);
    else { sh.insertRowsBefore(r.row + 1, 1); for (let c = 1; c <= 8; c++) sh.set(r.row + 1, c, sh.get(r.row, c)); }
    if (k) { k.officeCopies++; k.rowDisturbed = true; }
    this.disturb();
    return true;
  }
  async op_officeMove(o) {                                   // a whole row dragged to another place among the log's rows
    const r = this.pickRow(o); if (!r) return false;
    const data = this.rows(r.tab).filter(x => String(x.cells[0]).trim() && this.codeOf(x.cells) && x.row !== r.row); if (!data.length) return false;
    const to = data[Math.floor((o.to || 0) * data.length) % data.length].row;
    this.sheet(r.tab).moveRow(r.row, to); this.disturb();
    return true;
  }
  async op_officeCut(o) {                                    // A:H cut and pasted on a new row at the end of the log: its code stays behind
    const r = this.pickRow(o); if (!r) return false;
    const sh = this.sheet(r.tab), to = this.lastRow(r.tab) + 1;
    if (r.tab === MARC) { if (to > 400) return false; sh.insertRowsBefore(to, 1); }
    sh.cutCells(r.row, to, 1, 8);
    if (r.tab === MARC) { sh.set(r.row, 3, 1); sh.set(r.row, 6, 'NO INVOICE'); }
    const k = this.byCode.get(this.codeOf(sh.row(to))); if (k) { k.rowDisturbed = true; k.cut = true; }
    this.disturb();
    return true;
  }
  async op_officeClear(o) {                                  // A:G emptied by hand (H and the code stay)
    const r = this.pickRow(o); if (!r) return false;
    this.gone(r, 'emptied');
    const sh = this.sheet(r.tab); sh.clearCells(r.row, 1, 7);
    if (r.tab === MARC) { sh.set(r.row, 3, 1); sh.set(r.row, 6, 'NO INVOICE'); }
    this.disturb();
    return true;
  }
  async op_officeSort(o) {                                   // today's rows sorted by customer: whole rows, or A:H only (codes stay)
    const tab = this.deviceTab() || MAIN, day = this.O.day;
    const data = this.rows(tab).filter(x => String(x.cells[0]).trim() && this.rowDay(x) === day);
    if (data.length < 2) return false;
    const r1 = data[0].row, r2 = data[data.length - 1].row;
    if (r2 - r1 + 1 !== data.length) return false;           // (a separator or an empty row among them: the office doesn't sort that)
    this.sheet(tab).sortRows(r1, r2, row8 => caps(row8[0]) + '|' + row8[1], o.whole ? undefined : 8);
    if (!o.whole) for (const x of data) { const k = this.byCode.get(this.codeOf(x.cells)); if (k) k.cut = true; }   // (A:H moved without their codes)
    this.disturb();
    return true;
  }
  async op_evict() { this.evict(); return true; }

  /* ----- the phone on app v39 (same log, same day): its own boxes, sent by its own auto-send ----- */
  async op_p39() {
    if (this.p39) return false;
    const tab = this.deviceTab() || MAIN, token = this.link('Old phone', tab);
    const ctx = await this.lab.browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['camera'] });
    await ctx.addInitScript(clockInit, { seed: this.cfg.seed + 7, t0: T0 });
    await this.routes(ctx, true);
    const page = await ctx.newPage();
    this.p39 = { ctx, page, token, tab, boxes: new Map(), n: 0 };
    this.hook(page, 'v39');
    await page.goto(this.lab.base + 'icon-192.png');
    await page.evaluate(([tok, now]) => { localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', tok); localStorage.setItem('fz:now', String(now)); localStorage.setItem('fz:pid', '1000'); }, [token, this.now]);
    await page.goto(this.lab.base + 'index.html', { waitUntil: 'load' });
    await this.until(() => page.evaluate(() => typeof window.__ev === 'function' && !!window.__ev('typeof PACE === "object" && (PACE.ready || PACE.off)')).catch(() => false), 'app v39 starts');
    await this.settle(3000);
    return true;
  }
  idle39() { return this.p39.page.evaluate(s => { try { return !!window.__ev(s); } catch (e) { return true; } }, IDLE39).catch(() => true); }
  async op_v39box(o) {
    const P = this.p39; if (!P || P.boxes.has(o.n) || o.n > 90) return false;
    const code = 'ZV' + pad3(o.n), tracking = o.trk === 'vendor' ? 'DELIVERED BY ' + VENDORS[o.n % 2].slice(13) : o.trk === 'dup' && this.box(o.dup) && dupKey(this.curTrk(this.box(o.dup))) ? this.curTrk(this.box(o.dup)) : 'TBA' + String(700000000000 + o.n * 15485863 + (this.cfg.seed % 997) * 1009).slice(0, 12);
    const k = this.newBox({ code, kind: 'clean', trk: o.trk || 'tba', w: 200 + o.n, label: { customer: NAMES39[o.n % NAMES39.length], tracking, verify: tracking, weight: String(5 + o.n % 30), item: code + ' GIZMO', paper: true, flags: [] } });
    Object.assign(k, { phone: 'v39', n: o.n });
    P.boxes.set(o.n, k);
    await this.shoot(P.page, k, 'label', 'S.photos.size');
    const cur = JSON.parse(await this.ev('JSON.stringify((b => b && { id: b.id, seq: b.seq, day: b.day })(S.current && S.boxes.get(S.current)))', P.page));
    if (!cur) throw new HarnessError('the v39 phone did not start a box');
    Object.assign(k, { appId: cur.id, seq: cur.seq, day: cur.day });
    await this.tap('#curFinish', P.page); await this.nudge();
    k.finished = true;
    await this.settle();
    for (let i = 0; i < 30 && !(await this.idle39()); i++) await this.settle(1000, 0);
    return true;
  }
  async op_v39reload() {
    const P = this.p39; if (!P) return false;
    if (this.parked.some(p => p.it.who === 'v39')) { this.release(true, 'v39'); while (this.inflight) await sleep(2); }
    await P.page.reload({ waitUntil: 'load' }).catch(() => {});
    await this.until(() => P.page.evaluate(() => typeof window.__ev === 'function').catch(() => false), 'app v39 starts again');
    await this.settle(3000);
    return true;
  }
  async card39(k) { return this.p39.page.evaluate(id => { const el = document.querySelector(`[data-id="${id}"]`); return el ? (el.querySelector('.st') || {}).textContent || '' : null; }, k.appId).catch(() => null); }

  /* ----- healing, then the invariants that only hold once the world is calm again ----- */
  collides(k) {                                             // its tracking is also another box's or another row's: a repeat, by the backend's own rule
    const key = dupKey(this.curTrk(k)); if (!key) return false;
    if (this.otherKeys.has(key)) return true;                // (a row another phone ever wrote: its card may still be on this phone)
    if (this.allRows().some(r => dupKey(r.cells[1]) === key && this.codeOf(r.cells) !== k.code && String(r.cells[0]).trim())) return true;
    return [...this.byCode.values()].some(x => x !== k && x.appId && [...x.trks].some(t => dupKey(t) === key));
  }
  // The first try of a box whose answer never reached the phone (the app's own try mark is that one's until an answer).
  // Below box codes nothing can find it again in the sheet when its tracking is no real number (or changed since): the
  // app rightly holds it for the operator ("may already be in the sheet"); so it does when the device was moved to
  // another log since (unless the try and the backend now both have box codes, which look in every log).
  legitHold(k) {
    const a = k.attempts.find(x => !x.settled); if (!a) return '';
    const now = this.curTrk(k);
    if (!a.ids && (!strongTrk(now) || dupKey(a.trk) !== dupKey(now))) return 'wait-weak';
    if (a.tab !== this.deviceTab() && !(a.ids && this.mode() === 'ids')) return 'moved';
    return '';
  }
  // A box that must go into the sheet without anyone doing anything: finished, clean, never refused, nothing in its way.
  mustGo(k) {
    if (k.phone === 'v39') return false;
    const days = [this.O.day, dayBefore(this.O.day)];
    return k.finished && !!k.appId && this.O.current !== k.b && !k.ambiguous && !k.defects.size && !k.watch && !k.refused && !k.ownRepeat && !k.setAside && !k.marked && !k.officeGone && !k.disturbed && !k.unheard && !this.legitHold(k)
      && (this.O.autoSend ? days.includes(k.day) : true) && !this.collides(k);
  }
  async closePlan() { const s = await this.screen(); if (s.plan) await this.op_plan({ choice: 'skip' }); }
  async tapBar(modes) {
    for (let i = 0, was = ''; i < 6; i++) {
      const s = await this.screen(); if (!s.mode || !modes.includes(s.mode) || s.day + s.bar === was) return;   // (the same offer again: a repeat set aside stays "Ready")
      was = s.day + s.bar;
      if (s.mode === 'send') for (const k of this.O.boxes.values()) if (k.day === s.day) { k.setAside = false; k.tapped = true; }
      await this.click('#sendBtn'); await this.settle(); await this.closePlan();
    }
  }
  // Auto-send is off: boxes of an earlier day wait for the operator's tap too. The bar must point at them ("N boxes of
  // … not in the sheet — tap to open that day"); the operator then opens that day and sends.
  async sendOtherDays() {
    for (let i = 0; i < 3; i++) {
      const s = await this.screen(), left = [...this.O.boxes.values()].filter(k => this.mustGo(k) && !this.rowsOf(k.code).length && k.day !== s.day);
      if (!left.length) return;
      this.count('I5_untold');
      if (s.mode !== 'day') this.viol('I5_untold_other_day', `${left.length} finished clean box${left.length === 1 ? '' : 'es'} of ${left[0].day} (${left.map(k => k.code).join(', ')}) ${left.length === 1 ? 'is' : 'are'} not in the sheet, auto-send is off, and the bar does not point at that day: it says ${JSON.stringify(s.bar)}`);
      await this.page.selectOption('#daySel', left[0].day).catch(() => {}); await this.nudge(); await this.settle(3000);
      await this.tapBar(['send', 'update']);
    }
  }
  // a box that waits with nothing said: held as a repeat, held because the device was moved to another log, or other
  untold(k) { return k.refusedBy === 'repeat' || k.ownRepeat ? 'I5_untold_repeat' : k.disturbed === 'tab' || k.unheard || this.legitHold(k) === 'moved' ? 'I5_untold_moved' : this.legitHold(k) ? 'I5_untold_wait' : 'I5_untold'; }
  told(k, c, s) {                                           // what on the screen tells the operator why this box is not in the sheet
    const seq = new RegExp('#' + k.seq + '(?!\\d)');
    if (s.link) return 'link bar';
    if (s.plan && seq.test(s.planText)) return 'repeat bar';
    if (s.notice && (seq.test(s.notice) || /Auto-send (is )?paused|Watch list not loaded/.test(s.notice))) return 'notice';
    if (s.notice && k.tapNotice === s.notice && !/^✓/.test(s.notice)) return 'the answer to the operator’s own tap, still on the screen';
    if (s.watchMsg) return 'watch list message';
    if (c && /^(Check|Error|Not read|Not in sheet)/.test(c.st)) return 'status ' + c.st;
    if (c && c.err.length) return 'error on its card';
    if (c && /may already be in the sheet|no longer in the sheet|removed before|not this box|Nothing is written/.test(c.reasons + ' ' + c.muted)) return 'its card says so';
    if (c && /WATCH LIST|ROW NOT IN SHEET|CONFIRM ITS ROW|ROW CHANGED|ROW COPIED/.test(c.chips)) return 'chip';
    return '';
  }
  async op_heal() {
    const O = this.O;
    if (!(await this.isUp(this.page))) await this.findActive();
    await this.endEdit('tap');
    this.dialogAccept = true;
    // the world calms down: the signal is back, nothing hangs, the office undid what blocked the log
    const wasOff = this.net.offline; this.net.armed = []; this.net.offline = false; this.be.props.set('LOGS', MARC); this.full = false;
    this.release(); await this.quiesce();
    if (wasOff) await this.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await this.settle(3000);
    if ((await this.screen()).settings) await this.click('#setBack');
    await this.closePlan();
    if (!O.autoSend) await this.tapBar(['send', 'day', 'update']);     // auto-send off: the operator sends with the button
    await this.settle(65000);                               // two sheet checks, the watch list asked again
    await this.closePlan();
    if (!O.autoSend) { await this.tapBar(['send', 'day', 'update']); await this.sendOtherDays(); await this.settle(3000); }   // (what was read meanwhile; earlier days)
    const missing = () => [...O.boxes.values()].filter(k => this.mustGo(k) && !this.rowsOf(k.code).length);
    let miss = missing(), s = await this.screen();
    if (miss.length) {                                       // not gone after two sheet checks: three minutes more (the watch list is asked again by then, which starts auto-send)
      const first = miss;
      await this.settle(200000); await this.closePlan();
      if (!O.autoSend) { await this.tapBar(['send', 'day', 'update']); await this.sendOtherDays(); await this.settle(3000); }
      miss = missing(); s = await this.screen();
      this.count('I5_slow');
      for (const k of first.filter(x => !miss.includes(x))) this.viol('I5_slow', `box ${k.code} (#${k.seq} of ${k.day}, ${k.trk}) was finished and clean, the connection was back, and it still waited more than a minute (two sheet checks) before auto-send took it (${k.tries} tries; backend ${this.modeName()})`);
    }
    if (miss.length && this.refusedSinceLoad >= 3) {                 // three refusals in a row pause auto-send until the app is reopened (owner's rule): that must be said
      this.count('I5_untold_pause');
      for (const k of miss) { const c = k.day === s.day ? await this.expand(k.appId) : null; if (!this.told(k, c, s) && (c || k.day !== s.day)) this.viol('I5_untold_pause', `box ${k.code} (#${k.seq}) waits behind paused auto-send and nothing on the screen says so (card: ${c ? c.st : 'not on screen'}; notice: ${JSON.stringify(s.notice.slice(0, 90))})`); }
      await this.reloadPage(); await this.orphans(); await this.findActive();
      await this.settle(65000); await this.closePlan(); miss = missing(); s = await this.screen();
    }
    for (const k of [...O.boxes.values()].filter(k => this.mustGo(k))) this.count('I1_missing');
    for (const k of miss) {
      const c = k.day === s.day ? await this.expand(k.appId) : null;
      this.viol('I1_missing', `box ${k.code} (#${k.seq} of ${k.day}, ${k.trk}) is finished and clean but not in the sheet after healing (backend ${this.modeName()}; auto-send ${O.autoSend ? 'on' : 'off, Send tapped'}; ${k.tries} tries; card: ${c ? c.st + (c.err.length ? ' / ' + c.err.join(' / ').slice(0, 160) : '') + (c.reasons ? ' / ' + c.reasons.slice(0, 160) : '') : 'not on screen'}; notice: ${JSON.stringify(s.notice.slice(0, 120))})`);
    }
    await this.tapBar(O.autoSend ? ['update', 'day'] : ['update', 'day', 'send']);   // changed cards go in with Update
    if ((await this.screen()).day !== O.day) { await this.page.selectOption('#daySel', O.day).catch(() => {}); await this.nudge(); }
    await this.settle(3000);
    await this.checkCards();
    await this.resolveAll();
    await this.check39();
    return true;
  }
  // The operator answers what each card of the day that needs checking asks, honestly; an answer that changes nothing
  // (refused every time, or the box's own row is never offered) leaves the box stuck for good: I5_dead_end.
  // (Several rounds: an answer on one card — Not this box takes a code off a row — can free another card's row.)
  async resolveAll() {
    const CHIP = /ROW CHANGED|ROW COPIED|ROW NOT IN SHEET|CONFIRM ITS ROW/, last = new Map();
    const asking = async () => { const s = await this.screen(), out = []; for (const k of this.O.boxes.values()) { if (!k.appId || !k.finished || k.day !== s.day || this.O.current === k.b) continue; const c = await this.card(k.appId); if (c && CHIP.test(c.chips)) out.push({ k, chip: CHIP.exec(c.chips)[0] }); } return out; };
    for (let round = 0; round < 3; round++) {
      const ask = await asking(); if (!ask.length) return;
      let changed = false;
      for (const { k, chip } of ask) {
        const c = await this.expand(k.appId); if (!c) continue;
        const did = await this.resolveCard(k, c, { resend: false });
        if (!did) continue;
        const c2 = await this.card(k.appId), now = c2 && CHIP.exec(c2.chips);
        if (!(now && now[0] === chip && /^no-row/.test(did))) changed = true;
        last.set(k, { did, chip });
      }
      await this.settle(65000);
      if (!changed) break;
    }
    for (const { k, chip } of await asking()) {
      const x = last.get(k); if (!x) continue;
      const tab = this.deviceTab(), mine = this.rows(tab).filter(r => this.owns(k.code, this.codeOf(r.cells)) && this.rowDay(r) === k.day);
      this.count('I5_dead_end');
      if (/^no-row/.test(x.did) && mine.length === 1) {
        const bk = String(this.sheet(tab).get(mine[0].row, 63) || ''), whose = bk && this.boxOfId(bk);
        this.viol('I5_dead_end', `box ${k.code} (#${k.seq}, "${chip}") is in ${tab} row ${mine[0].row}, but its card's row list does not offer that row (${x.did.slice(7)} rows offered; that row carries the code of ${whose ? 'box ' + whose.code + (whose.phone === 'v39' ? ' of the v39 phone' : '') : bk ? 'another phone’s card' : 'nothing'}; backend ${this.modeName()}): its photos and changes can never go`);
      } else if (['keep', 'attach', 'still'].includes(x.did) && chip === x.chip) this.viol('I5_dead_end', `box ${k.code} (#${k.seq}): the operator tapped ${x.did} on its row (${mine.map(r => r.row).join(', ') || 'none'}), and its card still says ${chip} (backend ${this.modeName()}; notice: ${JSON.stringify(((await this.screen()).notice || '').slice(0, 120))})`);
    }
  }
  // The v39 phone's own boxes: never shown as in the sheet when no row holds them.
  async check39() {
    if (!this.p39) return;
    for (const k of this.p39.boxes.values()) {
      if (!k.appId || k.officeGone) continue;
      const st = await this.card39(k); if (st == null) continue;
      this.count('I1_v39_false_sent');
      const same = new Set([k.code, ...[...this.byCode.values()].filter(x => x.alias.has(k.code)).map(x => x.code)]);   // (a box the operator said is this one: its row holds this package)
      if (/^✓/.test(st) && !this.allRows().some(r => same.has(this.codeOf(r.cells)))) this.viol('I1_v39_false_sent', `the v39 phone's box ${k.code} (#${k.seq}) shows ${JSON.stringify(st)} but no row of the sheet holds it (backend ${this.modeName()}; ${k.tries} tries)`);
    }
  }
  async checkCards() {
    const s = await this.screen();
    for (const k of this.O.boxes.values()) {
      if (!k.appId || !k.finished || this.O.current === k.b || k.officeDeleted || k.officeGone) continue;
      if (k.marked && [...k.alias].some(c => c !== k.code)) continue;   // (marked as another box's row: that row is judged by its own box; one marked on its own row is judged here)
      const rows = this.rowsOf(k.code); if (rows.length > 1) continue;                    // (twice: the scan says it)
      if (k.day !== s.day) continue;                         // not on screen: only the sheet speaks for it (mustGo)
      const must = this.mustGo(k), c0 = await this.card(k.appId);
      if (!c0) { this.count('I1_missing'); if (!rows.length && !k.officeGone) this.viol('I1_missing', `box ${k.code} (#${k.seq}) has no card on its day and no row in the sheet`); continue; }
      const inSheet = /^(✓|Changed|Sending)/.test(c0.st);
      if (!rows.length) {
        if (must || k.setAside || k.okTapped || k.ambiguous || this.O.current === k.b) continue;      // (must: said above; set aside, or "Looks good" on a box with a warning: the operator's own move, Send is theirs to tap)
        if (!this.O.autoSend && /^Ready/.test(c0.st)) continue;                          // auto-send off: Ready means "tap Send"
        this.count('I5_untold');
        const c = inSheet ? c0 : await this.expand(k.appId), why = this.told(k, c, s);
        if (inSheet && !k.disturbed && !k.rowDisturbed) this.viol('I1_missing', `box ${k.code} (#${k.seq}) shows ${JSON.stringify(c0.st)} but no row of the sheet holds it (backend ${this.modeName()})`);
        else if (!inSheet && !why) this.viol(this.untold(k), `box ${k.code} (#${k.seq}, ${k.trk}${k.refused ? ', refused by the backend: ' + k.refusedBy : ''}${k.disturbed ? ', its try disturbed' : ''}${this.legitHold(k) ? ', held: ' + this.legitHold(k) : ''}) is not in the sheet, auto-send does not send it, and nothing on the screen says why (backend ${this.modeName()}; card: ${c.st}${c.open ? '' : ' (closed)'}${c.reasons ? ' / ' + c.reasons.slice(0, 80) : ''}; notice: ${JSON.stringify(s.notice.slice(0, 90))})`);
        continue;
      }
      const r = rows[0];
      if (k.cut || k.officeCopies) continue;                 // its contents cut away from its code, or its row copied: whether the card finds it is the rows fuzzer's
      this.count('I1_own_row_unknown');
      if (!inSheet && !k.setAside) {
        const c = await this.expand(k.appId), why = this.told(k, c, s);
        if (must) this.viol('I1_own_row_unknown' + this.cause(k), `box ${k.code} (#${k.seq}) is in the sheet (${r.tab} row ${r.row}) but its card says ${JSON.stringify(c.st)} (backend ${this.modeName()})`);
        else if (!why && !(!this.O.autoSend && /^Ready/.test(c.st))) { this.count('I5_untold'); this.viol(this.untold(k), `box ${k.code} (#${k.seq}${k.disturbed ? ', its try disturbed: ' + k.disturbed : ''}${k.refused ? ', refused by the backend: ' + k.refusedBy : ''}${k.ownRepeat ? ', its own row answered as a repeat' : ''}) is in the sheet (${r.tab} row ${r.row}), its card says ${JSON.stringify(c.st)} and nothing on the screen says why it waits (backend ${this.modeName()}; notice: ${JSON.stringify(s.notice.slice(0, 90))})`); }
      }
      if (k.rowDisturbed) continue;                          // the office moved or typed over rows: what its row holds is another fuzzer's matter
      this.count('I1_wrong_values');
      const bad = this.typedDiff(k, r.cells);
      if (bad && /^✓/.test(c0.st)) this.viol('I1_wrong_values', `box ${k.code} (#${k.seq}) shows ${JSON.stringify(c0.st)} but its row (${r.tab} ${r.row}) does not hold what the operator typed last: ${bad}`);
      this.count('I1_wrong_day');
      const d = this.rowDay(r); if (d !== k.day) this.viol('I1_wrong_day', `box ${k.code} of ${k.day} is in ${r.tab} row ${r.row} under ${d}`);
    }
  }
  // (FUZZ_VERBOSE) the sheet's box rows and the cards on screen
  async dump(did) {
    const rows = this.allRows().filter(r => this.codeOf(r.cells) || (!String(r.cells[0]).trim() && dayOfShown(r.cells[1])) || this.sheet(r.tab).get(r.row, 63)).map(r => `${r.tab === MAIN ? 'MAIN' : r.tab} ${r.row}: ${this.codeOf(r.cells) || String(r.cells[0]).trim() ? [r.cells[0], r.cells[1], r.cells[3], r.cells[6], r.cells[7]].join(' | ') : '--- ' + r.cells[1]}${this.sheet(r.tab).get(r.row, 63) ? ' [' + this.sheet(r.tab).get(r.row, 63) + ']' : ''}`);
    const cards = await this.page.evaluate(() => [...document.querySelectorAll('#boxes [data-id]')].map(el => (el.querySelector('.no') || {}).textContent + ' ' + (el.querySelector('.who b') || {}).textContent + ' [' + (el.querySelector('.st') || {}).textContent + ']' + ((el.querySelector('.chips') || {}).textContent ? ' {' + el.querySelector('.chips').textContent + '}' : '')).join('; ')).catch(() => '?');
    const c39 = this.p39 ? await this.p39.page.evaluate(() => [...document.querySelectorAll('#boxes [data-id]')].map(el => (el.querySelector('.no') || {}).textContent + ' ' + (el.querySelector('.who b') || {}).textContent + ' [' + (el.querySelector('.st') || {}).textContent + ']').join('; ')).catch(() => '?') : '';
    const s = await this.screen().catch(() => ({}));
    return `    ${did ? 'ran' : 'skipped'} · now ${new Date(this.now).toString().slice(4, 24)} · backend ${this.modeName()} · log ${this.deviceTab()} · auto ${this.O.autoSend ? 'on' : 'off'}${this.net.offline ? ' · OFFLINE' : ''}${this.parked.length ? ' · ' + this.parked.length + ' held' : ''}\n      cards: ${cards}${c39 ? '\n      v39 cards: ' + c39 : ''}\n      bar: ${JSON.stringify(s.bar)}${s.plan ? ' PLAN ' + JSON.stringify(s.planText.slice(0, 80)) : ''} notice: ${JSON.stringify((s.notice || '').slice(0, 110))}\n      ` + rows.slice(-16).join('\n      ');
  }
  // After every step: nothing twice, no error in the page.
  scan() {
    const all = this.allRows(), n = new Map();
    for (const r of all) { const c = this.codeOf(r.cells); if (c) n.set(c, (n.get(c) || 0) + 1); }
    for (const k of this.byCode.values()) { this.count('I2_twice'); if ((n.get(k.code) || 0) > 1 + k.newRowOK + k.officeCopies) this.viol(this.twice(k), `box ${k.code} (#${k.seq}${k.phone === 'v39' ? ' on the v39 phone' : ''}) is in the sheet ${n.get(k.code)} times (backend ${this.modeName()}): ${all.filter(r => this.codeOf(r.cells) === k.code).map(r => r.tab + ' row ' + r.row).join(', ')}`); }
    for (const [c, x] of n) if (/^OT/.test(c)) { this.count('I2_twice'); if (x > 1) this.viol('I2_twice', `another phone's row ${c} is in the sheet ${x} times`); }
    this.count('I0_page_error');
    for (const e of this.pageErrs.splice(0)) this.viol('I0_page_error', e);
  }
  // ...and no exception of the app's own code shown to the operator as if it were a message
  async lookNotice() {
    const n = await this.page.evaluate(() => { const el = document.querySelector('#notice'); return el && !el.hidden ? el.textContent : ''; }).catch(() => '');
    if (n !== this.lastNotice) { this.lastNotice = n; this.olderText(n); }
    if (/Cannot read prop|is not a function|is not defined|is not iterable|\bNaN\b|\[object Object\]|Infinity/.test(n)) this.viol('I0_page_error', 'a notice shows an exception of the app: ' + JSON.stringify(n.slice(0, 160)));
  }
}

/* ---------------- the generator: a weighted choice among the operations that make sense right now ---------------- */
async function gen(W, rng, st) {
  if (st.queue.length) return st.queue.shift();
  const O = W.O, pick = a => a[Math.floor(rng() * a.length)], int = (a, b) => a + Math.floor(rng() * (b - a + 1)), chance = p => rng() < p;
  const boxes = [...O.boxes.values()].filter(k => k.appId), today = boxes.filter(k => k.day === O.day && k.finished);
  const unsent = today.filter(k => !W.rowsOf(k.code).length), sent = today.filter(k => W.rowsOf(k.code).length), s = await W.screen().catch(() => ({}));
  const newBox = (o = {}) => {
    const r = rng(), b = ++st.b;
    const base = { op: 'box', b, kind: 'clean', trk: 'tba', photos: chance(0.2) ? 2 : 1 };
    if (o.kind) return Object.assign(base, o);
    if (r < 0.50) return base;
    if (r < 0.60) return Object.assign(base, { trk: 'vendor' });
    if (r < 0.66) return Object.assign(base, { trk: 'bol' });
    if (r < 0.72 && boxes.length) return Object.assign(base, { trk: 'dupBox', dup: pick(boxes).b });
    if (r < 0.80) return Object.assign(base, { trk: 'dupSheet', which: pick(['today', 'today', 'earlier', 'other']) });
    if (r < 0.86) return Object.assign(base, { kind: 'noWeight' });
    if (r < 0.91) return Object.assign(base, { kind: 'countUnsure', photos: 1 });
    if (r < 0.94) return Object.assign(base, { kind: 'watch' });
    if (r < 0.97) return Object.assign(base, { trk: 'none' });
    return Object.assign(base, { finish: false });
  };
  const typed = (k, field) => {
    const d = k.defects || new Set(), f = field || (d.has('noWeight') ? 'weight' : d.has('noTrack') || d.has('badTrack') ? 'tracking' : pick(['weight', 'weight', 'customer', 'tracking']));
    const n = ++st.typed;
    return { field: f, text: f === 'weight' ? String(41 + n % 50) : f === 'customer' ? `EDITED ${NAMES[n % NAMES.length]} ${n}` : chance(0.12) ? W.seedTrk[(W.deviceTab() || MAIN) + ':today'] : 'TBA9' + String(10000000000 + n * 7919 + W.cfg.seed % 1000).slice(0, 11) };
  };
  const arm = (match, fate, extra) => Object.assign({ op: 'arm', match, fate, n: 1 }, extra || {});
  const office = b => pick([{ op: 'officeRetype', b }, { op: 'officeClear', b }, { op: 'officeCut', b }, { op: 'officeCopy', b, whole: true }, { op: 'officeCopy', b, whole: false }, { op: 'officeDelete', b }, { op: 'officeMove', b, to: rng() }]);
  if (O.editing) {                                          // the finger is in a field: only what needs no tap can happen meanwhile
    const r = rng();
    if (r < 0.34) return { op: 'done' };
    if (r < 0.60) return { op: 'more', text: String(int(0, 9)), pause: pick([200, 800, 1600, 3000]) };
    if (r < 0.72) return { op: 'wait', ms: pick([1000, 3000, 31000]) };
    if (r < 0.80) return W.parked.length ? { op: 'release' } : { op: 'other', own: true };
    if (r < 0.86) return { op: 'offline', on: !W.net.offline };
    if (r < 0.92) return { op: 'reload' };
    return { op: 'wait', ms: 2500 };
  }
  // short stories that random single steps would rarely tell (each step is still its own operation, so shrinking cuts them up)
  if (chance(0.26) && O.current == null) {
    const t = Math.floor(rng() * 34), nb = () => ++st.b, lose = () => arm('append', chance(0.75) ? 'lose' : 'drop');
    const clean = b => ({ op: 'box', b, kind: 'clean', trk: pick(['tba', 'tba', 'vendor', 'bol']), photos: 1 });
    const weak = b => ({ op: 'box', b, kind: 'clean', trk: pick(['vendor', 'vendor', 'bol', 'tba']), photos: 1 });
    let q = [], b2 = 0;
    if (t === 0) { const b = nb(); q = [arm('claude', 'park'), clean(b), Object.assign({ op: 'begin', b }, typed({}, 'weight')), { op: 'release' }, { op: 'wait', ms: pick([1000, 3000]) }, { op: 'done' }]; }
    else if (t === 1) { q = [lose(), clean(nb()), { op: 'wait', ms: 31000 }]; }
    else if (t === 2) { q = [lose(), clean(nb()), pick([{ op: 'officeDelete', last: true }, { op: 'officeInsert', pos: rng() }, { op: 'officeDelete', pos: rng() }]), { op: 'wait', ms: 31000 }]; }
    else if (t === 3) { q = [lose(), weak(nb()), { op: 'moveTab' }, { op: 'wait', ms: 31000 }]; }   // (a weak tracking: only its code finds it in the other log)
    else if (t === 4) { q = [arm('append', 'park', { then: pick(['lose', 'answer', 'drop']), exec: pick(['now', 'late']) }), clean(nb()), { op: 'reload' }]; }
    else if (t === 5) { q = [{ op: 'second' }, arm('append', 'park', { then: pick(['lose', 'answer']), exec: pick(['now', 'late']) }), clean(nb()), { op: 'takeover' }]; }
    else if (t === 6) { const b = nb(); q = [{ op: 'box', b, kind: 'clean', trk: 'tba', photos: 1 }, { op: 'other', own: chance(0.7), dup: b, pics: chance(0.4) }, { op: 'box', b: (b2 = nb()), kind: 'clean', trk: 'dupBox', dup: b, photos: 1 }, { op: 'looksGood', b: b2 }, { op: 'cardSend', b: b2 }, { op: 'plan', choice: pick(['mark', 'mark', 'skip', 'cancel']) }]; }
    else if (t === 7) { q = [arm('append', 'busy', { n: 3 }), clean(nb()), clean(nb()), clean(nb()), clean(nb())]; }
    else if (t === 8) { q = [{ op: 'offline', on: true }, clean(nb()), clean(nb()), { op: 'midnight' }, { op: 'offline', on: false }]; }
    else if (t === 9) { const b = nb(); q = [arm('claude', 'park'), { op: 'box', b, kind: 'countUnsure', trk: 'tba', photos: 1 }, { op: 'release' }, { op: 'count', b, taps: int(1, 3), gap: pick([300, 900, 1800]) }]; }
    else if (t === 10) { const b = nb(); q = [arm('append', 'park', { then: 'answer', exec: pick(['now', 'late']) }), clean(b), Object.assign({ op: 'edit', b }, typed({}, 'weight')), { op: 'release' }]; }
    else if (t === 11) { const b = nb(); q = [{ op: 'auto', on: false }, clean(b), Object.assign({ op: 'edit', b }, typed({})), pick([{ op: 'bar' }, { op: 'cardSend', b }]), { op: 'auto', on: true }]; }
    else if (t === 12) { const a = nb(); q = [{ op: 'box', b: a, kind: 'clean', trk: 'vendor', photos: 1 }, { op: 'officeDelete', b: a }, lose(), { op: 'box', b: nb(), kind: 'clean', trk: 'vendor', photos: 1 }, { op: 'wait', ms: 31000 }]; }
    else if (t === 13) { const b = nb(); q = [{ op: 'other', own: true }, { op: 'box', b, kind: 'clean', trk: 'dupSheet', which: 'today', photos: 1 }, { op: 'wait', ms: 31000 }, { op: 'looksGood', b }, { op: 'cardSend', b }, { op: 'plan', choice: pick(['mark', 'mark', 'skip', 'cancel']) }]; }
    else if (t === 14) { const b = nb(); q = [{ op: 'auto', on: false }, clean(b), lose(), { op: 'cardSend', b }, pick([{ op: 'moveTab' }, { op: 'evict' }, { op: 'reload' }]), { op: 'cardSend', b, confirm: chance(0.5) }, { op: 'auto', on: true }]; }
    else if (t === 15) { const a = nb(), b = nb(); q = [arm('append', 'park', { then: 'answer', exec: pick(['now', 'late']) }), clean(a), { op: 'box', b, kind: 'countUnsure', trk: 'tba', photos: 1 }, { op: 'count', b, taps: int(2, 3), gap: pick([300, 900, 1800]), release: 0 }]; }
    else if (t === 17) { const a = nb(), b = nb(); q = [clean(a), clean(b), { op: 'officeDelete', b: a }, Object.assign({ op: 'edit', b: a }, typed({}, pick(['weight', 'customer']))), pick([{ op: 'heal' }, { op: 'bar' }, { op: 'wait', ms: 31000 }])]; }
    else if (t === 16) { const b = nb(), c = nb(); q = [{ op: 'box', b, kind: 'countUnsure', trk: 'tba', photos: 1 }, arm('claude', 'park'), clean(c), { op: 'count', b, taps: int(2, 3), gap: pick([300, 900, 1800]), release: 0 }]; }
    // round 8: lost answers of each kind, the office between a send and its retry, version switches, twins, the v39 phone
    else if (t === 18) { const b = nb(); q = [lose(), clean(b), office(b), { op: 'wait', ms: 31000 }, { op: 'resolve', b }]; }   // (stage-1 lost_answer_typed_over and kin)
    else if (t === 19) { const b = nb(); q = [clean(b), { op: 'wait', ms: 3000 }, arm('append', 'lose', { when: pick(['again', 'gone', 'twoRows', 'dupes']) }), pick([{ op: 'officeCopy', b, whole: true }, { op: 'officeClear', b }, { op: 'officeDelete', b }]), { op: 'resolve', b }, { op: 'wait', ms: 31000 }]; }
    else if (t === 20) { const b = nb(); q = [{ op: 'deploy', to: 'v10' }, lose(), { op: 'box', b, kind: 'clean', trk: pick(['vendor', 'bol', 'tba']), photos: 1 }, { op: 'wait', ms: 31000 }, pick([{ op: 'deploy', to: 'v11' }, { op: 'evict' }]), { op: 'wait', ms: 31000 }, { op: 'resolve', b }]; }   // (wait_lost_send, wait_mark_edit)
    else if (t === 21) { const a = nb(), b = nb(); q = [clean(a), { op: 'wait', ms: 3000 }, { op: 'deploy', to: 'v10' }, { op: 'officeClear', last: true }, { op: 'box', b, kind: 'clean', trk: 'tba', photos: 2 }, { op: 'deploy', to: 'v11' }, { op: 'deploy', to: 'setup' }, { op: 'wait', ms: 65000 }, { op: 'resolve', b: a }, { op: 'resolve', b }]; }   // (rollback_stuck)
    else if (t === 22) { const b = nb(); q = [clean(b), { op: 'wait', ms: 3000 }, { op: 'officeCopy', b, whole: chance(0.7) }, { op: 'wait', ms: 31000 }, { op: 'resolve', b }]; }   // (dup_keep_twins, TWINS)
    else if (t === 23) { const a = nb(), b = nb(); q = [{ op: 'deploy', to: pick(['v10', 'v11off']) }, { op: 'box', b: a, kind: 'clean', trk: 'vendor', photos: 1 }, { op: 'box', b, kind: 'clean', trk: 'vendor', photos: 1 }, { op: 'officeCopy', b: a, whole: false }, { op: 'deploy', to: 'v11' }, { op: 'deploy', to: 'setup' }, { op: 'wait', ms: 65000 }, { op: 'resolve', b: a }]; }   // (wait_twins)
    else if (t === 24) { const n = ++st.v39; q = [{ op: 'p39' }, arm('append', 'lose', { who: 'v39' }), { op: 'v39box', n, trk: pick(['tba', 'vendor']) }, pick([{ op: 'officeDelete', v39: n }, { op: 'officeClear', v39: n }]), { op: 'wait', ms: 31000 }, { op: 'v39reload' }]; }   // (v39_gone)
    else if (t === 25) { const n = ++st.v39, b = nb(); q = [{ op: 'p39' }, { op: 'v39box', n, trk: 'tba' }, { op: 'box', b, kind: 'clean', trk: 'dup39', dup: n, photos: 1 }, { op: 'cardSend', b }, { op: 'plan', choice: pick(['mark', 'skip']) }]; }
    else if (t === 26) { const b = nb(); q = [{ op: 'deploy', to: pick(['v10', 'v11off']) }, clean(b), { op: 'wait', ms: 3000 }, { op: 'deploy', to: 'v11' }, { op: 'deploy', to: 'setup' }, lose(), clean(nb()), { op: 'wait', ms: 65000 }, { op: 'resolve', b }]; }
    else if (t === 27) { const b = nb(); q = [{ op: 'deploy', to: pick(['v10', 'v11off']) }, lose(), { op: 'box', b, kind: 'clean', trk: 'tba', photos: 1 }, { op: 'evict' }, Object.assign({ op: 'edit', b }, typed({}, 'weight')), pick([{ op: 'wait', ms: 3000 }, { op: 'wait', ms: 31000 }]), { op: 'cardSend', b }, { op: 'plan', choice: 'mark' }]; }   // (wait_mark_edit; the operator taps Send before or after the next sheet check)
    else if (t === 28) { const b = nb(); q = [lose(), weak(b), { op: 'moveTab' }, { op: 'wait', ms: 31000 }, { op: 'moveTab' }, { op: 'wait', ms: 31000 }]; }   // (otherlog and back)
    else if (t === 29 || t === 30) {                                                       // the office edits rows while a write by code is on its way
      const b = nb(), held = arm(t === 29 ? 'photosId' : pick(['updateId', 'claim', 'append']), 'park', { then: pick(['answer', 'answer', 'lose']), exec: pick(['late', 'late', 'now']) });
      const hand = pick([{ op: 'officeInsert', pos: 0 }, { op: 'officeDelete', pos: 0 }, { op: 'officeMove', b, to: 0 }, { op: 'officeInsert', b }, { op: 'officeDelete', pos: rng() }]);
      q = t === 29 ? [held, clean(b), hand, { op: 'release' }, { op: 'wait', ms: 3000 }] : [clean(b), { op: 'wait', ms: 3000 }, held, Object.assign({ op: 'edit', b }, typed({}, 'weight')), { op: 'bar' }, hand, { op: 'release' }];
    }
    else if (t === 31) { const b = nb(); q = [{ op: 'deploy', to: pick(['v10', 'v11off']) }, { op: 'box', b, kind: 'clean', trk: 'tba', photos: 2 }, { op: 'wait', ms: 3000 }, { op: 'deploy', to: 'v11' }, { op: 'deploy', to: 'setup' }, { op: 'otherClaim', b }, { op: 'wait', ms: 65000 }, { op: 'resolve', b }]; }   // (wait_taken)
    else if (t === 32) { const b = nb(); q = [lose(), { op: 'box', b, kind: 'clean', trk: pick(['tba', 'vendor']), photos: 2 }, { op: 'officeRetype', b }, { op: 'wait', ms: 31000 }, { op: 'wait', ms: 31000 }]; }   // (lost_answer_typed_over)
    else { const b = nb(); q = [{ op: 'box', b, kind: 'noWeight', trk: 'tba', photos: 1 }, Object.assign({ op: 'begin', b }, { field: 'weight', text: '1' }), { op: 'more', text: '2', pause: pick([800, 2500, 4000]) }, { op: 'done' }]; }
    st.queue = q.slice(1); return q[0];
  }
  const c = [], add = (w, o) => { if (w > 0) c.push([w, o]); };
  add(O.current == null && st.b < 280 ? 26 : 0, () => newBox());
  add(O.current != null ? 40 : 0, () => ({ op: 'finish' }));
  add(4, () => ({ op: 'auto', on: !O.autoSend }));
  add(s.mode ? 6 : 0, () => ({ op: 'bar', confirm: chance(0.6) }));
  add(unsent.length ? 6 : 0, () => ({ op: 'cardSend', b: pick(unsent).b, confirm: chance(0.6) }));
  add(today.some(k => k.defects.size && !k.okTapped) ? 6 : 0, () => ({ op: 'looksGood', b: pick(today.filter(k => k.defects.size && !k.okTapped)).b }));
  add(unsent.length ? 3 : 0, () => ({ op: 'looksGood', b: pick(unsent).b }));
  add(unsent.length ? 1.5 : 0, () => ({ op: 'resend', b: pick(unsent).b, confirm: chance(0.7) }));
  add(today.length ? 4 : 0, () => ({ op: 'resolve', b: pick(today).b }));
  add(s.plan ? 34 : 0, () => ({ op: 'plan', choice: pick(['mark', 'mark', 'skip', 'cancel']) }));
  add(today.length ? 8 : 0, () => { const k = chance(0.6) && unsent.length ? pick(unsent) : pick(today); return Object.assign({ op: 'edit', b: k.b }, typed(k)); });
  add(today.length ? 5 : 0, () => { const k = chance(0.7) && unsent.length ? pick(unsent) : pick(today), t = typed(k); return { op: 'begin', b: k.b, field: t.field, text: t.field === 'weight' ? t.text.slice(0, 1) : t.text.slice(0, 5), pause: pick([200, 800, 1600, 3000]) }; });
  add(today.length ? 4 : 0, () => ({ op: 'count', b: (chance(0.6) && unsent.length ? pick(unsent) : pick(today)).b, taps: int(1, 3), gap: pick([300, 900, 1800, 2600]), release: W.parked.length && chance(0.6) ? 0 : undefined }));
  add(today.length ? 2 : 0, () => ({ op: 'note', b: pick(today).b, text: pick(['fragile', 'two parcels', 'opened']) }));
  add(W.net.offline ? 10 : 4, () => ({ op: 'offline', on: !W.net.offline }));
  add(10, () => { const r = rng(); return r < 0.25 ? arm('append', 'lose') : r < 0.35 ? arm('append', 'lose', { when: pick(['placed', 'again', 'gone', 'twoRows', 'elsewhere', 'dupes']) }) : r < 0.45 ? arm('append', 'drop') : r < 0.55 ? arm('append', 'busy', { n: int(1, 3) }) : r < 0.67 ? arm('append', 'park', { then: pick(['answer', 'lose', 'drop']), exec: pick(['now', 'late']) }) : r < 0.75 ? arm(pick(['photosId', 'updateId', 'claim', 'locate']), pick(['lose', 'drop', 'busy', 'park']), { then: pick(['answer', 'lose']), exec: pick(['late', 'now']) }) : r < 0.83 ? arm('dayRows', pick(['drop', 'park']), { then: pick(['answer', 'drop']) }) : r < 0.93 ? arm('any', 'drop', { n: int(1, 3) }) : arm('claude', 'park'); });
  add(W.parked.length ? 10 : 0, () => ({ op: 'release' }));
  add(4, () => ({ op: 'reload' }));
  add(8, () => ({ op: 'wait', ms: pick([3000, 31000, 31000, 65000, 200000]) }));
  add(3, () => ({ op: 'moveTab' }));
  add(W.deviceTab() === MARC ? 3 : 0.5, () => ({ op: 'logs', on: W.be.props.get('LOGS') !== MARC }));
  add(W.deviceTab() === MARC ? 3 : 0.3, () => ({ op: 'tabFull', on: !W.full }));
  add(2.5, () => ({ op: 'deploy', to: W.ver === 'v10' ? 'v11' : W.mode() === 'ids' ? 'v10' : pick(['setup', 'setup', 'v10']) }));
  add(5, () => ({ op: 'other', own: chance(0.75), dup: chance(0.3) && boxes.length ? pick(boxes).b : undefined, pics: chance(0.3) }));
  add(2, () => ({ op: 'officeInsert', pos: rng(), tab: chance(0.8) ? 'own' : 'other' }));
  add(2.5, () => chance(0.4) && boxes.length ? { op: 'officeDelete', b: pick(boxes).b } : { op: 'officeDelete', pos: rng(), last: chance(0.4) });
  add(2, () => chance(0.5) && boxes.length ? { op: 'officeEdit', b: pick(boxes).b, field: pick(['weight', 'customer']), n: int(1, 40) } : { op: 'officeEdit', pos: rng(), field: pick(['weight', 'customer']), n: int(1, 40) });
  add(sent.length ? 4 : 0, () => office(pick(sent).b));
  add(1, () => ({ op: 'officeSort', whole: chance(0.5) }));
  add(W.mode() === 'ids' && boxes.length ? 0.8 : 0, () => ({ op: 'otherClaim', b: pick(boxes).b }));
  add(1, () => ({ op: 'evict' }));
  add(W.pages.length < 2 ? 2 : 0, () => ({ op: 'second' }));
  add(W.pages.length > 1 ? 4 : 0, () => ({ op: 'takeover' }));
  add(O.midnights < 2 ? 1.2 : 0, () => ({ op: 'midnight' }));
  add(!W.p39 ? 0.8 : 0, () => ({ op: 'p39' }));
  add(W.p39 ? 5 : 0, () => ({ op: 'v39box', n: ++st.v39, trk: pick(['tba', 'tba', 'vendor', 'dup']), dup: boxes.length ? pick(boxes).b : undefined }));
  add(W.p39 ? 3 : 0, () => arm(pick(['append', 'append', 'photos', 'dayRows']), pick(['lose', 'drop', 'lose']), { who: 'v39' }));
  add(W.p39 ? 1 : 0, () => ({ op: 'v39reload' }));
  add(W.p39 && W.p39.boxes.size ? 1.5 : 0, () => { const z = pick([...W.p39.boxes.values()]); return pick([{ op: 'officeDelete', v39: z.n }, { op: 'officeClear', v39: z.n }, { op: 'officeRetype', v39: z.n }]); });
  add(9, () => ({ op: 'heal' }));
  if (process.env.FUZZ_DEBUG_GEN) console.log('    weights ' + c.map(e => e[0]).join(','));
  let x = rng() * c.reduce((a, e) => a + e[0], 0);
  for (const [w, f] of c) { x -= w; if (x < 0) return f(); }
  return c[c.length - 1][1]();
}

/* ---------------- one run: a seed's own sequence, or a saved list replayed exactly ---------------- */
// cfg: { seed, backend, cacheKeep, steps, ops (replay), mute(inv) → true when a violation is counted but does not stop the run }
// → { ok, violation: {inv, msg, step}, ops, ran, skipped, evals, waived, trace, ms }
async function run(lab, cfg) {
  const W = new World(lab, cfg), t0 = Date.now(), ops = [], waived = [], st = { b: 0, typed: 0, v39: 0, queue: [] }, rng = mulberry32(cfg.seed);
  const mute = cfg.mute || (() => false);
  let violation = null, error = null;
  const check = () => { for (const v of W.viols.splice(0)) { if (mute(v.inv)) waived.push(v); else if (!violation) violation = v; } return !!violation; };
  try {
    await W.open();
    const n = cfg.ops ? cfg.ops.length : cfg.steps;
    for (let i = 0; i <= n && !violation; i++) {
      const o = i === n ? { op: 'heal' } : cfg.ops ? cfg.ops[i] : await gen(W, rng, st);       // every run ends healed
      W.step = i; if (i < n) ops.push(o);
      if (process.env.FUZZ_VERBOSE) console.log(`  [${i}] ${JSON.stringify(o)}`);
      const did = await W.exec(o);
      if (W.failed) throw W.failed;
      W.scan(); await W.lookNotice(); check();
      if (process.env.FUZZ_VERBOSE > 1) console.log(await W.dump(did));
    }
    if (process.env.FUZZ_VERBOSE) console.log(await W.dump(true));
  } catch (e) { error = e; }
  finally { await W.close(); }
  check();
  if (error && /request loop/.test(error.message) && (violation || waived.some(w => /^I5_loop/.test(w.inv)))) error = null;   // (the loop is the violation: the run ends there)
  return { ok: !violation && !error, violation, error, ops, ran: W.ran, skipped: W.skipped, evals: W.evals, waived, trace: sendTrace(W), deploys: W.deploys, startMode: W.startMode, ms: Date.now() - t0 };
}
// The run's fingerprint: the requests of the send path in order, and the sheet at the end. Two runs of one seed give the
// same one. (Reads and photo saves are left out: they run beside the sends, and which of two requests that do not wait
// for each other leaves first is the browser's own timing.)
function sendTrace(W) { return require('crypto').createHash('sha1').update(W.trace.filter(x => !/^(claude|warm|photos|photoGet|ping|watch|print|locate|dayRows)/.test(x)).join('\n') + JSON.stringify(W.be ? W.allRows().map(r => r.cells.slice(0, 8)) : [])).digest('hex').slice(0, 10); }
// Delta debugging: the shortest list of operations that still breaks the same invariant, replayed from scratch each time.
// (The same invariant family is enough — I2_twice_moved and I2_twice name one rule; the suffix only says what came before.)
const family = inv => String(inv).split('_').slice(0, 2).join('_');
async function shrink(lab, cfg, ops, inv, until) {
  let best = ops.slice(), tests = 0, last = inv;
  const fails = async list => { tests++; const r = await run(lab, Object.assign({}, cfg, { ops: list })); const ok = !!r.violation && family(r.violation.inv) === family(inv); if (ok) last = r.violation; return ok; };
  for (let n = 2; best.length > 1 && Date.now() < until;) {
    const size = Math.ceil(best.length / n); let cut = false;
    for (let i = 0; i < best.length && Date.now() < until; i += size) {
      const rest = best.slice(0, i).concat(best.slice(i + size));
      if (rest.length && await fails(rest)) { best = rest; n = Math.max(n - 1, 2); cut = true; break; }
    }
    if (!cut) { if (size <= 1) break; n = Math.min(best.length, n * 2); }
  }
  return { ops: best, tests, done: Date.now() < until, violation: typeof last === 'object' ? last : null };
}
module.exports = { NAME, KEY, REPO, INV, World, openLab, run, shrink, gen, mulberry32, HarnessError, T0, MAIN, MARC };
