const fs=require('fs'),path=require('path');
const sw=fs.readFileSync(path.resolve(__dirname,'..','sw.js'),'utf8');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const gs=fs.readFileSync(path.resolve(__dirname,'..','backend','Code.gs'),'utf8');
const checks=[
  // recheck-4 #39: network first for the page, the saved copy after 3 s (behaviour: v40_platform_sw_update.js)
  ['navigation waits at most 3 s for the network, then the saved copy', /const PAGE_WAIT = 3000/.test(sw) && /req\.mode === 'navigate'[\s\S]*?setTimeout\(\(\) => saved\(\)\.then\(use\), PAGE_WAIT\)/.test(sw)],
  ['only successful responses are cached', /if \(res\.ok\) await caches\.open/.test(sw)],
  ['missing non-page files do not use index fallback', /\} else \{\s*e\.respondWith\(refresh\.catch\(\(\) => caches\.match\(req\)\)\);/.test(sw)],
  ['font stylesheet is non-blocking', /media="print" onload="this\.media='all'"/.test(html)],
  ['backend preserves legacy calls and gates v40 fast mode on waiting', /req\.waiting === undefined \|\| req\.waiting/.test(gs)],
  ['fast mode is disabled only for an account restriction', gs.includes("if (/fast.?mode.{0,45}(not available|unavailable|unsupported)") && gs.includes("CacheService.getScriptCache().put('fastOff', '1', 3600)")],
  ['read-ahead and waiting reads carry the correct speed signal', /function itemAhead\(pre, p, waiting\)[\s\S]*?itemRead\(p, waiting\)[\s\S]*?function itemRead\(p, waiting\)[\s\S]*?waiting[\s\S]*?async function readAhead\(b0, labels, items, waiting\)[\s\S]*?itemAhead\(pre, p, waiting\)/.test(html) && /readAhead\(b0, labels, items, !!opts\.waiting\)/.test(html)]
];
let ok=true;for(const [name,pass] of checks){if(!pass){ok=false;console.log('FAIL '+name);}}
console.log(ok?'PASS v40_speed_shell':'FAIL v40_speed_shell');process.exit(ok?0:1);
