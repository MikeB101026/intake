// HARNESS (lens: tests, question 3 — a test that can no longer fail). v40_ids_backend_both says: "the backend suites
// (g6_backend_*, v40_backend_*, v40_rows_backend_*) pass with box codes off AND on: this runs each once more with
// ID_READY=1" (spec section 6 B; DONE-FIX-8: "the g6_backend_*, v40_backend_* and v40_rows_backend_* suites again, with
// ID_READY=1"). Five of those suites load review/v40/testkit/lib_g6.js — the pre-round-8 harness, which does not know
// the ID_READY switch (and has no invariant): their second run is the first run again, box codes OFF. So nothing checks
// that v39's and v10-era request shapes they cover (a send refused for two equal trackings, "Send all anyway", a v39
// photo save and Update guarded by the row's tracking, the watch-list block) still answer the same on v11 WITH codes.
// This test runs each of those suites the way v40_ids_backend_both does (ID_READY=1) and watches the Code.gs it loads:
// every suite that runs this repo's Code.gs must have had box codes on (ids_() true) at least once.
// (This file is also the child's preload: with RED_PRELOAD=1 it only wraps fs.readFileSync for backend/Code.gs.)
const fs = require('fs'), path = require('path'), cp = require('child_process');
if (process.env.RED_PRELOAD === '1') {
  const real = fs.readFileSync;
  fs.readFileSync = function (file, ...rest) {
    const out = real.call(this, file, ...rest);
    if (typeof file === 'string' && /backend[\\/]Code\.gs$/.test(file) && typeof out === 'string') {
      const a = 'const ids_ = () => idCfg_().ready;';
      if (!out.includes(a)) { process.stderr.write('NO_IDS_FN\n'); return out; }
      // (CODE_RUN: this Code.gs is really run, not only read as text; IDS_ON: box codes were on for a request)
      return 'console.error("CODE_RUN");' + out.replace(a, () => 'const ids_ = () => { const r = idCfg_().ready; if (r) console.error("IDS_ON"); return r; };');
    }
    return out;
  };
  return;
}
const NAME = 'red_tests_both_codes_off';
const files = fs.readdirSync(__dirname).filter(f => /^(g6_backend_|v40_backend_|v40_rows_backend).*\.js$/.test(f)).sort();   // v40_ids_backend_both's own list
const off = [], bad = [];
for (const f of files) {
  const r = cp.spawnSync(process.execPath, ['-r', __filename, path.join(__dirname, f)], { cwd: __dirname, env: Object.assign({}, process.env, { ID_READY: '1', RED_PRELOAD: '1' }), encoding: 'utf8', timeout: 60000 });
  const out = (r.stdout || '') + (r.stderr || '');
  if (/NO_IDS_FN/.test(out)) bad.push(f + ': Code.gs has no ids_() as expected (setup)');
  else if (r.status !== 0 || !/^PASS/m.test(out)) bad.push(f + ': ' + ((out.match(/^FAIL[^\r\n]*/m) || [])[0] || out.trim().slice(-160)));
  else if (/CODE_RUN/.test(out) && !/IDS_ON/.test(out)) off.push(f);
}
const ok = !bad.length && !off.length && files.length > 0;
console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${off.length ? `${off.length} of ${files.length} backend suites ran with box codes OFF although ID_READY=1 was asked for (v40_ids_backend_both reports them as passing "with codes on"): ${off.join(', ')}` : ''}${bad.length ? ' | did not pass: ' + bad.join(' | ') : ''}`);
process.exit(ok ? 0 : 1);
