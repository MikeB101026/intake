// HARNESS (lens: tests, question 3 — an invariant evaluated zero times). The hand-edit matrix (lib_matrix.js, spec section
// 6 E: "each combination must reach its expected state with zero writes to any other row") says of itself: "Every box
// has a photo waiting, so any write the app would make is sent — and the harness invariant checks on EVERY request".
// That holds for the FIRST hand edit of each matrix test only: all rounds' boxes are sent up front with their photos
// held, and the first round's save round saves every one of them. From the second round on nothing waits, the app
// sends no write at all, and "zero writes to any other row" is checked on zero requests — for 10 of the 13 hand edits
// (delete above, delete its row, clear A:G, undo a delete, edit A, edit B, sort A:H, cut row, cut A:G, copy row).
// This runs the matrix itself (lib_matrix.runMatrix, unchanged) on the five hand edits a box must simply FOLLOW (insert
// above, delete above, undo a delete, drag, cut and paste a whole row) and counts, per round, the photo saves sent for
// that round's own three coded boxes (strong, vendor name, BOL pallet). In every round each of them must have a save
// to send after its hand edit — otherwise the round proves nothing about where a write would land.
const I = require('./lib_ids.js'), M = require('./lib_matrix.js');
const NAME = 'red_tests_matrix_idle';
(async () => {
  const ops = ['insert above', 'delete above', 'undo a delete', 'moveRow', 'cutRow'];
  const rounds = [], settle = I.settle;
  I.settle = async T => { const m = T.ctl.bodies.length; await settle(T); rounds.push(T.ctl.bodies.slice(m).filter(b => b.op === 'photosId').map(b => String(b.stamp || '').split('.')[0])); };
  let r;
  try { r = await M.runMatrix(I, ops); } catch (e) { r = { ok: false, why: 'exception ' + e.message }; }
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  if (!r.ok) fail('the matrix itself: ' + r.why);
  if (rounds.length !== ops.length) fail(`setup: ${rounds.length} save rounds for ${ops.length} hand edits`);
  const idle = [];
  ops.forEach((op, i) => { const want = ['strong', 'weak', 'pallet'].map(k => 'm' + i + k), got = rounds[i] || []; const none = want.filter(id => !got.includes(id)); if (none.length) idle.push(`${op} (${none.length === 3 ? 'no write of its boxes at all' : 'none for ' + none.join(', ')})`); });
  if (idle.length) fail(`${idle.length} of ${ops.length} matrix rounds sent no photo save for their own boxes after the hand edit, so "no write to any other row" was checked on nothing: ${idle.join('; ')}`);
  I.report(NAME, ok, why);
})();
