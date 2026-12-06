// ROWS (recheck 3), backend: dayRows on another person's log (MARC) no longer reads back to the 3,000-row floor on every
// sheet check. It stops once it has read the separator that starts the day's first block (the one before it is an
// earlier day's and no late box's), or when every separator read is an earlier day's (nothing of the day above). A late
// box (sep D-1, its row, sep of today again at the bottom) neither cuts a day short nor stops the read early, and every
// row of the day asked for is still listed. Runs backend/Code.gs in node.
const G6 = require('./lib_g6.js');
const NAME = 'v40_rows_backend_marc_paging';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const days = [G6.daysAgo(4), G6.daysAgo(3), G6.daysAgo(2), G6.daysAgo(1), G6.today()], [, , D2, D1, T] = days;
  const be = G6.loadBackend({ props: { LOGS: 'MARC', 'NEXT_ROW:MARC': '1270' } }), ms = be.ss.getSheetByName('MARC');
  const last = G6.fillLog(ms, 2, days, 250);                    // day k: separator at 2 + 251k, 250 rows below it
  if (last !== 1256) throw new Error('setup: log ends at ' + last);
  G6.sepRow(ms, 1257, D1); G6.boxRow(ms, 1258, D1, ['LATE ONE', '1Z0000000000LATE01', '1', '2', 'UPS', 'NO INVOICE', 'LATE (1 TOTAL)']);
  G6.sepRow(ms, 1259, T);                                       // a late box for yesterday, then today's separator again
  for (let r = 1260; r <= 1269; r++) G6.boxRow(ms, r, T, [`TODAY ${r}`, `1Z${String(r).padStart(16, '0')}`, '1', '3', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']);
  // the A–H reads of the day's rows (the separator lookup above them reads column B only)
  const wide = [], getRange = ms.getRange.bind(ms);
  ms.getRange = (a, b, nr, nc) => { if (typeof a === 'number' && nc === 8) wide.push(a); return getRange(a, b, nr, nc); };
  const ask = day => { wide.length = 0; const r = be.ctx.dayRows_({ day }, { log: 'MARC' }); return { rows: (r.rows || []).map(x => x.row), top: Math.min(...wide) }; };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  // today: its first block starts at 1006 (yesterday's separator above it): read from 269, not from row 2
  const t = ask(T), wantT = [...range(1007, 1256), ...range(1260, 1269)];
  if (JSON.stringify(t.rows) !== JSON.stringify(wantT)) fail(`today: ${t.rows.length} rows, want ${wantT.length}`);
  if (t.top < 200) fail('today: read back to row ' + t.top + ' (the 3,000-row floor)');
  // yesterday: its own block (756–1005) and its late box (1258); the late separator doesn't stop the read early
  const y = ask(D1), wantY = [...range(756, 1005), 1258];
  if (JSON.stringify(y.rows) !== JSON.stringify(wantY)) fail(`yesterday: ${y.rows.length} rows (${y.rows[0]}…${y.rows[y.rows.length - 1]}), want ${wantY.length}`);
  // two days back: every row of its block
  const d2 = ask(D2);
  if (JSON.stringify(d2.rows) !== JSON.stringify(range(505, 754))) fail(`2 days back: ${d2.rows.length} rows`);
  // tomorrow (no rows yet): every separator read is an earlier day's — one read of the last 500 rows
  const tm = G6.dateOf(T); tm.setDate(tm.getDate() + 1);
  const n = ask(`${tm.getFullYear()}-${String(tm.getMonth() + 1).padStart(2, '0')}-${String(tm.getDate()).padStart(2, '0')}`);
  if (n.rows.length || n.top < 700) fail(`tomorrow: ${n.rows.length} rows, read back to row ${n.top}`);
  // today's first block more than 500 rows up, a late box below it: the late "today" separator doesn't stop the read
  const big = G6.loadBackend({ props: { LOGS: 'MARC', 'NEXT_ROW:MARC': '1563' } }), bs = big.ss.getSheetByName('MARC');
  let r = G6.fillLog(bs, 2, [D2, D1], 250);                     // 2..503
  G6.sepRow(bs, ++r, T); const first = r + 1;
  for (let i = 0; i < 1050; i++) G6.boxRow(bs, ++r, T, [`BIG ${r}`, `1Z${String(r).padStart(16, '0')}`, '1', '3', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']);
  G6.sepRow(bs, ++r, D1); G6.boxRow(bs, ++r, D1, ['LATE TWO', '1Z0000000000LATE02', '1', '2', 'UPS', 'NO INVOICE', 'LATE (1 TOTAL)']); G6.sepRow(bs, ++r, T);
  for (let i = 0; i < 5; i++) G6.boxRow(bs, ++r, T, [`AFTER ${r}`, `1Z${String(r).padStart(16, '0')}`, '1', '3', 'UPS', 'NO INVOICE', 'X (1 TOTAL)']);
  const got = (big.ctx.dayRows_({ day: T }, { log: 'MARC' }).rows || []).map(x => x.row);
  if (got[0] !== first || got.length !== 1055) fail(`big day: ${got.length} rows from ${got[0]}, want 1055 from ${first}`);
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
