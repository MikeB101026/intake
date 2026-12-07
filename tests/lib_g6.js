// Helpers for the G6 tests (not a test itself): backend/Code.gs itself, run in node against fakes of the Apps Script
// services it uses — a spreadsheet (A1 ranges, display values with dates as the sheet shows them, formulas, rows
// inserted or deleted by hand moving every row below them and named ranges with them), CacheService, LockService,
// script properties, DriveApp (one photo folder), Utilities and ContentService. Also a backend for the Playwright
// harness (h.js) that answers every request with that Code.gs, except Claude's (lib_g1's fake Claude).
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDate = v => Object.prototype.toString.call(v) === '[object Date]';
const colNum = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const signed = bytes => Array.from(bytes).map(b => (b > 127 ? b - 256 : b));
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayKey(new Date());
const daysAgo = n => dayKey(new Date(Date.now() - n * 86400000));
const dateOf = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shownDay = day => { const d = dateOf(day); return `${d.getDate()} ${MONS[d.getMonth()]} ${d.getFullYear()}`; };

class Range {
  constructor(sh, r, c, nr, nc) {
    if (!(nr >= 1) || !(nc >= 1)) throw new Error('The number of rows in the range must be at least 1.');
    Object.assign(this, { sh, r, c, nr, nc });
  }
  getRow() { return this.r; }
  getColumn() { return this.c; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  getSheet() { return this.sh; }
  getA1Notation() { return colName(this.c) + this.r + (this.nr > 1 || this.nc > 1 ? ':' + colName(this.c + this.nc - 1) + (this.r + this.nr - 1) : ''); }
  grid(f) { const o = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(f(this.r + i, this.c + j)); o.push(row); } return o; }
  getDisplayValues() { this.sh.reads.push([this.r, this.nr]); return this.grid((r, c) => this.sh.disp(r, c)); }
  getDisplayValue() { return this.sh.disp(this.r, this.c); }
  getValue() { return this.getValues()[0][0]; }
  getFormulas() { return this.grid((r, c) => { const v = this.sh.get(r, c); return typeof v === 'string' && v.startsWith('=') ? v : ''; }); }
  // a formula's value is what it shows (HYPERLINK: its label); other cells give what is stored
  getValues() { return this.grid((r, c) => { const v = this.sh.get(r, c); return v == null ? '' : typeof v === 'string' && v.startsWith('=') ? this.sh.disp(r, c) : v; }); }
  setValue(v) { return this.setValues([[v]]); }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some(row => row.length !== this.nc)) throw new Error('The number of rows or columns in the data does not match the range.');
    const hook = this.sh.ss.beforeWrite;                 // a test's hand edit between the backend's lock read and its write
    if (hook) { this.sh.ss.beforeWrite = null; hook(this); }
    vals.forEach((row, i) => row.forEach((v, j) => this.sh.set(this.r + i, this.c + j, v)));
    this.sh.writes.push([this.r, this.c, this.nr, this.nc]);
    return this;
  }
  setNumberFormat() { return this; }
  setFontSize(n) { this.grid((r, c) => this.sh.fonts.set(r + ',' + c, n)); return this; }
  protect() { const p = { setDescription() { return p; }, setWarningOnly() { return p; } }; this.sh.protected = true; return p; }
}
class Sheet {
  constructor(name, ss) { this.name = name; this.ss = ss; this.rows = new Map(); this.reads = []; this.writes = []; this.maxCols = 63; this.fonts = new Map(); }
  get(r, c) { const row = this.rows.get(r); return row ? row.get(c) : undefined; }
  set(r, c, v) { let row = this.rows.get(r); if (!row) this.rows.set(r, (row = new Map())); if (v === '' || v == null) row.delete(c); else row.set(c, v); }
  disp(r, c) {
    const v = this.get(r, c);
    if (v == null) return '';
    if (isDate(v)) return `${v.getDate()} ${MONS[v.getMonth()]} ${v.getFullYear()}`;    // the 'd mmm yyyy' format
    if (typeof v === 'string' && v.startsWith('=')) { const m = v.match(/^=HYPERLINK\("[^"]*","([^"]*)"\)$/); return m ? m[1] : v; }
    return String(v);
  }
  getRange(a, b, nr, nc) {
    if (typeof a === 'string') {
      const m = a.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
      if (!m) throw new Error('Range not found');
      const c1 = colNum(m[1]), r1 = +m[2], c2 = m[3] ? colNum(m[3]) : c1, r2 = m[4] ? +m[4] : r1;
      return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
    }
    return new Range(this, a, b, nr == null ? 1 : nr, nc == null ? 1 : nc);
  }
  // As Google Sheets does it by hand: rows from r down move, and so do named ranges below (or around) them.
  insertRowsBefore(r, n) {
    this.ss.handEdits = (this.ss.handEdits || 0) + 1;
    const next = new Map(); for (const [k, v] of this.rows) next.set(k >= r ? k + n : k, v); this.rows = next;
    for (const x of this.ss.named.values()) if (x.sheet === this) { if (r <= x.r1) { x.r1 += n; x.r2 += n; } else if (r <= x.r2) x.r2 += n; }
  }
  deleteRows(r, n) {
    this.ss.handEdits = (this.ss.handEdits || 0) + 1;
    const next = new Map(); for (const [k, v] of this.rows) { if (k < r) next.set(k, v); else if (k >= r + n) next.set(k - n, v); } this.rows = next;
    for (const [name, x] of [...this.ss.named]) if (x.sheet === this) {
      const above = Math.max(0, Math.min(r + n - 1, x.r1 - 1) - r + 1), upTo = Math.max(0, Math.min(r + n - 1, x.r2) - r + 1);
      x.r1 -= above; x.r2 -= upTo;
      if (x.r2 < x.r1) this.ss.named.delete(name);
    }
  }
  getName() { return this.name; }
  getParent() { return this.ss; }
  getMaxRows() { return 20000; }
  getLastRow() { let n = 0; for (const [k, row] of this.rows) if (row.size && k > n) n = k; return n; }
  getMaxColumns() { return this.maxCols; }
  insertColumnsAfter(c, n) { this.maxCols += n; }
  hideColumns() {}
  // Hand edits as Google Sheets does them. A whole row (every column, its box code in BK too) moves or is copied; a part
  // of a row (A:G, or A:H) moves without the cells right of it.
  rowCopy(r) { return new Map(this.rows.get(r) || []); }
  copyRow(from, to) { this.insertRowsBefore(to, 1); const src = from >= to ? from + 1 : from; this.rows.set(to, this.rowCopy(src)); }   // a copy inserted at `to`
  moveRow(from, to) {                                  // drag a whole row: it lands so that it is row `to` afterwards
    const r = this.rowCopy(from); this.deleteRows(from, 1); this.insertRowsBefore(to, 1); this.rows.set(to, r);
  }
  cutRow(from, to) { this.rows.set(to, this.rowCopy(from)); this.rows.set(from, new Map()); }   // cut a whole row, paste it on row `to`
  cutCells(from, to, c1 = 1, c2 = 7) {                 // cut A:G (by default) and paste them on row `to`: BK stays behind
    for (let c = c1; c <= c2; c++) { this.set(to, c, this.get(from, c)); this.set(from, c, ''); }
  }
  clearCells(r, c1 = 1, c2 = 7) { this.ss.handEdits = (this.ss.handEdits || 0) + 1; for (let c = c1; c <= c2; c++) this.set(r, c, ''); }
  // Sort rows r1..r2 by key(row8 shown) — every column (a whole-sheet sort) or only columns 1..cols (A:H selected).
  sortRows(r1, r2, key, cols) {
    const rs = []; for (let r = r1; r <= r2; r++) rs.push({ r, k: key(this.row(r)), m: this.rowCopy(r) });
    rs.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r - b.r));
    rs.forEach((x, i) => {
      const at = r1 + i;
      if (!cols) { this.rows.set(at, x.m); return; }
      for (let c = 1; c <= cols; c++) this.set(at, c, x.m.get(c));
    });
  }
  id(r) { const v = this.get(r, 63); return v == null ? '' : String(v); }
  // Test helpers
  row(r) { return [1, 2, 3, 4, 5, 6, 7, 8].map(c => this.disp(r, c)); }
  findRows(pred) { return [...this.rows.keys()].sort((a, b) => a - b).filter(r => pred(this.row(r), r)); }
}
class Spreadsheet {
  constructor(tab) { this.named = new Map(); this.sheets = new Map([[tab, new Sheet(tab, this)]]); }
  getSheetByName(n) { return this.sheets.get(n) || null; }
  addSheet(n) { const s = new Sheet(n, this); this.sheets.set(n, s); return s; }
  getRangeByName(n) { const x = this.named.get(n); return x ? new Range(x.sheet, x.r1, x.c, x.r2 - x.r1 + 1, x.nc) : null; }
  setNamedRange(n, range) { this.named.set(n, { sheet: range.sh, r1: range.r, r2: range.r + range.nr - 1, c: range.c, nc: range.nc }); }
  getName() { return 'fake intake sheet'; }
}
function makeCache() {
  const m = new Map(), c = { store: m, fail: false, skew: 0 };
  const now = () => Date.now() + c.skew;
  const live = k => { const e = m.get(k); if (!e) return null; if (e.exp <= now()) { m.delete(k); return null; } return e.v; };
  const check = () => { if (c.fail) throw new Error('Service invoked too many times: cache (test)'); };
  Object.assign(c, {
    get(k) { check(); return live(k); },
    put(k, v, ttl) { check(); m.set(k, { v: String(v), exp: now() + Math.min(ttl || 600, 21600) * 1000 }); },
    getAll(keys) { check(); const o = {}; keys.forEach(k => { const v = live(k); if (v != null) o[k] = v; }); return o; },
    putAll(o, ttl) { check(); for (const k of Object.keys(o)) c.put(k, o[k], ttl); },
    remove(k) { m.delete(k); },
    removeAll(keys) { keys.forEach(k => m.delete(k)); },
  });
  return c;
}
function makeDrive() {
  const files = new Map(); let n = 0;
  const handle = (id, f) => ({
    getId: () => id, getName: () => f.name, isTrashed: () => !!f.trashed, getUrl: () => `https://drive.google.com/file/d/${id}/view?usp=drivesdk`,
    getBlob: () => ({ getBytes: () => f.bytes }),
    getParents: () => { let done = false; return { hasNext: () => !done, next: () => { done = true; return { getId: () => f.folder }; } }; },
  });
  return {
    files,
    getFolderById: folder => ({
      getId: () => folder, getName: () => 'Intake photos',
      getFilesByName: name => { const matches = [...files.entries()].filter(([, f]) => f.folder === folder && f.name === name); let i = 0; return { hasNext: () => i < matches.length, next: () => { const [id, f] = matches[i++]; return handle(id, f); } }; },
      createFile: blob => { if (files.failAfter != null && files.size >= files.failAfter) throw new Error('Drive is busy (test).'); const id = 'GSF' + String(++n).padStart(6, '0') + 'drivefileidxxxxxxxx'; const f = { name: blob.name, bytes: blob.bytes, folder }; files.set(id, f); return handle(id, f); },
    }),
    getFileById: id => { const f = files.get(id); if (!f) throw new Error('No item with the given ID could be found.'); return handle(id, f); },
  };
}
// The backend: file (a Code.gs), props (script properties besides INTAKE_TOKEN 'tok'). → { call(body), ss, sh, props,
// cache, drive, version }. call() is doPost as the web app runs it: the reply object (or {error}).
function loadBackend({ file = path.join(process.env.REPO || require('path').resolve(__dirname, '..'), 'backend/Code.gs'), src, props = {}, tab = 'MAIN LOG (MBS)' } = {}) {
  const code = src || fs.readFileSync(file, 'utf8');
  const ss = new Spreadsheet(tab), sh = ss.getSheetByName(tab);
  String(props.LOGS || 'MARC').split('|').map(s => s.trim()).filter(Boolean).forEach(n => { if (!ss.getSheetByName(n)) ss.addSheet(n); });
  // ID_READY=1 in the environment: box codes on for every backend a test makes (the suites must pass both ways)
  const store = new Map(Object.entries(Object.assign({ INTAKE_TOKEN: 'tok', ANTHROPIC_API_KEY: 'test' }, process.env.ID_READY === '1' && !src ? { ID_READY: '1' } : {}, props)));
  const cache = makeCache(), drive = makeDrive(), logged = [];
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (store.has(k) ? store.get(k) : null), setProperty: (k, v) => { store.set(k, String(v)); },
      getProperties: () => Object.fromEntries(store), deleteProperty: k => { store.delete(k); } }) },
    SpreadsheetApp: { openById: () => ss, flush() { const f = ss.afterFlush; if (f) { ss.afterFlush = null; f(); } } },   // (a test's edit right after a write)
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => cache },
    DriveApp: drive,
    Utilities: {
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
      base64Decode: s => signed(Buffer.from(String(s), 'base64')),
      base64Encode: bytes => Buffer.from(Array.from(bytes).map(b => (b + 256) % 256)).toString('base64'),
      computeDigest: (alg, s) => signed(crypto.createHash('sha256').update(String(s), 'utf8').digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(), formatDate: d => String(d), sleep() {},
    },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    Logger: { log(m) { logged.push(String(m)); } },
    UrlFetchApp: { fetch() { throw new Error('no Claude in these tests'); } },
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\n;this.__api = { doPost, doGet, setup: typeof setup === "function" ? setup : null };', ctx, { filename: 'Code.gs' });
  const raw = body => JSON.parse(ctx.__api.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: 'tok' }, body)) } }).s);
  const be = { ss, sh, props: store, cache, drive, ctx, violations: [], invariant: true, logged, setup: () => ctx.__api.setup() };
  // Harness invariant (every test that runs Code.gs): a write op changes no row but the one it answers, the rows it placed
  // and separator rows (and a box code it takes off a row: keep, release, a resend's emptied row); the answered row
  // carries the request's (or the placed) box code.
  be.call = body => {
    const watch = be.invariant && /^(append|photosId|updateId|claim|photos|update)$/.test(String(body && body.op));
    const before = watch ? snapshot(ss) : null, hand = ss.handEdits || 0;
    const out = raw(body);
    if (watch) { const v = checkInvariant(ss, before, body, out, (ss.handEdits || 0) !== hand); if (v) { be.violations.push(v); console.log('FAIL invariant ' + v); process.exitCode = 1; } }
    return out;
  };
  be.version = JSON.parse(ctx.__api.doGet().s).v;
  return be;
}
const isSep = row8 => !String(row8[0] || '').trim() && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(String(row8[1] || ''));
function snapshot(ss) {
  const o = new Map();
  for (const [name, sh] of ss.sheets) { const m = new Map(); for (const [r, row] of sh.rows) if (row.size) m.set(r, JSON.stringify([...row].sort((a, b) => a[0] - b[0]).map(([c, v]) => [c, v instanceof Date ? 'D' + v.getTime() : v]))); o.set(name, m); }
  return o;
}
function checkInvariant(ss, before, body, out, handEdited) {
  const after = snapshot(ss), op = body.op, ok = new Set(), why = [];
  const idCol = 63, rowsOf = o => [o && o.row, ...((o && o.placed) || []).map(p => p.row)].filter(n => +n >= 2).map(Number);
  rowsOf(out).forEach(n => ok.add(n));
  if ((op === 'photos' || op === 'update') && +body.row >= 2) ok.add(+body.row);   // (v39: by row number)
  const T = out.tab || body.tab || null;
  for (const [name, sh] of handEdited ? [] : ss.sheets) {     // (rows moved by the test's own hand edit meanwhile: not judged)
    const b = before.get(name) || new Map(), a = after.get(name) || new Map();
    for (const r of new Set([...b.keys(), ...a.keys()])) {
      if (b.get(r) === a.get(r)) continue;
      if (ok.has(r) && (!T || name === T)) continue;
      if (isSep(sh.row(r))) continue;
      // only its box code came off (keep, release, a resend's or a claim's emptied row; a separator) → allowed
      const was = JSON.parse(b.get(r) || '[]').filter(([c]) => c !== idCol), now = JSON.parse(a.get(r) || '[]').filter(([c]) => c !== idCol);
      if (JSON.stringify(was) === JSON.stringify(now) && !sh.id(r)) continue;
      why.push(`${op}: ${name} row ${r} changed but the answer names ${[...ok].join(',') || 'no row'}`);
    }
  }
  if (!out.error) {
    const sh = ss.sheets.get(T) || [...ss.sheets.values()][0];
    if ((op === 'photosId' || op === 'updateId') && sh.id(out.row) !== body.stamp) why.push(`${op}: row ${out.row} carries ${sh.id(out.row) || 'no code'}, not ${body.stamp}`);
    if (op === 'append') for (const p of out.placed || []) if (p.stamp && sh.id(p.row) !== p.stamp) why.push(`append: row ${p.row} carries ${sh.id(p.row) || 'no code'}, not ${p.stamp}`);
    if (op === 'claim' && out.stamp && sh.id(out.row) !== out.stamp) why.push(`claim: row ${out.row} carries ${sh.id(out.row) || 'no code'}, not ${out.stamp}`);
  }
  return why.join('; ');
}
// The original v37 repo's Code.gs (backend v9, as deployed now).
const v9src = () => cp.execFileSync('git', ['-C', require('path').resolve(__dirname, '..'), 'show', '087d4d5:backend/Code.gs'], { encoding: 'utf8' });

