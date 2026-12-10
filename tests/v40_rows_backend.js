const G = require('./lib_g6.js');
const NAME = 'v40_rows_backend'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today();
  const be = G.loadBackend({ props: { NEXT_ROW: '3302', WATCH_RANGE: 'B9070:B9110' } });
  const sh = be.sh;
  G.fillLog(sh, 100, [day], 3100, (d, i, row) => [row === 150 ? 'OLD BOX' : `CUSTOMER ${row}`, row === 150 ? '1Z0000000000000015' : `1Z${String(row).padStart(16, '0')}`, '1', '3', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)']);
  be.props.set('NEXT_ROW', '3202');
  const old = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'old-repeat', day, cells: ['NEW BOX', '1Z0000000000000015', '1', '4', 'UPS', 'NO INVOICE', 'BOX (1 TOTAL)'] }] });
  if (!old.dupes || old.dupes['1Z0000000000000015'] !== 150 || old.placed.length) fail('missed tracking from beyond the newest 3000 rows: ' + JSON.stringify(old));
  const both = be.call({ op: 'append', rows: [
    { id: 'same-a', day, cells: ['ALPHA BOX', '94001111111111111111', '1', '4', 'UPS', 'NO INVOICE', 'A'] },
    { id: 'same-b', day, cells: ['BRAVO BOX', '94001111111111111111', '1', '4', 'UPS', 'NO INVOICE', 'B'] }
  ], checkDupes: true, cv: 39 });
  if (!both.error || !/ALPHA BOX/.test(both.error) || !/BRAVO BOX/.test(both.error)) fail('did not name both boxes with duplicate tracking: ' + JSON.stringify(both));
  const watch = be.call({ op: 'watch' });
  if (!be.ss.getRangeByName('WATCH_LIST')) fail('WATCH_RANGE was not made a named range');
  sh.set(9070, 2, 'WATCH CUSTOMER'); sh.insertRowsBefore(9070, 3);
  const watchAfter = be.call({ op: 'watch' });
  if (!watchAfter.names || watchAfter.names[0] !== 'WATCH CUSTOMER') fail('watch list did not follow inserted rows: ' + JSON.stringify(watchAfter));

  const row = 5000;
  be.sh.set(row + 1, 2, '1Z5555555555555555');
  be.props.set('NEXT_ROW', String(row + 2));
  const origGetFolder = be.drive.getFolderById;
  be.drive.getFolderById = id => { const folder = origGetFolder(id), create = folder.createFile; folder.createFile = blob => { const f = create(blob); be.sh.set(row + 1, 2, '1Z9999999999999999'); return f; }; return folder; };
  const photo = be.call({ op: 'photos', row: row + 1, expectTracking: '1Z5555555555555555', photos: [{ label: 'LABEL 1', name: 'x.jpg', b64: 'eA==' }] });
  if (!photo.error || !/changed while photos were uploading/.test(photo.error)) fail('photo upload row race was not caught: ' + JSON.stringify(photo));
  if (be.sh.get(row + 1, 48)) fail('photo links were written to changed row');
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);


