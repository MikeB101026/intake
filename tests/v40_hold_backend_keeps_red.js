// SPEC-HOLD 7.2 B5 (2.8 "values only"): a held row stays solid red with its note through every write that changes only
// values — Update by its code (and its Undo), a photo save by its code, and app v39's update and photo save by row number
// — and none of them writes a color or a note. Rows appended below it (with a new day's separator) get no red and no
// note. The sheet checks (dayRows, locate) write nothing at all.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_keeps_red'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const x = H.setup(), { be, sh } = x, s = x.b.stamp, R = 101;
  const h = H.holdCall(be, s, { expect: x.b.exp, why: ['Wrong count'] });
  if (!h.ok) throw new Error('setup: hold ' + JSON.stringify(h));
  const note = H.noteAt(sh, R);
  const still = (what, r) => {
    if (r.error) fail(`${what}: ${r.error}`);
    if (!H.allRed(sh, R)) fail(`${what}: row ${R} is not all red`);
    if (H.noteAt(sh, R) !== note) fail(`${what}: the note changed`);
    if ((be.lastAudit.fmtWrites || []).length) fail(`${what}: wrote ${be.lastAudit.fmtWrites.length} colors or notes`);
  };
  const exp = sh.row(R).slice(0, 7), upd = exp.map((v, i) => i === 3 ? '12' : v);
  still('updateId', be.call({ op: 'updateId', stamp: s, tab: H.MAIN, expect: exp, expectCells: exp, cells: upd }));
  const exp2 = sh.row(R).slice(0, 7);
  still('photosId', be.call({ op: 'photosId', stamp: s, tab: H.MAIN, expect: exp2, photos: [{ label: 'LABEL 1', photoId: 'p1', name: 'intake box2aaaa p1.jpg', b64: 'eA==' }] }));
  still('Undo (updateId back)', be.call({ op: 'updateId', stamp: s, tab: H.MAIN, expect: exp2, expectCells: exp2, cells: exp }));
  const now = sh.row(R).slice(0, 7);
  still('v39 update', be.call({ op: 'update', row: R, expectTracking: now[1], cells: now.map((v, i) => i === 3 ? '13' : v) }));
  still('v39 photos', be.call({ op: 'photos', row: R, expectTracking: now[1], photos: [{ label: 'LABEL 1', name: 'x.jpg', b64: 'eA==' }] }));
  // appends below, with a new day's separator
  const day2 = G.daysAgo(-1), mk = i => ({ id: 'later' + i + 'aaa', day: day2, cells: [`LATER ${i}`, '1Z00000000000007' + String(i).padStart(2, '0'), '1', '2', 'UPS', 'NO INVOICE', 'LATER THING (1 TOTAL)'] });
  const a = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [1, 2, 3].map(mk) });
  if (!a.placed || a.placed.length !== 3) fail('append below: ' + JSON.stringify(a).slice(0, 160));
  for (let r = 102; r <= 106; r++) if (H.anyRed(sh, r) || (r > 102 && H.noteAt(sh, r))) fail(`row ${r} below the held row got red or a note`);
  if ((be.lastAudit.fmtWrites || []).length) fail('the append wrote colors or notes');
  if (!H.allRed(sh, R) || H.noteAt(sh, R) !== note) fail('the held row after the append');
  // sheet checks
  for (const q of [{ op: 'dayRows', day: x.day }, { op: 'dayRows', day: day2 }, { op: 'locate', tab: H.MAIN, stamps: [s, a.placed[0].stamp] }, { op: 'ping' }]) {
    const d0 = H.dump(be), r = be.call(q);
    if (r.error || !H.wroteNothing(be) || H.dump(be) !== d0) fail(`${q.op}: wrote something (${r.error || 'ok'})`);
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