// Sheet contents, as the backend writes them.
function sepRow(sh, row, day) { const d = dateOf(day); sh.set(row, 2, d); sh.set(row, 8, d); }
function boxRow(sh, row, day, cells, links) {
  const c = cells;
  [String(c[0]).toUpperCase(), String(c[1]), Number(c[2]) || 1, isNaN(Number(c[3])) || c[3] === '' ? c[3] : Number(c[3]), String(c[4]).toUpperCase(), c[5], c[6], dateOf(day)]
    .forEach((v, i) => sh.set(row, i + 1, v));
  (links || []).forEach((l, i) => sh.set(row, 48 + i, `=HYPERLINK("https://drive.google.com/file/d/${l.id}/view","${l.label}")`));
}
// A log: the days given (oldest first), each with its separator row and n rows, from row `from`. Returns the last row.
function fillLog(sh, from, days, n, mk) {
  let r = from;
  for (const day of days) {
    sepRow(sh, r++, day);
    for (let i = 0; i < n; i++, r++) boxRow(sh, r, day, mk ? mk(day, i, r) : [`CUSTOMER ${r}`, `1Z${String(r).padStart(16, '0')}`, '1', '3', 'UPS', 'NO INVOICE', `THING ${r} (1 TOTAL)`]);
  }
  return r - 1;
}

