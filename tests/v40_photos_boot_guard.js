const fs = require('fs'), assert = require('assert'), path = require('path');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
assert(/const putPhoto = p => tx\('photos', 'readwrite', s => new Promise/.test(html), 'photo writes must preserve an existing blob');
assert(/Object\.assign\(\{\}, old, p, \{ blob: old\.blob \}\)/.test(html), 'metadata-only saves must keep the stored bytes');
assert(/const b = S\.boxes\.get\(p\.box\), full = await getPhoto\(p\.id\)/.test(html), 'boot repair must reload the full record');
assert(/if \(live\) live\.blob = p\.blob; else S\.photos\.set\(id, p\)/.test(html), 'lazy blob loads must keep the live photo object identity');
console.log('PASS v40_photos_boot_guard');