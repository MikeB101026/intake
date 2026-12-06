const G = require('./lib_g6.js');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const be = G.loadBackend(), day = G.today(), sh = be.ss.getSheetByName('MAIN LOG (MBS)');
  G.boxRow(sh, 101, day, ['PHOTO OWNER', 'TBA123456789012', '1', '2', 'AMAZON', 'NO INVOICE', 'BOX (1 TOTAL)']);
  const send = (id, label) => be.ctx.savePhotos_({ row: 101, expectTracking: 'TBA123456789012', photos: [{ photoId: id, name: `intake box ${id}.jpg`, label, b64: 'aGVsbG8=' }] }, {});
  send('photo-one', 'LABEL 1');
  const before = sh.getRange(101, 48, 1, 15).getFormulas()[0];
  send('photo-two', 'INSIDE 1');
  const after = sh.getRange(101, 48, 1, 15).getFormulas()[0];
  if (!before[0] || after[0] !== before[0] || !after[1]) fail('new photo relinking erased an existing AV-BJ link: ' + JSON.stringify([before, after]));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report('v40_backend_photo_merge', ok, why);
