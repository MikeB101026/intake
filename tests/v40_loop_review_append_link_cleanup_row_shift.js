// An office row insert during stale-link cleanup must not erase another delivery's cells, code or photo link.
const assert = require('node:assert/strict');
const G = require('./lib_g6.js');
const NAME = 'v40_loop_review_append_link_cleanup_row_shift';

try {
  const day = G.today();
  const be = G.idsBackend({ props: { NEXT_ROW: '100' } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const cells = name => [name, `DELIVERED BY ${name}`, '1', '4', 'ACME', 'NO INVOICE', 'LAMP (1 TOTAL)'];
  const box = (id, name) => ({ id, day, cells: cells(name) });
  const append = rows => be.call({ op: 'append', cv: 40, checkDupes: true, rows });
  const first = append([box('livebox100', 'HELEN'), box('oldbox101', 'JULIA')]);
  assert.deepEqual(first.placed?.map(p => p.row), [100, 101], 'setup: two neighboring deliveries');

  for (const [i, p] of first.placed.entries()) {
    const saved = be.call({ op: 'photosId', stamp: p.stamp, tab: 'MAIN LOG (MBS)', expect: cells(i ? 'JULIA' : 'HELEN'),
      photos: [{ label: 'LABEL 1', photoId: `label${i}`, name: `intake ${p.id} label${i}.jpg`, b64: 'eA==' }] });
    assert.ok(saved.ok && sh.get(p.row, 48), 'setup: both deliveries have a photo link in AV');
  }
  const helen = sh.rowCopy(100);
  sh.clearCells(101);
  const insertDuringCleanup = range => {
    if (range.getColumn() !== 48) { be.ss.beforeWrite = insertDuringCleanup; return; }
    sh.insertRowsBefore(100, 1);
  };

  be.ss.beforeWrite = insertDuringCleanup;
  append([box('newbox101', 'MARTA')]);
  be.ss.beforeWrite = null;
  const matches = sh.findRows(row => row[0] === 'HELEN');
  assert.equal(matches.length, 1,
    `the append must preserve the neighboring delivery after the row insert, row 101 holds ${sh.row(101)[0]} with ${sh.get(101, 48) ? 'a link' : 'no photo link'}`);
  assert.deepEqual(sh.rowCopy(matches[0]), helen, 'the neighbor must keep all its cells, its code and its photo link');
  G.report(NAME, true);
} catch (error) { G.report(NAME, false, error.message); }
