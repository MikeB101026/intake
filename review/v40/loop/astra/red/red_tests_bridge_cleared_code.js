// HARNESS (lens: tests, question 4 — the sheet model the older libraries put behind the real Code.gs). lib_g6.bridge()
// runs backend/Code.gs for lib_g1 / lib_g2 / lib_g4 tests at ctl.v = 11 (DONE-FIX-8: "Their v11 is now the real Code.gs
// through the bridge"): before each request it writes the test's own rows into Code.gs's sheet, after it it reads them
// back. The read-back skips every row whose A–G are empty, so a box code Code.gs takes OFF an emptied row ("Send as a new
// row", spec P1: "it clears one ... when Send as a new row finds the box's old stamp on an emptied row"; also a claim's
// own old row) stays on the test's row object and is written back at the very next request: the code is on two rows,
// and the bridge answers TWO_ROWS where the real sheet answers ok. Any lib_g1/g2/g4 test of these exits on an emptied
// row therefore sees a false DUP (and a test written to pass on it would assert the wrong behaviour).
// Here the bridge and a plain Code.gs sheet get the same requests: box A sent (row 100), box B sent (row 101), the office
// empties A:G of row 100, A is sent again as a new row (fresh), then A's photo is saved by its code. Both must answer the
// same, and the code must be on one row.
const G6 = require('./lib_g6.js');
const NAME = 'red_tests_bridge_cleared_code'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
(async () => {
  try {
    const day = G6.today(), A = ['JOHN SMITH', '1Z0000000000000A01', '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)'], B = A.map((v, i) => i === 1 ? '1Z0000000000000B01' : i === 0 ? 'MARY JONES' : v);
    const photo = { label: 'LABEL 1', photoId: 'pa1', name: 'intake boxaaaa1 pa1.jpg', b64: 'eA==' };
    // through the bridge (as lib_g1 / lib_g2 / lib_g4 at v11 do)
    const rows = new Map(), model = { rows: () => [...rows.entries()], get: n => rows.get(n), set: (n, r) => rows.set(n, r) };
    const rec = {}, api = G6.bridge(model, new Map(), rec, { tab: 'T', start: 100 });
    // the same requests on Code.gs's own sheet (lib_ids does this)
    const be = G6.idsBackend({ tab: 'T', props: { TAB: 'T', LOGS: 'MARC', NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 2, day: '9999-12-31' }) } });
    be.sh.set(99, 2, 'LOG');
    const both = async (body, edit) => { if (edit) { edit.bridge(); edit.sheet(); } return [await api(body.op, Object.assign({}, body)), be.call(Object.assign({}, body))]; };
    const [a1, a2] = await both({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'boxaaaa1', day, cells: A }] });
    await both({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'boxbbbb1', day, cells: B }] });
    const n = a1.placed[0].row, stamp = a1.placed[0].stamp;
    if (n !== a2.placed[0].row || !stamp) throw new Error('setup: ' + JSON.stringify([a1, a2]));
    const empty = ['', '', '', '', '', '', ''];
    const [r1, r2] = await both({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'boxaaaa1', day, cells: A, retry: true, fresh: true }] },
      { bridge: () => { rows.get(n).cells = empty.slice(); }, sheet: () => be.sh.clearCells(n) });   // the office empties A:G of row 100
    if ((r1.placed || [])[0].row !== (r2.placed || [])[0].row) throw new Error('setup: the resend ' + JSON.stringify([r1, r2]));
    const [s1, s2] = await both({ op: 'photosId', tab: 'T', stamp, row: r1.placed[0].row, expect: A, photos: [photo] });
    if (s2.ok !== true) throw new Error('setup: on the plain sheet the save answered ' + JSON.stringify(s2).slice(0, 200));
    const on = [...rows].filter(([, r]) => r.bid === stamp).map(([k]) => k);
    if (on.length !== 1) fail(`through the bridge box A's code is on rows ${JSON.stringify(on)} after "Send as a new row" (Code.gs took it off row ${n}; on the plain sheet it is on row ${r2.placed[0].row} only)`);
    if (s1.ok !== true) fail(`through the bridge the photo save by A's code answered ${s1.code || s1.error} (rows ${JSON.stringify(s1.rows || [])}); on the plain sheet: ok at row ${s2.row}`);
    if (be.violations.length || rec.be.violations.length) fail('harness invariant: ' + [...be.violations, ...rec.be.violations].join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  G6.report(NAME, ok, why);
})();
