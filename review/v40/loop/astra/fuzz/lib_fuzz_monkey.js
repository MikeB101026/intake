// Helpers for tests/v40_fuzz_monkey.js (not a test itself): the UI MONKEY invariant fuzzer.
//
// What is here
//   WORLD    the backend the app talks to, one of
//              fake   tests/h.js's default fake (its defaultReply, taken from h.js at run time): a v10-like backend, so
//                     app v40 is in WAIT mode there (it only appends);
//              ids    backend/Code.gs itself (lib_g6.loadBackend) with box codes on (ID_READY) — the main case;
//              off    backend/Code.gs deployed without setup() (no ID_READY): WAIT;
//              v10    the live backend v10 (git 258f790 through lib_g6.v10src): WAIT;
//            and the backend can be switched mid-run (deploy v11, run setup(), roll back to v10, deploy again) on the
//            same sheet, Drive, cache and script properties. Besides the sheet requests it answers what the backend
//            cannot here: a fake Claude that answers from the photo it is sent. Every request passes through it, so it
//            is also the ground truth of what was written, printed and uploaded, by which request. It can hold requests
//            (op kinds or all), drop them (offline) or lose their answers (lossy). The office (hand edits: insert,
//            delete, clear, edit, retype, type a new row, copy, drag, cut, cut A:G, sort, an insert at the very moment
//            of a write) and another phone (its own device code: appends, photo saves) act on the same sheet.
//   TRUTH    who really owns each sheet row: the harness keeps it beside the sheet's row objects (a WeakMap the app and
//            the backend cannot see), set when a row is appended (from the request and the answer), typed by the
//            office or another phone, and carried along by every hand edit the harness itself makes (a dragged row
//            keeps its owner, cut A:G moves the owner with the cells, a cleared row has none). Drive files are told
//            apart by their bytes (every test photo has its own size).
//   SESSION  the real app in Chromium (h.js start) on Playwright's fake clock, paused: time moves only when the harness
//            moves it, so timers fire at the same instant in every run. Math.random and crypto.getRandomValues are
//            seeded per page load.
//   MODEL    the oracle: what the harness itself did (which photo it gave, what it typed where, which button it tapped
//            how often, which setting it switched) and the TRUTH. It never reads the app's idea of a box to decide what
//            is right; the app's storage (IndexedDB, read by a second connection), its DOM (what the operator sees) and
//            the WORLD are what is compared against it. Nothing of the model is written into the app or the backend.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module'), cp = require('child_process'), crypto = require('crypto');
const KEY = 'monkey', NAME = 'v40_fuzz_' + KEY;
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const G6 = require('./lib_g6.js');

// tests/h.js, with its default fake backend's reply function handed out too (h.js keeps it private).
function loadH() {
  const file = path.join(__dirname, 'h.js');
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(fs.readFileSync(file, 'utf8') + '\nmodule.exports.defaultReply = defaultReply; module.exports.duplicateError = duplicateError;\n', file);
  return m.exports;
}
const H = loadH();
// Old sources from git (the live v10 backend, app v39): REPO first; a private copy (no .git) falls back to the lab.
const GITS = [REPO, path.resolve(__dirname, '..'), 'C:\\Users\\wildr\\SideProjects\\fable-fuzz'];
const gitCache = new Map();
function gitShow(spec) {
  if (gitCache.has(spec)) return gitCache.get(spec);
  for (const d of GITS) { try { const s = cp.execFileSync('git', ['-C', d, 'show', spec], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); gitCache.set(spec, s); return s; } catch (e) {} }
  throw new Error('git show ' + spec + ' failed');
}
const v10src = () => gitShow('258f790:backend/Code.gs');
const v39html = () => gitShow('3f893b5:index.html');

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
class Violation extends Error {
  constructor(inv, sig, detail) { super(`${inv} ${detail}`); this.inv = inv; this.sig = inv + ':' + sig; this.detail = detail; }
}
class HarnessError extends Error {}

/* ================= time ================= */
const pad = n => String(n).padStart(2, '0');
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const capsDate = k => { const [y, m, d] = k.split('-'); return `${d} ${MON[+m - 1]} ${y}`; };
const shownDayOf = s => { const m = String(s || '').match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/); if (!m) return ''; const i = MONS.findIndex(x => x.toUpperCase() === m[2].toUpperCase()); return i < 0 ? '' : `${m[3]}-${pad(i + 1)}-${pad(+m[1])}`; };
const T0 = new Date(2026, 11, 7, 10, 0, 0).getTime();      // the fake "now" every run starts at: Mon 7 Dec 2026, 10:00
const DAY = 86400000;

/* ================= photos: every test photo has its own size, so its bytes can be told apart anywhere ================= */
// label i: (400 + 4·(i mod 8)) × (100 + 4·⌊i/8⌋); inside j: (400 + 4·(j mod 8)) × (300 + 4·⌊j/8⌋). Nothing is over 512 px,
// so the app never scales one down: the same size arrives at the fake Claude and at the fake Drive.
const labelKey = i => ({ w: 400 + 4 * (i % 8), h: 100 + 4 * Math.floor(i / 8) });
const insideKey = j => ({ w: 400 + 4 * (j % 8), h: 300 + 4 * Math.floor(j / 8) });
const kstr = k => k.w + 'x' + k.h;
function keyInfo(w, h) {
  if (!(w >= 400 && w <= 428) || w % 4) return { kind: 'cam' };
  const a = (w - 400) / 4;
  if (h >= 100 && h < 280 && h % 4 === 0) return { kind: 'label', i: (h - 100) / 4 * 8 + a };
  if (h >= 300 && h <= 512 && h % 4 === 0) return { kind: 'inside', j: (h - 300) / 4 * 8 + a };
  return { kind: 'cam' };
}
function jpegDims(buf) {
  let o = 2;
  while (o + 8 < buf.length) {
    if (buf[o] !== 0xFF) { o++; continue; }
    const m = buf[o + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: buf.readUInt16BE(o + 5), w: buf.readUInt16BE(o + 7) };
    o += 2 + buf.readUInt16BE(o + 2);
  }
  return null;
}
const b64Key = b64 => { const d = jpegDims(Buffer.from(String(b64 || '').slice(0, 4096), 'base64')); return d ? kstr(d) : '?'; };
const bytesKey = bytes => { const d = jpegDims(Buffer.from(Array.from(bytes.slice(0, 4096), b => (b + 256) % 256))); return d ? kstr(d) : '?'; };
const FIRST = ['JOHN', 'MARY', 'PETER', 'ANNA', 'CARLOS', 'DWAYNE', 'SHANICE', 'OLIVIA', 'KEVIN', 'TANYA', 'MARCUS', 'INGRID', 'RUPERT', 'YOLANDA', 'DESMOND', 'FELICIA'];
const LAST = ['SMITH', 'JONES', 'ROLLE', 'FERGUSON', 'KNOWLES', 'BETHEL', 'STUART', 'MOXEY', 'PINDER', 'ALBURY', 'SAWYER', 'CURRY', 'LOWE', 'MALONE', 'RUSSELL', 'THOMPSON', 'BAIN', 'DEAN', 'NEWBOLD', 'HANNA', 'MAJOR', 'WELLS', 'COOPER'];
const NOUN = ['SHOE', 'SOCK', 'LAMP', 'MUG', 'FAN', 'HAT', 'TOWEL', 'CUP', 'BAG', 'CHARGER', 'BLENDER', 'KETTLE', 'RADIO'];
const ADJ = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIET'];
// What label i says. Label 3 has no weight printed (its box waits on Check); label 7 is a name on the watch list.
function labelOf(i) {
  const ups = i % 2 === 0;
  return { customer: i === 7 ? 'WANDA WATCHED' : `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + 3) % LAST.length]}`,
    tracking: ups ? '1ZA1B2C3' + String(1000000000 + i * 104729) : 'TBA' + String(100000000000 + i * 7919),
    weight: i === 3 ? '' : String(2 + (i % 17)), shipper: ups ? `DOCK ${i} SUPPLY, 12 PIER RD, MIAMI, FL 33166` : 'AMAZON' };
}
const itemOf = j => `${ADJ[j % ADJ.length]} ${NOUN[(j * 3 + 1) % NOUN.length]} ${j}`;
const WATCH = ['WANDA WATCHED (HOLD FOR CUSTOMS)'];
const pool = new Map();                                  // 'WxH' -> Buffer (made once per process, in a page)
async function ensurePool(page, keys) {
  const need = keys.filter(k => !pool.has(kstr(k)));
  if (!need.length) return;
  const out = await page.evaluate(async list => {
    const res = [];
    for (const k of list) {
      const c = document.createElement('canvas'); c.width = k.w; c.height = k.h; const g = c.getContext('2d');
      g.fillStyle = k.h < 280 ? '#f4f1e6' : '#c9a36b'; g.fillRect(0, 0, k.w, k.h); g.fillStyle = '#000'; g.font = '40px sans-serif'; g.fillText(k.w + 'x' + k.h, 20, k.h / 2);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
      const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      res.push(btoa(s));
    }
    return res;
  }, need);
  need.forEach((k, i) => pool.set(kstr(k), Buffer.from(out[i], 'base64')));
}
// The phone gets labels 24..55 and insides 24..189 from the harness; the other phone's photos are labels 56..63 and
// insides 190..199 (so a photo's bytes always say whose it is).
const SEED_LABELS = 24, SEED_INSIDES = 24, MAX_LABELS = 56, MAX_INSIDES = 190, OTHER_LABELS = [56, 64], OTHER_INSIDES = [190, 200];
const POOL_LABELS = 64, POOL_INSIDES = 200;

