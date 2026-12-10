// Every matrix round gives imported, typed and legacy cards a phone photo awaiting a save when the office edit occurs.
'use strict';
const I = require('./lib_ids.js'), M = require('./lib_matrix.js');
const NAME = 'v40_loop_matrix_pending_kinds';
const settle = I.settle;
const ops = ['insert above', 'edit B'];
const checked = [], missing = [];
I.settle = async T => {
  const round = checked.length;
  const waiting = await T.t.ev(`(async () => {
    const names = ${JSON.stringify(['IMPORTED', 'TYPED', 'LEGACY'].map(kind => 'R' + round + kind))}, waiting = [];
    for (const b of allBoxes().filter(b => names.includes(b.row.customer) && !b.photosLinked)) {
      const photos = await Promise.all(b.photos.map(getPhoto));
      if (photos.some(p => p && p.src !== 'drive' && !p.driveId && p.blob)) waiting.push(b.row.customer);
    }
    return waiting;
  })()`);
  checked.push(waiting);
  for (const kind of ['IMPORTED', 'TYPED', 'LEGACY']) if (!waiting.includes('R' + round + kind)) missing.push(ops[round] + '/' + kind);
  await settle(T);
};
(async () => {
  const r = await M.runMatrix(I, ops);
  const why = [r.why, checked.length === ops.length ? '' : `setup: ${checked.length} rounds`, missing.length ? 'no pending local photo at the hand edit for ' + missing.join(', ') : ''].filter(Boolean).join('; ');
  I.report(NAME, r.ok && checked.length === ops.length && !missing.length, why);
})();
