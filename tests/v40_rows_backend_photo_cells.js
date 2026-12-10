// ROWS (recheck 3), backend: a photo save that says which A–G the phone last synced for its box (expectCells, app v40)
// is refused on a row that holds another box with the same tracking text (a vendor's name with no number, the other
// pallet of one BOL) — before any file is made, and again if the row changes while the photos upload. The cells are
// compared the way the app reads them (pieces as a number, the invoice cell as yes/no, no case or punctuation), so a
// row as the backend wrote it is accepted. A phone that sends no expectCells (app v39) is checked by the tracking only.
const G6 = require('./lib_g6.js');
const NAME = 'v40_rows_backend_photo_cells';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G6.today(), be = G6.loadBackend(), ACME = 'DELIVERED BY ACME FURNITURE';
  const mine = ['ANNA LEE', ACME, '1', '30', 'ACME', 'NO INVOICE', 'SOFA ///\nCUSHION (2 TOTAL)'];
  G6.boxRow(be.sh, 101, day, ['ANNA LEE', ACME, '1', '12', 'ACME', 'NO INVOICE', 'CHAIR (1 TOTAL)']);    // a neighbour, same vendor
  G6.boxRow(be.sh, 102, day, ['anna lee', ACME, 1, 30, 'acme', 'NO INVOICE', 'SOFA\nCUSHION (2 TOTAL)']);   // the box's own row
  const photo = n => [{ label: 'LABEL 1', name: `intake a p${n}.jpg`, photoId: 'p' + n, b64: 'aGVsbG8=' }];
  const files = () => be.drive.files.size;
  // the neighbour's row: refused, nothing made in Drive, no link written
  let r = be.call({ op: 'photos', row: 101, expectTracking: ACME, expectCells: mine, photos: photo(1) });
  if (!/no longer holds this box/i.test(r.error || '')) fail('neighbour row accepted: ' + JSON.stringify(r));
  if (files() || be.sh.get(101, 48)) fail('neighbour row: files ' + files() + ', link ' + be.sh.get(101, 48));
  // its own row (as the backend wrote it): saved
  r = be.call({ op: 'photos', row: 102, expectTracking: ACME, expectCells: mine, photos: photo(2) });
  if (r.error || !(r.saved || []).length || !be.sh.get(102, 48)) fail('own row refused: ' + JSON.stringify(r));
  // a bad expectCells (not 7 cells) is refused
  r = be.call({ op: 'photos', row: 102, expectTracking: ACME, expectCells: ['ANNA LEE'], photos: photo(3) });
  if (!r.error) fail('a malformed expectCells was accepted');
  // the row changes while the photos upload (a row deleted above: the neighbour moves in): no link written
  const getFolder = be.drive.getFolderById.bind(be.drive);
  be.drive.getFolderById = id => {
    const folder = getFolder(id), create = folder.createFile;
    folder.createFile = blob => { const f = create(blob); G6.boxRow(be.sh, 103, day, ['ANNA LEE', ACME, '1', '12', 'ACME', 'NO INVOICE', 'CHAIR (1 TOTAL)']); return f; };
    return folder;
  };
  G6.boxRow(be.sh, 103, day, mine);
  r = be.call({ op: 'photos', row: 103, expectTracking: ACME, expectCells: mine, photos: photo(4) });
  if (!/changed while photos were uploading/i.test(r.error || '') || be.sh.get(103, 48)) fail('row changed during the upload: ' + JSON.stringify(r));
  be.drive.getFolderById = getFolder;
  // app v39: no expectCells — the tracking check only, as before
  r = be.call({ op: 'photos', row: 101, expectTracking: ACME, photos: photo(5) });
  if (r.error || !be.sh.get(101, 48)) fail('a v39 photo save (no expectCells) was refused: ' + JSON.stringify(r));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
