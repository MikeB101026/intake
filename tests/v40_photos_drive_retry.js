const fs = require('fs'), assert = require('assert');
const code = fs.readFileSync(require('path').resolve(__dirname, '..', 'backend', 'Code.gs'), 'utf8');
const fn = code.slice(code.indexOf('function savePhotos_'), code.indexOf('/** Run once from the editor', code.indexOf('function savePhotos_')));
assert(fn.includes('const row = Number(req.row), photos = req.photos || [];'), 'all supplied photos must be processed');
assert(fn.includes('folder.getFilesByName(name)'), 'retry must look up a stable name in Drive before creating');
assert(fn.includes('const file = found.hasNext() ? found.next() : folder.createFile('), 'retry must reuse an existing Drive file');
assert(fn.includes('saved.slice(0, 15)'), 'only the first 15 photos can be linked in sheet columns');
assert(fn.includes('withLock_(function()') && fn.lastIndexOf('expectTracking') > fn.indexOf('withLock_(function()'), 'recheck the row under lock before replacing sheet links');
console.log('PASS v40_photos_drive_retry');

const app = fs.readFileSync(require('path').resolve(__dirname, '..', 'index.html'), 'utf8');
assert(app.includes('photoId: p.id') && app.includes('intake ${b.id} ${p.id}.jpg'), 'Drive names must use each photo id');
const saved = app.slice(app.indexOf('function driveSavedIds'), app.indexOf('function purgeCandidates'));
assert(!saved.includes('savedIds.length') && !saved.includes('legacySavedCount'), 'purge may only trust exact Drive confirmations');