// For the Playwright harness: every request answered by Code.gs, Claude by lib_g1's fake. ctl.lose {op: n}: done,
// then the answer is lost on the way back; ctl.ops: every op that arrived.
function harnessBackend(be, ctl = {}) {
  const L = require('./lib_g1.js');
  const claude = L.makeBackend(ctl);
  ctl.ops = ctl.ops || []; ctl.lose = ctl.lose || {}; ctl.bodies = ctl.bodies || [];
  return async (op, body, calls) => {
    ctl.ops.push(op); ctl.bodies.push(body);
    if (ctl.hook) { const r = await ctl.hook(op, body); if (r === 'ABORT') return 'ABORT'; if (r !== undefined) return r; }
    if (op === 'claude' || op === 'warm') return claude(op, body, calls);
    await L.sleep(30);
    const out = be.call(body);
    if (ctl.lose[op] > 0 && !out.error) { ctl.lose[op]--; return 'ABORT'; }
    return out;
  };
}
function report(name, ok, why) { console.log(ok ? `PASS ${name}` : `FAIL ${name} ${why || ''}`); process.exit(ok ? 0 : 1); }
// The real Code.gs (box codes on unless ids: false) behind a test's own simple sheet model, so the older test libraries
// (lib_g4, lib_g2) answer as backend v11 does instead of with a fake of it. model: { rows() → [[n, row]], get(n), set(n,
// row) } where a row is { day: 'YYYY-MM-DD', cells: A–G as shown, pics: [{id, label}], bid } (bid: its box code, kept on
// the row object, so a row the test moves by hand moves its code with it). drive: Map(id → {b64, label}) the test reads.
// Each request: the model is written into Code.gs's sheet, Code.gs answers, and the sheet is read back into the model
// (the same row objects, changed in place; rows Code.gs wrote are added). → async (op, body) => answer | undefined (not a
// sheet request: the test library answers it). Records rec.writes ({op, rows|row}), rec.uploads ({row, n, ids}).
const SHEET_OPS = /^(ping|dayRows|append|dupes|photosId|updateId|claim|locate|photoGet|update|photos|tabs|devices)$/;
function bridge(model, drive, rec = {}, { tab = 'T', ids = true, props = {}, start = 100 } = {}) {
  const be = loadBackend({ tab, props: Object.assign({ TAB: tab, LOGS: 'MARC', LAST_SEP: JSON.stringify({ row: 2, day: '9999-12-31' }) }, ids ? { ID_READY: '1' } : {}, props) });
  rec.be = be; rec.writes = rec.writes || []; rec.uploads = rec.uploads || [];
  const sh = be.sh, folder = 'folder';
  const dayOf = shown => { const m = String(shown || '').match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/); return m ? `${m[3]}-${String(MONS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  const linksOf = n => { const o = []; for (let c = 48; c <= 62; c++) { const f = String(sh.get(n, c) || ''); const m = f.match(/\/d\/([\w-]{10,})[^"]*"\s*,\s*"([^"]*)"/); if (m) o.push({ id: m[1], label: m[2] }); } return o; };
  const push = () => {
    sh.rows = new Map();
    let end = 1;
    for (const [n, r] of model.rows()) {
      if (!r) continue;
      if ((r.cells || []).some(v => String(v == null ? '' : v).trim())) boxRow(sh, n, r.day, r.cells, (r.pics || []).slice(0, 15).map(p => ({ id: p.id, label: p.label })));
      else (r.pics || []).forEach((l, i) => sh.set(n, 48 + i, `=HYPERLINK("https://drive.google.com/file/d/${l.id}/view","${l.label}")`));   // (a row emptied by hand)
      if (r.bid) sh.set(n, 63, r.bid);
      end = Math.max(end, n);
    }
    if (!sh.rows.has(start - 1)) sh.set(start - 1, 2, 'LOG');   // (the end of the log: Code.gs's findEnd_ needs a row there)
    be.props.set('NEXT_ROW', String(Math.max(end, start - 1) + 1));
    for (const [id, f] of drive) if (!be.drive.files.has(id)) be.drive.files.set(id, { name: f.name || id + '.jpg', bytes: Array.from(Buffer.from(String(f.b64 || ''), 'base64')), folder: be.props.get('PHOTO_FOLDER_ID') || '1LVsQwAzpHMGiKzrJL0Cw1Q-l9LkalZ-w' });
  };
  const pull = () => {
    for (const n of [...sh.rows.keys()].sort((a, b) => a - b)) {
      const row = sh.row(n);
      if (!row.slice(0, 7).some(v => String(v).trim()) || (n === start - 1 && row[1] === 'LOG' && !model.get(n))) continue;
      const fresh = { day: dayOf(row[7]), cells: row.slice(0, 7), pics: linksOf(n), bid: sh.id(n) || undefined };
      const r = model.get(n);
      if (r) { r.cells = fresh.cells; r.pics = fresh.pics; if (fresh.day) r.day = fresh.day; if (fresh.bid) r.bid = fresh.bid; else delete r.bid; }
      else model.set(n, fresh);
    }
    for (const [id, f] of be.drive.files) if (!drive.has(id)) drive.set(id, { b64: Buffer.from(f.bytes.map(b => (b + 256) % 256)).toString('base64'), label: '' });
  };
  return async (op, body) => {
    if (!SHEET_OPS.test(op)) return undefined;
    push();
    const out = be.call(body);
    pull();
    if (!out.error) {
      if (op === 'append' && (out.placed || []).some(p => !p.again)) rec.writes.push({ op: 'append', rows: out.placed.filter(p => !p.again).map(p => p.row) });
      if (op === 'updateId' || op === 'update') rec.writes.push({ op, row: +out.row || +body.row, cells: (model.get(+out.row || +body.row) || {}).cells });
      if (op === 'photosId' || op === 'photos') rec.uploads.push({ row: +out.row || +body.row, n: (out.saved || out.links || []).length, ids: (out.saved || []).map(x => x.id) });
      if (op === 'claim' && out.stamp) rec.writes.push({ op: 'claim', row: +out.row, mode: body.mode });
      for (const x of out.saved || []) { const f = drive.get(x.id); if (f && !f.label) f.label = x.label; }
    }
    return out;
  };
}
// Box codes (v11): a backend with them on; a linked device's access code (log: its tab, '' = the main log); a device's
// tag and a box's code as Code.gs makes them (who.id '' = the main access code).
const idsBackend = (o = {}) => loadBackend(Object.assign({}, o, { props: Object.assign({ ID_READY: '1' }, o.props || {}) }));
function device(be, log = '', name = 'Test phone') {
  const id = crypto.randomBytes(6).toString('hex'), secret = crypto.randomBytes(32).toString('hex');
  be.props.set('DEV_' + id, JSON.stringify({ h: crypto.createHash('sha256').update(secret, 'utf8').digest('hex'), name, at: 'now', log }));
  return { id, token: 'dev_' + id + '_' + secret };
}
const devTag = id => crypto.createHash('sha256').update(id || 'main', 'utf8').digest('hex').slice(0, 4);
const stampOf = (boxId, devId) => boxId + '.' + devTag(devId);
// The live v10 backend (git 258f790) and app v39 (git 3f893b5), as the phones and Apps Script run them now.
const gitShow = spec => cp.execFileSync('git', ['-C', process.env.REPO || require('path').resolve(__dirname, '..'), 'show', spec], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const v10src = () => gitShow('258f790:backend/Code.gs');
const v39html = () => gitShow('3f893b5:index.html');
module.exports = { bridge, loadBackend, v9src, sepRow, boxRow, fillLog, harnessBackend, report, today, daysAgo, dateOf, shownDay, MONS, idsBackend, device, devTag, stampOf, v10src, v39html, gitShow };