/* ================= the fake Claude (lib_g1's, answering from the size of each photo) ================= */
function claudeAnswer(body) {
  const p = String(body.prompt || ''), ids = (body.images || []).map(b64 => { const d = jpegDims(Buffer.from(String(b64).slice(0, 4096), 'base64')); return d ? keyInfo(d.w, d.h) : { kind: 'cam' }; });
  const isLab = x => x.kind === 'label', item = x => x.kind === 'inside' ? itemOf(x.j) : 'CAMERA ITEM';
  const lab = x => x && isLab(x) ? labelOf(x.i) : {};
  let out = {};
  if (p.startsWith('This photo was taken while logging ONE package')) out = { kind: isLab(ids[0] || {}) ? 'label' : 'inside', trk5: '', box: null };
  else if (/^These \d+ photos are all of ONE package/.test(p)) out = ids.map((x, i) => ({ n: i + 1, kind: isLab(x) ? 'label' : 'inside', trk5: '', box: null }));
  else if (/^Read (this photo|these \d+ photos) of the OUTSIDE/.test(p)) { const L = lab(ids.find(isLab)); out = { customer: L.customer || '', tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', shipper: L.shipper || '', invoice: false, label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] }; }
  else if (p.startsWith('This is a shipping label or a bill of lading')) { const L = lab(ids[0]); out = { tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', sure: true }; }
  else if (p.startsWith('This ONE photo shows something that was INSIDE')) out = { items: [{ item: item(ids[0] || {}), qty: 1 }], slip: false, invoice: false, flags: [] };
  else if (p.startsWith('The images are the INSIDE photos of ONE package')) {
    let arr = []; try { arr = JSON.parse(p.split('\n')[1]); } catch (e) {}
    const c = []; for (const e of arr) for (const it of e.items || []) { const h = c.find(o => o.item === it.item); if (h) h.photos.push(e.n); else c.push({ item: it.item, qty: 1, photos: [e.n] }); }
    out = { contents: c, flags: [] };
  } else if (/^Read these \d+ photos of ONE package/.test(p)) {
    const L = lab(ids.find(isLab)), c = [];
    ids.forEach((x, i) => { if (isLab(x)) return; const name = item(x); const h = c.find(o => o.item === name); if (h) h.photos.push(i + 1); else c.push({ item: name, qty: 1, photos: [i + 1] }); });
    out = { customer: L.customer || '', tracking: L.tracking || '', weight_printed: L.weight || '', weight_unit: 'lb', shipper: L.shipper || '', invoice: false, label_photo: 1, label_box: null, contents: c, flags: [], badges: [] };
  } else if (/^These \d+ photos show more of what was INSIDE/.test(p)) out = { contents: ids.map((x, i) => ({ item: item(x), qty: 1, photos: [i + 1] })), flags: [] };
  return { text: JSON.stringify(out) };
}

/* ================= keys the backend compares by (Code.gs cellKey_ / dupKey_, restated) ================= */
const capsS = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
const alnum = s => capsS(s).replace(/[^A-Z0-9]/g, '');
const cellKey = (v, i) => i === 2 ? String(parseInt(v, 10) || 1) : i === 5 ? (/INVOICE INCLUDED/i.test(String(v == null ? '' : v)) ? 'Y' : 'N') : alnum(v);
const keyOf7 = c => (c || []).slice(0, 7).map((v, i) => cellKey(v, i)).join('\u0001');
const idPart = s => String(s || '').split('.')[0];
const devTag = id => crypto.createHash('sha256').update(id || 'main', 'utf8').digest('hex').slice(0, 4);
const isEmpty7 = c => (c || []).slice(0, 7).every(v => !String(v == null ? '' : v).trim());

/* ================= WORLD ================= */
const MAIN = 'MAIN LOG (MBS)', MARC = 'MARC';
const WRITES = new Set(['append', 'update', 'photos', 'photosId', 'updateId', 'claim', 'printAdd', 'setTab', 'unlink', 'pairApprove']);
const SHEET_WRITES = /^(append|update|photos|photosId|updateId|claim)$/;
// Who owns a row: { kind: 'own' | 'other' | 'typed' | 'sep' | 'empty', box (the box id it is the row of; typed rows the
// office typed for a box it knows, e.g. retyped after deleting it by mistake), n (a typed row's number), copy }.
const ownerId = o => !o ? 'none' : o.box ? o.box : o.kind === 'typed' ? 'typed:' + o.n : o.kind;
function baseWorld(kind) {
  const w = {
    kind, net: 'on', hold: null, pauseAll: false, held: [], inflight: 0, seq: 0, step: -1,
    log: [], placed: new Map(), prints: [], own: new WeakMap(), otherKeys: new Map(), typedN: 0, onRequest: null, onDone: null, now: null,
    pickRace: null, notes: [],
  };
  w.release = () => { for (const h of w.held.splice(0)) h.res(); };
  w.kill = () => { for (const h of w.held.splice(0)) { h.e.dead = true; h.res(); } };   // the page that asked is gone
  w.busy = () => w.inflight - w.held.length;
  w.owner = obj => w.own.get(obj) || null;
  w.setOwner = (obj, o) => { if (obj) w.own.set(obj, o); };
  w.backend = async (op, body) => {
    const e = { n: ++w.seq, op, step: w.step, out: 'pending', at: w.now ? w.now() : 0, mode: w.mode, app: w.app || 'v40' }; w.log.push(e); w.inflight++;
    try {
      if (w.onRequest) w.onRequest(e, body);              // judged when the app asks, whatever becomes of the request
      if (w.pauseAll || (w.hold && (w.hold === 'all' || w.hold.includes(op)))) { e.held = true; await new Promise(res => w.held.push({ e, res })); e.held = false; }
      if (e.dead) { e.out = 'dead'; return 'ABORT'; }
      if (w.net === 'off' || (w.seedFilter && w.seedFilter(op, body))) { e.out = 'offline'; return 'ABORT'; }
      const pre = SHEET_WRITES.test(op) ? w.snapRows() : null;
      e.pre = pre;
      const reply = w.answer(op, body, e);
      e.out = w.net === 'lossy' && WRITES.has(op) && !(reply && reply.error) ? 'lost' : reply && reply.error ? 'error' : 'ok';
      e.code = reply && reply.code || '';
      if (pre) { e.pre = pre; e.post = w.snapRows(); }
      if (process.env.FUZZ_TRACE && op !== 'claude') console.log(`    · ${e.n} ${op} step ${w.step}${e.race ? ' [' + e.race + ']' : ''} ${JSON.stringify(Object.assign({}, body, { token: undefined, photos: (body.photos || []).map(p => p.name), images: undefined, prompt: undefined })).slice(0, 220)} → ${e.out} ${JSON.stringify(reply).slice(0, 260)}`);
      if (w.onDone) w.onDone(e, body, reply);
      return e.out === 'lost' ? 'ABORT' : reply;
    } finally { w.inflight--; }
  };
  return w;
}
// ---- the h.js default fake (a v10-like backend: v40 is in WAIT mode on it) ----
function makeFakeWorld() {
  const w = baseWorld('fake');
  Object.assign(w, { mode: 'fake', fake: { tab: MAIN, rows: { [MAIN]: [], [MARC]: [] }, jobs: [], printSeen: 0, files: 0 }, drive: new Map(),
    devices: [{ id: 'a1a1a1a1a1a1', name: 'Chrome on Android', at: '1 DEC 2026 09:12', tab: MAIN }, { id: 'b2b2b2b2b2b2', name: 'Safari on iPhone', at: '3 DEC 2026 14:40', tab: MARC }],
    devTokens: new Map(), pair: null, pairN: 0, idsOn: () => false, myTab: () => MAIN });
  const tabOf = tok => tok === 'tok' ? MAIN : (w.devTokens.get(tok) || {}).tab || MAIN;
  const hex = (n, len) => (n.toString(16).repeat(len)).slice(0, len);
  w.tabOf = tabOf;
  w.rowsOf = tab => (w.fake.rows[tab] || []).map((obj, i) => ({ tab, r: i + 10, obj, ag: obj.separator ? ['', '', '', '', '', '', ''] : (obj.cells || []).slice(0, 7).map(v => String(v == null ? '' : v)), day: obj.day || '', links: (obj.pics || []).map(p => p.id), bk: '', sep: !!obj.separator }));
  w.snapRows = () => { const m = new Map(); for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) m.set(x.obj, { tab: x.tab, r: x.r, ag: x.ag, links: x.links.slice(), bk: '', day: x.day }); return m; };
  w.fileKey = id => (w.drive.get(id) || {}).key || '?';
  w.answer = (op, body, e) => {
    if (op === 'pairStart') { const n = ++w.pairN; w.pair = { code: String(100000 + n * 7919).slice(0, 6), id: hex(0xabc0 + n, 64), name: String(body.name || 'Unnamed device'), state: 'wait' }; return { code: w.pair.code, pairId: w.pair.id, ttl: 300 }; }
    if (op === 'pairPoll') {
      const p = w.pair; if (!p || p.id !== body.pairId) return { state: 'gone' };
      if (p.state !== 'ok') return { state: 'wait' };
      w.pair = null; const id = hex(0xd00 + w.pairN, 12), token = 'dev_' + id + '_' + hex(0x5ec0 + w.pairN, 64), tab = p.tab || MAIN;
      w.devTokens.set(token, { id, tab }); w.devices.push({ id, name: p.name, at: '7 DEC 2026 10:00', tab });
      return { state: 'ok', token, name: p.name, log: tab, tab };
    }
    const tok = String(body.token || '');
    if (!(tok === 'tok' || w.devTokens.has(tok))) return { error: 'Wrong access code.' };
    const tab = tabOf(tok); e.tab = tab;
    switch (op) {
      case 'claude': return claudeAnswer(body);
      case 'warm': return { ok: true };
      case 'watch': return { names: WATCH.slice() };
      case 'tabs': return { tabs: tab === MAIN ? [MAIN, MARC] : [tab], tab, mainTab: MAIN };
      case 'devices': return { devices: w.devices.filter(d => tab === MAIN || d.tab === tab).map(d => ({ id: d.id, name: d.name, at: d.at, log: d.tab, tab: d.tab })), self: (w.devTokens.get(tok) || {}).id || '', tab, mainTab: MAIN };
      case 'unlink': { const i = w.devices.findIndex(d => d.id === String(body.id)); if (i < 0) return { error: 'Unknown device.' }; const d = w.devices.splice(i, 1)[0]; for (const [t, v] of w.devTokens) if (v.id === d.id) w.devTokens.delete(t); return { ok: true }; }
      case 'setTab': { const d = w.devices.find(x => x.id === String(body.id)); if (tab !== MAIN) return { error: 'Only a device of ' + MAIN + ' can change which log a device writes to.' }; if (!d) return { error: 'Unknown device.' }; d.tab = body.tab === MARC ? MARC : MAIN; for (const v of w.devTokens.values()) if (v.id === d.id) v.tab = d.tab; return { ok: true, tab: d.tab }; }
      case 'pairApprove': { const p = w.pair, code = String(body.code || '').replace(/\D/g, ''); if (!p || p.state !== 'wait' || p.code !== code) return { error: 'That number isn’t waiting to be linked (wrong, already used or expired). 4 tries left.' }; p.state = 'ok'; p.tab = body.tab === MARC ? MARC : MAIN; return { ok: true, name: p.name, log: p.tab, tab: p.tab }; }
      case 'photoGet': { const f = w.drive.get(String(body.id)); return f ? { b64: f.b64 } : { error: 'Not found (test).' }; }
      case 'locate': case 'photosId': case 'updateId': case 'claim': return { error: 'Unknown request.' };   // (v10: the new ops do not exist)
      case 'update': {                               // live v10 updateRow_ (h.js's fake has none)
        const an = v => String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''), up = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase();
        const r = (w.fake.rows[tab] || [])[+body.row - 10], c = body.cells || [];
        if (!r || r.separator || an(r.cells[1]) !== an(body.expectTracking)) return { error: 'Sheet row ' + body.row + ' no longer holds this box. Fix it by hand.' };
        const wt = c[3] === '' || c[3] == null || isNaN(Number(c[3])) ? String(c[3] || '') : String(Number(c[3]));
        r.cells = [up(c[0]), String(c[1] || ''), String(Number(c[2]) || 1), wt, up(c[4]), String(c[5] || ''), String(c[6] || '')];
        return { ok: true };
      }
    }
    // everything about the sheet and the label queue: tests/h.js's default fake (a linked device of MARC logs into MARC)
    const reply = H.defaultReply(Object.assign({}, body, { token: tab === MAIN ? 'tok' : 'dev_' + '0'.repeat(12) + '_' + '0'.repeat(64) }), w.fake);
    if (op === 'ping') Object.assign(reply, { model: 'm', fastModel: 'f', hasKey: true });
    if (op === 'append' && reply && reply.dupes) e.dupes = true;
    if (op === 'append' && reply && Array.isArray(reply.placed)) for (const p of reply.placed) {
      w.setOwner(w.fake.rows[tab][p.row - 10], { kind: 'own', box: p.id });
      w.placed.set(p.id, (w.placed.get(p.id) || []).concat({ tab, row: p.row, step: w.step }));
    }
    if (op === 'append' && reply && Array.isArray(reply.placed)) for (const r of w.fake.rows[tab]) if (r.separator && !w.own.has(r)) w.setOwner(r, { kind: 'sep' });
    if (op === 'photos' && reply && Array.isArray(reply.links)) reply.links.forEach((l, i) => { const id = (String(l.url).match(/\/d\/([\w-]{10,})/) || [])[1], ph = (body.photos || [])[i]; if (id && ph) w.drive.set(id, { b64: ph.b64, key: b64Key(ph.b64), tab }); });
    if (op === 'printAdd' && reply && reply.ok) w.prints.push({ name: body.name, piece: body.piece, copies: body.copies, step: w.step });
    return reply;
  };
  // ---- the office, by hand, on the fake's rows (row objects keep their owner) ----
  const rowsT = tab => w.fake.rows[tab];
  const blank = day => ({ day, cells: ['', '', '', '', '', '', ''], pics: [] });
  w.hand = {
    insertAbove(tab, r) { rowsT(tab).splice(r - 10, 0, blank('')); return true; },
    deleteRow(tab, r) { rowsT(tab).splice(r - 10, 1); return true; },
    clearRow(tab, r) { const x = rowsT(tab)[r - 10]; if (!x) return false; x.cells = ['', '', '', '', '', '', '']; w.setOwner(x, { kind: 'empty', was: ownerId(w.owner(x)) }); return true; },
    editCell(tab, r, col, v) { const x = rowsT(tab)[r - 10]; if (!x || x.separator) return false; x.cells = x.cells.slice(); x.cells[col - 1] = v; return true; },
    typeRow(tab, at, day, cells, owner) { const x = { day, cells: cells.slice(0, 7), pics: [] }; rowsT(tab).splice(at - 10, 0, x); w.setOwner(x, owner); return true; },
    copyRow(tab, from, to) { const x = rowsT(tab)[from - 10]; if (!x) return false; const c = { day: x.day, cells: x.cells.slice(), pics: (x.pics || []).map(p => Object.assign({}, p)) }; rowsT(tab).splice(to - 10, 0, c); w.setOwner(c, Object.assign({}, w.owner(x) || { kind: 'empty' }, { copy: true })); return true; },
    moveRow(tab, from, to) { const a = rowsT(tab); const [x] = a.splice(from - 10, 1); if (!x) return false; a.splice(to - 10, 0, x); return true; },
    cutCells(tab, from, to) { const a = rowsT(tab), x = a[from - 10], y = a[to - 10]; if (!x || !y || x.separator || y.separator || !isEmpty7(y.cells)) return false; y.cells = x.cells.slice(); y.day = x.day; x.cells = ['', '', '', '', '', '', '']; w.setOwner(y, w.owner(x)); w.setOwner(x, { kind: 'empty', was: ownerId(w.owner(x)) }); return true; },
    end(tab) { return 10 + rowsT(tab).length; },
  };
  return w;
}
// ---- backend/Code.gs itself (lib_g6), on one sheet / Drive / cache / properties through every switch of version ----
function makeGsWorld(mode, { device = null, other = null } = {}) {
  const w = baseWorld('gs');
  const props = { TAB: MAIN, LOGS: MARC, WATCH_RANGE: 'B9070:B9110', WATCH_START: '9070' };
  const load = (v, p) => {
    const be = v === 'v10' ? G6.loadBackend({ src: v10src(), props: p }) : G6.loadBackend({ props: p });
    if (v === 'off') be.props.delete('ID_READY');
    return be;
  };
  w.be = load(mode === 'v10' ? 'v10' : 'v11', Object.assign({}, props, mode === 'ids' ? { ID_READY: '1' } : {}));
  if (mode === 'off') w.be.props.delete('ID_READY');
  w.drive0 = w.be.drive; w.cache0 = w.be.ctx.CacheService; w.driveApp0 = w.be.ctx.DriveApp;
  w.mode = mode; w.ver = mode === 'v10' ? 'v10' : 'v11'; w.switches = [];
  w.harnessViolations = [];
  w.dev = device; w.other = other;
  w.idsOn = () => w.ver === 'v11' && w.be.props.get('ID_READY') === '1';
  const tokTab = new Map();
  w.tabOf = tok => {
    if (tok === 'tok') return MAIN;
    const m = String(tok).match(/^dev_([0-9a-f]{12})_/); if (!m) return MAIN;
    try { const r = JSON.parse(w.be.props.get('DEV_' + m[1]) || 'null'); return r && r.log && r.log !== MAIN ? r.log : MAIN; } catch (e) { return MAIN; }
  };
  w.myTab = () => w.tabOf(w.token || 'tok');
  w.sh = tab => w.be.ss.getSheetByName(tab);
  const linksOf = (sh, n) => { const o = []; for (let c = 48; c <= 62; c++) { const f = String(sh.get(n, c) || ''); const m = f.match(/\/d\/([\w-]{10,})/); if (m) o.push(m[1]); } return o; };
  w.rowsOf = tab => {
    const sh = w.sh(tab), out = []; if (!sh) return out;
    let sepDay = '';
    for (const r of [...sh.rows.keys()].sort((a, b) => a - b)) {
      if (r >= 9000 || r < 2) continue;
      const obj = sh.rows.get(r); if (!obj || !obj.size) continue;
      const row8 = sh.row(r), sep = !String(row8[0]).trim() && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(String(row8[1] || ''));
      if (sep) sepDay = shownDayOf(row8[1]);
      out.push({ tab, r, obj, ag: row8.slice(0, 7), day: tab === MAIN ? shownDayOf(row8[7]) : (sepDay || shownDayOf(row8[7])), links: linksOf(sh, r), bk: sh.id(r), sep });
    }
    return out;
  };
  w.snapRows = () => { const m = new Map(); for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) m.set(x.obj, { tab, r: x.r, ag: x.ag, links: x.links, bk: x.bk, day: x.day }); return m; };
  const keyCache = new Map();
  w.fileKey = id => { if (keyCache.has(id)) return keyCache.get(id); const f = w.drive0.files.get(id); const k = f ? bytesKey(f.bytes) : '?'; if (f) keyCache.set(id, k); return k; };
  w.driveHasKey = k => { for (const id of w.drive0.files.keys()) if (w.fileKey(id) === k) return true; return false; };
  // A Code.gs request, as the web app runs it. lib_g6's harness invariant (only the answered rows change) is kept: its
  // breach is this fuzzer's 'harness' violation (its own FAIL line is held back, so a muted run still reads PASS).
  w.call = body => {
    const log = console.log, n0 = w.be.violations.length, code0 = process.exitCode;
    console.log = (...a) => { if (!/^FAIL invariant/.test(String(a[0]))) log(...a); };
    let out;
    try { out = w.be.call(body); } finally { console.log = log; process.exitCode = code0; }
    for (const v of w.be.violations.slice(n0)) w.harnessViolations.push({ step: w.step, op: body.op, v });
    return out;
  };
  w.answer = (op, body, e) => {
    if (op === 'claude') return claudeAnswer(body);
    if (op === 'warm') return { ok: true };
    e.tab = w.tabOf(String(body.token || ''));
    // an office edit armed for "the very moment of a write" happens inside this request (between its read and its write)
    if (w.raceArm && SHEET_WRITES.test(op)) { const a = w.raceArm; w.raceArm = null; w.be.ss.beforeWrite = () => { try { a.fn(); e.race = a.what; w.notes.push({ step: w.step, what: a.what + ' during ' + op }); } catch (err) {} }; }
    const out = w.call(body);
    w.be.ss.beforeWrite = null;
    if (op === 'append' && out && out.dupes) e.dupes = true;
    if (op === 'append' && out && Array.isArray(out.placed)) for (const p of out.placed) {
      // (a box found again: its row was filled before this request — v10 and v11 without codes say so with no flag)
      if (p.again || [...(e.pre || new Map()).values()].some(x => x.tab === (out.tab || e.tab) && x.r === p.row && !isEmpty7(x.ag))) continue;
      const sh = w.sh(out.tab || e.tab); w.setOwner(sh.rows.get(p.row), { kind: body.token === (w.other && w.other.token) ? 'other' : 'own', box: p.id });
      w.placed.set(p.id, (w.placed.get(p.id) || []).concat({ tab: out.tab || e.tab, row: p.row, step: w.step }));
    }
    if (op === 'append') for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) if (x.sep && !w.own.has(x.obj)) w.setOwner(x.obj, { kind: 'sep' });
    if (op === 'printAdd' && out && out.ok) w.prints.push({ name: body.name, piece: body.piece, copies: body.copies, step: w.step });
    return out;
  };
  // ---- the backend is switched (same sheet, Drive, cache and properties): deploy v11, setup(), roll back to v10 ----
  w.switchTo = ver => {
    if (ver === 'setup') { if (w.ver !== 'v11') return false; const before = w.be.props.get('ID_READY'); try { w.be.setup(); } catch (e) {} w.switches.push({ step: w.step, to: 'setup', ok: w.be.props.get('ID_READY') === '1', was: before }); return true; }
    if (ver === w.ver) return false;
    const nb = load(ver, {}), old = w.be;
    nb.ss.sheets = old.ss.sheets; nb.ss.named = old.ss.named;
    for (const sh of nb.ss.sheets.values()) sh.ss = nb.ss;
    nb.sh = nb.ss.getSheetByName(MAIN);
    nb.props.clear(); for (const [k, v] of old.props) nb.props.set(k, v);
    nb.ctx.CacheService = w.cache0; nb.ctx.DriveApp = w.driveApp0;
    w.be = nb; w.ver = ver; w.switches.push({ step: w.step, to: ver });
    return true;
  };
  // ---- the office, by hand (lib_g6's hand edits; the harness carries each row's owner along) ----
  w.hand = {
    insertAbove(tab, r) { w.sh(tab).insertRowsBefore(r, 1); return true; },
    deleteRow(tab, r) { w.sh(tab).deleteRows(r, 1); return true; },
    clearRow(tab, r) { const sh = w.sh(tab), x = sh.rows.get(r); if (!x) return false; const was = w.owner(x); sh.clearCells(r, 1, 7); w.setOwner(x, { kind: 'empty', was: ownerId(was) }); return true; },
    editCell(tab, r, col, v) { const sh = w.sh(tab); if (!sh.rows.get(r)) return false; sh.ss.handEdits = (sh.ss.handEdits || 0) + 1; sh.set(r, col, v); return true; },
    typeRow(tab, at, day, cells, owner) {
      const sh = w.sh(tab); sh.insertRowsBefore(at, 1); G6.boxRow(sh, at, day, cells); if (tab !== MAIN) sh.set(at, 8, '');
      w.setOwner(sh.rows.get(at), owner); return true;
    },
    copyRow(tab, from, to) { const sh = w.sh(tab), x = sh.rows.get(from); if (!x) return false; const o = w.owner(x); sh.copyRow(from, to); w.setOwner(sh.rows.get(to), Object.assign({}, o || { kind: 'empty' }, { copy: true })); return true; },
    moveRow(tab, from, to) { const sh = w.sh(tab), x = sh.rows.get(from); if (!x) return false; const o = w.owner(x); sh.moveRow(from, to); w.setOwner(sh.rows.get(to), o); return true; },
    cutRow(tab, from, to) { const sh = w.sh(tab), x = sh.rows.get(from), y = sh.rows.get(to); if (!x || (y && y.size)) return false; const o = w.owner(x); sh.cutRow(from, to); w.setOwner(sh.rows.get(to), o); return true; },
    cutCells(tab, from, to) {
      const sh = w.sh(tab), x = sh.rows.get(from), y = sh.rows.get(to); if (!x) return false;
      if (y && [1, 2, 3, 4, 5, 6, 7].some(c => sh.get(to, c) != null)) return false;
      const o = w.owner(x); sh.cutCells(from, to); w.setOwner(sh.rows.get(to), o); w.setOwner(x, { kind: 'empty', was: ownerId(o) }); return true;
    },
    sort(tab, r1, r2, cols) {                          // by customer (A), whole rows or A:H only
      const sh = w.sh(tab), key = row8 => String(row8[0] || ''), before = [];
      for (let r = r1; r <= r2; r++) before.push({ r, k: key(sh.row(r)), o: w.owner(sh.rows.get(r)), obj: sh.rows.get(r) });
      const order = before.slice().sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r - b.r));
      sh.sortRows(r1, r2, key, cols);
      order.forEach((x, i) => { const obj = sh.rows.get(r1 + i); if (obj) w.setOwner(obj, x.o || { kind: 'empty' }); });
      return true;
    },
    end(tab) { const rs = w.rowsOf(tab); return rs.length ? rs[rs.length - 1].r + 1 : 10; },
  };
  return w;
}
function makeWorld(kind, opts) { return kind === 'fake' ? makeFakeWorld() : makeGsWorld(kind, opts || {}); }

