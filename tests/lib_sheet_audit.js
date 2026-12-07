// Check the simpler sheet models used by the legacy backend mocks. The callback is the reply itself, after delays
// and test hooks, so the before and after pictures attribute changes to the mock that made them.
'use strict';

function invariantFailure(record, reason) {
  (record.violations ||= []).push(reason);
  console.log('FAIL invariant ' + reason);
  process.exitCode = 1;
}

function auditFakeSheet(record, body, tab, rows, reply) {
  const snapshot = () => new Map(Array.from(rows(), ([name, n, row]) => [
    JSON.stringify([name, n]), {
      name, n, cells: JSON.stringify(row.cells), pics: JSON.stringify(row.pics),
      day: row.day, code: row.bid, separator: !!row.separator,
    },
  ]));
  const before = snapshot(), out = reply(), after = snapshot();
  const placed = new Set((out.placed || []).map(p => +p.row));
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key), now = after.get(key);
    if (JSON.stringify(old) === JSON.stringify(now)) continue;
    const { name, n } = now || old;
    if (!out.error && name === tab) {
      if (body.op === 'append' && !old && !now.code && (placed.has(n) || now.separator)) continue;
      if (old && now && n === +body.row) {
        const sameRow = old.day === now.day && old.code === now.code && old.separator === now.separator;
        if (sameRow && body.op === 'photos' && old.cells === now.cells) continue;
        if (sameRow && body.op === 'update' && old.pics === now.pics) continue;
      }
    }
    invariantFailure(record, `fake ${body.op}: ${name} row ${n} changed outside the request's row and columns`);
  }
  return out;
}
function auditArraySheet(record, body, reply) {
  return auditFakeSheet(record, body, 'T', () => record.sheet.rows.map(row => ['T', +row.row, row]), reply);
}
module.exports = { auditArraySheet, auditFakeSheet, invariantFailure };
