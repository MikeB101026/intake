const fs=require('fs'),path=require('path');
const sw=fs.readFileSync(path.resolve(__dirname,'..','sw.js'),'utf8');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const gs=fs.readFileSync(path.resolve(__dirname,'..','backend','Code.gs'),'utf8');
const checks=[
  ['cached navigation refreshes in background', /req\.mode === 'navigate'[\s\S]*?if \(hit\) return hit;/.test(sw)],
  ['only successful responses are cached', /if \(res\.ok\) await caches\.open/.test(sw)],
  ['missing non-page files do not use index fallback', /req\.mode === 'navigate'[\s\S]*?return refresh\.catch\(\(\) => caches\.match\('\.\/index\.html'\)\)/.test(sw)],
  ['font stylesheet is non-blocking', /media="print" onload="this\.media='all'"/.test(html)],
  ['backend preserves legacy calls and gates v40 fast mode on waiting', /req\.waiting === undefined \|\| req\.waiting/.test(gs)],
  ['fast mode is disabled only for an account restriction', gs.includes("if (/fast.?mode.{0,45}(not available|unavailable|unsupported)") && gs.includes("CacheService.getScriptCache().put('fastOff', '1', 3600)")],
  ['read-ahead and waiting reads carry the correct speed signal', /function itemAhead\(pre, p, waiting\)[\s\S]*?itemRead\(p, waiting\)[\s\S]*?function itemRead\(p, waiting\)[\s\S]*?waiting[\s\S]*?async function readAhead\(b0, labels, items, waiting\)[\s\S]*?itemAhead\(pre, p, waiting\)/.test(html) && /readAhead\(b0, labels, items, !!opts\.waiting\)/.test(html)]
];
let ok=true;for(const [name,pass] of checks){if(!pass){ok=false;console.log('FAIL '+name);}}
console.log(ok?'PASS v40_speed_shell':'FAIL v40_speed_shell');process.exit(ok?0:1);
