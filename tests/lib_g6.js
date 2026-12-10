// Helpers for the G6 tests (not a test itself): backend/Code.gs itself, run in node against fakes of the Apps Script
// services it uses — a spreadsheet (A1 ranges, display values with dates as the sheet shows them, formulas, rows
// inserted or deleted by hand moving every row below them and named ranges with them), CacheService, LockService,
// script properties, DriveApp (one photo folder), Utilities and ContentService. Also a backend for the Playwright
// harness (h.js) that answers every request with that Code.gs, except Claude's (lib_g1's fake Claude).
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const { invariantFailure } = require('./lib_sheet_audit.js');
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

const sameCell = (a, b) => a === b || (isDate(a) && isDate(b) && +a === +b);
function officeHook(ss, fn) {
  const audit = ss.writeAudit;
  ss.writeAudit = null;
  try { fn(); }
  catch (e) { if (audit) audit.interrupted = true; throw e; }
  finally { ss.writeAudit = audit; }
}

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
  // Each read is one Sheets call that brings nr × nc cells into the script (cost: the request's tally, see cost()).
  getDisplayValues() { this.sh.reads.push([this.r, this.nr]); cost(this.sh, 'getDisplayValues', this.nr * this.nc); return this.grid((r, c) => this.sh.disp(r, c)); }
  getDisplayValue() { cost(this.sh, 'getDisplayValue', 1); return this.sh.disp(this.r, this.c); }
  getValue() { cost(this.sh, 'getValue', 1); return this.vals()[0][0]; }
  getFormulas() { cost(this.sh, 'getFormulas', this.nr * this.nc); return this.grid((r, c) => { const v = this.sh.get(r, c); return typeof v === 'string' && v.startsWith('=') ? v : ''; }); }
  // a formula's value is what it shows (HYPERLINK: its label); other cells give what is stored
  getValues() { cost(this.sh, 'getValues', this.nr * this.nc); return this.vals(); }
  vals() { return this.grid((r, c) => { const v = this.sh.get(r, c); return v == null ? '' : typeof v === 'string' && v.startsWith('=') ? this.sh.disp(r, c) : v; }); }
  // Sheets' own search (Range.createTextFinder), as Google documents it: it looks at each cell's text as shown (a formula's
  // result; its formula text with matchFormulaText), any case unless matchCase, anywhere in the cell unless
  // matchEntireCell, a regular expression with useRegularExpression; empty cells never match; hidden rows and columns (by
  // hand or by a filter) are searched like any other (Code.gs checkFinder() checks this on the live sheet;
  // ss.finderSkipsHidden fakes a Sheets that skips them). findAll: every match, row by row; findNext / findPrevious: the
  // next / previous match after / before the last one found (or startFrom), null at the end. Each find is one Sheets call;
  // the cells it finds are counted as cells read. A Range's place (getRow …) is no call.
  createTextFinder(text) { return new TextFinder(this, text); }
  createFilter() { const range = this; return { setColumnFilterCriteria(col, crit) { for (let r = range.r + 1; r < range.r + range.nr; r++) if (crit.notContains != null && range.sh.disp(r, col).includes(crit.notContains)) range.sh.hiddenRows.add(r); return this; } }; }
  setValue(v) { return this.setValues([[v]]); }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some(row => row.length !== this.nc)) throw new Error('The number of rows or columns in the data does not match the range.');
    const { sh } = this, { ss } = sh, audit = ss.writeAudit;
    const hook = ss.beforeWrite;                         // the simulated last-instant hand edit
    const aimed = audit && hook && vals.map((_, i) => [sh.rows.get(this.r + i), sh.rowCopy(this.r + i)]);
    if (hook) {
      ss.beforeWrite = null;
      officeHook(ss, () => hook(this));
    }
    vals.forEach((row, i) => {
      const r = this.r + i, prev = audit && sh.rowCopy(r);
      const ref = sh.rows.get(r);
      const id = audit && this.c <= audit.idCol && this.c + this.nc > audit.idCol
        ? String(row[audit.idCol - this.c] ?? '').trim() : '';
      if (id && id !== codeAt(prev, audit.idCol) && codeCopies(ss, audit.idCol, id)) audit.extraCodes.add(id);
      row.forEach((value, j) => sh.set(r, this.c + j, value));
      if (!audit) return;
      const columns = row.map((_, j) => this.c + j).filter(c => !sameCell(prev.get(c), sh.get(r, c)));
      if (columns.length) audit.writes.push({
        sheet: sh.name, row: r, before: prev, after: sh.rowCopy(r), columns,
        moved: !!aimed && aimed[i][0] !== ref, aimed: aimed && aimed[i][1],
      });
    });
    this.sh.writes.push([this.r, this.c, this.nr, this.nc]);
    return this;
  }
  setNumberFormat() { return this; }
  setFontSize(n) { this.grid((r, c) => this.sh.fonts.set(r + ',' + c, n)); return this; }
  protect() { const p = { setDescription() { return p; }, setWarningOnly() { return p; } }; this.sh.protected = true; return p; }
  // Backgrounds and notes (holds): read as Sheets reports them (lowercase #rrggbb, '#ffffff' when unset; '' for no note).
  getBackgrounds() { return this.grid((r, c) => this.sh.bg(r, c)); }
  getBackground() { return this.sh.bg(this.r, this.c); }
  getNotes() { return this.grid((r, c) => this.sh.note(r, c)); }
  getNote() { return this.sh.note(this.r, this.c); }
  setBackground(color) { const v = color == null ? null : sheetColor(color); return this.fmtWrite('bg', () => v); }
  setBackgrounds(grid) {
    if (grid.length !== this.nr || grid.some(row => row.length !== this.nc)) throw new Error('The number of rows or columns in the data does not match the range.');
    const v = grid.map(row => row.map(c => (c == null ? null : sheetColor(c))));
    return this.fmtWrite('bg', (i, j) => v[i][j]);
  }
  setNote(t) { const v = t == null || t === '' ? null : String(t); return this.fmtWrite('note', () => v); }
  setNotes(grid) {
    if (grid.length !== this.nr || grid.some(row => row.length !== this.nc)) throw new Error('The number of rows or columns in the data does not match the range.');
    return this.fmtWrite('note', (i, j) => (grid[i][j] == null || grid[i][j] === '' ? null : String(grid[i][j])));
  }
  // Each format write first lets the simulated last-instant hand edit happen (as setValues does); ss.failOnce = 'bg' |
  // 'note' makes the next write of that kind throw once (a transient "Service Spreadsheets failed"), nothing written.
  fmtWrite(kind, val) {
    const { sh } = this, { ss } = sh, audit = ss.writeAudit, hook = ss.beforeWrite;
    const aimed = audit && hook && Array.from({ length: this.nr }, (_, i) => sh.rows.get(this.r + i));
    if (hook) { ss.beforeWrite = null; officeHook(ss, () => hook(this)); }
    if (ss.failOnce === kind) { ss.failOnce = null; throw new Error('Service Spreadsheets failed while accessing document with id fake (test).'); }
    for (let i = 0; i < this.nr; i++) {
      const r = this.r + i, note = sh.note(r, 1), code = audit ? codeAt(sh.rowCopy(r), audit.idCol) : '';
      for (let j = 0; j < this.nc; j++) sh.fset(r, this.c + j, kind, val(i, j));
      if (audit) (audit.fmtWrites = audit.fmtWrites || []).push({ sheet: sh.name, row: r, c1: this.c, c2: this.c + this.nc - 1, kind, note, code, moved: !!aimed && aimed[i] !== sh.rows.get(r) });
    }
    return this;
  }
}
class TextFinder {
  constructor(range, text) { this.range = range; this.text = String(text); this.o = { regex: false, matchCase: false, entire: false, formula: false }; this.at = null; }
  matchCase(b) { this.o.matchCase = !!b; return this; }
  matchEntireCell(b) { this.o.entire = !!b; return this; }
  useRegularExpression(b) { this.o.regex = !!b; return this; }
  matchFormulaText(b) { this.o.formula = !!b; return this; }
  ignoreDiacritics() { return this; }
  startFrom(range) { this.at = [range.r, range.c]; return this; }
  matches() {
    const { sh, r, c, nr, nc } = this.range, o = this.o, ss = sh.ss;
    const src = o.regex ? this.text : this.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(o.entire ? '^(?:' + src + ')$' : src, o.matchCase ? '' : 'i'), out = [];
    for (const row of [...sh.rows.keys()].filter(k => k >= r && k < r + nr).sort((a, b) => a - b)) {
      if (ss.finderSkipsHidden && sh.hiddenRows.has(row)) continue;
      for (let col = c; col < c + nc; col++) {
        if (ss.finderSkipsHidden && sh.hiddenCols.has(col)) continue;
        const v = sh.get(row, col);
        if (v == null || v === '') continue;
        const t = o.formula && typeof v === 'string' && v.startsWith('=') ? v : sh.disp(row, col);
        if (t !== '' && re.test(t)) out.push([row, col]);
      }
    }
    return out;
  }
  findAll() { const m = this.matches(); cost(this.range.sh, 'findAll', m.length); return m.map(([r, c]) => new Range(this.range.sh, r, c, 1, 1)); }
  step(dir) {
    const m = this.matches(), at = this.at;
    const after = ([r, c]) => !at || r > at[0] || (r === at[0] && c > at[1]), before = ([r, c]) => !at || r < at[0] || (r === at[0] && c < at[1]);
    const hit = dir > 0 ? m.find(after) : m.slice().reverse().find(before);
    cost(this.range.sh, dir > 0 ? 'findNext' : 'findPrevious', hit ? 1 : 0);
    if (!hit) return null;
    this.at = hit; return new Range(this.range.sh, hit[0], hit[1], 1, 1);
  }
  findNext() { return this.step(1); }
  findPrevious() { return this.step(-1); }
}
// The request's cost (owner, Dec 9 2026: speed, measured): ss.cost (set by be.call while Code.gs answers: be.lastCost)
// counts each Sheets read or search (calls, and per kind) and the cells it brings into the script (cells). Writes are not
// counted; getLastRow / getMaxRows are calls with no cells.
function cost(sh, kind, cells) {
  const c = sh.ss.cost; if (!c) return;
  c.calls++; c.cells += cells; c[kind] = (c[kind] || 0) + 1;
}
// A color as Sheets stores and reports it: a CSS name or #rgb / #rrggbb in any case → lowercase #rrggbb. Anything else
// throws (the backend must hand Sheets a real color).
const CSS_COLORS = { red: '#ff0000', white: '#ffffff', black: '#000000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', gray: '#808080', grey: '#808080' };
function sheetColor(c) {
  const s = String(c).toLowerCase();
  if (CSS_COLORS[s]) return CSS_COLORS[s];
  const m = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (m) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  throw new Error('Invalid color: ' + JSON.stringify(c));
}
class Sheet {
  constructor(name, ss) { this.name = name; this.ss = ss; this.rows = new Map(); this.reads = []; this.writes = []; this.maxCols = 63; this.fonts = new Map(); this.fmt = new Map(); this.hiddenRows = new Set(); this.hiddenCols = new Set(); }
  // Formats (holds): fmt row → Map(col → {bg, note}). They move with their cells exactly as Sheets moves formatting.
  bg(r, c) { const f = (this.fmt.get(r) || new Map()).get(c); return (f && f.bg) || '#ffffff'; }
  note(r, c) { const f = (this.fmt.get(r) || new Map()).get(c); return (f && f.note) || ''; }
  fset(r, c, kind, v) {
    let row = this.fmt.get(r); if (!row) this.fmt.set(r, (row = new Map()));
    const f = Object.assign({}, row.get(c)); if (v == null) delete f[kind]; else f[kind] = v;
    if (Object.keys(f).length) row.set(c, f); else row.delete(c);
    if (!row.size) this.fmt.delete(r);
  }
  fmtCopy(r) { return new Map([...(this.fmt.get(r) || new Map())].map(([c, f]) => [c, Object.assign({}, f)])); }
  fmtPut(r, m) { if (m && m.size) this.fmt.set(r, m); else this.fmt.delete(r); }
  fmtCell(r, c) { const f = (this.fmt.get(r) || new Map()).get(c); return f ? Object.assign({}, f) : null; }
  fmtCellPut(r, c, f) { let row = this.fmt.get(r); if (!f) { if (row) { row.delete(c); if (!row.size) this.fmt.delete(r); } return; } if (!row) this.fmt.set(r, (row = new Map())); row.set(c, f); }
  // The office's own hand edits of formats (never counted as the backend's writes)
  paint(r, c1, c2, color) { for (let c = c1; c <= c2; c++) this.fset(r, c, 'bg', color == null ? null : sheetColor(color)); }
  handNote(r, c, text) { this.fset(r, c, 'note', text ? String(text) : null); }
  clearFormats(r, c1 = 1, c2 = 63) { for (let c = c1; c <= c2; c++) this.fmtCellPut(r, c, null); }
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
    const next = new Map(); for (const [k, v] of this.rows) next.set(k >= r ? k + n : k, v); this.rows = next;
    const nf = new Map(); for (const [k, v] of this.fmt) nf.set(k >= r ? k + n : k, v); this.fmt = nf;
    for (const x of this.ss.named.values()) if (x.sheet === this) { if (r <= x.r1) { x.r1 += n; x.r2 += n; } else if (r <= x.r2) x.r2 += n; }
  }
  deleteRows(r, n) {
    const next = new Map(); for (const [k, v] of this.rows) { if (k < r) next.set(k, v); else if (k >= r + n) next.set(k - n, v); } this.rows = next;
    const nf = new Map(); for (const [k, v] of this.fmt) { if (k < r) nf.set(k, v); else if (k >= r + n) nf.set(k - n, v); } this.fmt = nf;
    for (const [name, x] of [...this.ss.named]) if (x.sheet === this) {
      const above = Math.max(0, Math.min(r + n - 1, x.r1 - 1) - r + 1), upTo = Math.max(0, Math.min(r + n - 1, x.r2) - r + 1);
      x.r1 -= above; x.r2 -= upTo;
      if (x.r2 < x.r1) this.ss.named.delete(name);
    }
  }
  getName() { return this.name; }
  getParent() { return this.ss; }
  getMaxRows() { cost(this, 'getMaxRows', 0); return 20000; }
  getLastRow() { cost(this, 'getLastRow', 0); let n = 0; for (const [k, row] of this.rows) if (row.size && k > n) n = k; return n; }
  getMaxColumns() { return this.maxCols; }
  insertColumnsAfter(c, n) { this.maxCols += n; }
  hideColumns(c, n = 1) { for (let i = 0; i < n; i++) this.hiddenCols.add(c + i); }
  hideRows(r, n = 1) { for (let i = 0; i < n; i++) this.hiddenRows.add(r + i); }
  // Hand edits as Google Sheets does them. A whole row (every column, its box code in BK too) moves or is copied; a part
  // of a row (A:G, or A:H) moves without the cells right of it.
  rowCopy(r) { return new Map(this.rows.get(r) || []); }
  copyRow(from, to) { this.insertRowsBefore(to, 1); const src = from >= to ? from + 1 : from; this.rows.set(to, this.rowCopy(src)); this.fmtPut(to, this.fmtCopy(src)); }   // a copy inserted at `to`
  moveRow(from, to) {                                  // drag a whole row: it lands so that it is row `to` afterwards
    const r = this.rowCopy(from), f = this.fmtCopy(from); this.deleteRows(from, 1); this.insertRowsBefore(to, 1); this.rows.set(to, r); this.fmtPut(to, f);
  }
  cutRow(from, to) { this.rows.set(to, this.rowCopy(from)); this.fmtPut(to, this.fmtCopy(from)); this.rows.set(from, new Map()); this.fmt.delete(from); }   // cut a whole row, paste it on row `to`
  cutCells(from, to, c1 = 1, c2 = 7) {                 // cut A:G (by default) and paste them on row `to`: BK stays behind
    for (let c = c1; c <= c2; c++) { this.set(to, c, this.get(from, c)); this.set(from, c, ''); this.fmtCellPut(to, c, this.fmtCell(from, c)); this.fmtCellPut(from, c, null); }
  }
  copyCells(from, to, c1 = 1, c2 = 7) {                // copy cells c1..c2 (values and formats) onto row `to`: the source keeps them
    for (let c = c1; c <= c2; c++) { this.set(to, c, this.get(from, c)); this.fmtCellPut(to, c, this.fmtCell(from, c)); }
  }
  clearCells(r, c1 = 1, c2 = 7) { for (let c = c1; c <= c2; c++) this.set(r, c, ''); }   // clear contents: formats and notes stay
  // Sort rows r1..r2 by key(row8 shown) — every column (a whole-sheet sort) or only columns 1..cols (A:H selected).
  sortRows(r1, r2, key, cols) {
    const rs = []; for (let r = r1; r <= r2; r++) rs.push({ r, k: key(this.row(r)), m: this.rowCopy(r), f: this.fmtCopy(r) });
    rs.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r - b.r));
    rs.forEach((x, i) => {
      const at = r1 + i;
      if (!cols) { this.rows.set(at, x.m); this.fmtPut(at, x.f); return; }
      for (let c = 1; c <= cols; c++) { this.set(at, c, x.m.get(c)); this.fmtCellPut(at, c, x.f.get(c) || null); }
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
  getName() { return this.name || 'fake intake sheet'; }
  getSheets() { return [...this.sheets.values()]; }
  getId() { return this.id || 'fake-sheet-id'; }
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
    getId: () => id, getName: () => f.name, isTrashed: () => !!f.trashed, setTrashed: t => { f.trashed = !!t; }, getUrl: () => `https://drive.google.com/file/d/${id}/view?usp=drivesdk`,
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
  const store = new Map(Object.entries(Object.assign({ INTAKE_TOKEN: 'tok', ANTHROPIC_API_KEY: 'test' }, process.env.ID_READY === '1' && !src ? { ID_READY: '1' } : {}, process.env.SHEET_FIND && !src ? { SHEET_FIND: process.env.SHEET_FIND } : {}, props)));
  const cache = makeCache(), drive = makeDrive(), logged = [];
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (store.has(k) ? store.get(k) : null), setProperty: (k, v) => { store.set(k, String(v)); },
      getProperties: () => Object.fromEntries(store), deleteProperty: k => { store.delete(k); } }) },
    SpreadsheetApp: { openById: () => ss,
      // a new spreadsheet (checkFinder's scratch one): a Drive file, counted in the request's cost like the logs
      create: name => { const x = new Spreadsheet('Sheet1'); Object.assign(x, { name, id: 'scratch' + (++be.scratch), cost: ss.cost, finderSkipsHidden: ss.finderSkipsHidden }); ss.made = (ss.made || []).concat(x); drive.files.set(x.id, { name, bytes: [], folder: 'root' }); return x; },
      newFilterCriteria: () => { const c = {}, b = { whenTextDoesNotContain: t => { c.notContains = String(t); return b; }, build: () => c }; return b; },
      flush() {
      const active = ctx.SpreadsheetApp.openById();
      const hook = active.afterFlush;
      if (!hook) return;
      active.afterFlush = null;
      if (active.writeAudit) active.writeAudit.afterFlush = true;
      officeHook(active, hook);
    } },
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
  vm.runInContext(code + '\n;this.__api = { doPost, doGet, setup: typeof setup === "function" ? setup : null, checkFinder: typeof checkFinder === "function" ? checkFinder : null };', ctx, { filename: 'Code.gs' });
  const raw = body => JSON.parse(ctx.__api.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: 'tok' }, body)) } }).s);
  const be = { ss, sh, props: store, cache, drive, ctx, violations: [], logged, scratch: 0, setup: () => ctx.__api.setup(), checkFinder: () => ctx.__api.checkFinder() };
  be.call = body => {
    const active = ctx.SpreadsheetApp.openById(), previous = active.writeAudit;
    const who = requestDevice(store, body, be.version), rowLog = store.get('ROWLOG'), done0 = store.get('HOLDS_DONE');
    const audit = {
      idCol: +store.get('ID_COL') || 63, photoCol: +store.get('PHOTO_COL') || 48,
      writes: [], fmtWrites: [], extraCodes: new Set(), repairs: new Map(),
    };
    active.writeAudit = audit;
    be.lastAudit = audit;                               // (a test can count every write of the last request)
    let out;
    active.cost = { calls: 0, cells: 0 };               // (this request's Sheets calls and cells read: be.lastCost)
    try { out = raw(body); }
    finally { active.writeAudit = previous; be.lastCost = active.cost; active.cost = null; }
    audit.loggedMove = rowLog !== store.get('ROWLOG');
    // holds this request ended as 'pruned' (an old hold on no row: its own cleared row may be cleaned, as by a release)
    const doneList = v => { try { const l = JSON.parse(v || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
    audit.pruned = doneList(store.get('HOLDS_DONE')).filter(e => e.by === 'pruned').length > doneList(done0).filter(e => e.by === 'pruned').length;
    const why = checkInvariant(active, body, out, who, audit);
    if (why) invariantFailure(be, why);
    return out;
  };
  be.version = JSON.parse(ctx.__api.doGet().s).v;
  return be;
}
// Range writes are recorded at the moment they happen. The office's Sheet helpers bypass Range, so an insert, delete,
// or cell edit during an upload never hides a subsequent backend write, and the office's own changes are not counted.
const codeAt = (row, col) => String(row.get(col) ?? '').trim();
const ownBox = code => code.split('.')[0];
const freeForAppend = (row, main) => Array.from({ length: 7 }, (_, i) => codeAt(row, i + 1)).every(
  (v, i) => !v || (!main && ((i === 2 && v === '1') || (i === 5 && v.toUpperCase() === 'NO INVOICE'))));
const separatorRow = row => {
  const date = row.get(2);
  return isDate(date) && isDate(row.get(8)) && +date === +row.get(8)
    && [1, 3, 4, 5, 6, 7].every(col => !codeAt(row, col));
};
function requestDevice(store, body, version) {
  const main = store.get('TAB') || 'MAIN LOG (MBS)';
  const token = body.token === undefined ? 'tok' : body.token;
  if (token === store.get('INTAKE_TOKEN')) return { id: '', tab: main, main };
  const match = /^dev_([a-f0-9]{12})_([a-f0-9]{64})$/.exec(String(token || ''));
  if (!match) return { tab: null, main };
  let dev;
  try { dev = JSON.parse(store.get('DEV_' + match[1]) || 'null'); }
  catch (e) { return { tab: null, main }; }
  if (!dev || dev.h !== crypto.createHash('sha256').update(match[2]).digest('hex')) return { tab: null, main };
  const tab = version < 10 ? main : dev.log || dev.tab || main;
  const logs = (store.get('LOGS') || 'MARC').split('|').map(name => name.trim());
  return { id: match[1], tab: tab === main || logs.includes(tab) ? tab : null, main };
}
function rowMatchesAppend(row, box) {
  if (!box || !Array.isArray(box.cells)) return false;
  const caps = value => String(value ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  const [name, tracking, pieces, weight, shipper, invoice, contents] = box.cells;
  const cells = [caps(name), tracking || '', Number(pieces) || 1,
    weight == null || weight === '' || isNaN(Number(weight)) ? weight || '' : Number(weight),
    caps(shipper), invoice, contents || ''];
  return cells.every((value, i) => String(value ?? '') === String(row.get(i + 1) ?? ''))
    && isDate(row.get(8)) && dayKey(row.get(8)) === box.day;
}
function codeCopies(ss, col, code) {
  let count = 0;
  for (const sheet of ss.sheets.values()) {
    for (const [row, cells] of sheet.rows) if (row >= 2 && codeAt(cells, col) === code) count++;
  }
  return count;
}
function checkInvariant(ss, body, out, who, audit) {
  const { writes, idCol, photoCol, extraCodes } = audit;
  const op = body.op, reason = [], sh = ss.getSheetByName(who.tab);
  const codes = row => codeAt(row, idCol);
  const photo = col => col >= photoCol && col < photoCol + 15;
  const placed = new Map((out.placed || []).map(p => [+p.row, p]));
  const boxes = Array.isArray(body.rows) ? body.rows : [];
  const requested = new Set(boxes.map(b => String(b.id || '')));
  const belongs = code => !!code && requested.has(ownBox(code));
  const interrupted = !!out.error && (audit.interrupted || audit.afterFlush || writes.some(w => w.moved));
  const newRows = new Map();
  const separators = new Set();
  if (op === 'append') for (const w of writes) {
    if (!w.columns.some(c => c <= 8) || w.sheet !== who.tab) continue;
    if (!freeForAppend(w.moved ? w.aimed : w.before, who.tab === who.main)) continue;
    if (separatorRow(w.after)) { separators.add(w.row); continue; }
    const p = placed.get(w.row);
    const b = p ? boxes.find(r => r.id === p.id) : interrupted ? boxes.find(r => rowMatchesAppend(w.after, r)) : null;
    if (rowMatchesAppend(w.after, b)) newRows.set(w.row, b);
  }
  for (const w of writes) {
    const at = 'row ' + w.row + ' of ' + w.sheet;
    if (w.row < 2 || w.sheet !== who.tab || (/^(photosId|updateId|claim|hold)$/.test(op) && body.tab !== who.tab)) {
      reason.push(`${op}: ${at} is outside the request's log or rows`);
      continue;
    }
    const before = codes(w.before), after = codes(w.after);
    const atCode = w.columns.length === 1 && w.columns[0] === idCol;
    const movedOwn = w.moved && codes(w.aimed) === body.stamp;
    if (op === 'photosId' || op === 'updateId') {
      const correct = !out.error && +out.row === w.row && before === body.stamp;
      // The simulated edit in beforeWrite is the documented last-instant race. It must agree with the row selected
      // before the edit and be reported as MOVED with the right row. An earlier upload-time move never qualifies.
      const moved = audit.loggedMove && out.code === 'MOVED' && +out.row === w.row && (movedOwn || (audit.afterFlush && before === body.stamp));
      if ((correct || moved) && w.columns.every(op === 'photosId' ? photo : c => c <= 7)) continue;
    } else if (op === 'photos' || op === 'update') {
      if (!out.error && +body.row === w.row && w.columns.every(op === 'photos' ? photo : c => c <= 7)) continue;
    } else if (op === 'claim' && atCode) {
      const replacing = body.mode === 'keep' || body.mode === 'release';
      if (!out.error && replacing && before === body.stamp && !after) continue;
      if (!out.error && !replacing && !after && before && ownBox(before) === body.boxId) continue;
      if (!out.error && !replacing && +out.row === w.row && !before && after === stampOf(body.boxId, who.id) && out.stamp === after) continue;
      if (audit.loggedMove && out.code === 'MOVED' && (w.moved || audit.afterFlush || audit.repairs.has(w.row))) {
        const intended = replacing ? body.stamp : stampOf(body.boxId, who.id);
        if (after === audit.repairs.get(w.row) || (!after && before === intended) || (w.moved && (codes(w.aimed) === intended || (!replacing && !codes(w.aimed) && after === intended)))) {
          if (w.moved) audit.repairs.set(w.row, before);
          continue;
        }
      }
    } else if (op === 'append') {
      const b = newRows.get(w.row), p = placed.get(w.row);
      if (interrupted && atCode && audit.loggedMove) {
        if (audit.repairs.has(w.row)) {
          const recovered = boxes.find(box => after === stampOf(box.id, who.id));
          if (after === audit.repairs.get(w.row) || (!after && belongs(before)) || rowMatchesAppend(w.after, recovered)) continue;
        }
        if (w.moved && ((!after && (separators.has(w.row) || belongs(codes(w.aimed)))) || belongs(after))) {
          audit.repairs.set(w.row, before);
          continue;
        }
      }
      if (separators.has(w.row) && w.columns.every(c => c <= 8 || (c === idCol && !after))) continue;
      if (b && w.columns.every(c => c <= 8 || (c === idCol && (!after || after === stampOf(b.id, who.id))))) continue;
      if (atCode && !after && belongs(before) && (freeForAppend(w.before, who.tab === who.main) || !(body.cv >= 40))) continue;
      if (atCode && !before && p && after === p.stamp && after === stampOf(p.id, who.id)) continue;
    }
    reason.push(`${op}: ${at} changed columns ${w.columns.map(colName).join(', ')} outside the write allowed for this answer`);
  }
  // Holds (SPEC-HOLD 7.1). Backgrounds and notes are written only by a hold (the one row carrying its code, or the row a
  // release cleaned) and by a hold ending: on a row whose code this same request took off (a lift), or on a row with no
  // code whose A note has a HELD line (a cleared held row; in a hold request, only when it pruned an old hold). Notes
  // only in column A, backgrounds only left of the code.
  if (op === 'hold' && writes.length) reason.push(`hold: wrote cell values (rows ${[...new Set(writes.map(w => w.row))].join(', ')})`);
  for (const f of audit.fmtWrites || []) {
    const at = `${f.kind === 'bg' ? 'colors' : 'notes'} of row ${f.row} of ${f.sheet}`;
    if (f.row < 2 || f.sheet !== who.tab || (op === 'hold' && body.tab !== who.tab)) { reason.push(`${op}: changed ${at}, outside the request's log`); continue; }
    if (f.kind === 'note' ? f.c1 !== 1 || f.c2 !== 1 : f.c1 < 1 || f.c2 > idCol - 1) { reason.push(`${op}: changed ${at} in columns ${colName(f.c1)}–${colName(f.c2)}`); continue; }
    if (op === 'hold') {
      const raced = audit.loggedMove && out.code === 'MOVED';
      const own = sh && codeAt(sh.rowCopy(f.row), idCol) === body.stamp && (out.error ? true : +out.row === f.row);
      const pruned = audit.pruned && !f.code && /(^|\n)HELD /.test(f.note);
      if (!raced && !own && !(+out.cleaned === f.row) && !pruned) reason.push(`hold: changed ${at}, not the held box's row`);
      continue;
    }
    const lifted = writes.some(w => w.sheet === f.sheet && w.row === f.row && w.columns.includes(idCol) && codes(w.before) && !codes(w.after));
    const cleared = !f.code && /(^|\n)HELD /.test(f.note);
    if (!lifted && !cleared) reason.push(`${op}: changed colors or notes of row ${f.row}`);
  }
  for (const code of extraCodes) if (codeCopies(ss, idCol, code) > 1) reason.push(`${op}: put box code ${code} on more than one row`);
  if (sh && !out.error && (op === 'photosId' || op === 'updateId') && codeAt(sh.rowCopy(out.row), idCol) !== body.stamp)
    reason.push(`${op}: the answered row ${out.row} does not carry ${body.stamp}`);
  if (sh && !out.error && op === 'claim' && out.stamp && codeAt(sh.rowCopy(out.row), idCol) !== out.stamp)
    reason.push(`claim: the answered row ${out.row} does not carry ${out.stamp}`);
  if (sh && op === 'append') for (const p of placed.values()) if (p.stamp && codeAt(sh.rowCopy(p.row), idCol) !== p.stamp)
    reason.push(`append: placed row ${p.row} does not carry ${p.stamp}`);
  return reason.join('; ');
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
function report(name, ok, why) {
  if (ok && process.exitCode) { ok = false; why = 'sheet write invariant failed'; }
  console.log(ok ? `PASS ${name}` : `FAIL ${name} ${why || ''}`);
  process.exit(ok ? 0 : 1);
}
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
      const r = model.get(n);
      if (!r && (!row.slice(0, 7).some(v => String(v).trim()) || (n === start - 1 && row[1] === 'LOG'))) continue;
      const fresh = { day: dayOf(row[7]), cells: row.slice(0, 7), pics: linksOf(n), bid: sh.id(n) || undefined };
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
