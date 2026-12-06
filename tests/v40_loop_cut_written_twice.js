// REGRESSION (review of loop 1 batch 1, c6ed022): a send of two boxes cut off by a row inserted by hand BETWEEN its two
// rows, in the instant between the A–H write and the box-code write. c6ed022 promises "never a second row" for app v40
// (DONE-L1-B1 decision 6). cutOff_ (Code.gs:1078-1093) looks for ONE shift that puts both boxes on rows holding exactly
// what was written; with the insert between them there is none, so it takes the second box's code off the blank inserted
// row and leaves its pend mark on that blank row. The retry (againIds_ Code.gs:1135) then reads "row free, no code:
// cut off before anything of it reached the sheet: written now" and writes the second box AGAIN, though its A–H are in
// the sheet one row below (no code). The box is in the log twice; the operator saw only "didn't read back" and then a
// success. On the commit before (7c3b5b2) the box was not written twice (that commit answered gone instead).
// Real Code.gs in lib_g6's fake sheet, v11 with box codes, as v40_loop_append_cut (which covers the same insert above
// the rows, not between them): right before the send's first write to the box-code column, the office inserts a row
// between the send's two rows. Then the phone (app v40: cv 40, retry) sends the two boxes again. Vendor-name trackings:
// the repeat check cannot catch the second copy. (App v39 is written twice the same way; the owner decision gives old
// apps v10's behaviour on a cut-off send, so only v40, whose "never a second row" is promised, is judged here.)
// Correct (RULES.md: nothing may write a sheet row twice; severity rubric: a box sent twice): after the retry each box is
// in the sheet exactly once, on a row carrying its code, and the answer names that row; the other phone's box keeps its
// row and code.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_cut_written_twice'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), ID = 63;
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const atCodeWrite = (be, act) => { const hook = rng => { if (rng.c !== ID) { be.ss.beforeWrite = hook; return; } act(rng); }; be.ss.beforeWrite = hook; };
  for (const app of ['v40']) {
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);                                        // 99 separator, 100 a typed row
    const other = G.device(be);                                         // another phone's box at 101, with its code
    const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'otherbox01', day, cells: C('OTTO OTHER', 'DELIVERED BY OTTO') }] }).placed[0];
    if (!o || o.row !== 101 || sh.id(101) !== o.stamp) throw new Error('setup: ' + JSON.stringify(o));
    const boxes = [{ id: 'cutbox0001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') }, { id: 'cutbox0002', day, cells: C('CORA CUT', 'DELIVERED BY ACME') }];
    const body = retry => Object.assign({ op: 'append', checkDupes: true, rows: boxes.map(b => Object.assign({}, b, retry && app === 'v40' ? { retry: true } : {})) }, app === 'v40' ? { cv: 40 } : {});
    be.invariant = false;
    let fired = 0;
    atCodeWrite(be, rng => { fired++; sh.insertRowsBefore(rng.r + 1, 1); });   // between the send's first and second row
    const first = be.call(body(false));
    be.ss.beforeWrite = null; be.invariant = true;
    if (!fired) { fail(`${app}: setup: the send wrote no box code`); continue; }
    const r = first.error ? be.call(body(true)) : first;                // the operator sends them again
    for (const b of boxes) {
      const rows = sh.findRows(x => x[0] === b.cells[0]), st = G.stampOf(b.id, ''), coded = sh.findRows((x, n) => sh.id(n) === st);
      const p = (r.placed || []).find(x => x.id === b.id);
      if (rows.length !== 1) { fail(`${app}: ${b.cells[0]} is on ${rows.length} rows of the sheet (${rows.map(n => n + (sh.id(n) ? ' with its code' : ' with no code')).join(', ')}) after the retry; the first send answered ${JSON.stringify(first).slice(0, 120)}, the retry ${JSON.stringify(r).slice(0, 260)}`); continue; }
      if (coded.join() !== String(rows[0])) fail(`${app}: ${b.cells[0]} is on row ${rows[0]}, its code on row(s) ${coded.join(', ') || 'none'}`);
      if (!p || p.row !== rows[0]) fail(`${app}: the answer gives ${b.cells[0]} ${p ? 'row ' + p.row : 'no row'} (${JSON.stringify(r).slice(0, 220)}), it is on row ${rows[0]}`);
    }
    const otto = sh.findRows(x => x[0] === 'OTTO OTHER');
    if (otto.length !== 1 || sh.id(otto[0]) !== o.stamp) fail(`${app}: the other phone's box is on row(s) ${otto.join(',')} carrying ${otto.map(n => sh.id(n) || 'no code').join(',')}`);
    if (be.violations.length) fail(`${app}: harness invariant: ${be.violations.join(' | ')}`);
  }
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
