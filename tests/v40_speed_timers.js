const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const checks=[
  /setInterval\(syncDay, 30000\)/.test(html) && /async function syncDay\(\) \{\s*if \((?:!S\.ready \|\| )?syncBusy \|\| S\.busy \|\| document\.hidden/.test(html),   // (fix5 platform: also waits for S.ready)
  /No connection to the backend[\s\S]*?readRetries\.get\(b\.id\) \|\| 0\) < 3/.test(html) && /window\.addEventListener\('online', \(\) => \{ readWaiting\(\)/.test(html),
  /api\('ping'\)\.catch\(\(\) => new Promise\(r => setTimeout\(r, 500\)\)\.then\(\(\) => api\('ping'\)\)\)[\s\S]*?Couldn.t check the backend version/.test(html)
];
const ok=checks.every(Boolean);
console.log(ok?'PASS v40_speed_timers':'FAIL v40_speed_timers');process.exit(ok?0:1);
