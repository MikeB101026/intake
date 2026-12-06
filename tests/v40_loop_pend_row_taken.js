// REGRESSION (review of loop 1 batch 1, c6ed022): the pend mark. Before an append writes anything, c6ed022 puts a cache
// mark "pend: row N" for each box (appendRows_ Code.gs:1021-1023). A send that fails before anything of it reached the
// sheet (an Apps Script / Sheets error at its first write: "Service Spreadsheets failed while accessing document") keeps
// that mark. Before the phone's retry, row N is taken by the next box in the log: another phone's append, or a box the
// office types by hand at the bottom of the log. Or nothing happens at all, but row N was a box the office emptied
// earlier (A–G cleared, its code left in hidden BK, the case reused_row_links is about). The retry (againIds_
// Code.gs:1132-1140) then finds row N "not holding exactly what was written" (or carrying a code) and answers app v40
// gone: the box is never written, and its card says "Its row went into
// the sheet but was removed before this phone got the answer. Nothing is written for this box." (index.html 2453/3248).
// On the commit before (7c3b5b2) the retry wrote the box (no cache entry: written now), as it should.
// Real Code.gs in lib_g6's fake sheet, v11 with box codes, the round-8 app's request shapes (cv 40, retry on the second
// try). The error is lib_g6's beforeWrite hook throwing at the first write of the call, as v40_loop_append_cut does.
// Correct (RULES.md: nothing may lose a box; the severity rubric: a box never sent): nothing of the first send reached the
// sheet, so the retry writes the box: after it the box is in the sheet exactly once, on a row carrying its code, and the
// retry's answer places it at that row (no gone); the row that took row N keeps its cells and code.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_pend_row_taken'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today();
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const boom = () => { throw new Error('Service Spreadsheets failed while accessing document (test).'); };
  const cases = [
    ['another phone\'s box took the row', (be, sh) => {
      const other = G.device(be);
      const y = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'yolabox001', day, cells: C('YOLA YONDER', 'DELIVERED BY YOCO') }] });
      const p = (y.placed || [])[0];
      if (!p || p.row !== 101) throw new Error('setup: the other phone\'s box: ' + JSON.stringify(y));
      return { name: 'YOLA YONDER', row: 101, code: p.stamp };
    }],
    ['the office typed a box by hand into the row', (be, sh) => {
      G.boxRow(sh, 101, day, C('TINA TYPED', 'DELIVERED BY TICO'));
      return { name: 'TINA TYPED', row: 101, code: '' };
    }],
    // no other write at all: the free row was a box the office emptied earlier (A–G cleared, its code left in BK)
    ['the row was emptied by hand before (its old code stays)', null],
  ];
  for (const [what, take] of cases) {
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);                                     // 99 separator, 100 a typed row; 101 is the next free row
    if (!take) {
      const other = G.device(be);
      const e = (be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'emmabox001', day, cells: C('EMMA EMPTIED', 'DELIVERED BY EMCO') }] }).placed || [])[0];
      if (!e || e.row !== 101) throw new Error('setup: the emptied box: ' + JSON.stringify(e));
      sh.clearCells(101);
    }
    const box = { id: 'carlbox001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') };
    be.invariant = false;
    be.ss.beforeWrite = boom;                                        // the send's first write fails: nothing reaches the sheet
    const first = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box] });
    be.ss.beforeWrite = null; be.invariant = true;
    if (!first.error) { fail(`${what}: setup: the first send did not fail: ${JSON.stringify(first).slice(0, 200)}`); continue; }
    if (sh.findRows(x => x[0] === 'CARL CUT').length) { fail(`${what}: setup: the failed send wrote a row`); continue; }
    const t = take ? take(be, sh) : null;                            // row 101 is taken before the phone tries again
    const r = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [Object.assign({ retry: true }, box)] });
    const rows = sh.findRows(x => x[0] === 'CARL CUT'), st = G.stampOf(box.id, ''), coded = sh.findRows((x, n) => sh.id(n) === st);
    const p = (r.placed || []).find(x => x.id === box.id);
    if (rows.length !== 1) fail(`${what}: after the retry CARL CUT is on ${rows.length} row(s) of the sheet; the retry's answer ${JSON.stringify(r).slice(0, 220)}`);
    else {
      if (coded.join() !== String(rows[0])) fail(`${what}: CARL CUT is on row ${rows[0]}, its code on row(s) ${coded.join(', ') || 'none'}`);
      if (!p || p.row !== rows[0]) fail(`${what}: the retry's answer gives CARL CUT ${p ? 'row ' + p.row : 'no row'}: ${JSON.stringify(r).slice(0, 220)}`);
    }
    if ((r.gone || []).includes(box.id)) fail(`${what}: the retry answered gone for a box that never reached the sheet (the phone then says its row "went into the sheet but was removed")`);
    if (t) {
      const at = sh.findRows(x => x[0] === t.name);
      if (at.join() !== String(t.row) || sh.id(t.row) !== t.code) fail(`${what}: ${t.name} is on row(s) ${at.join(',')}, row ${t.row} carries ${sh.id(t.row) || 'no code'}`);
    }
    if (be.violations.length) fail(`${what}: harness invariant: ${be.violations.join(' | ')}`);
  }
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
