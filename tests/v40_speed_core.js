const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const checks=[
  ['startup retains photo metadata without blob data', /const allPhotosMeta = \(\) =>[\s\S]*?openCursor\(\)[\s\S]*?delete p\.blob/.test(html)],
  ['a shown or required photo loads by id', /if \(!p\.blob\) \{ loadPhoto\(id\)[\s\S]*?const ensurePhotos = |async function ensurePhotos\(/.test(html)],
  ['sorting batches a box photos (its first photo at once, owner Dec 9 2026) and submits each batch together', /function preSort\(p\)[\s\S]*?batch\.photos\.push\(p\)[\s\S]*?bx\.photos\[0\] === p\.id[\s\S]*?function flushSort\(id, waiting = false, at = 'finish'\)[\s\S]*?classify\(photos\.map\(x => x\.blob\), /.test(html) && /function finishCurrent\(waiting = true\)[\s\S]*?if \(b\) \{ tmFin\(b\.id, [^;]*\); flushSort\(b\.id, waiting\); \}[\s\S]*?queueRead\(b\.id, \{ waiting \}\)/.test(html)],
  ['decoded images are reused and resize/crop work is capped at three', /const decoded = new WeakMap\(\)[\s\S]*?decoded\.get\(blob\)[\s\S]*?createImageBitmap[\s\S]*?resizeActive >= 3/.test(html) && /async function cropBlob\(blob, box\) \{\s*return resizeSlot\(/.test(html)],
  ['finish marks the read as waiting and careful is not inherited', /function finishCurrent\(waiting = true\)[\s\S]*?queueRead\(b\.id, \{ waiting \}\)/.test(html) && !/bx\.read\.careful/.test(html)],
  ['card inputs save on a debounce and flush on pagehide', /setTimeout\(\(\) => \{ editTimers\.delete\(key\); saveFieldRaw/.test(html) && /window\.addEventListener\('pagehide',[\s\S]*?saveFieldRaw/.test(html)],
  ['failed reads retry on reconnect and visibility return', /No connection to the backend[\s\S]*?readRetries\.get\(b\.id\) \|\| 0\) < 3/.test(html) && /window\.addEventListener\('online', \(\) => \{ readWaiting\(\)/.test(html) && /readWaiting\(\); syncDay\(\)/.test(html)],
  ['sheet timer remains 30 seconds and hidden pages skip it', /setInterval\(syncDay, 30000\)/.test(html) && /async function syncDay\(\) \{\s*if \((?:!S\.ready \|\| )?syncBusy \|\| S\.busy \|\| document\.hidden/.test(html)],   // (fix5 platform: also waits for S.ready)
  ['backend version failures do not assume version one', /api\('ping'\)\.catch\(\(\) => new Promise\(r => setTimeout\(r, 500\)\)\.then\(\(\) => api\('ping'\)\)\)[\s\S]*?Couldn.t check the backend version/.test(html)],
  ['only changed cards are replaced during list rendering', /if \(!el \|\| \(sig\.get\(b\.id\) !== html && !\(focus && el\.contains\(focus\) && focus\.matches\('input,textarea'\)\)\)\)/.test(html)]
  ,['item reads use five slots and prioritize waiting work', /let itemReadActive = 0[^;]*ITEM_SLOTS = 5; const itemReadWait = \[\][\s\S]*?itemReadActive >= ITEM_SLOTS[\s\S]*?waiting \? itemReadWait\.unshift/.test(html)]   // (owner, Dec 9 2026: 5, was 3)
];
let ok=true;for(const [name,pass] of checks){if(!pass){ok=false;console.log('FAIL '+name);}}
console.log(ok?'PASS v40_speed_core':'FAIL v40_speed_core');process.exit(ok?0:1);
