// REGRESSION (review of loop 1 batch 1, c6ed022): cutOff_ (Code.gs:1078-1093), the repair after an append's rows didn't
// read back, assumes the row now at each written row number came from d rows away ("the row now at R came from R − d")
// and puts that row's old code on it. When the office inserts a row exactly at the row being written (right-click the
// row under the log's last box, Insert 1 row above, to type a box in by hand), in the instant between the A–H write and
// the box-code write, the row now there is the new blank row: it came from nowhere. cutOff_ then writes the code of the
// box ABOVE (another phone's box OTTO) onto that blank row, without checking that OTTO's code is still on OTTO's row.
// OTTO's code is then on two rows: OTTO's photos are refused (TWO_ROWS), its card says "ROW COPIED — KEEP ONE" and offers
// to keep an empty row, and a box typed into the inserted row carries OTTO's code. codesCheck_ (Code.gs:664) has the
// guard (a code goes back only when it is gone from the sheet); cutOff_ has none. On the commit before (7c3b5b2) OTTO's
// code was never copied (that commit had its own bug there: the retry answered gone; this test asserts the full
// correct outcome, which neither commit gives).
// Real Code.gs in lib_g6's fake sheet, v11 with box codes. The race is lib_g6's beforeWrite hook, as in
// v40_loop_append_cut: right before the send's first write to the box-code column, the office inserts a row at that row.
// Then the phone sends the box again: app v40 (cv 40, retry) and app v39 (no cv).
// Correct (severity rubric: a write to a row that is not the box's own; RULES.md: content never chooses a row): no box
// code is written onto a row that is not its box's: OTTO's code stays on OTTO's row only, every code in the sheet is on
// one row at most; after the retry CARL is in the sheet once, on a row carrying its code, and the answer names that row.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_cut_code_copied'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), ID = 63;
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  // right before the call's first write to the box-code column: a row inserted by hand at the row being written
  const atCodeWrite = (be, act) => { const hook = rng => { if (rng.c !== ID) { be.ss.beforeWrite = hook; return; } act(rng); }; be.ss.beforeWrite = hook; };
  for (const app of ['v40', 'v39']) {
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);                                        // 99 separator, 100 a typed row
    const other = G.device(be);                                         // another phone's box at 101, with its code
    const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'otherbox01', day, cells: C('OTTO OTHER', 'DELIVERED BY OTTO') }] }).placed[0];
    if (!o || o.row !== 101 || sh.id(101) !== o.stamp) throw new Error('setup: ' + JSON.stringify(o));
    const box = { id: 'cutbox0001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') };
    const body = retry => Object.assign({ op: 'append', checkDupes: true, rows: [Object.assign({}, box, retry && app === 'v40' ? { retry: true } : {})] }, app === 'v40' ? { cv: 40 } : {});
    be.invariant = false;
    let fired = 0;
    atCodeWrite(be, rng => { fired++; sh.insertRowsBefore(rng.r, 1); });
    const first = be.call(body(false));
    be.ss.beforeWrite = null; be.invariant = true;
    if (!fired) { fail(`${app}: setup: the send wrote no box code`); continue; }
    const ottoCoded = () => sh.findRows((x, n) => sh.id(n) === o.stamp), ottoRow = () => sh.findRows(x => x[0] === 'OTTO OTHER');
    if (ottoCoded().join() !== ottoRow().join()) fail(`${app}: after the cut-off send OTTO (another phone's box, row ${ottoRow().join(',')}) has its code on row(s) ${ottoCoded().join(', ')}; the answer ${JSON.stringify(first).slice(0, 150)}`);
    const r = first.error ? be.call(body(true)) : first;                // the operator sends it again
    const rows = sh.findRows(x => x[0] === 'CARL CUT'), st = G.stampOf(box.id, ''), coded = sh.findRows((x, n) => sh.id(n) === st);
    const p = (r.placed || []).find(x => x.id === box.id);
    if (rows.length !== 1) fail(`${app}: CARL CUT is on ${rows.length} rows (${rows.join(', ')}); the answer ${JSON.stringify(r).slice(0, 200)}`);
    else {
      if (coded.join() !== String(rows[0])) fail(`${app}: CARL CUT is on row ${rows[0]}, its code on row(s) ${coded.join(', ') || 'none'}`);
      if (!p || p.row !== rows[0]) fail(`${app}: the answer gives CARL CUT ${p ? 'row ' + p.row : 'no row'} (${JSON.stringify(r).slice(0, 200)}), it is on row ${rows[0]}`);
    }
    if (ottoCoded().join() !== ottoRow().join()) fail(`${app}: after the retry OTTO's code is on row(s) ${ottoCoded().join(', ')}, OTTO is on row ${ottoRow().join(',')}`);
    const seen = {};
    for (const n of sh.findRows(() => true)) { const s = sh.id(n); if (s) (seen[s] = seen[s] || []).push(n); }
    for (const [s, ns] of Object.entries(seen)) if (ns.length > 1) fail(`${app}: code ${s} is on rows ${ns.join(' and ')} (${ns.map(n => sh.row(n)[0] || 'empty').join(' / ')})`);
    if (be.violations.length) fail(`${app}: harness invariant: ${be.violations.join(' | ')}`);
  }
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
