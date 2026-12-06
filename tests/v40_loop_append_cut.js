// A send cut off part-way (loop 1 batch 1, extra gap: appendRows_ failing part-way was never run). An append writes A–H
// of its rows, then their box codes (BK), then reads them back. Cases, each on a fresh sheet, a box whose tracking is a
// vendor's name (the repeat check can't find it again):
//  - an Apps Script / Sheets error at the 1st or the 2nd write, or at the flush;
//  - a row inserted or deleted by hand above, right before the 2nd write or right after the flush (lib_g6's hooks);
//  - the same insert with two boxes in one send.
// The phone got an error (or no answer), so it sends the same box again: app v40 (cv 40, retry) and app v39 (no cv).
// Before: an error after A–H left a row with no code and no cache entry, so the retry wrote the box a second time; a
// row inserted between the two writes put the code on the neighbour's row, and the retry answered "again" with the
// neighbour's row (its cells), or "gone" for a row that is in the sheet.
// Correct (RULES.md: nothing may lose a box or write a sheet row twice; content never chooses a row; the severity
// rubric: a write to a row that is not the box's own, a box sent twice): after the retry the box is in the sheet exactly
// once, on a row holding what was sent and carrying its code (and no other row does); the retry's answer names that row;
// the rows around it keep their cells and their own codes.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_append_cut'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), MAIN = 'MAIN LOG (MBS)';
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const boom = () => { throw new Error('Service Spreadsheets failed while accessing document (test).'); };
  // the n-th write (setValues) of the call: act(range) right before it
  const atWrite = (be, n, act) => { let k = 0; const hook = rng => { if (++k < n) { be.ss.beforeWrite = hook; return; } act(rng); }; be.ss.beforeWrite = hook; };
  const cases = [
    ['an error at the 1st write', be => atWrite(be, 1, boom)],
    ['an error at the 2nd write', be => atWrite(be, 2, boom)],
    ['an error at the flush', be => { be.ss.afterFlush = boom; }],
    ['a row inserted above before the 2nd write', be => atWrite(be, 2, () => be.sh.insertRowsBefore(50, 1))],
    ['a row deleted above before the 2nd write', be => atWrite(be, 2, () => be.sh.deleteRows(50, 1))],
    ['a row inserted above after the flush', be => { be.ss.afterFlush = () => be.sh.insertRowsBefore(50, 1); }],
    ['a row deleted above after the flush', be => { be.ss.afterFlush = () => be.sh.deleteRows(50, 1); }],
  ];
  for (const [what, cut] of cases) for (const app of ['v40', 'v39']) for (const two of [false, true]) {
    if (two && !/inserted above before/.test(what)) continue;
    const tag = `${what}${two ? ' (two boxes)' : ''}, ${app}`;
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);                                        // 99 separator, 100 a typed row
    const other = G.device(be);                                         // another phone's box at 101, with its code
    const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'otherbox01', day, cells: C('OTTO OTHER', 'DELIVERED BY OTTO') }] }).placed[0];
    if (!o || o.row !== 101) throw new Error('setup: ' + JSON.stringify(o));
    const boxes = [{ id: 'cutbox0001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') }].concat(two ? [{ id: 'cutbox0002', day, cells: C('CORA CUT', 'DELIVERED BY ACME') }] : []);
    const body = retry => Object.assign({ op: 'append', checkDupes: true, rows: boxes.map(b => Object.assign({}, b, retry && app === 'v40' ? { retry: true } : {})) }, app === 'v40' ? { cv: 40 } : {});
    be.invariant = false;                                                // (the cut-off call is answered by an error)
    cut(be);
    const first = be.call(body(false));
    be.ss.beforeWrite = null; be.ss.afterFlush = null; be.invariant = true;
    if (!first.error) { fail(`${tag}: setup: the cut-off send did not fail: ${JSON.stringify(first)}`); continue; }
    const r = be.call(body(true));                                       // the operator sends it again
    for (const b of boxes) {
      const rows = sh.findRows(x => x[0] === b.cells[0]), stamp = G.stampOf(b.id, ''), coded = sh.findRows((x, n) => sh.id(n) === stamp);
      const p = (r.placed || []).find(x => x.id === b.id);
      if (rows.length !== 1) { fail(`${tag}: ${b.cells[0]} is on ${rows.length} rows (${rows.join(', ')}) after the retry; its answer ${JSON.stringify(r).slice(0, 200)}`); continue; }
      if (coded.length !== 1 || coded[0] !== rows[0]) fail(`${tag}: ${b.cells[0]} is on row ${rows[0]}, its code on row(s) ${coded.join(', ') || 'none'}`);
      if (!p || p.row !== rows[0]) fail(`${tag}: the retry's answer gives ${b.cells[0]} ${p ? 'row ' + p.row : 'no row'} (${JSON.stringify(r).slice(0, 200)}), it is on row ${rows[0]}`);
      else if (p.cells && p.cells[0] !== b.cells[0]) fail(`${tag}: the retry answered "again" with row ${p.row} holding ${p.cells[0]}`);
    }
    const typed = sh.findRows(x => x[0] === 'CUSTOMER 100'), otto = sh.findRows(x => x[0] === 'OTTO OTHER');
    if (typed.length !== 1 || sh.id(typed[0])) fail(`${tag}: the typed row: ${JSON.stringify(typed.map(n => [n, sh.id(n)]))}`);
    if (otto.length !== 1 || sh.id(otto[0]) !== o.stamp) fail(`${tag}: the other phone's row ${otto.join(',')} carries ${otto.map(n => sh.id(n) || 'no code').join(',')}, not ${o.stamp}`);
    if (be.violations.length) fail(`${tag}: harness invariant: ${be.violations.join(' | ')}`);
  }
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
