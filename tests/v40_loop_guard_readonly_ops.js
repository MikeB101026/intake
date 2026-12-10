// TEST GAP (lens: tests; gapOnly — passes on the lab, fails on a planted copy). Spec P1: only the backend changes box
// codes, and only in an append, a claim (attach, keep, release) or on a separator row; P4: the sheet check is display
// only. The harness invariant watches the six write ops only, and no test checks that the read-only requests (ping,
// dayRows, dupes, locate, watch, tabs) leave the sheet as it is. A planted backend whose sheet check "tidies up" codes on
// emptied rows passes the whole suite — and then the office's Undo of a cleared row no longer brings the box back:
// its card stays GONE, its photos never save, the row shows as a second (typed) card, and "Send as a new row" writes
// the box twice.
// Here (real Code.gs, v11 with box codes): a box is sent; the office clears A:G of its row by mistake; phones keep
// checking the sheet (dayRows, locate, dupes, ping…); the office presses Undo. No cell of any sheet may have been changed
// by those requests, the row still carries the box's code, and the box's photo save lands there.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_guard_readonly_ops'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const be = G.idsBackend({ props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }), LOGS: 'MARC' } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const other = G.device(be), marcDev = G.device(be, 'MARC');
  const A = ['JOHN SMITH', '1Z0000000000000A01', '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)'], B = ['ACME STORE', 'DELIVERED BY ACME', '1', '12', 'ACME', 'NO INVOICE', 'TILES (1 TOTAL)'];
  const a = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox01', day, cells: A }, { id: 'minebox02', day, cells: B }] }).placed;
  be.call({ op: 'append', token: other.token, checkDupes: true, cv: 39, rows: [{ id: 'otherbox1', day, cells: ['MARY JONES', '1Z0000000000000B01', '1', '7', 'UPS', 'NO INVOICE', 'HATS (1 TOTAL)'] }] });
  const [x, w] = a;
  // SPEC-HOLD 7.4: box x's row is held (solid red, a HELD note): the sheet checks change no color or note either
  const held = be.call({ op: 'hold', mode: 'hold', stamp: x.stamp, tab: TAB, key: 'readonlyheld01', tap: Date.now(), expect: sh.row(x.row).slice(0, 7), why: ['Damaged'], text: '' });
  if (!held.ok || sh.bg(x.row, 1) !== '#ff0000' || !/HELD /.test(sh.note(x.row, 1))) throw new Error('setup: hold ' + JSON.stringify(held));
  const keep = sh.rowCopy(w.row);
  for (let c = 1; c <= 7; c++) sh.set(w.row, c, '');     // the office clears A:G of the vendor box's row (its code stays)
  const dump = () => JSON.stringify([...be.ss.sheets].map(([name, s]) => [name, [...s.rows].filter(([, m]) => m.size).sort((p, q) => p[0] - q[0]).map(([r, m]) => [r, [...m].sort((p, q) => p[0] - q[0]).map(([c, v]) => [c, v instanceof Date ? 'D' + v.getTime() : v])]),
    [...s.fmt].filter(([, m]) => m.size).sort((p, q) => p[0] - q[0]).map(([r, m]) => [r, [...m].sort((p, q) => p[0] - q[0])])]));   // (backgrounds and notes too)
  const before = dump();
  const reads = [
    { op: 'ping' }, { op: 'dayRows', day }, { op: 'dayRows', day: G.daysAgo(1) }, { op: 'dayRows', day, token: other.token }, { op: 'dayRows', day, token: marcDev.token },
    { op: 'dupes', trackings: [A[1], B[1], '1Z0000000000000B01'] }, { op: 'locate', tab: TAB, stamps: [x.stamp, w.stamp] }, { op: 'locate', tab: TAB, stamps: [w.stamp], token: other.token },
    { op: 'watch' }, { op: 'tabs' }, { op: 'photoGet', id: 'nosuchfile0001' }, { op: 'claim', mode: 'nonsense', tab: TAB }, { op: 'photosId', stamp: w.stamp, tab: TAB, expect: B, photos: [] },
  ];
  for (const q of reads) {
    const r = be.call(q), now = dump();
    if (now !== before) { fail(`${q.op}${q.token ? ' (another phone)' : ''} changed the sheet: row ${w.row} code is now ${JSON.stringify(sh.id(w.row))}, answer ${JSON.stringify(r).slice(0, 120)}`); break; }
  }
  if (sh.id(w.row) !== w.stamp) fail(`the emptied row ${w.row} lost its box code after the phones' sheet checks`);
  sh.rows.set(w.row, new Map([...keep].filter(([c]) => c <= 8).concat([...(sh.rows.get(w.row) || [])].filter(([c]) => c > 8))));   // the office: Undo (A:H back; what is right of them as it is now)
  const at = (be.call({ op: 'locate', tab: TAB, stamps: [w.stamp] }).at || {})[w.stamp] || [];
  if (at.length !== 1 || at[0].empty || at[0].row !== w.row) fail('after the Undo the box is not found on its row: ' + JSON.stringify(at));
  const s = be.call({ op: 'photosId', stamp: w.stamp, tab: TAB, expect: B, photos: [{ label: 'LABEL 1', photoId: 'p1', name: 'intake minebox02 p1.jpg', b64: 'eA==' }] });
  if (!s.ok || s.row !== w.row) fail('after the Undo its photo save: ' + JSON.stringify({ ok: s.ok, row: s.row, code: s.code }));
  const typed = (be.call({ op: 'dayRows', day }).rows || []).filter(r => !r.bid);
  if (typed.length) fail('after the Undo a row of the day has no box code (it shows as a second card): row ' + typed.map(r => r.row).join(','));
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
