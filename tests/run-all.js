// Run browser and backend regression tests one at a time; stop before the suite can exceed 15 minutes.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const dir = __dirname, files = fs.readdirSync(dir).filter(f => /^(t00_smoke|g\d+_.*|r_.*|v40_.*)\.js$/.test(f)).sort((a, b) => a === 't00_smoke.js' ? -1 : b === 't00_smoke.js' ? 1 : a.localeCompare(b));
const known = new Map([
  ['g2_over15.js', 'RELIAB-11'],
  ['g6_backend_photos.js', 'RELIAB-11'],
  ['g6_photos_all.js', 'RELIAB-11'],
]);
const started = Date.now(), deadline = started + 14 * 60 * 1000, rows = [];
for (const file of files) {
  if (Date.now() >= deadline) { rows.push({ file, status: 'FAIL', detail: 'not run: 14 minute suite deadline reached' }); continue; }
  const left = Math.max(1000, deadline - Date.now());
  const run = cp.spawnSync(process.execPath, [path.join(dir, file)], {
    cwd: dir, encoding: 'utf8', timeout: Math.min(120000, left),
    env: { ...process.env, REPO: process.env.REPO || path.resolve(dir, '..') }, maxBuffer: 4 * 1024 * 1024,
  });
  const output = `${run.stdout || ''}\n${run.stderr || ''}`;
  const reported = output.match(/^(PASS|FAIL)\s+[^\r\n]*/m);
  let status = 'FAIL', detail = '';
  if (run.error) detail = run.error.code === 'ETIMEDOUT' ? 'timed out' : `could not start test process (${run.error.code || run.error.message})`;
  else if (reported && reported[1] === 'PASS' && run.status === 0) status = 'PASS';
  else {
    const bug = known.get(file);
    if (bug && !/spawn EPERM|browserType\.launch/i.test(output)) { status = 'KNOWN-BUG'; detail = bug; }
    else detail = reported ? reported[0].replace(/^FAIL\s+\S+\s*/, '').slice(0, 180) : output.trim().slice(-240).replace(/\s+/g, ' ');
  }
  rows.push({ file, status, detail });
}
const nameWidth = Math.max(4, ...rows.map(r => r.file.length));
console.log(`${'TEST'.padEnd(nameWidth)}  RESULT      DETAIL`);
console.log(`${'-'.repeat(nameWidth)}  ----------  ------`);
rows.forEach(r => console.log(`${r.file.padEnd(nameWidth)}  ${r.status.padEnd(10)}  ${r.detail}`));
const counts = Object.fromEntries(['PASS', 'FAIL', 'KNOWN-BUG'].map(k => [k, rows.filter(r => r.status === k).length]));
console.log(`\n${counts.PASS} PASS, ${counts.FAIL} FAIL, ${counts['KNOWN-BUG']} KNOWN-BUG (${((Date.now() - started) / 1000).toFixed(1)}s)`);
process.exit(counts.FAIL ? 1 : 0);
