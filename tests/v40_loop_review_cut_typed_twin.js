// An append that fails before A–H reaches the sheet must not claim a pre-existing typed twin.
const assert = require('node:assert/strict');
const G = require('./lib_g6.js');
const NAME = 'v40_loop_review_cut_typed_twin';

try {
  const day = G.today(), earlier = G.daysAgo(1);
  const cells = ['ADA TWIN', 'DELIVERED BY ACME', '1', '4', 'ACME', 'NO INVOICE', 'LAMP (1 TOTAL)'];
  const be = G.idsBackend({ props: { NEXT_ROW: '100' } }), sh = be.sh;
  const typedRow = 98;
  G.sepRow(sh, 97, earlier);
  G.boxRow(sh, typedRow, earlier, cells);
  G.sepRow(sh, 99, day);
  const box = { id: 'appendtwin01', day, cells };
  const request = row => be.call({ op: 'append', cv: 40, checkDupes: true, rows: [row] });

  be.ss.beforeWrite = () => { throw new Error('Service Spreadsheets failed on the append'); };
  const first = request(box);
  assert.match(first.error || '', /failed on the append/, 'setup: the first write must fail');
  assert.deepEqual(sh.findRows(row => row[0] === cells[0]), [typedRow], 'setup: only the typed delivery is in the sheet');
  assert.equal(sh.id(typedRow), '', 'setup: the typed delivery has no box code');

  const retry = request({ ...box, retry: true });
  assert.equal(sh.id(typedRow), '', `retry claimed the previous-day typed delivery on row ${typedRow}`);
  const placed = retry.placed?.find(row => row.id === box.id);
  assert.ok(placed && placed.row !== typedRow, 'retry must append the delivery on a separate row');
  assert.equal(sh.id(placed.row), G.stampOf(box.id, ''), 'the new row must carry the sent box code');
  assert.deepEqual(sh.findRows(row => row[0] === cells[0]), [typedRow, placed.row], 'each delivery must have its own row');
  assert.deepEqual(be.violations, []);
  G.report(NAME, true);
} catch (error) { G.report(NAME, false, error.message); }
