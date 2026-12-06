// Backend v11 savePhotos_ and the row's AV–BJ cells (Code.gs run on the lib_g6 fakes):
//  1) a value typed or pasted by hand into AV–BJ (not a link formula) is never blanked or written, and stays taken;
//  2) drop: only the links of the Drive files listed leave the row (another phone's link and the hand value stay), with
//     or without new photos, and the reply says which were asked for (an app knows the backend did it);
//  3) a v39 request (no photoId, no drop) is the box's whole set, as v39 sends it each time: its links REPLACE the row's
//     links, as backend v10 did (a value typed by hand still stays) — see v40_backend_v39_repeat.
const G = require('./lib_g6.js');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const be = G.loadBackend(), day = G.today(), sh = be.sh, COL = 48;
  const other = { id: 'OTHERPHONEFILE0001xxxx', label: 'LABEL 1' };
  G.boxRow(sh, 101, day, ['PHOTO OWNER', 'TBA123456789012', '1', '2', 'AMAZON', 'NO INVOICE', 'BOX (1 TOTAL)'], [other]);
  sh.set(101, COL + 1, 'SEE EMAIL 12/3');                       // typed by hand in AW
  sh.set(101, COL + 2, 42);                                     // a number pasted in AX
  const cell = i => sh.get(101, COL + i);
  const send = (photos, drop) => be.ctx.savePhotos_(Object.assign({ row: 101, expectTracking: 'TBA123456789012', photos }, drop ? { drop } : {}), {});
  const photo = (id, label) => ({ photoId: id, name: `intake box ${id}.jpg`, label, b64: Buffer.from('photo ' + id).toString('base64') });
  // 1) a new photo takes the first free cell after the hand values; they are never written
  sh.writes.length = 0;
  const r1 = send([photo('p1', 'INSIDE 1')]);
  if (cell(1) !== 'SEE EMAIL 12/3' || cell(2) !== 42) fail('hand values changed: ' + JSON.stringify([cell(1), cell(2)]));
  if (!String(cell(0)).includes(other.id)) fail('the other phone\'s link was lost: ' + cell(0));
  if (!String(cell(3)).includes('/d/' + r1.saved[0].id)) fail('new link not in the first free cell (AY): ' + JSON.stringify([cell(3), cell(4)]));
  if (sh.writes.some(([r, c, nr, nc]) => r === 101 && c <= COL + 2 && c + nc - 1 >= COL)) fail('cells it does not change were written: ' + JSON.stringify(sh.writes));
  // 2) drop one link, with no new photo: only that cell is cleared
  const r2 = send([], [r1.saved[0].id]);
  if (cell(3) != null) fail('dropped link still there: ' + cell(3));
  if (!String(cell(0)).includes(other.id) || cell(1) !== 'SEE EMAIL 12/3' || cell(2) !== 42) fail('drop touched other cells: ' + JSON.stringify([cell(0), cell(1), cell(2)]));
  if (JSON.stringify(r2.dropped) !== JSON.stringify([r1.saved[0].id]) || !Array.isArray(r2.saved) || r2.saved.length) fail('drop reply: ' + JSON.stringify(r2));
  // drop together with a new photo: the new link can take the freed cell; an id not in the row changes nothing
  const r3 = send([photo('p2', 'INSIDE 2')], ['NOTINTHISROW000000000xx']);
  if (!String(cell(3)).includes('/d/' + r3.saved[0].id) || !String(cell(0)).includes(other.id)) fail('after drop + photo: ' + JSON.stringify([cell(0), cell(3)]));
  // 3) a v39 phone: photos without photoId, no drop — the row's links become exactly these; hand values stay
  const r4 = be.ctx.savePhotos_({ row: 101, expectTracking: 'TBA123456789012', photos: [{ label: 'INSIDE 3', name: 'old app.jpg', b64: 'aGVsbG8=' }] }, {});
  if (!r4.links || r4.links.length !== 1 || !String(cell(0)).includes('/d/' + r4.saved[0].id)) fail('v39 request: ' + JSON.stringify([r4, cell(0)]));
  if (cell(1) !== 'SEE EMAIL 12/3' || cell(2) !== 42 || [3, 4].some(i => cell(i) != null)) fail('v39 request: AV–AZ ' + JSON.stringify([0, 1, 2, 3, 4].map(cell)));
  // a request with nothing (no photos, no drop) writes nothing
  sh.writes.length = 0;
  const r5 = send([], []);
  if (sh.writes.length || (r5.links || []).length) fail('empty request wrote ' + JSON.stringify(sh.writes));
  // a wrong row is refused before any cell is touched, also for a drop
  const keep = cell(0), keepId = /\/d\/([\w-]+)/.exec(String(keep))[1];
  let refused = false; try { be.ctx.savePhotos_({ row: 101, expectTracking: 'TBA999999999999', photos: [], drop: [keepId] }, {}); } catch (e) { refused = /no longer holds/.test(e.message); }
  if (!refused || cell(0) !== keep) fail('drop on a row that no longer holds the box was not refused');
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report('v40_backend_photo_cells', ok, why);
