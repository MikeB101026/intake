const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const ok=/function preSort\(p\)[\s\S]*?batch\.photos\.push\(p\)[\s\S]*?function flushSort\(id, waiting = false\)[\s\S]*?classify\(photos\.map\(x => x\.blob\)\)/.test(html)
  && /if \(b\) flushSort\(b\.id, true\);[\s\S]*?queueRead\(b\.id, \{ waiting: true \}\)/.test(html)
  && /if \(target\) \{ flushSort\(target, true\); (?:const was = )?releaseCurrent\(target\);[^\n]*?(?:queueRead|readAdded)\(target, \{ waiting: true \}\); \}/.test(html)   // readAdded (fix/r2b) is queueRead unless the box's photos were purged
  && /clearTimeout\(batch\.timer\); batch\.timer = setTimeout\(\(\) => flushSort\(key\), (?:1200|Math\.max\(0, Math\.min\(1200, batch\.first \+ 3000 - Date\.now\(\)\)\))\)/.test(html)
  && /flushSort\(id, !!opts\.waiting\);[\s\S]*?Promise\.race\(\[sortWait/.test(html)
  && /clearTimeout\(batch\.timer\)/.test(html);
console.log(ok?'PASS v40_speed_batch':'FAIL v40_speed_batch');process.exit(ok?0:1);
