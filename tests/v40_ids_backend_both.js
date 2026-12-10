// Box codes (v40 fix 8): the backend suites (g6_backend_*, v40_backend_*, v40_rows_backend_*) pass with box codes off
// (their own run in the suite) AND on: this runs each once more with ID_READY=1 (lib_g6 then sets it on every backend a
// test makes from Code.gs).
const fs = require('fs'), path = require('path'), cp = require('child_process');
const NAME = 'v40_ids_backend_both';
const files = fs.readdirSync(__dirname).filter(f => /^(g6_backend_|v40_backend_|v40_rows_backend).*\.js$/.test(f)).sort();
const bad = [];
for (const f of files) {
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, f)], { cwd: __dirname, env: Object.assign({}, process.env, { ID_READY: '1' }), encoding: 'utf8', timeout: 60000 });
  const out = (r.stdout || '') + (r.stderr || ''), m = out.match(/^(PASS|FAIL)[^\r\n]*/m);
  if (r.status !== 0 || !m || m[1] !== 'PASS') bad.push(f + ': ' + (m ? m[0] : out.trim().slice(-200)));
}
console.log(bad.length || !files.length ? `FAIL ${NAME} ${files.length} suites; with codes on: ${bad.join(' | ')}` : `PASS ${NAME}`);
process.exit(bad.length || !files.length ? 1 : 0);
