// The old version's copy (owner, Dec 8 2026: Settings → Open old version (v39)), built by tools/make_v39_copy.py.
//  1) The committed v39/ is exactly what the tool builds now (a hand edit, or a copy of another source, fails here).
//  2) The live copy: its own IndexedDB name, localStorage prefix, cache and bar, and the current app's built-in backend;
//     everything else is v39 as it was (git 258f790).
//  3) The TEST copy (--test): the TEST app's names and settings, the TEST backend, a red TEST bar, never the live backend.
//  4) The tool refuses a TEST copy without the TEST backend, a backend on the live copy, and a TEST copy on the live one.
//  5) The caches each service worker clears: the current app's never the copy's, the copy's only its own older ones.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const NAME = 'v40_old_copy_build';
const REPO = process.env.REPO || path.resolve(__dirname, '..'), PY = process.env.PYTHON || 'python';
const TEST_URL = 'https://script.google.com/macros/s/TESTONLYabc123/exec';
const run = args => cp.spawnSync(PY, [path.join(REPO, 'tools', 'make_v39_copy.py'), ...args], { cwd: REPO, encoding: 'utf8' });
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
const git = spec => cp.execFileSync('git', ['-C', REPO, 'show', spec], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\r').join('');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v39copy-'));
try {
  const live = path.join(tmp, 'live'), test = path.join(tmp, 'test');
  let r = run([live]);
  if (r.status) throw new Error('live build failed: ' + (r.stderr || r.stdout));
  // 1) committed = built
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) {
    const a = path.join(REPO, 'v39', f), b = path.join(live, f);
    const same = f.endsWith('.png') ? () => fs.readFileSync(a).equals(fs.readFileSync(b))   // (text: git may check it out with CRLF)
      : () => fs.readFileSync(a, 'utf8').split('\r').join('') === fs.readFileSync(b, 'utf8');
    if (!fs.existsSync(a) || !same()) fail(`v39/${f} is not what tools/make_v39_copy.py builds`);
  }
  // 2) the live copy
  const html = read(live, 'index.html'), sw = read(live, 'sw.js'), man = JSON.parse(read(live, 'manifest.webmanifest'));
  const backendOf = s => (s.match(/const DEFAULT_BACKEND = '[^']*';/) || [''])[0];
  if (!html.includes("indexedDB.open('intake-v39', 1)") || html.includes("indexedDB.open('intake', 1)")) fail('live copy: IndexedDB not its own');
  if (!html.includes("const P = 'intake-v39:', PARENT = '', SHARED = ['backendUrl', 'backendToken'];")) fail('live copy: localStorage prefix');
  if (!backendOf(html) || backendOf(html) !== backendOf(read(REPO, 'index.html'))) fail('live copy: built-in backend is not the current app\'s');
  if (!/id="oldVersionBar"[^>]*>.*OLD VERSION \(v39\).*href="\.\.\/"/.test(html)) fail('live copy: no OLD VERSION bar with a link back');
  if (!sw.includes("const CACHE = 'intake-v39-copy-1';")) fail('live copy: cache name');
  if (man.name !== '700 Islands Intake (old v39)' || man.short_name !== 'Intake v39' || man.start_url !== './' || man.scope !== './') fail('live copy: manifest ' + JSON.stringify(man));
  // only the expected lines differ from v39: gone are its theme colour, title and IndexedDB name (page), its cache name
  // and clean-up (service worker); added are the bar and the storage prefix
  const gone = (a, b) => { const set = new Set(b.split('\n')); return a.split('\n').filter(l => !set.has(l)).map(l => l.trim().slice(0, 40)); };
  const added = (a, b) => gone(b, a).length;
  const gh = gone(git('258f790:index.html'), html), gs = gone(git('258f790:sw.js'), sw);
  if (JSON.stringify(gh) !== JSON.stringify(['<meta name="theme-color" content="#15191', '<title>700 Islands Intake</title>', "const r = indexedDB.open('intake', 1);"]) || gs.length !== 2)
    fail(`live copy drops other v39 lines: ${JSON.stringify(gh)} ${JSON.stringify(gs)}`);
  if (added(git('258f790:index.html'), html) > 16) fail(`live copy adds ${added(git('258f790:index.html'), html)} lines to v39's page (want the bar and the storage prefix only)`);
  // 3) the TEST copy
  r = run([test, '--test', '--backend', TEST_URL]);
  if (r.status) throw new Error('TEST build failed: ' + (r.stderr || r.stdout));
  const th = read(test, 'index.html'), ts = read(test, 'sw.js'), tm = JSON.parse(read(test, 'manifest.webmanifest'));
  if (!th.includes("indexedDB.open('intake-test-v39', 1)") || !th.includes("const P = 'intake-test-v39:', PARENT = 'intake-test:'")) fail('TEST copy: storage names');
  if (backendOf(th) !== `const DEFAULT_BACKEND = '${TEST_URL}';` || th.includes(backendOf(read(REPO, 'index.html')).slice(25, -2))) fail('TEST copy: backend');
  if (!/TEST APP · OLD VERSION \(v39\) · boxes go to the TEST LOG/.test(th) || !/<title>TEST · OLD v39/.test(th)) fail('TEST copy: TEST bar or title');
  if (!ts.includes("const CACHE = 'intake-test-v39-copy-1';") || tm.short_name !== 'Intake v39 TEST') fail('TEST copy: cache or manifest');
  // 4) refusals
  for (const [args, what] of [[['--test'], 'TEST copy without a backend'], [['--backend', TEST_URL], 'a backend on the live copy'],
    [['--test', '--backend', backendOf(read(REPO, 'index.html')).slice(25, -2)], 'a TEST copy on the live backend']]) {
    const x = run([path.join(tmp, 'refused'), ...args]);
    if (x.status === 0) fail(`the tool built ${what}`);
  }
  // 5) which caches each service worker clears (the predicates as written in each sw.js)
  const names = ['intake-v40', 'intake-v39', 'intake-v38', 'intake-test-v40', 'intake-test-v39', 'intake-v39-copy-1', 'intake-v39-copy-0', 'intake-test-v39-copy-1', 'intake-test-v39-copy-0'];
  const curMine = new Function('CACHE', 'return ' + read(REPO, 'sw.js').match(/const MINE = (k => [^;]*);/)[1])('intake-v40');
  const copyF = src => { const m = src.match(/keys\.filter\((k => .*?)\)\.map\(/); return m ? new Function('CACHE', 'return ' + m[1])(src.match(/const CACHE = '([^']*)'/)[1]) : null; };
  const cur = names.filter(curMine), cpy = names.filter(copyF(sw) || (() => true)), tcp = names.filter(copyF(ts) || (() => true));
  if (JSON.stringify(cur) !== '["intake-v39","intake-v38"]') fail('the current app clears ' + JSON.stringify(cur));
  if (JSON.stringify(cpy) !== '["intake-v39-copy-0"]') fail('the live copy clears ' + JSON.stringify(cpy));
  if (JSON.stringify(tcp) !== '["intake-test-v39-copy-0"]') fail('the TEST copy clears ' + JSON.stringify(tcp));
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${why}`);
process.exit(ok ? 0 : 1);
