// NOT FIXED (review of loop 1 batch 1, c6ed022; finding code_clear_race): the batch was to "read back after every
// setValue('') that only clears a code". c6ed022 added codesCheck_ to claim release and keep, attach's old-code clear,
// againIds_' emptied-row clear and its pre-codes stamp, but not to sepRow_ (Code.gs:943):
//   if (ids_()) sh.getRange(r, idCol_()).setValue('');   // a separator is no box's row (a code left on an emptied row)
// That write clears a code by row number with no read-back, like the three in the batch's test. A day's first box goes
// into a log whose last row was emptied by hand (A–G cleared, its hidden code left in BK): the separator is written
// there and that stale code is cleared. A row inserted above by hand in that instant moves the previous box (another
// phone's box OTTO, yesterday's last row) onto that row number: the clear wipes OTTO's code. The answer is a plain
// success and ROWLOG is empty. OTTO's phone then finds its code nowhere: "Its row is no longer in the sheet — deleted or
// emptied by hand", with [Send as a new row] (a second OTTO row if tapped).
// Real Code.gs in lib_g6's fake sheet, v11 with box codes; the race is lib_g6's beforeWrite hook, as in
// v40_loop_code_clear_race: a row inserted above right before the send's first write to the box-code column (here
// sepRow_'s clear: the new box itself has no code anywhere yet).
// Correct (DONE-FIX-8 P2 and risk 1, as for every other write by code: a row moved in that instant is caught: MOVED and a
// ROWLOG line; the severity rubric: a write to a row that is not the box's own): OTTO keeps its code, or the answer is
// MOVED with a ROWLOG line; and the new box ends in the sheet once (after a retry if it was refused).
const G = require('./lib_g6.js');
const NAME = 'v40_loop_sep_code_race'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), yday = G.daysAgo(1), ID = 63;
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  const atCodeWrite = (be, act) => { const hook = rng => { if (rng.c !== ID) { be.ss.beforeWrite = hook; return; } act(rng); }; be.ss.beforeWrite = hook; };
  const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day: yday }) } }), sh = be.sh;
  G.fillLog(sh, 99, [yday], 1);                                        // yesterday: 99 separator, 100 a typed row
  const other = G.device(be);
  const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 40, rows: [{ id: 'ottobox001', day: yday, cells: C('OTTO OTHER', 'DELIVERED BY OTTO') }] }).placed[0];
  const e = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'erinbox001', day: yday, cells: C('ERIN EMPTIED', 'DELIVERED BY ERCO') }] }).placed[0];
  if (!o || o.row !== 101 || sh.id(101) !== o.stamp || !e || e.row !== 102) throw new Error('setup: ' + JSON.stringify([o, e]));
  sh.clearCells(102);                                                 // the office empties yesterday's last row; its code stays in BK
  const box = { id: 'carlbox001', day, cells: C('CARL CUT', 'DELIVERED BY ACME') };
  be.invariant = false;
  let fired = 0;
  atCodeWrite(be, rng => { fired++; sh.insertRowsBefore(50, 1); });  // a row inserted by hand above, in that instant
  let r = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [box] });
  be.ss.beforeWrite = null; be.invariant = true;
  if (!fired) throw new Error('setup: the send wrote no box code: ' + JSON.stringify(r));
  const ottoRow = sh.findRows(x => x[0] === 'OTTO OTHER')[0], kept = sh.id(ottoRow) === o.stamp;
  const told = r.code === 'MOVED' && /MOVED/.test(String(be.props.get('ROWLOG') || ''));
  if (!kept && !told) fail(`OTTO's row ${ottoRow} carries ${sh.id(ottoRow) || 'no code'} (its code is on ${sh.findRows((x, n) => sh.id(n) === o.stamp).join(', ') || 'no row'}); the answer was ${JSON.stringify(r).slice(0, 200)}, ROWLOG ${JSON.stringify(be.props.get('ROWLOG') || '')}`);
  if (r.error) r = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [Object.assign({ retry: true }, box)] });   // refused: sent again
  const rows = sh.findRows(x => x[0] === 'CARL CUT'), st = G.stampOf(box.id, ''), coded = sh.findRows((x, n) => sh.id(n) === st);
  const p = (r.placed || []).find(x => x.id === box.id);
  if (rows.length !== 1 || coded.join() !== String(rows[0]) || !p || p.row !== rows[0]) fail(`CARL CUT is on row(s) ${rows.join(',') || 'none'}, its code on ${coded.join(',') || 'none'}; the answer ${JSON.stringify(r).slice(0, 200)}`);
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