/* ================= the seeded day ================= */
// today: 3 boxes of this phone in the sheet (one changed on its card since), another phone's row already a card and one
// not yet, a row another phone logged with the tracking of a box waiting here (a repeat), 2 boxes to check, 2 ready, one
// on the watch list, one not read yet, one in progress; yesterday: 2 sent, 1 never sent, another phone's row; ten days
// ago: 2 sent boxes whose photos may be cleared (one photo of the second was never confirmed by Drive); 1 loose photo.
// (The fake backend's seed, as the fuzzer had it on 3126e3b: replay files of that time replay on it.)
function buildSeed(rng) {
  const today = dayKey(T0), yday = dayKey(T0 - DAY), old = dayKey(T0 - 10 * DAY);
  const boxes = [], photos = [], rows = [], drive = [], info = { boxes: {}, photos: [] };
  const cellsOf = (row, day) => [row.customer, row.tracking, '1', String(row.weight), row.shipper, row.invoice ? 'INVOICE INCLUDED' : 'NO INVOICE', row.contents, capsDate(day)];
  let fileN = 0;
  const mk = (id, day, seq, lab, ins, o = {}) => {
    const L = labelOf(lab), at = (day === today ? T0 : day === yday ? T0 - DAY : T0 - 10 * DAY) - 3600000 + seq * 60000;
    const row = { customer: L.customer, tracking: L.tracking, pieces: 1, weight: L.weight, shipper: L.shipper, invoice: false, contents: ins.map(j => `${itemOf(j)} (1 TOTAL)`).join(' ///\n') };
    const pids = [];
    const add = (k, kind, extra) => { const pid = `${id}p${pids.length}`; pids.push(pid); photos.push(Object.assign({ id: pid, key: k, kind: o.unsorted ? null : kind, box: id, t: at + pids.length * 1000, src: 'camera' }, extra)); return pid; };
    const lp = o.noLabelPhoto ? null : add(labelKey(lab), 'label');
    const ip = ins.map(j => add(insideKey(j), 'item'));
    const b = { id, day, seq, createdAt: at, updatedAt: at, note: '', photos: pids, status: 'read', ok: false, row, proof: ins.map((j, n) => ({ line: `${itemOf(j)} (1 TOTAL)`, photos: [ip[n]] })), flags: [], badges: [],
      read: { at: at + 30000, effort: 'medium', verify: { match: true, by: 'barcode' }, note: '' }, readError: '', edited: {}, sheetRow: null, sentCells: null, trk4s: [], noTotals: false };
    Object.assign(b, o.box || {});
    if (o.unread) { b.status = 'new'; b.read = null; b.proof = []; b.row = { customer: '', tracking: '', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }; }
    if (o.sent) {
      const r = rows.length + 10, pics = [];
      for (const p of photos.filter(x => x.box === id)) if (!(o.unconfirmed || []).includes(p.id)) { p.driveId = 'SEED' + String(++fileN).padStart(4, '0') + 'drivefileidxxxxxxxx'; const label = p.kind === 'label' ? 'LABEL 1' : 'INSIDE ' + pics.length; pics.push({ id: p.driveId, label }); drive.push({ id: p.driveId, key: p.key, row: r }); }
      Object.assign(b, { status: 'sent', sheetRow: r, sentCells: cellsOf(row, day), sentAt: at + 60000, photosLinked: true, linkedBv: 10, tab: MAIN });
      rows.push({ id, day, cells: cellsOf(row, day).slice(0, 7), pics });
    }
    if (o.after) o.after(b);
    boxes.push(b);
    info.boxes[id] = { day, label: lab, sent: !!o.sent, row: b.sheetRow, blockers: o.blockers || [] };
    return b;
  };
  const other = (day, lab, ins, o = {}) => {                 // a row another phone logged, with its photos in Drive
    const L = labelOf(o.sameAs != null ? o.sameAs : lab), row = { customer: L.customer, tracking: L.tracking, weight: L.weight, shipper: L.shipper, contents: ins.map(j => `${itemOf(j)} (1 TOTAL)`).join(' ///\n') };
    const r = rows.length + 10, pics = [];
    const f = (k, label) => { const id = 'OTHR' + String(++fileN).padStart(4, '0') + 'drivefileidxxxxxxxx'; pics.push({ id, label }); drive.push({ id, key: k, row: r, other: true }); };
    f(labelKey(lab), 'LABEL 1'); ins.forEach((j, n) => f(insideKey(j), 'INSIDE ' + (n + 1)));
    rows.push({ id: 'other-' + r, day, cells: cellsOf(row, day).slice(0, 7), pics });
    return { r, row, pics, day };
  };
  mk('O1', old, 1, 13, [14], { sent: true });
  mk('O2', old, 2, 14, [15, 16], { sent: true, unconfirmed: ['O2p2'] });
  mk('Y1', yday, 1, 10, [11], { sent: true });
  mk('Y2', yday, 2, 11, [12], { sent: true });
  other(yday, 17, [19]);
  mk('T1', today, 1, 0, [0, 1], { sent: true });
  mk('T2', today, 2, 1, [2], { sent: true });
  mk('T3', today, 3, 2, [3], { sent: true, after: b => { b.row.weight = String(+b.row.weight + 1); b.edited.weight = true; } });   // changed on the card: "Update 1 changed row"
  const x1 = other(today, 15, [17]);
  boxes.push({ id: 'I1', day: today, seq: 4, createdAt: T0 - 1800000, updatedAt: T0 - 1800000, photos: [], note: '', status: 'sent', row: Object.assign({ pieces: 1, invoice: false }, x1.row), proof: x1.row.contents.split(' ///\n').map(line => ({ line, photos: [] })),
    flags: [], badges: [], read: null, readError: '', edited: {}, ok: false, sheetRow: x1.r, sentCells: cellsOf(Object.assign({ invoice: false }, x1.row), today), sentAt: T0 - 1800000, photosLinked: true, trk4s: [], imported: true, pics: x1.pics, tab: MAIN });
  info.boxes.I1 = { day: today, sent: true, row: x1.r, imported: true, blockers: [] };
  other(today, 16, [18]);                                    // not a card yet: the first sheet check brings it in
  other(today, 18, [20], { sameAs: 6 });                     // another phone logged R2's package: R2 is a repeat
  mk('C1', today, 5, 3, [4], { blockers: ['no-weight'] });
  mk('C2', today, 6, 4, [5, 6], { box: { flags: [`COUNT UNSURE — ${itemOf(5)}: SAME ITEM OR MORE?`] }, blockers: ['count-unsure'] });
  mk('R1', today, 7, 5, [7]);
  mk('R2', today, 8, 6, [8]);
  mk('W1', today, 9, 7, [9], { blockers: ['watch'] });
  mk('N1', today, 10, 8, [10], { unread: true, unsorted: true });
  mk('P1', today, 11, 9, [], { unread: true });
  mk('YU', yday, 3, 12, [13]);
  photos.push({ id: 'LOOSE1', key: insideKey(21), kind: null, box: null, t: T0 - 600000, src: 'gallery' });
  mk('C3', today, 12, 19, [22, 23], { box: { flags: [`COUNT UNSURE — ${itemOf(22)}: SAME ITEM OR MORE?`] }, blockers: ['count-unsure'] });
  const n0 = rng();
  const cfg = { net0: n0 < 0.72 ? 'on' : n0 < 0.86 ? 'off' : 'lossy', autoSend: rng() < 0.5, autoPrint: rng() < 0.3, width: [320, 360, 375, 390, 412][Math.floor(rng() * 5)], height: [568, 640, 740, 844, 915][Math.floor(rng() * 5)], inProgress: rng() < 0.7 };
  return { kind: 'fake', today, yday, old, boxes, photos, rows, drive, info, cfg };
}
// The day on the real Code.gs. The sheet: an earlier block (rows typed in the office, another phone's rows with their
// codes and photos), yesterday's and today's blocks with another phone's rows (two of them repeats of boxes waiting
// here) and rows typed by hand (no code: typed cards); MARC's log has a block too. This phone's boxes are sent by the app
// itself once it runs (so their rows carry the codes the app and backend really make): two of ten days ago (their
// photos may be cleared), two of yesterday, three of today (one a vendor delivery with no tracking number); then today
// 2 boxes to check, 2 ready (both repeats), one on the watch list, one not read, one in progress, yesterday 1 never
// sent, and a loose photo. Box ids are box-code ids (4+ lowercase letters or digits).
function buildSeedGs(rng, mode) {
  const today = dayKey(T0), yday = dayKey(T0 - DAY), old = dayKey(T0 - 10 * DAY), older = dayKey(T0 - 12 * DAY);
  const boxes = [], photos = [], info = { boxes: {} }, send = [];
  const mk = (id, day, seq, lab, ins, o = {}) => {
    const L = labelOf(lab), at = (day === today ? T0 : day === yday ? T0 - DAY : T0 - 10 * DAY) - 3600000 + seq * 60000;
    const row = Object.assign({ customer: L.customer, tracking: L.tracking, pieces: 1, weight: L.weight, shipper: L.shipper, invoice: false, contents: ins.map(j => `${itemOf(j)} (1 TOTAL)`).join(' ///\n') }, o.row || {});
    const pids = [];
    const add = (k, kind) => { const pid = `${id}p${pids.length}`; pids.push(pid); photos.push({ id: pid, key: k, kind: o.unsorted ? null : kind, box: id, t: at + pids.length * 1000, src: 'camera' }); return pid; };
    add(labelKey(lab), 'label');
    const ip = ins.map(j => add(insideKey(j), 'item'));
    const b = { id, day, seq, createdAt: at, updatedAt: at, note: '', photos: pids, status: 'read', ok: !!o.send, row, proof: ins.map((j, n) => ({ line: `${itemOf(j)} (1 TOTAL)`, photos: [ip[n]] })), flags: [], badges: [],
      read: { at: at + 30000, effort: 'medium', verify: { match: true, by: 'barcode' }, note: '' }, readError: '', edited: {}, sheetRow: null, sentCells: null, trk4s: [], noTotals: false };
    Object.assign(b, o.box || {});
    if (o.unread) { b.status = 'new'; b.read = null; b.proof = []; b.ok = false; b.row = { customer: '', tracking: '', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }; }
    boxes.push(b);
    if (o.send) send.push(id);
    info.boxes[id] = { day, label: lab, sent: !!o.send, blockers: o.blockers || [] };
    return b;
  };
  const vendor = (name, w) => ({ tracking: 'DELIVERED BY ' + name, shipper: name, weight: w });
  mk('mko1aa', old, 1, 13, [14], { send: true });
  mk('mko2bb', old, 2, 14, [15, 16], { send: true, row: vendor('ACME TOOLS', '9') });
  mk('mky1cc', yday, 1, 10, [11], { send: true });
  mk('mky2dd', yday, 2, 11, [12], { send: true, row: vendor('ISLAND PAPER', '6') });
  mk('mkt1ee', today, 1, 0, [0, 1], { send: true });
  mk('mkt2ff', today, 2, 1, [2], { send: true, row: vendor('BLUE MARLIN', '12') });
  mk('mkt3gg', today, 3, 2, [3], { send: true });
  mk('mkc1hh', today, 5, 3, [4], { blockers: ['no-weight'] });
  mk('mkc2ii', today, 6, 4, [5, 6], { box: { flags: [`COUNT UNSURE — ${itemOf(5)}: SAME ITEM OR MORE?`] }, blockers: ['count-unsure'] });
  mk('mkr1jj', today, 7, 5, [7]);
  mk('mkr2kk', today, 8, 6, [8]);
  mk('mkw1ll', today, 9, 7, [9], { blockers: ['watch'] });
  mk('mkn1mm', today, 10, 8, [10], { unread: true, unsorted: true });
  mk('mkp1nn', today, 11, 9, [], { unread: true });
  mk('mkyunn', yday, 3, 12, [13]);
  photos.push({ id: 'loose1aa', key: insideKey(21), kind: null, box: null, t: T0 - 600000, src: 'gallery' });
  mk('mkc3oo', today, 12, 19, [22, 23], { box: { flags: [`COUNT UNSURE — ${itemOf(22)}: SAME ITEM OR MORE?`] }, blockers: ['count-unsure'] });
  // what is in the sheet before the app sends anything (in order, top to bottom)
  const plan = [
    { tab: MAIN, sep: older },
    { tab: MAIN, typed: { day: older, cells: ['OFFICE WALKIN', 'DELIVERED BY HAND', '1', '3', 'WALK IN', 'NO INVOICE', 'PAPERS (1 TOTAL)'] } },
    { tab: MAIN, other: { id: 'oth0old1', day: old, lab: 56, ins: [190] } },
    { tab: MAIN, typed: { day: old, cells: ['ROSA TYPED', 'TBA700000000001', '1', '5', 'AMAZON', 'NO INVOICE', 'PLATES (2 TOTAL)'] } },
    { tab: MAIN, other: { id: 'oth0yday', day: yday, lab: 57, ins: [191] } },
    { tab: MAIN, typed: { day: yday, cells: ['YARDLEY PINDER', 'DELIVERED BY SUNRISE', '1', '8', 'SUNRISE', 'NO INVOICE', 'CHAIRS (2 TOTAL)'] } },
    { tab: MAIN, other: { id: 'oth0tdy1', day: today, lab: 58, ins: [192] } },
    { tab: MAIN, other: { id: 'oth0tdy2', day: today, lab: 59, ins: [193], sameAs: 6 } },      // mkr2kk is a repeat of it
    { tab: MAIN, other: { id: 'oth0tdy3', day: today, lab: 60, ins: [194], sameAs: 5 } },      // mkr1jj too (two repeats in one send)
    { tab: MAIN, typed: { day: today, cells: ['TODD TYPED', 'TBA700000000002', '1', '4', 'AMAZON', 'NO INVOICE', 'MUGS (4 TOTAL)'] } },
    { tab: MAIN, typed: { day: today, cells: ['PALLET TWIN', 'DELIVERED BY XPO BOL: 77001', '1', '40', 'XPO', 'NO INVOICE', 'TILES (1 TOTAL)'] } },
    { tab: MARC, sep: older },
    { tab: MARC, typed: { day: older, cells: ['MARC OLD', 'TBA700000000003', '1', '2', 'AMAZON', 'NO INVOICE', 'BOOKS (1 TOTAL)'] } },
  ];
  const unsaved = ['mkt2ff', 'mky2dd', 'mkt3gg'];          // their photos' save did not get through (bad signal): they wait
  const cfgR = rng();
  const cfg = { net0: cfgR < 0.8 ? 'on' : cfgR < 0.92 ? 'off' : 'lossy', autoSend: rng() < 0.5, autoPrint: rng() < 0.3, width: [320, 360, 375, 390, 412][Math.floor(rng() * 5)], height: [568, 640, 740, 844, 915][Math.floor(rng() * 5)], inProgress: rng() < 0.7,
    asDevice: rng() < 0.5, manyTyped: rng() < 0.25 ? 30 : 0 };
  if (cfg.manyTyped) for (let i = 0; i < cfg.manyTyped; i++) plan.push({ tab: MAIN, typed: { day: today, cells: [`TYPED ${FIRST[i % 16]} ${i}`, 'TBA7100000' + String(10000 + i), '1', String(1 + i % 9), 'AMAZON', 'NO INVOICE', `ITEM ${i} (1 TOTAL)`] } });
  return { kind: 'gs', mode, today, yday, old, older, boxes, photos, info, send, plan, cfg, unsaved };
}

