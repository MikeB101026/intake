// A cut-off append has already written its A–H. Moving that row before retry must not write a second delivery.
const assert = require('node:assert/strict');
const G = require('./lib_g6.js');
const NAME = 'red_review_cut_row_moved_before_retry';

try {
  const day = G.today();
  const be = G.idsBackend({ props: { NEXT_ROW: '100' } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const box = { id: 'movedcut01', day, cells: ['ELLA MOVE', 'DELIVERED BY ACME', '1', '6', 'ACME', 'NO INVOICE', 'DESK (1 TOTAL)'] };
  const send = row => be.call({ op: 'append', cv: 40, checkDupes: true, rows: [row] });
  const failCodeWrite = range => {
    if (range.getColumn() === 63) throw new Error('Service Spreadsheets failed writing the box code');
    be.ss.beforeWrite = failCodeWrite;
  };

  be.invariant = false; // The deliberately interrupted request cannot answer with a placement.
  be.ss.beforeWrite = failCodeWrite;
  const first = send(box);
  be.invariant = true;
  assert.match(first.error || '', /failed writing the box code/, 'setup: the append failed after writing the row');
  const [written] = sh.findRows(row => row[0] === box.cells[0]);
  assert.ok(written && !sh.id(written), 'setup: the sheet holds the box cells without a code');
  sh.insertRowsBefore(written, 1);
  const moved = written + 1;
  assert.equal(sh.row(written)[0], '', 'setup: the office moved the written cells off the cached row');

  const retry = send({ ...box, retry: true });
  assert.deepEqual(sh.findRows(row => row[0] === box.cells[0]), [moved], 'retry must leave exactly one row for the delivery');
  const placed = retry.placed?.find(row => row.id === box.id);
  if (placed) assert.equal(placed.row, moved, 'if the retry locates the delivery it must name the moved row');
  else assert.ok(retry.error || retry.gone?.includes(box.id), 'if the retry is unsure it must tell the phone');
  assert.deepEqual(be.violations, []);
  G.report(NAME, true);
} catch (error) { G.report(NAME, false, error.message); }
