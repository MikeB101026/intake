const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const checks=[
  ['startup retains photo metadata without blob data', /const allPhotosMeta = \(\) =>[\s\S]*?openCursor\(\)[\s\S]*?delete p\.blob/.test(html)],
  ['a shown or required photo loads by id', /if \(!p\.blob\) \{ loadPhoto\(id\)[\s\S]*?const ensurePhotos = |async function ensurePhotos\(/.test(html)],
  ['sorting submits grouped photos in a windowed batch', /const sortBatches = new Map\(\)[\s\S]*?batch\.photos\.push\(p\)[\s\S]*?classify\(photos\.map\(x => x\.blob\)\)[\s\S]*?\}, 100\)/.test(html)],
  ['decoded images are reused and concurrent resizes are capped at three', /const decoded = new WeakMap\(\)[\s\S]*?decoded\.get\(blob\)[\s\S]*?createImageBitmap[\s\S]*?resizeActive >= 3/.test(html)],
  ['finish marks the read as waiting and careful is not inherited', /queueRead\(b\.id, \{ waiting: true \}\)/.test(html) && !/bx\.read\.careful/.test(html)],
  ['card inputs save on a debounce and flush on pagehide', /setTimeout\(\(\) => \{ editTimers\.delete\(key\); saveFieldRaw/.test(html) && /window\.addEventListener\('pagehide',[\s\S]*?saveFieldRaw/.test(html)],
  ['failed reads retry on reconnect and visibility return', /No connection to the backend[\s\S]*?readRetries\.get\(b\.id\) \|\| 0\) < 3/.test(html) && /window\.addEventListener\('online', \(\) => \{ readWaiting\(\)/.test(html) && /readWaiting\(\); syncDay\(\)/.test(html)],
  ['sheet timer remains 30 seconds', /setInterval\(syncDay, 30000\)/.test(html)]
];
let ok=true;for(const [name,pass] of checks){if(!pass){ok=false;console.log('FAIL '+name);}}
console.log(ok?'PASS v40_speed_core':'FAIL v40_speed_core');process.exit(ok?0:1);
