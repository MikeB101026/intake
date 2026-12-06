// Hand-edit matrix, part C (box codes, v40 fix 8; see lib_matrix.js): moveRow, cutRow, cutCells A:G, copyRow — for each of six kinds of box (strong,
// vendor name, BOL pallet with its typed twin, another phone's, typed by hand, sent before codes), the expected state,
// and (harness invariant, on every request) no write to any row but the box's own.
const I = require('./lib_ids.js'), M = require('./lib_matrix.js');
const NAME = 'v40_ids_matrix_c';
(async () => { const r = await M.runMatrix(I, ["moveRow", "cutRow", "cutCells A:G", "copyRow"]); I.report(NAME, r.ok, r.why); })();
