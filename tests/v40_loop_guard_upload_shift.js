// TEST GAP (lens: tests; gapOnly — passes on the lab, fails on a planted copy). Spec 2.7 step 4 / P2: a photo save finds
// its row by the box's code INSIDE the lock, right before the write ("Read it again inside the lock; never reuse it from
// outside"). Every MOVED / row-shift test in the suite moves rows through the fake sheet's beforeWrite hook — between
// the lock read and the write, the documented residual race — or before the request starts. None moves a row while the
// photos are uploading to Drive (the seconds between the first count of the code and the lock). So a planted photosId
// that writes to the row number it found BEFORE the upload (a write by row number) passes the whole suite and the
// harness invariant (a MOVED answer names the row it wrote, and a request during a hand edit is not judged).
// Real Code.gs, backend v11 with box codes. Two cartons of one vendor delivery (the same A–G: two phones each took one)
// are in the sheet: the other phone's at row 100 (its photo linked) and this phone's at row 101. This phone saves 2
// photos; while they upload, the office inserts a late typed row above both. The links must land on this box's row (now
// 102), the answer must say ok at 102, and the other phone's row (now 101) and the inserted row must not change.
const G = require('./lib_g6.js');
const NAME = 'v40_loop_guard_upload_shift'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const be = G.idsBackend({ props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } }), sh = be.sh;
  G.sepRow(sh, 99, day);
  const other = G.device(be, '', 'Phone B');
  const oc = ['ACME STORE', 'DELIVERED BY ACME', '1', '12', 'ACME', 'NO INVOICE', 'CARTON OF TILES (1 TOTAL)'], mc = oc.slice();
  const o = be.call({ op: 'append', token: other.token, checkDupes: true, cv: 39, rows: [{ id: 'otherbox1', day, cells: oc }] }).placed[0];
  const os = be.call({ op: 'photosId', token: other.token, stamp: o.stamp, tab: TAB, expect: oc, photos: [{ label: 'LABEL 1', photoId: 'op1', name: 'intake otherbox1 op1.jpg', b64: 'eA==' }] });
  const m = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'minebox01', day, cells: mc }] }).placed[0];
  if (!o.stamp || !os.ok || !m.stamp || m.row !== o.row + 1) throw new Error('setup: ' + JSON.stringify([o, os.ok, m]));
  const linksAt = r => { const a = []; for (let c = 48; c <= 62; c++) { const v = sh.get(r, c); if (v) a.push(String(v)); } return a; };
  const otherBefore = JSON.stringify(linksAt(o.row));
  // the office inserts a row above both while this phone's photos upload (Drive's createFile)
  let inserted = false; const getFolder = be.drive.getFolderById;
  be.ctx.DriveApp.getFolderById = id => {
    const f = getFolder(id), cf = f.createFile;
    f.createFile = blob => { const h = cf(blob); if (!inserted) { inserted = true; sh.insertRowsBefore(100, 1); ['LATE TYPED', 'DELIVERED BY HAND', 1, 2, 'HAND', 'NO INVOICE', 'BOX (1 TOTAL)'].forEach((v, i) => sh.set(100, i + 1, v)); } return h; };
    return f;
  };
  const r = be.call({ op: 'photosId', stamp: m.stamp, tab: TAB, row: m.row, expect: mc, photos: [1, 2].map(i => ({ label: i === 1 ? 'LABEL 1' : 'INSIDE 1', photoId: 'mp' + i, name: `intake minebox01 mp${i}.jpg`, b64: Buffer.from('mine' + i).toString('base64') })) });
  if (!inserted) throw new Error('setup: the save uploaded nothing');
  const mine = sh.findRows((x, n) => sh.id(n) === m.stamp), theirs = sh.findRows((x, n) => sh.id(n) === o.stamp);
  if (mine.length !== 1 || theirs.length !== 1) throw new Error('setup: codes on rows ' + JSON.stringify([mine, theirs]));
  if (!r.ok || r.row !== mine[0]) fail(`the save's answer: ${JSON.stringify({ ok: !!r.ok, code: r.code || '', row: r.row })} (this box's row is now ${mine[0]})`);
  if (JSON.stringify(linksAt(theirs[0])) !== otherBefore) fail(`the other phone's row ${theirs[0]} (row ${o.row} before the insert) got links it never had: ${JSON.stringify(linksAt(theirs[0]).filter(l => !JSON.parse(otherBefore).includes(l)).map(l => (l.match(/\/d\/([\w-]+)/) || [])[1]))}`);
  if (linksAt(100).length) fail('the inserted row got links: ' + JSON.stringify(linksAt(100)));
  if (linksAt(mine[0]).length !== 2) fail(`this box's row ${mine[0]} links ${linksAt(mine[0]).length} photos (2 saved)`);
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
