// SPEC-HOLD 7.2 B2: every hold or release the backend refuses writes nothing: no value, background or note changes
// anywhere, and no hold record is added or changed. Old backends (codes off, v10, v11 before holds) refuse it the way the
// app knows. Bad requests (another log, a bad code or key, no reason) and rows that can't be held (gone, copied, emptied,
// changed: CHECK with the row's cells) are refused; a strong box whose weight was fixed by hand still passes. A release
// by a key that isn't the current hold's is HOLD_CHANGED. One code on a MAIN row and a MARC row: two separate holds. A
// hold record or done list edited by hand never breaks the sheet check, and a new hold writes over the bad record.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_refusals'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const props = be => JSON.stringify([...be.props].filter(([k]) => /^HOLD/.test(k)).sort());
function refused(be, body, code, what) {
  const d0 = H.dump(be), p0 = props(be), r = be.call(body);
  const got = code === 'Unknown request.' ? r.error === 'Unknown request.' : r.code === code;
  if (!got) fail(`${what}: expected ${code}, got ${JSON.stringify(r).slice(0, 200)}`);
  if (H.dump(be) !== d0) fail(`${what}: the sheet changed`);
  if (props(be) !== p0) fail(`${what}: hold records changed`);
  return r;
}
const vendor = i => [`VENDOR ${i}`, `DELIVERED BY VENDOR ${i}`, '1', String(10 + i), 'VENDOR', 'NO INVOICE', `CHAIR ${i} (1 TOTAL)`];
try {
  const day = G.today();
  // old backends
  {
    const x = H.setup(); x.be.props.delete('ID_READY');
    refused(x.be, H.holdBody(x.b.stamp, { expect: x.b.exp }), 'NO_IDS', 'codes off: hold');
    refused(x.be, H.relBody(x.b.stamp, { expect: x.b.exp }), 'NO_IDS', 'codes off: release');
    const v10 = G.loadBackend({ src: G.v10src(), props: { NEXT_ROW: '100' } });
    refused(v10, H.holdBody('abcd1234.abcd', { expect: x.b.exp }), 'Unknown request.', 'v10: hold');
    const base = G.loadBackend({ src: G.gitShow('7c4065d:backend/Code.gs'), props: { ID_READY: '1', NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    G.sepRow(base.sh, 99, day);
    const y = H.setup({ be: base });
    refused(base, H.holdBody(y.b.stamp, { expect: y.b.exp }), 'Unknown request.', 'v11 before holds: hold');
    refused(base, H.relBody(y.b.stamp, { expect: y.b.exp }), 'Unknown request.', 'v11 before holds: release');
    if ('hold' in base.call({ op: 'ping' })) fail('v11 before holds answers a hold flag');
  }
  // bad requests
  {
    const x = H.setup(), s = x.b.stamp, exp = x.b.exp;
    refused(x.be, H.holdBody(s, { expect: exp, tab: 'MARC' }), 'OTHER_TAB', 'another log');
    refused(x.be, H.holdBody('not a code', { expect: exp }), 'BAD_STAMP', 'bad stamp');
    refused(x.be, H.holdBody(s, { expect: exp, key: 'Bad Key!' }), 'BAD_KEY', 'bad key');
    refused(x.be, H.holdBody(s, { expect: exp, key: 'short' }), 'BAD_KEY', 'short key');
    refused(x.be, H.relBody(s, { expect: exp, key: '' }), 'BAD_KEY', 'release without a key');
    refused(x.be, H.holdBody(s, { expect: exp, why: [], text: ' . ' }), 'NO_REASON', 'no reason (text " . ")');
    refused(x.be, H.holdBody(s, { expect: exp, why: ['Bogus'], text: '' }), 'NO_REASON', 'no reason (why Bogus)');
    refused(x.be, H.holdBody(s, { expect: exp, why: [], text: 'x' }), 'NO_REASON', 'one letter is no reason');
    if (!H.holdCall(x.be, s, { expect: exp, why: [], text: 'xy' }).ok) fail('two letters typed are a reason');
  }
  // rows
  {
    const x = H.setup();
    refused(x.be, H.holdBody('nosuchbox1.abcd', { expect: x.b.exp }), 'NO_ROW', 'unknown stamp');
    x.sh.copyRow(101, 103);
    const t = refused(x.be, H.holdBody(x.b.stamp, { expect: x.b.exp }), 'TWO_ROWS', 'copied row: hold');
    if (JSON.stringify(t.rows) !== '[101,103]') fail('TWO_ROWS rows: ' + JSON.stringify(t.rows));
  }
  {
    const x = H.setup(), k = H.key();
    if (!H.holdCall(x.be, x.b.stamp, { key: k, expect: x.b.exp }).ok) fail('setup: hold before the copy');
    x.sh.copyRow(101, 103);
    refused(x.be, H.relBody(x.b.stamp, { key: k, expect: x.b.exp }), 'TWO_ROWS', 'copied held row: release');
  }
  {
    const x = H.setup(); x.sh.clearCells(101, 1, 7);
    refused(x.be, H.holdBody(x.b.stamp, { expect: x.b.exp }), 'CLEARED', 'emptied row');
  }
  {
    const x = H.setup({ cells: vendor }); x.sh.set(101, 4, 99);
    const c = refused(x.be, H.holdBody(x.b.stamp, { expect: x.b.exp }), 'CHECK', 'weak box, weight edited');
    if (!Array.isArray(c.cells) || c.cells[3] !== '99' || c.row !== 101) fail('CHECK carries the row\'s cells: ' + JSON.stringify(c));
  }
  {
    const x = H.setup(); x.sh.set(101, 2, '1Z9999999999999999');
    const c = refused(x.be, H.holdBody(x.b.stamp, { expect: x.b.exp }), 'CHECK', 'strong box, tracking edited');
    if (!Array.isArray(c.cells) || c.cells[1] !== '1Z9999999999999999') fail('CHECK cells: ' + JSON.stringify(c.cells));
  }
  {
    const x = H.setup(); x.sh.set(101, 4, 42);
    const r = H.holdCall(x.be, x.b.stamp, { expect: x.b.exp });
    if (!r.ok || !H.allRed(x.sh, 101)) fail('strong box, weight edited: ' + JSON.stringify(r));
  }
  // HOLD_CHANGED
  {
    const x = H.setup(), k = H.key();
    H.holdCall(x.be, x.b.stamp, { key: k, expect: x.b.exp });
    const r = refused(x.be, H.relBody(x.b.stamp, { expect: x.b.exp }), 'HOLD_CHANGED', 'release with an unknown key');
    if (!r.hold || r.hold.k !== k) fail('HOLD_CHANGED carries the hold: ' + JSON.stringify(r.hold));
  }
  // two logs, one stamp
  {
    const x = H.setup({ props: { LOGS: 'MARC', 'NEXT_ROW:MARC': '100' } }), marc = x.be.ss.getSheetByName('MARC'), dev = G.device(x.be, 'MARC');
    G.sepRow(marc, 99, day);
    const m = x.be.call({ op: 'append', token: dev.token, checkDupes: true, cv: 40, rows: [{ id: 'marcbox1', day, cells: ['MARC CUSTOMER', '1Z0000000000000M01', '1', '5', 'UPS', 'NO INVOICE', 'LAMP (1 TOTAL)'] }] }).placed[0];
    marc.set(m.row, 63, x.b.stamp);                       // the same code on a MARC row
    const exp = marc.row(m.row).slice(0, 7), k = H.key();
    const r = H.holdCall(x.be, x.b.stamp, { token: dev.token, tab: 'MARC', key: k, expect: exp });
    if (!r.ok || !H.allRed(marc, m.row) || !H.holdRec(x.be, x.b.stamp, 'MARC') || H.holdRec(x.be, x.b.stamp)) fail('held from MARC: ' + JSON.stringify(r).slice(0, 200));
    const dr = (x.be.call({ op: 'dayRows', day }).rows || []).find(q => q.row === 101);
    if (!dr || dr.hold) fail('MAIN\'s dayRows row shows MARC\'s hold: ' + JSON.stringify(dr && dr.hold));
    const d0 = H.dump(x.be), rel = H.relCall(x.be, x.b.stamp, { key: k, expect: x.b.exp });
    if (!rel.ok || !rel.again || H.dump(x.be) !== d0) fail('MAIN\'s release of MARC\'s hold: ' + JSON.stringify(rel));
    if (!H.allRed(marc, m.row) || H.anyRed(x.sh, 101)) fail('after MAIN\'s release: MARC row red ' + H.allRed(marc, m.row));
  }
  // a bad record, a bad done list
  {
    const x = H.setup(), s = x.b.stamp;
    x.be.props.set(H.holdKey(s), '{not json');
    const dr = x.be.call({ op: 'dayRows', day }), at = x.be.call({ op: 'locate', tab: H.MAIN, stamps: [s] });
    if (dr.error || at.error) fail('a bad record breaks the sheet check: ' + (dr.error || at.error));
    if ((dr.rows || []).some(q => q.hold) || (((at.at || {})[s] || [])[0] || {}).hold) fail('a bad record shows as a hold');
    const k = H.key(), r = H.holdCall(x.be, s, { key: k, expect: x.b.exp });
    if (!r.ok || (H.holdRec(x.be, s) || {}).k !== k) fail('a new hold over a bad record: ' + JSON.stringify(r).slice(0, 200));
    x.be.props.set('HOLDS_DONE', 'garbage');
    const q = H.relCall(x.be, s, { key: k, expect: x.b.exp });
    if (!q.ok || !H.doneKeys(x.be).includes(k)) fail('release with a bad HOLDS_DONE: ' + JSON.stringify(q).slice(0, 200));
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