/* ================= page-side code ================= */
// Before the app's own script on every load: Math.random and crypto.getRandomValues seeded (another sequence per load:
// the count is kept in window.name, which the app never touches), and a count of the storage transactions that are open.
function INIT(seed) {
  const k = (+window.name || 0) + 1; window.name = String(k);
  const mk = a => function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  Math.random = mk((seed ^ Math.imul(k, 0x9E3779B1)) | 0);
  const r2 = mk((seed ^ Math.imul(k, 0x85EBCA6B) ^ 0x27d4eb2f) | 0);
  try { const g = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = a => { if (!a || !a.BYTES_PER_ELEMENT) return g(a); const top = 2 ** (8 * a.BYTES_PER_ELEMENT); for (let i = 0; i < a.length; i++) a[i] = Math.floor(r2() * top); return a; }; } catch (e) {}
  // The phone's camera (QUICK CAM): a picture the harness paints, at the size it sets before each shot (window.__mkCam),
  // so every shot's bytes say which photo it is, as for the files the camera app and the gallery hand over.
  try {
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; let f = 0;
    const paint = () => { const g = cv.getContext('2d'); g.fillStyle = f % 2 ? '#7a9a5a' : '#5a7a9a'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000'; g.font = '30px sans-serif'; g.fillText(cv.width + 'x' + cv.height + ' #' + (f++), 10, cv.height / 2); };
    paint();
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) { const orig = md.getUserMedia.bind(md); md.getUserMedia = c => (c && c.video ? Promise.resolve(cv.captureStream(30)) : orig(c)); }
    Object.defineProperty(window, '__mkCam', { value: (w, h) => { cv.width = w; cv.height = h; paint(); } });
  } catch (e) {}
  let n = 0; const T = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function () { const t = T.apply(this, arguments); n++; let done = false; const end = () => { if (!done) { done = true; n--; } }; t.addEventListener('complete', end); t.addEventListener('abort', end); return t; };
  Object.defineProperty(window, '__mkI', { value: () => n });
}
// What the app is doing (v40; on v39 the same names where it has them, 0 where it does not).
const PROBE = `JSON.stringify((() => { const has = n => { try { return eval('typeof ' + n) !== 'undefined'; } catch (e) { return false; } }; const g = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  return { busy: !!S.busy, sending: g(() => S.sending.size, 0), saving: g(() => S.saving, 0), ending: g(() => S.ending, 0), active: g(() => S.active.size, 0), readQ: g(() => S.readQ.length, 0), again: g(() => S.again.size, 0), linkQ: g(() => LINK.q.length, 0), linkRun: g(() => !!LINK.running, false), linking: !!S.linking, sync: has('syncBusy') ? !!eval('syncBusy') : false, sorting: has('sorting') ? !!eval('sorting') : false, sortP: g(() => S.sortP.size, 0), bw: has('BOXWRITE') ? eval('BOXWRITE').size : 0, pl: has('photoLoads') ? eval('photoLoads').size : 0, pics: has('picsLoading') ? eval('picsLoading').size : 0, rz: has('resizeActive') ? eval('resizeActive') : 0, printing: g(() => S.printing.size, 0), ready: has('S') && (S.ready === undefined ? true : !!S.ready), plan: !!S.plan, nb: S.boxes.size, np: S.photos.size, cur: S.current || '', day: S.day, notLinked: S.notLinked || '', edits: has('editTimers') ? eval('editTimers').size : 0, autoSend: !!S.autoSend, autoPrint: !!S.autoPrint, paused: !!S.autoSendPaused, sendAfter: g(() => S.sendAfter.size, 0), camStart: !document.querySelector('#cam').hidden && !CAM.stream && document.querySelector('#camMsg').textContent === 'Starting camera…', shots: (() => { try { return JSON.parse(localStorage.getItem('shotsOut') || '[]').filter(x => !x.open).length; } catch (e) { return 0; } })(), idb: window.__mkI ? window.__mkI() : 0, dom: document.body.innerHTML.length, lb: S.lb ? S.lb.pid : '', camTarget: (!document.querySelector('#cam').hidden && CAM.target) || '', idMode: has('idMode') ? !!eval('idMode')() : false, bv: S.bv || 0, ids: S.ids || 0, tabLive: S.tabLive || '' }; })())`;
const LITE = `(() => { const g = f => { try { return f(); } catch (e) { return 0; } }; return [S.busy ? 1 : 0, g(() => S.sending.size), g(() => S.saving), g(() => S.ending), g(() => S.active.size), g(() => S.readQ.length), g(() => LINK.q.length), g(() => LINK.running ? 1 : 0), S.linking ? 1 : 0, g(() => syncBusy ? 1 : 0), g(() => sorting ? 1 : 0), g(() => S.sortP.size), g(() => BOXWRITE.size), g(() => photoLoads.size), g(() => picsLoading.size), g(() => resizeActive), g(() => S.printing.size), S.boxes.size, S.photos.size, g(() => editTimers.size), window.__mkI ? window.__mkI() : 0, S.plan ? 1 : 0, S.day, document.querySelector('#notice').hidden ? 0 : document.querySelector('#notice').textContent.length, document.querySelector('#sendBtn').textContent, document.querySelector('#boxes').childElementCount, document.querySelector('#cam').hidden ? 0 : 1].join(); })()`;
const MEMORY = `JSON.stringify([...S.boxes.values()].map(b => ({ id: b.id, day: b.day, seq: b.seq, row: b.row, note: b.note || '', photos: b.photos || [], sheetRow: b.sheetRow || null, ok: !!b.ok, status: b.status, imported: !!b.imported, have: (b.photos || []).filter(id => S.photos.has(id)).length })))`;
// The phone's storage, read by a connection of its own (never through the app).
async function IDBSNAP(full) {
  const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try {
    const tx = d.transaction(['boxes', 'photos'], 'readonly');
    const all = s => new Promise((res, rej) => { const r = tx.objectStore(s).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const [boxes, photos] = await Promise.all([all('boxes'), all('photos')]);
    const ph = [];
    for (const p of photos) {
      let bw = 0, bh = 0;
      if (full && p.blob) {
        const v = new DataView(await p.blob.slice(0, 4096).arrayBuffer()); let o = 2;
        while (o + 9 < v.byteLength) { if (v.getUint8(o) !== 0xFF) { o++; continue; } const m = v.getUint8(o + 1); if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) { bh = v.getUint16(o + 5); bw = v.getUint16(o + 7); break; } o += 2 + v.getUint16(o + 2); }
      }
      ph.push({ id: p.id, box: p.box || null, kind: p.kind || null, src: p.src || '', w: p.w, h: p.h, size: p.blob ? p.blob.size : 0, driveId: p.driveId || '', bw, bh });
    }
    return { boxes: boxes.map(b => ({ id: b.id, day: b.day, seq: b.seq, row: b.row, note: b.note || '', photos: b.photos || [], sheetRow: b.sheetRow || null, status: b.status, ok: !!b.ok, imported: !!b.imported, wrongRow: !!b.wrongRow, linked: !!b.photosLinked, purged: !!b.photosPurged, createdAt: b.createdAt, tab: b.tab || '', lostShots: b.lostShots || 0,
      rowState: b.rowState || '', why: (b.stateInfo || {}).why || '', rid: b.rid || '' })), photos: ph };
  } finally { d.close(); }
}
async function SEEDSTORE(a) {
  localStorage.clear();
  for (const [k, v] of Object.entries(a.ls)) localStorage.setItem(k, v);
  const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onupgradeneeded = () => { r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('boxes', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  await new Promise((res, rej) => {
    const tx = d.transaction(['photos', 'boxes'], 'readwrite');
    for (const p of a.photos) { const u = Uint8Array.from(atob(p.b64), c => c.charCodeAt(0)); const rec = { id: p.id, t: p.t, blob: new Blob([u], { type: 'image/jpeg' }), w: p.key.w, h: p.key.h, split: false, box: p.box, kind: p.kind, src: p.src }; if (p.driveId) rec.driveId = p.driveId; tx.objectStore('photos').put(rec); }
    for (const b of a.boxes) tx.objectStore('boxes').put(b);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
  d.close();
}
async function SETLS(kv) { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); }
// Picks one control the way a finger would: among everything that can be tapped on the top layer (mode 'monkey'), or
// the u-th match of a selector; scrolls it into view and says where its middle is and what it is.
function SCAN(q) {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const LAYERS = ['oneCopy', 'lb', 'cam', 'paceDlg', 'printPrompt', 'settings'];
  let top = null; for (const id of LAYERS) { const e = document.getElementById(id); if (e && !e.hidden) { top = e; break; } }
  const usable = el => {
    if (el.disabled || el.closest('[hidden]')) return false;
    if (top ? !top.contains(el) : !!el.closest('#oneCopy,#lb,#cam,#paceDlg,#printPrompt,#settings')) return false;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') return false;
    const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1;
  };
  const list = q.mode === 'active' ? [document.activeElement].filter(e => e && e !== document.body && e !== document.documentElement)
    : [...document.querySelectorAll(q.mode === 'monkey' ? 'button, input:not([type=file]), select, textarea, summary, label[for], [data-photo], #lbImg, #video' : q.sel)].filter(usable);
  if (!list.length) return { n: 0, top: top ? top.id : '' };
  const el = list[Math.min(list.length - 1, Math.floor(q.u * list.length))];
  if (q.mode !== 'active') el.scrollIntoView({ block: 'center', inline: 'nearest' });
  const r = el.getBoundingClientRect();
  const x = Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
  const hit = document.elementFromPoint(x, y);
  const ok = !!hit && (hit === el || el.contains(hit));
  const card = el.closest('[data-id]'), ds = el.dataset || {}, dev = el.closest('.dev-row');
  const desc = { tag: el.tagName, id: el.id || '', type: el.type || '', act: ds.act || '', field: ds.field || '', photo: ds.photo || '', card: card ? card.dataset.id : '', filter: ds.statusFilter || '', adopt: ds.adopt != null ? ds.adopt : '', move: ds.move || '',
    htmlFor: el.htmlFor || '', text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160), checked: !!el.checked, value: typeof el.value === 'string' ? el.value.slice(0, 400) : '', cls: String(el.className || ''), layer: top ? top.id : '',
    i: ds.i || '', d: ds.d || '', phrase: ds.phrase || '', mode: ds.mode || '', day: ds.day || '', row: ds.row || '', dev: dev ? (dev.querySelector('span') || dev).textContent.slice(0, 80) : '', noteBox: ds.box || '',
    expanded: card && card.querySelector('.card-top') ? card.querySelector('.card-top').getAttribute('aria-expanded') === 'true' : false, status: card && card.querySelector('.st') ? card.querySelector('.st').textContent : '',
    chips: card ? [...card.querySelectorAll('.chips .chip')].map(c => c.textContent) : [], panel: card ? ((card.querySelector('.detail > .reasons, .detail > .err, .detail > .muted') || {}).textContent || '').slice(0, 200) : '' };
  if (el.tagName === 'SELECT' && q.pick != null) {           // an option picked from its list (the list is the phone's own)
    const n = el.options.length; desc.options = n;
    if (n) {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); el.focus();
      el.selectedIndex = Math.min(n - 1, Math.floor(q.pick * n)); desc.value = el.value;
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    }
  }
  return { n: list.length, ok, x, y, top: top ? top.id : '', covered: ok ? '' : (hit ? (hit.id || String(hit.className) || hit.tagName) : 'nothing'), desc };
}
// What the operator sees, in one look. (Works on v39's screen too: what it lacks reads as empty.)
function GATHER() {
  const q = s => document.querySelector(s) || { hidden: true, textContent: '', value: '', className: '', dataset: {}, checked: false, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }) };
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const shown = el => { if (!el || !el.closest || el.closest('[hidden]')) return false; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const R = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const name = el => el.id ? '#' + el.id : (el.dataset.act ? `[${el.dataset.act}]` : el.dataset.field ? `[${el.dataset.field}]` : el.dataset.adopt != null ? '[adopt]' : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' "' + (el.textContent || el.value || '').trim().slice(0, 30) + '"';
  const ctl = el => { const r = R(el), cx = Math.min(vw - 1, Math.max(0, (r.x + r.r) / 2)), cy = Math.min(vh - 1, Math.max(0, (r.y + r.b) / 2)), hit = document.elementFromPoint(cx, cy); return { name: name(el), r, hit: !!hit && (hit === el || el.contains(hit)), by: hit ? (hit.id || String(hit.className) || hit.tagName) : 'nothing' }; };
  const LAYERS = ['oneCopy', 'lb', 'cam', 'paceDlg', 'printPrompt', 'settings'], layers = LAYERS.filter(id => { const e = document.getElementById(id); return e && !e.hidden; });
  const top = layers.length ? document.getElementById(layers[0]) : null;
  const o = { vw, vh, sw: document.documentElement.scrollWidth, scrollX: window.scrollX, layers };
  // what makes the page too wide: an element that sticks out, or one whose own text does (a word that cannot wrap)
  if (o.sw > vw + 1) o.wide = [...document.querySelectorAll('.wrap *, .bar *')].filter(el => shown(el) && (el.getBoundingClientRect().right > vw + 1 || (el.scrollWidth > el.clientWidth + 1 && el.getBoundingClientRect().left + el.scrollWidth > vw + 1 && getComputedStyle(el).overflowX === 'visible')) && ![...el.children].some(c => shown(c) && (c.getBoundingClientRect().right > vw + 1 || c.scrollWidth > c.clientWidth + 1))).slice(0, 3).map(el => name(el) + ' right=' + Math.round(Math.max(el.getBoundingClientRect().right, el.getBoundingClientRect().left + el.scrollWidth)));
  o.longWord = /\S{30,}/.test(document.body.innerText || '');
  // tap targets, as the owner asked for them (review/v40/JOB-UI.md): only what is on the layer on top
  const SIZES = [['#sendBtn, #phoneCamBtn, #copyBtn', 52], ['#boxes .card-primary', 52], ['#boxes .card-pair .btn', 48], ['#boxes .card-more .btn, #boxes .line-tools .btn, #boxes .card-delete .btn', 44], ['#lb .lb-bar button, #lb .lb-tools button', 44], ['#cam .cam-bottom .side', 48], ['#settings .btn', 44], ['#printPrompt .btn', 44]];
  o.small = [];
  for (const [sel, min] of SIZES) for (const el of document.querySelectorAll(sel)) { if (!shown(el) || (top ? !top.contains(el) : !!el.closest('#oneCopy,#lb,#cam,#paceDlg,#printPrompt,#settings'))) continue; const r = el.getBoundingClientRect(); if (r.height < min - 0.5 || r.width < 40) o.small.push(`${name(el)} ${Math.round(r.width)}×${Math.round(r.height)} px (${min} px asked)`); }
  if (!top && document.querySelector('.bar-in')) { const s = q('#sendBtn').getBoundingClientRect(), bar = q('.bar-in').getBoundingClientRect(); if (s.width < 0.4 * bar.width - 1) o.small.push(`#sendBtn ${Math.round(s.width)}×${Math.round(s.height)} px wide on a ${Math.round(bar.width)} px bar`); }
  o.small = o.small.slice(0, 3);
  o.bar = [...document.querySelectorAll('#sendBtn, #phoneCamBtn, #copyBtn, #plan button')].filter(shown).map(ctl);
  o.barRect = document.querySelector('.bar') ? R(document.querySelector('.bar')) : { x: 0, y: 0, r: 0, b: 0, w: 0, h: 0 }; o.pad = document.querySelector('.wrap') ? parseFloat(getComputedStyle(document.querySelector('.wrap')).paddingBottom) : 0;
  // a button whose words are cut off (its text needs more room than it has, and it does not wrap or scroll)
  o.cut = [...document.querySelectorAll('#plan button, .bar button, #boxes .detail .reasons button, #boxes .detail .err button')].filter(el => shown(el) && (top ? top.contains(el) : !el.closest('#oneCopy,#lb,#cam,#paceDlg,#printPrompt,#settings')))
    .filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflowY === 'hidden').slice(0, 3).map(el => `${name(el)} (${Math.round(el.clientWidth)} px wide, its text needs ${el.scrollWidth})`);
  // every control of the layer on top (or of the page) that sticks out sideways (not what sits in a strip that scrolls)
  const scope = top || document.body;
  o.off = [...scope.querySelectorAll('button, input:not([type=file]), select, textarea')].filter(el => shown(el) && (top || !el.closest('#oneCopy,#lb,#cam,#paceDlg,#printPrompt,#settings')) && !el.closest('.cam-strip,.lb-scroll,.pw'))
    .filter(el => { const r = el.getBoundingClientRect(); return r.left < -1 || r.right > vw + 1; }).slice(0, 4).map(el => name(el) + ` x=${Math.round(el.getBoundingClientRect().left)}..${Math.round(el.getBoundingClientRect().right)}`);
  if (top) { o.topSw = top.scrollWidth; o.topCw = top.clientWidth; o.topCtl = [...top.querySelectorAll(top.id === 'cam' ? '#shutter, #camDone, #newBoxBtn, #camClose' : top.id === 'lb' ? '#lbClose, #lbMoveBtn, #lbKind, #lbDel' : top.id === 'printPrompt' ? '#ppGo, #ppCancel, #ppMinus, #ppPlus' : top.id === 'paceDlg' ? '#paceClose' : top.id === 'oneCopy' ? 'button' : '#setBack')].filter(shown).map(ctl); }
  o.cards = [...document.querySelectorAll('#boxes > [data-id]')].map(c => {
    const det = c.querySelector('.detail'), mut = det ? [...det.querySelectorAll(':scope > .muted')].map(x => x.textContent) : [];
    const cr = c.getBoundingClientRect();
    return { id: c.dataset.id, top: cr.top, bottom: cr.bottom, expanded: !!c.querySelector('.card-top') && c.querySelector('.card-top').getAttribute('aria-expanded') === 'true', status: (c.querySelector('.st') || {}).textContent || '', who: (c.querySelector('.who b') || {}).textContent || '',
      fields: Object.fromEntries([...c.querySelectorAll('[data-field]')].map(f => [f.dataset.field, f.value])), confirm: !!c.querySelector('.confirm'), thumbs: c.querySelectorAll('[data-photo]').length,
      acts: [...c.querySelectorAll('[data-act]')].filter(a => !a.disabled).map(a => a.dataset.act), inv: (c.querySelector('[data-act="inv"]') || {}).className || '', qty: [...c.querySelectorAll('[data-act="lineqty-input"]')].map(i => i.value), totals: (c.querySelector('[data-act="totals"]') || {}).textContent || '',
      chips: [...c.querySelectorAll('.chips .chip')].map(x => x.textContent), panel: det ? ((det.querySelector(':scope > .reasons, :scope > .err') || {}).textContent || '').slice(0, 300) : '', muted: mut.join(' | ').slice(0, 600),
      linked: mut.find(t => /^✓ In the sheet at row/.test(t)) || '' };
  });
  const a = document.activeElement;
  o.focus = a && a !== document.body ? { id: a.id || '', field: (a.dataset || {}).field || '', act: (a.dataset || {}).act || '', card: (a.closest('[data-id]') || { dataset: {} }).dataset.id || '', value: typeof a.value === 'string' ? a.value : '' } : null;
  o.notice = q('#notice').hidden ? '' : q('#notice').textContent; o.noticeBad = /bad/.test(q('#notice').className);
  o.plan = !q('#plan').hidden; o.planText = o.plan ? q('#plan').textContent.slice(0, 300) : '';
  o.send = { text: q('#sendBtn').textContent, mode: q('#sendBtn').dataset.mode || '', disabled: !!q('#sendBtn').disabled, day: q('#sendBtn').dataset.day || '' };
  o.barMsg = q('#barMsg').textContent; o.day = q('#daySel').value; o.search = q('#daySearch').value; o.title = q('#listTitle').textContent;
  o.chips = [...document.querySelectorAll('#dayChips [data-status-filter]')].map(c => ({ key: c.dataset.statusFilter, on: c.classList.contains('active'), text: c.textContent }));
  o.cur = { shown: !q('#curBar').hidden, text: q('#curText').textContent, note: q('#curNote').value, box: (q('#curNote').dataset || {}).box || '' };
  o.pending = { shown: !q('#pending').hidden, count: q('#pendCount').textContent, confirm: !q('#pendConfirm').hidden, thumbs: document.querySelectorAll('#pendThumbs [data-photo]').length };
  o.settings = { open: !q('#settings').hidden, checks: Object.fromEntries(['setAutoSort', 'setAutoSend', 'setTotals', 'setSharp', 'setAutoPrint', 'setHigh'].map(id => [id, !!q('#' + id).checked])), apN: q('#apN').textContent, purge: q('#purgeBtn').textContent, store: q('#storeInfo').textContent,
    devs: [...document.querySelectorAll('#devList .dev-row')].map(r => ({ text: r.textContent.slice(0, 80), unlink: (r.querySelector('button.danger') || {}).textContent || '' })) };
  o.cam = { open: !q('#cam').hidden, count: q('#camCount').textContent, msg: q('#camMsg').hidden ? '' : q('#camMsg').textContent, strip: document.querySelectorAll('#camStrip .thumb').length };
  o.lb = { open: !q('#lb').hidden, del: q('#lbDel').textContent, tools: !q('#lbTools').hidden, kind: q('#lbKind').textContent, cap: q('#lbCap').textContent };
  o.pp = { open: !q('#printPrompt').hidden, n: q('#ppN').value, go: q('#ppGo').textContent };
  o.pace = !q('#paceDlg').hidden;
  o.prog = q('#prog').hidden ? '' : q('#prog').textContent;
  o.html = !!document.querySelector('img[src="x"], b[data-mk], script[data-mk]') || !!window.__mkX;
  return o;
}
// The state a card shows (what the operator sees: its chip and its panel).
function cardState(c) {
  const chips = (c.chips || []).join(' | '), txt = (c.panel || '') + ' | ' + (c.muted || '');
  if (/ROW CHANGED/.test(chips) || /changed in the sheet/.test(txt) && !/since this phone read it/.test(txt)) return 'CHECK';
  if (/ROW COPIED/.test(chips) || /both carry this box/.test(txt)) return 'DUP';
  if (/ROW NOT IN SHEET/.test(chips) || /no longer in the sheet|removed before this phone got the answer|is not this box \(you said so/.test(txt) || c.status === 'Not in sheet') return 'GONE';
  if (/CONFIRM ITS ROW/.test(chips) || /Sent before the sheet kept box codes/.test(txt)) return 'LEGACY';
  if (/Nothing is written for it from here/.test(txt)) return 'OTHER LOG';
  if (/typed in sheet|CHECK THIS CARD/.test(chips)) return 'typed';
  if (/wait for the backend update|wait on this phone for the backend update/.test(txt)) return 'WAIT';
  if (/^✓ Row \d+/.test(c.status || '')) return 'OK';
  return '';
}

/* ================= MODEL: what the harness did, and what must follow from it ================= */
const caps = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
// What the app says it keeps of a typed field (index.html normalField, restated): names in capitals with single spaces,
// a tracking number without spaces or dashes, a weight rounded to whole pounds, contents one line per item.
const NORM = {
  customer: caps, shipper: caps,
  tracking: v => { const t = caps(v); return /^(DELIVERED BY|PICK ?UP BY|NOT IN FRAME)/.test(t) ? t : t.replace(/[\s-]/g, ''); },
  weight: v => { v = String(v); if (v.trim() === '') return ''; const n = parseFloat(v.replace(',', '.').replace(/[^0-9.]/g, '')); return isFinite(n) ? String(Math.floor((/kg/i.test(v) ? n * 2.2046 : n) + 0.5)) : ''; },
  contents: v => String(v).split('\n').map(caps).filter(Boolean).map(l => l.replace(/\s*\/\/\/$/, '')).join(' ///\n'),
  note: v => String(v).trim(),
};
const canon = v => String(v == null ? '' : v).split(/\s*\/\/\/\s*|\n+/).map(caps).filter(Boolean).join(' | ');   // contents, whatever the separators
const same = (field, a, b) => field === 'contents' ? canon(a) === canon(b) : String(a == null ? '' : a) === String(b == null ? '' : b);
const NOTE_PHRASES = ['Damaged box', 'Count by colour', 'Opened by customs'];
const FIELDS = ['customer', 'tracking', 'pieces', 'weight', 'shipper', 'invoice', 'contents'];
const rowCells = r => [r.customer, r.tracking, String(r.pieces || 1), String(r.weight == null ? '' : r.weight), r.shipper, r.invoice ? 'INVOICE INCLUDED' : 'NO INVOICE', r.contents];
class Model {
  constructor(seed, world) {
    const m = this; m.world = world; m.seed = seed; m.now = T0 + 1000; m.step = -1; m.day = seed.today;
    m.boxes = new Map(); m.photos = []; m.byPid = new Map(); m.typed = new Map(); m.focus = null;
    m.settings = { setAutoSort: true, setAutoSend: seed.cfg.autoSend, setTotals: true, setSharp: true, setAutoPrint: seed.cfg.autoPrint, setHigh: false }; m.apN = 1;
    m.armedDel = null; m.lbArmed = false; m.lbPid = null; m.pendArmed = false; m.purgeTapAt = null; m.unlinkArmed = new Set();
    m.sendBox = new Set(); m.sendAll = false; m.updOk = false; m.updCard = null; m.printOk = false; m.autoGrace = false; m.printGrace = false;
    m.resendOk = new Map(); m.resendArm = new Set(); m.alias = new Map(); m.countFixAt = new Map(); m.inProgress = null;
    m.auth = {}; m.pending = []; m.nextLabel = SEED_LABELS; m.nextInside = SEED_INSIDES; m.lastTap = null; m.evals = {};
    m.dropped = new Set(); m.deletedOwners = new Set(); m.attachOk = null; m.dbl = null; m.stateSeen = {}; m.rowStateSeen = {}; m.updJudge = []; m.everLinked = new Set(); m.photoJudge = []; m.moved = new Set(); m.wrote = new Map();
    for (const [id, x] of Object.entries(seed.info.boxes)) m.boxes.set(id, { id, seeded: true, gone: false, blockers: new Set(x.blockers || []), imported: !!x.imported });
    for (const p of seed.photos) m.track({ pid: p.id, key: kstr(p.key), box: p.box, inDrive: !!p.driveId, state: 'stored', seeded: true });
    // photos linked before the harness started watching (the seeding's own saves): in the row that is their box's
    if (world.kind === 'gs') for (const tab of [MAIN, MARC]) for (const x of world.rowsOf(tab)) { const o = world.owner(x.obj); if (o && o.box) for (const id of x.links) m.everLinked.add(o.box + '|' + world.fileKey(id)); }
    world.onRequest = (e, body) => m.onRequest(e, body); world.onDone = (e, body, reply) => m.onDone(e, body, reply);
  }
  count(inv, n = 1) { this.evals[inv] = (this.evals[inv] || 0) + n; }
  bad(inv, sig, detail) { this.pending.push(new Violation(inv, sig, detail)); }
  track(p) { this.photos.push(p); if (p.pid) this.byPid.set(p.pid, p); return p; }
  tapText() { const d = this.lastTap; return d ? `${d.id ? '#' + d.id : d.act ? `[${d.act}]` : d.tag} "${d.text.slice(0, 40)}"${d.card ? ' on card ' + d.card : ''}` : 'none'; }
  // a fresh photo for the phone's camera or gallery (never one that was used before)
  take(label) {
    const m = this;
    if (label ? m.nextLabel >= MAX_LABELS : m.nextInside >= MAX_INSIDES) return null;
    return label ? labelKey(m.nextLabel++) : insideKey(m.nextInside++);
  }
  // Every owner a box may write to: its own rows (appended for it), what a tap made it (marked as sent, attached,
  // "Still this box", kept), and for a card of another phone's or a typed row: that row's owner (by what it showed).
  aliasOf(id) { const s = new Set([id]); for (const x of this.alias.get(id) || []) s.add(x); return s; }
  addAlias(id, who) { if (!id || !who || who === 'none') return; const s = this.alias.get(id) || new Set(); s.add(who); this.alias.set(id, s); }
  rowsOf(id) { return (this.world.placed.get(id) || []).map(p => p.tab + '!' + p.row); }
  keyBox(k) { const p = this.photos.find(x => x.key === k && x.box && x.state !== 'gone'); return p ? p.box : this.world.otherKeys.get(k) || null; }
  autoWindow() { return this.settings.setAutoSend || this.autoGrace; }
  readSince(seq) { return this.world.log.some(e => e.n > seq && e.op === 'claude'); }
  unblock(id, kinds) { const b = this.boxes.get(id); if (b) for (const k of kinds) b.blockers.delete(k); }
  release(id, field) { for (const k of [...this.typed.keys()]) if (k.startsWith(id + '|') && (!field || k === id + '|' + field)) this.typed.delete(k); }
  blocked(id) {
    const m = this, b = m.boxes.get(id);
    if (m.focus && m.focus.box === id) return { sig: 'while-typing', text: `while the operator was typing on its card (its ${m.focus.field} field had the focus)` };
    const cf = m.countFixAt.get(id); if (cf && m.now - cf.at < 1900 && !m.readSince(cf.seq)) return { sig: 'mid-count-fix', text: `${m.now - cf.at} ms after a count was fixed on its card (the app holds it for 2 s)` };
    if (b && b.blockers.size) return { sig: 'needs-check', text: `though it still needs a check (${[...b.blockers].join(', ')}) and nobody tapped Looks good or Send` };
    if (m.inProgress === id) return { sig: 'in-progress', text: 'while it was still the box in progress' };
    return null;
  }
  // The owner(s) of the rows that hold exactly these cells now (customer, tracking, weight), on that day if given.
  ownersByCells(cells, day) {
    const w = this.world, out = new Set(), k = c => [alnum(c[0]), alnum(c[1]), alnum(c[3])].join('|'), want = k(cells);
    for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) if (!x.sep && k(x.ag) === want && (!day || !x.day || x.day === day)) out.add(ownerId(w.owner(x.obj)));
    return out;
  }
  onRequest(e, body) {
    const m = this, op = e.op, tab = m.world.tabOf(String(body.token || '')), at = ` [${op} request, step ${m.step}, last tap ${m.tapText()}]`;
    if (op === 'claude') for (const b64 of body.images || []) { const k = b64Key(b64), ph = m.photos.find(x => x.key === k); if (ph && ph.box) m.unblock(ph.box, ['count-unsure']); }
    if (op === 'claude' && m.dbl) { const ks = (body.images || []).map(b64Key), own = ks.filter(k => m.keyBox(k) === m.dbl.card); if (own.length >= 2 && /^Read these \d+ photos of ONE package|^Read (this photo|these \d+ photos) of the OUTSIDE/.test(String(body.prompt || ''))) m.dbl.reads++; }
    if (op === 'append') {
      for (const r of body.rows || []) {
        m.count('writes');
        if (m.dbl && r.id === m.dbl.card) m.dbl.appends++;
        if (m.sendAll || m.sendBox.has(r.id) || e.app === 'v39') continue;   // (app v39's own send rules are as on the phones today)
        // a double tap whose second tap landed on another button (the first one changed the screen under the finger)
        const sec = m.dbl && m.dbl.second && m.dbl.second.act !== m.dbl.act ? m.dbl.second : null;
        if (sec && !m.autoWindow()) { m.bad('double-tap', `${m.dbl.act}-then-${sec.act || sec.id}`, `a double tap on "${m.dbl.text}" (card ${m.dbl.card}) sent box ${r.id} (${r.cells[0]}) to the sheet: after the first tap, "${sec.text}" was under the finger, and auto-send is off` + at); continue; }
        if (!m.autoWindow()) { m.bad('writes', 'append-without-send', `box ${r.id} (${r.cells[0]}) was written to the sheet though nobody tapped Send and auto-send is off` + at); continue; }
        m.count('auto-send');
        const why = m.blocked(r.id);
        if (why) m.bad('auto-send', why.sig, `auto-send wrote box ${r.id} (${r.cells[0]}) into the sheet ${why.text}` + at);
      }
    } else if (op === 'update' || op === 'photos') {
      m.count('writes');
      if (e.app !== 'v39') m.bad('writes', 'row-number-write', `app v40 sent a ${op} request by row number (row ${body.row}): it writes only by box code` + at);
      if (op === 'update' && !m.updOk) m.bad('writes', 'update-without-tap', `sheet row ${body.row} was rewritten though nobody tapped Update` + at);
    } else if (op === 'updateId') {
      m.count('writes');
      if (m.dbl && m.aliasOf(m.dbl.card).has(idPart(body.stamp))) m.dbl.updates++;
      if (!m.updOk) m.bad('writes', 'update-without-tap', `the row of box code ${body.stamp} was rewritten though nobody tapped Update` + at);
      for (const b of (m.snap ? m.snap.boxes : [])) if (b.rid === body.stamp) for (const t of [...m.typed.values()]) if (t.box === b.id && t.field !== 'note' && t.norm === '') m.typed.delete(t.box + '|' + t.field);
    } else if (op === 'claim') {
      m.count('writes');
      if (m.dbl && (body.boxId === m.dbl.card || m.aliasOf(m.dbl.card).has(idPart(body.stamp)))) m.dbl.claims.push(body.mode);
    } else if (op === 'photosId') {
      m.count('writes');
      if (e.mode !== 'ids' && !m.world.idsOn()) { /* refused below codes: nothing written */ }
    } else if (op === 'printAdd') {
      m.count('writes');
      if (!m.printOk && !(m.settings.setAutoPrint || m.printGrace)) m.bad('writes', 'print-without-tap', `a label for ${body.name} was queued though nobody tapped Print and auto-print is off` + at);
    } else if (op === 'setTab') { m.count('two-tap'); m.unlinkArmed.clear(); if (!m.auth.setTab) m.bad('two-tap', 'device-moved', `a linked device was moved to ${body.tab} without the Move button being tapped` + at); }
    else if (op === 'unlink') { m.count('two-tap'); m.unlinkArmed.clear(); if (!m.auth.unlink) m.bad('two-tap', 'unlink', `device ${body.id} was unlinked without a second tap on its Unlink button` + at); }
    else if (op === 'pairApprove') { m.count('writes'); if (!m.auth.pairApprove) m.bad('writes', 'link-without-tap', 'a device was linked though nobody tapped Link' + at); }
    if (op === 'photos' && m.world.kind === 'fake') {
      // whose photos, by the bytes: they may only go to that box's own row
      const row = (m.world.fake.rows[tab] || [])[+body.row - 10], foreign = row && (row.pics || []).filter(p => { const f = m.world.drive.get(p.id); return f && f.other; });
      if (foreign && foreign.length && (body.photos || []).length) m.bad('writes', 'photos-over-other-links', `a photo save to row ${tab}!${body.row} would replace another phone's photo links there (${foreign.map(p => p.label).join(', ')}) on this backend` + at);
    }
  }
  // After a sheet write was answered: which rows changed, judged against who really owns them (TRUTH).
  onDone(e, body, reply) {
    const m = this, w = m.world, at = ` [${e.op} request, step ${m.step}, last tap ${m.tapText()}]`;
    if (e.op === 'append' && reply && Array.isArray(reply.placed)) for (const p of reply.placed) {
      if (p.again || [...(e.pre || new Map()).values()].some(x => x.tab === (reply.tab || e.tab) && x.r === p.row && !isEmpty7(x.ag))) continue;
      m.count('once');
      let n = (w.placed.get(p.id) || []).length, ok = 1 + (m.resendOk.get(p.id) || 0);
      // "Send as a new row" tapped on this box (and its question, if any, answered OK): one more row is its due
      if (n > ok && m.resendArm.has(p.id)) { m.resendArm.delete(p.id); m.resendOk.set(p.id, ok); ok++; }
      if (n > ok) m.bad('once', 'row-written-twice', `box ${p.id} was written to the sheet ${n} times (rows ${(w.placed.get(p.id) || []).map(x => x.tab + '!' + x.row).join(', ')}); ${ok} allowed [step ${m.step}]`);
    }
    if (e.op === 'photos' && w.kind === 'fake' && reply && Array.isArray(reply.links)) (body.photos || []).slice(0, reply.links.length).forEach(p => { const k = b64Key(p.b64); for (const ph of m.photos) if (ph.key === k) ph.inDrive = true; });
    if (e.op === 'photosId' && reply && Array.isArray(reply.saved)) for (const s of reply.saved) { const k = w.fileKey(s.id); for (const ph of m.photos) if (ph.key === k) ph.inDrive = true; }
    if (e.op === 'claim' && m.attachOk && body.mode === 'attach' && body.boxId === m.attachOk.card && reply && !reply.error) {
      const obj = [...(e.post || new Map()).entries()].find(([o, x]) => x.r === +reply.row && x.tab === (reply.tab || e.tab));
      if (obj) m.addAlias(body.boxId, ownerId(w.owner(obj[0])));
    }
    if (!e.pre || !e.post) return;
    if (e.app === 'v39' && !w.idsOn()) return;            // v39 on the live v10: as today (not judged here)
    const myTab = e.tab || w.tabOf(String(body.token || ''));
    // (an office edit made between the backend's read and its write — SPEC-8 / DONE-FIX-8 "risks that remain" 1: caught
    // afterwards by MOVED, not prevented — gets signatures of its own: writes:race:…)
    const R = e.race ? 'race:' : '', atR = e.race ? at + ` [the office: ${e.race}, inside this request]` : at;
    for (const [obj, z] of e.post) {
      const a = e.pre.get(obj) || { tab: z.tab, r: z.r, ag: ['', '', '', '', '', '', ''], links: [], bk: '' };
      const agCh = keyOf7(a.ag) !== keyOf7(z.ag), add = z.links.filter(x => !a.links.includes(x)), gone = a.links.filter(x => !z.links.includes(x)), bkCh = a.bk !== z.bk;
      if (!agCh && !add.length && !gone.length && !bkCh) continue;
      const own = w.owner(obj), who = ownerId(own), where = `${z.tab}!${z.r}`;
      m.count('writes');
      if (agCh && own && who !== 'none') { const set = m.wrote.get(who) || new Set(); z.ag.forEach((v, i) => set.add(i + '|' + (i === 6 ? canon(v) : alnum(v)))); m.wrote.set(who, set); }   // what this phone put in the box's row
      if (z.tab !== myTab && (agCh || add.length || gone.length || (bkCh && z.bk))) m.bad('writes', R + 'other-tab', `a ${e.op} request of this phone (its log: ${myTab}) changed row ${where} of another log` + at);
      if (e.op === 'append') continue;                   // (a new row: its owner is set from the answer; Send's own rules)
      for (const id of add) {                           // judged once the step is over (a photo Moved meanwhile: its new box)
        const k = w.fileKey(id);
        m.photoJudge.push({ k, who, own, where, at: atR, R, dropped: m.dropped.has(k) });
      }
      const addKeys = new Set(add.map(id => w.fileKey(id)));
      for (const id of gone) if (!addKeys.has(w.fileKey(id))) m.photoJudge.push({ k: w.fileKey(id), who, own, where, at: atR, R, removed: true });
      if (agCh && (!isEmpty7(a.ag) || /^(update|updateId)$/.test(e.op))) m.updJudge.push({ who, own, where, a: a.ag, z: z.ag, card: m.updCard, op: e.op, at: atR, R });   // A–G rewritten (an Update): judged with the cards as they are after it
      if (bkCh && z.bk) {                                // a box code put on a row (append, claim): it must be that box's row
        const x = idPart(z.bk);
        if (!m.aliasOf(x).has(who) && !(e.op === 'claim' && m.attachOk && m.attachOk.card === x)) m.bad('writes', R + 'code-on-wrong-row', `box ${x}'s code was put on row ${where}, which is ${describe(own)} — every later write of that box goes there` + at);
      }
    }
  }
  // A photo linked in a row: it is a photo of the box that row belongs to (by the bytes; a photo the operator Moved this
  // step counts for its old box and its new one).
  judgePhotos() {
    const m = this;
    for (const j of m.photoJudge.splice(0)) {
      if (j.removed) { if (!m.dropped.has(j.k) && !m.moved.has(j.k)) { const x = m.keyBox(j.k); m.bad('writes', j.R + 'link-removed', `the link of photo ${j.k} (${x ? 'box ' + x : 'whose box is unknown'}) was taken out of row ${j.where} (${describe(j.own)}) though nobody removed or moved that photo` + j.at); } continue; }
      const p = m.photos.find(x => x.key === j.k && x.box && x.state !== 'gone') || m.photos.find(x => x.key === j.k && x.box), boxes = [p ? p.box : m.world.otherKeys.get(j.k)].concat(p && p.prevBox && p.movedStep >= m.step - 1 ? [p.prevBox] : []).filter(Boolean);
      if (process.env.FUZZ_TRACE) console.log(`    ~ judge ${j.k} in ${j.where} (${j.who}): boxes ${boxes.join(',')} step ${m.step}`);
      if (!boxes.length) continue;
      if (boxes.some(x => m.aliasOf(x).has(j.who))) { for (const x of boxes) if (m.aliasOf(x).has(j.who)) m.everLinked.add(x + '|' + j.k); }
      else m.bad('writes', j.R + 'photo-on-wrong-row', `a photo of box ${boxes[0]} (${j.k}) was linked in row ${j.where}, which is ${describe(j.own)} — not that box's row` + j.at);
      if (j.dropped) m.bad('writes', j.R + 'removed-photo-linked-again', `photo ${j.k}, which the operator removed from box ${boxes[0]} (Remove / Move), was linked again in row ${j.where}` + j.at);
    }
  }
  // An Update rewrote A–G of a row: that row is the box's own (by the TRUTH) whose card holds what was written.
  judgeUpdates(snap) {
    const m = this;
    for (const u of m.updJudge.splice(0)) {
      const cands = u.card ? [u.card] : snap.boxes.map(b => b.id);
      const fits = cands.filter(id => {
        if (!m.aliasOf(id).has(u.who)) return false;
        const sb = snap.boxes.find(b => b.id === id); if (!sb) return false;
        const card = rowCells(sb.row || {});
        return [0, 1, 2, 3, 4, 5, 6].every(i => cellKey(u.a[i], i) === cellKey(u.z[i], i) || cellKey(u.z[i], i) === cellKey(card[i], i));
      });
      m.count('writes');
      if (!fits.length) m.bad('writes', u.R + 'update-wrong-row', `${u.op} rewrote row ${u.where} (${describe(u.own)}: ${u.a.slice(0, 4).join(' / ')} → ${u.z.slice(0, 4).join(' / ')}) — not with what ${u.card ? 'card ' + u.card + ' (Update tapped there)' : 'any card with a change'} holds for its own row` + u.at);
    }
  }
  // called with what was tapped, before the tap goes to the app
  beforeTap(d, dom, snap) {
    const m = this, w = m.world; m.lastTap = d; m.lastTapStep = m.step;
    if (m.focus && !(d.field && d.card === m.focus.box && d.field === m.focus.field) && !(m.focus.id && d.id === m.focus.id)) m.focus = null;
    if (d.photo) { m.lbArmed = false; m.lbPid = d.photo; }
    if (d.card && d.card === m.inProgress && d.act && d.act !== 'toggle') m.inProgress = null;
    const rowObjWithStamp = card => { const al = m.aliasOf(card); for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) if (x.bk && (idPart(x.bk) === card || al.has(idPart(x.bk)))) return x; return null; };
    const rowAt = r => w.rowsOf(w.myTab()).find(x => x.r === +r);
    switch (d.act) {
      case 'del': m.armedDel = d.card; break;
      case 'del-no': m.armedDel = null; break;
      case 'del-yes': if (m.armedDel === d.card) m.auth.delBox = d.card; m.armedDel = null; break;
      case 'send1': m.sendBox.add(d.card); break;
      case 'resend': m.sendBox.add(d.card); m.resendTap = d.card; m.resendArm.add(d.card); break;
      case 'upd': m.updOk = true; m.updCard = d.card; break;
      case 'upd-undo': m.updOk = true; m.updCard = d.card; m.release(d.card); break;
      case 'lineqty': case 'linesame': m.countFixAt.set(d.card, { at: m.now, seq: m.world.seq }); m.release(d.card, 'contents'); m.unblock(d.card, ['count-unsure']); break;
      case 'totals': m.release(d.card, 'contents'); break;
      case 'ok': m.unblock(d.card, ['no-weight', 'count-unsure']); break;
      case 'reread': case 'cam': m.unblock(d.card, ['count-unsure']); break;
      case 'still': { const x = rowObjWithStamp(d.card); if (x) m.addAlias(d.card, ownerId(w.owner(x.obj))); break; }   // the operator says: the row as it is now is this box
      case 'keep': { const x = rowAt(d.row); if (x) m.addAlias(d.card, ownerId(w.owner(x.obj))); break; }
      case 'attach-row': case 'attach-hint': m.attachOk = { card: d.card, row: +d.row, step: m.step }; break;
      case 'notephrase': {
        const c = (dom.cards || []).find(x => x.id === d.card), own = m.typed.get(d.card + '|note'), cur = String(own ? own.raw : c && c.fields.note != null ? c.fields.note : '').trim(), ph = NOTE_PHRASES[+d.phrase];   // (what the field shows: what was last typed there, else what the card had)
        if (ph) m.setTyped(d.card, 'note', [cur, ph].filter(Boolean).join('; '), false);
        m.unblock(d.card, ['count-unsure']); break;
      }
    }
    switch (d.id) {
      case 'sendBtn': if (d.mode === 'send') m.sendAll = true; else if (d.mode === 'update') { m.updOk = true; m.updCard = null; } break;
      case 'ppGo': m.printOk = true; break;
      case 'lbDel': if (d.text === 'Tap again to remove' && m.lbArmed) m.auth.delPhoto = true; else m.lbArmed = true; break;
      case 'lbMoveBtn': m.auth.movePhoto = true; break;
      case 'pendClear': m.pendArmed = true; break;
      case 'pendClearNo': m.pendArmed = false; break;
      case 'pendClearYes': if (m.pendArmed) m.auth.clearPending = true; m.pendArmed = false; break;
      case 'pendSort': m.auth.sort = true; break;
      case 'purgeBtn': if (/^Tap again/.test(d.text) && m.purgeTapAt != null && m.now - m.purgeTapAt <= 10300) m.auth.purge = true; m.purgeTapAt = m.now; break;
      case 'pairApproveBtn': m.auth.pairApprove = true; break;
      case 'devListBtn': m.unlinkArmed.clear(); break;
      case 'curFinish': case 'newBoxBtn': case 'camDone': case 'camClose': m.inProgress = null; break;
      case 'apPlus': m.apN = Math.min(20, m.apN + 1); break;
      case 'apMinus': m.apN = Math.max(1, m.apN - 1); break;
    }
    if (d.type === 'checkbox' && d.id in m.settings) {
      m.settings[d.id] = !d.checked;
      if (d.id === 'setAutoSend' && d.checked) m.autoGrace = true;      // switched off: a send already on its way may still land
      if (d.id === 'setAutoPrint' && d.checked) m.printGrace = true;
    }
    // "#s is row N … mark as sent / mark as that box": this box is that row's box from now on (the operator said so)
    // (the repeat is the row with this box's tracking — the button names it by number, but rows move under it)
    if (d.adopt !== '') { const x = d.text.match(/^#(\d+) is row (\d+)/), b = x && snap.boxes.find(o => o.day === dom.day && o.seq === +x[1]); if (b) { const t = alnum((b.row || {}).tracking); for (const tab of [MAIN, MARC]) for (const y of w.rowsOf(tab)) if (!y.sep && t && alnum(y.ag[1]) === t && ownerId(w.owner(y.obj)) !== b.id) m.addAlias(b.id, ownerId(w.owner(y.obj))); m.adoptTap = b.id; } }
    if (d.move) m.auth.setTab = true;
    if (d.dev && /danger/.test(d.cls)) { if (d.text === 'Tap again to unlink' && m.unlinkArmed.has(d.dev)) m.auth.unlink = true; else m.unlinkArmed.add(d.dev); }
    const b = m.boxes.get(d.card); if (b && d.act && !['toggle', 'del', 'del-no', 'inv', 'print', 'printn', 'totals'].includes(d.act)) b.touched = m.step;
  }
  setTyped(box, field, raw, stay, id) {
    const m = this, norm = (NORM[field] || String)(raw);
    m.typed.set(box + '|' + field, { box, field, raw, norm, at: m.now, state: 'typing', step: m.step });
    m.focus = stay ? { box, field, raw, id: id || '' } : null;
    const b = m.boxes.get(box);
    if (b) { if (field === 'weight' && norm !== '') b.blockers.delete('no-weight'); if (field === 'customer') b.blockers.delete('watch'); if (field === 'note' || field === 'contents') b.blockers.delete('count-unsure'); }
  }
  stepStart(step) { this.step = step; this.auth = {}; this.resendTap = null; this.adoptTap = null; if (this.attachOk && this.attachOk.step < step - 1) this.attachOk = null; }
}
function describe(o) {
  if (!o) return 'a row the harness never saw written';
  if (o.kind === 'own') return `box ${o.box}'s row${o.copy ? ' (a copy)' : ''}`;
  if (o.kind === 'other') return `another phone's box ${o.box}${o.copy ? ' (a copy)' : ''}`;
  if (o.kind === 'typed') return o.box ? `a row the office typed for box ${o.box}` : `a row the office typed (#${o.n})`;
  if (o.kind === 'empty') return `a row emptied by hand (it was ${o.was})`;
  return o.kind;
}

module.exports = { KEY, NAME, REPO, H, G6, sleep, mulberry32, Violation, HarnessError, T0, DAY, dayKey, capsDate, labelKey, insideKey, kstr, keyInfo, jpegDims, b64Key, labelOf, itemOf, pool, ensurePool,
  SEED_LABELS, SEED_INSIDES, MAX_LABELS, MAX_INSIDES, OTHER_LABELS, OTHER_INSIDES, POOL_LABELS, POOL_INSIDES, MAIN, MARC, WATCH, WRITES, makeWorld, buildSeed, buildSeedGs, INIT, PROBE, LITE, MEMORY, IDBSNAP, SEEDSTORE, SETLS, SCAN, GATHER, cardState,
  caps, NORM, canon, same, NOTE_PHRASES, Model, ownerId, describe, idPart, devTag, alnum, cellKey, keyOf7, v10src, v39html, gitShow };
