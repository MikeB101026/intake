// Backend v11 and phones still on app v39 (DEPLOY.md deploys the backend first). v39 sends its box's whole photo set
// (no photoId, no drop) at every try, and the same set again when an answer got lost (its runLinks retries, "Save
// photos", the start-up re-queue). v10 wrote exactly the set it got, so a repeat changed nothing in the row. v11 must
// answer that old request the old way (RULES: old request shapes keep their old answers): a repeat must not add a second
// set of links (v11 before: LABEL 1, INSIDE 1-7, LABEL 1, INSIDE 1-6 — all 15 cells taken by one box of 8 photos).
// Runs backend/Code.gs (and the live v10 from git) on the lib_g6 fakes.
const G = require('./lib_g6.js'), cp = require('child_process'), path = require('path');
const NAME = 'v40_backend_v39_repeat';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), COL = 48, TRK = 'TBA123456789012';
  const labels = ['LABEL 1', ...Array.from({ length: 7 }, (_, i) => `INSIDE ${i + 1}`)];
  // v39's request (258f790 index.html linkPhotos): {row, expectTracking, photos: [{label, name, b64}]}
  const v39 = labels.map(l => ({ label: l, name: `${day} box 12 ANNA LEE ${l}.jpg`, b64: Buffer.from('photo ' + l).toString('base64') }));
  const cells = (be, row) => Array.from({ length: 15 }, (_, i) => { const v = be.sh.get(row, COL + i); if (v == null) return ''; const m = /","([^"]*)"\)$/.exec(String(v)); return m ? m[1] : '=' + v; });
  const run = be => {
    G.boxRow(be.sh, 101, day, ['ANNA LEE', TRK, '1', '2', 'AMAZON', 'NO INVOICE', 'BOX (1 TOTAL)'], []);
    be.sh.set(101, COL + 10, 'SEE EMAIL');                           // typed by hand in BF
    const r1 = be.call({ op: 'photos', row: 101, expectTracking: TRK, photos: v39 });
    const r2 = be.call({ op: 'photos', row: 101, expectTracking: TRK, photos: v39 });   // the same request again (an answer lost)
    return { r1, r2, cells: cells(be, 101) };
  };
  // the live v10: a repeat leaves exactly the 8 links
  const v10 = run(G.loadBackend({ src: cp.execFileSync('git', ['-C', path.resolve(__dirname, '..'), 'show', '258f790:backend/Code.gs'], { encoding: 'utf8' }) }));
  const v10links = v10.cells.filter(c => c && c[0] !== '=');
  if (v10.r2.error || v10links.join() !== labels.join()) fail('setup: v10 after a repeat: ' + v10.cells.join('|'));
  // v11: the same, and the hand value stays
  const be = G.loadBackend(), v11 = run(be);
  if (v11.r1.error || v11.r2.error) fail('v11 refused: ' + JSON.stringify([v11.r1.error, v11.r2.error]));
  const links = v11.cells.filter(c => c && c[0] !== '=');
  if (links.join() !== labels.join()) fail('v11 after a v39 repeat, AV–BJ: ' + v11.cells.join('|'));
  if (v11.cells[10] !== '=SEE EMAIL') fail('the value typed by hand changed: ' + v11.cells[10]);
  if (!Array.isArray(v11.r2.links) || v11.r2.links.length !== 8) fail('v39 reply: ' + JSON.stringify(v11.r2.links && v11.r2.links.length));
  // a v39 set that changed between tries (a photo removed): the row holds the new set, as on v10
  const r3 = be.call({ op: 'photos', row: 101, expectTracking: TRK, photos: v39.slice(0, 5) });
  const after = cells(be, 101).filter(c => c && c[0] !== '=');
  if (r3.error || after.join() !== labels.slice(0, 5).join()) fail('v39 smaller set: ' + cells(be, 101).join('|'));
  // a v40 save (photoId) still adds beside the row's links and never removes one
  const r4 = be.call({ op: 'photos', row: 101, expectTracking: TRK, photos: [{ label: 'INSIDE 5', photoId: 'p9', name: 'intake b p9.jpg', b64: 'aGVsbG8=' }] });
  const after4 = cells(be, 101).filter(c => c && c[0] !== '=');
  if (r4.error || after4.join() !== [...labels.slice(0, 5), 'INSIDE 5'].join()) fail('v40 save after v39: ' + cells(be, 101).join('|'));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
