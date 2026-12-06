// Run browser and backend regression tests, JOBS at a time (default 4; JOBS=1 runs them one by one); stop before the
// suite can exceed 25 minutes. A test that failed only on a port clash (EADDRINUSE) is run once more on its own.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const dir = __dirname, files = fs.readdirSync(dir).filter(f => /^(t00_smoke|g\d+_.*|r_.*|v40_.*)\.js$/.test(f)).sort((a, b) => {
  const rank = f => f === 't00_smoke.js' ? 0 : f.startsWith('v40_') ? 1 : 2;
  return rank(a) - rank(b) || a.localeCompare(b);
});
const JOBS = Math.max(1, parseInt(process.env.JOBS || '4', 10) || 1);
const started = Date.now(), deadline = started + 25 * 60 * 1000 + 50 * 1000, rows = new Array(files.length);

function runOne(file) {
  return new Promise(resolve => {
    if (Date.now() >= deadline) return resolve({ file, status: 'FAIL', detail: 'not run: 25 minute suite deadline reached' });
    const left = Math.max(1000, deadline - Date.now());
    let out = '', done = false;
    const child = cp.spawn(process.execPath, [path.join(dir, file)], {
      cwd: dir, env: { ...process.env, REPO: process.env.REPO || path.resolve(dir, '..') },
    });
    const keep = s => { out += s; if (out.length > 4 * 1024 * 1024) out = out.slice(-4 * 1024 * 1024); };
    child.stdout.on('data', keep); child.stderr.on('data', keep);
    const timer = setTimeout(() => { if (!done) { done = true; child.kill(); resolve({ file, status: 'FAIL', detail: 'timed out', out }); } }, Math.min(90000, left));
    child.on('error', e => { if (done) return; done = true; clearTimeout(timer); resolve({ file, status: 'FAIL', detail: `could not start test process (${e.code || e.message})`, out }); });
    child.on('close', code => {
      if (done) return; done = true; clearTimeout(timer);
      const reported = out.match(/^(PASS|FAIL)\s+[^\r\n]*/m);
      if (reported && reported[1] === 'PASS' && code === 0) return resolve({ file, status: 'PASS', detail: '', out });
      const detail = reported ? reported[0].replace(/^FAIL\s+\S+\s*/, '').slice(0, 180) : out.trim().slice(-240).replace(/\s+/g, ' ');
      resolve({ file, status: 'FAIL', detail, out });
    });
  });
}

(async () => {
  let next = 0;
  const worker = async () => { while (next < files.length) { const i = next++; rows[i] = await runOne(files[i]); } };
  await Promise.all(Array.from({ length: Math.min(JOBS, files.length) }, worker));
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].status === 'FAIL' && /EADDRINUSE/.test(rows[i].out || '')) {
      const again = await runOne(files[i]);
      rows[i] = { ...again, detail: again.status === 'PASS' ? 'passed on re-run after a port clash' : again.detail };
    }
  }
  const nameWidth = Math.max(4, ...rows.map(r => r.file.length));
  console.log(`${'TEST'.padEnd(nameWidth)}  RESULT      DETAIL`);
  console.log(`${'-'.repeat(nameWidth)}  ----------  ------`);
  rows.forEach(r => console.log(`${r.file.padEnd(nameWidth)}  ${r.status.padEnd(10)}  ${r.detail}`));
  const counts = Object.fromEntries(['PASS', 'FAIL', 'KNOWN-BUG'].map(k => [k, rows.filter(r => r.status === k).length]));
  console.log(`\n${counts.PASS} PASS, ${counts.FAIL} FAIL, ${counts['KNOWN-BUG']} KNOWN-BUG (${((Date.now() - started) / 1000).toFixed(1)}s, ${JOBS} at a time)`);
  process.exit(counts.FAIL ? 1 : 0);
})();
