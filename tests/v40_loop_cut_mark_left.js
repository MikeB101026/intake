// A send cut off part-way never leaves its retry mark on a row its cells left (loop 1 batch 1, second pass; guard for
// the fix of cut_written_twice and pend_row_taken beyond the reviewers' own tests). appendRows_ marks each box before it
// writes (pend: the row it writes); after an error or a read-back mismatch pendCut_ sets the mark from where the box's
// cells are now. Two cases the reviewers' prototype got wrong:
//  (a) one send, CARL and CORA (vendor-name trackings); right before the box-code write the office inserts a row between
//      their rows; and a twin of CORA's row (same cells, typed by hand) is a few rows above. No single shift fits the
//      send, and CORA's own shift is not known (two rows near hold exactly its cells). A mark left on the blank inserted
//      row reads "nothing of it reached the sheet" and the retry writes CORA a second time.
//  (b) one box; the box-code write fails with a Sheets error, and in that same instant the office inserts a row at the
//      row being written (CARL's cells move one row down). A mark dropped because "its row is free" makes the retry write
//      CARL a second time.
// Real Code.gs in lib_g6's fake sheet, v11 with box codes; the races are lib_g6's beforeWrite hook at the call's first
// write to the code column, as in v40_loop_append_cut. Then the phone sends again: app v40 (cv 40, retry), and in (b)
// app v39 too (no cv).
// Correct (RULES.md: nothing may write a sheet row twice; the batch-1 decision: a cut-off v40 send is a pause (gone) when
// where its row went is not known, never a second row): (a) v40: CORA is not written again (its rows stay its twin and
// its cut-off row), and the answer says gone for it or names a row holding it with its code; CARL is on one row, with its
// code, and the answer names it. (b) v40 and v39: CARL is on one row, with its code, and the answer names it. Every
// other row keeps its cells and code.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_cut_mark_left'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), ID = 63;
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const boom = () => { throw new Error('Service Spreadsheets failed while accessing document (test).'); };
  const atCodeWrite = (be, act) => { const hook = rng => { if (rng.c !== ID) { be.ss.beforeWrite = hook; return; } act(rng); }; be.ss.beforeWrite = hook; };
  const setup = () => {
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);                                        // 99 separator, 100 a typed row
    const other = G.device(be);                                         // another phone's box at 101, with its code
    const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'otherbox01', day, cells: C('OTTO OTHER', 'DELIVERED BY OTTO') }] }).placed[0];
    if (!o || o.row !== 101 || sh.id(101) !== o.stamp) throw new Error('setup: ' + JSON.stringify(o));
    return { be, sh, o };
  };
  const once = (tag, be, sh, b, r) => {                                // b on exactly one row, carrying its code, named
    const rows = sh.findRows(x => x[0] === b.cells[0]), st = G.stampOf(b.id, ''), coded = sh.findRows((x, n) => sh.id(n) === st);
    const p = (r.placed || []).find(x => x.id === b.id);
    if (rows.length !== 1) return fail(`${tag}: ${b.cells[0]} is on ${rows.length} rows (${rows.map(n => n + (sh.id(n) ? ' with code ' + sh.id(n) : ' with no code')).join(', ')}) after the retry; its answer ${JSON.stringify(r).slice(0, 260)}`);
    if (coded.join() !== String(rows[0])) fail(`${tag}: ${b.cells[0]} is on row ${rows[0]}, its code on row(s) ${coded.join(', ') || 'none'}`);
    if (!p || p.row !== rows[0]) fail(`${tag}: the answer gives ${b.cells[0]} ${p ? 'row ' + p.row : 'no row'} (${JSON.stringify(r).slice(0, 220)}), it is on row ${rows[0]}`);
  };
  const others = (tag, be, sh, o) => {
    const otto = sh.findRows(x => x[0] === 'OTTO OTHER'), typed = sh.findRows(x => x[0] === 'CUSTOMER 100');
    if (otto.length !== 1 || sh.id(otto[0]) !== o.stamp) fail(`${tag}: the other phone's box is on row(s) ${otto.join(',')} carrying ${otto.map(n => sh.id(n) || 'no code').join(',')}`);
    if (typed.length > 1 || typed.some(n => sh.id(n))) fail(`${tag}: the typed row: ${JSON.stringify(typed.map(n => [n, sh.id(n)]))}`);
    if (be.violations.length) fail(`${tag}: harness invariant: ${be.violations.join(' | ')}`);
  };

  { // (a) a row inserted between the send's two rows; a twin of CORA's row typed by hand above
    const tag = '(a) insert between, CORA\'s twin above, v40';
    const { be, sh, o } = setup();
    G.boxRow(sh, 100, day, C('CORA CUT', 'DELIVERED BY ACME'));        // the typed row at 100 is CORA's twin (no code)
    const boxes = [{ id: 'cutbox0001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') }, { id: 'cutbox0002', day, cells: C('CORA CUT', 'DELIVERED BY ACME') }];
    const body = retry => ({ op: 'append', checkDupes: true, cv: 40, rows: boxes.map(b => Object.assign({}, b, retry ? { retry: true } : {})) });
    be.invariant = false;
    let fired = 0;
    atCodeWrite(be, rng => { fired++; sh.insertRowsBefore(rng.r + 1, 1); });
    const first = be.call(body(false));
    be.ss.beforeWrite = null; be.invariant = true;
    if (!fired || !first.error) fail(`${tag}: setup: the send was not cut off (${fired}): ${JSON.stringify(first).slice(0, 200)}`);
    else {
      const cora0 = sh.findRows(x => x[0] === 'CORA CUT');
      if (cora0.length !== 2) fail(`${tag}: setup: CORA's rows after the cut-off send: ${cora0.join(',')}`);
      const r = be.call(body(true));
      once(tag, be, sh, boxes[0], r);
      const cora = sh.findRows(x => x[0] === 'CORA CUT'), st = G.stampOf(boxes[1].id, ''), p = (r.placed || []).find(x => x.id === boxes[1].id);
      if (cora.join() !== cora0.join()) fail(`${tag}: CORA was written again: its rows ${cora0.join(',')} became ${cora.join(',')} (${cora.map(n => sh.id(n) || 'no code').join(', ')}); the answer ${JSON.stringify(r).slice(0, 260)}`);
      else if (p) { if (sh.row(p.row)[0] !== 'CORA CUT' || sh.id(p.row) !== st) fail(`${tag}: the answer gives CORA row ${p.row}, which holds ${sh.row(p.row)[0] || 'nothing'} with code ${sh.id(p.row) || 'none'}`); }
      else if (!(r.gone || []).includes(boxes[1].id)) fail(`${tag}: the answer neither places CORA nor says gone: ${JSON.stringify(r).slice(0, 260)}`);
      if (sh.id(100)) fail(`${tag}: the typed twin at row 100 got code ${sh.id(100)}`);
      others(tag, be, sh, o);
    }
  }

  for (const app of ['v40', 'v39']) { // (b) an error at the box-code write, with a row inserted at the row being written
    const tag = `(b) error and insert at the code write, ${app}`;
    const { be, sh, o } = setup();
    const box = { id: 'cutbox0001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') };
    const body = retry => Object.assign({ op: 'append', checkDupes: true, rows: [Object.assign({}, box, retry && app === 'v40' ? { retry: true } : {})] }, app === 'v40' ? { cv: 40 } : {});
    be.invariant = false;
    let fired = 0;
    atCodeWrite(be, rng => { fired++; sh.insertRowsBefore(rng.r, 1); boom(); });
    const first = be.call(body(false));
    be.ss.beforeWrite = null; be.invariant = true;
    if (!fired || !first.error) { fail(`${tag}: setup: the send was not cut off (${fired}): ${JSON.stringify(first).slice(0, 200)}`); continue; }
    const r = be.call(body(true));
    once(tag, be, sh, box, r);
    others(tag, be, sh, o);
  }
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
