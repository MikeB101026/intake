const G6 = require('../review/v40/testkit/lib_g6.js');
const NAME = 'v40_rows_backend_photo_row_guard';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G6.today(), be = G6.loadBackend(), tracking = '1Z999AA10123456784';
  G6.boxRow(be.sh, 101, day, ['JOHN SMITH', tracking, '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)']);
  const getFolder = be.drive.getFolderById.bind(be.drive);
  be.drive.getFolderById = id => {
    const folder = getFolder(id), create = folder.createFile;
    folder.createFile = blob => { const f = create(blob); be.sh.set(101, 2, '1Z999AA10123456807'); return f; };
    return folder;
  };
  const r = be.call({ op: 'photos', row: 101, expectTracking: tracking, photos: [{ label: 'LABEL 1', name: 'p.jpg', b64: 'aGVsbG8=' }] });
  if (!/changed while photos were uploading/i.test(r.error || '')) fail('changed row was not rejected after upload: ' + JSON.stringify(r));
  if (be.sh.getRange(101, 48).getFormulas()[0][0]) fail('photo link was written onto the changed row');
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G6.report(NAME, ok, why);
