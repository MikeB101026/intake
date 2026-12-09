// The old version's copy (owner, Dec 8 2026: Settings → Open old version (v39)), built by tools/make_v39_copy.py.
//  1) The committed v39/ is exactly what the tool builds now (a hand edit, or a copy of another source, fails here).
//  2) The live copy: its own IndexedDB name, localStorage prefix (the current app's settings read through), cache and
//     bar (in v39's sticky header, a Back button), the current app's built-in backend and manifest, offline from its own
//     cache only, and no row with another box's code taken over (no "mark as sent" for it either); the piece count (owner,
//     Dec 9 2026: its own askPieces, "How many pieces?" where a box starts, the card's Pieces, numbered labels);
//     everything else is v39 as it was (git 258f790).
//  3) The TEST copy (--test): the TEST app's names and settings, the TEST backend, a red TEST bar, never the live backend.
//  4) The tool refuses a TEST copy without the TEST backend, a backend on the live copy, and a TEST copy on the live one
//     (the old app's built-in backend, or the current app's when they differ).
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
  if (!html.includes("const P = 'intake-v39:', PARENT = '', SHARED = ['backendUrl', 'backendToken', 'autoSend', 'autoPrint', 'autoPrintN', 'autoSort', 'sharp2', 'alwaysHigh', 'noTotals'];")) fail('live copy: localStorage prefix and the settings read from the current app');
  if (!backendOf(html) || backendOf(html) !== backendOf(read(REPO, 'index.html'))) fail('live copy: built-in backend is not the current app\'s');
  if (!/<header class="top">\n    <div id="oldVersionBar" style="order:-1;flex:0 0 100%;[^>]*>.*OLD VERSION \(v39\).*<button type="button" id="oldBack"/.test(html) || html.split('<header').length !== 2 || /href="\.\.\/"/.test(html))
    fail('live copy: no OLD VERSION bar in the sticky header with a Back button');
  if (!html.includes("location.replace('../');") || !html.includes('<link rel="manifest" href="../manifest.webmanifest">')) fail('live copy: Back is not location.replace, or its manifest is not the current app\'s');
  if (!sw.includes(".catch(() => caches.open(CACHE).then(c => c.match(req).then(r => r || c.match('./index.html'))))") || /caches\.match\(/.test(sw)) fail('live copy: offline it reads other caches than its own');
  if (!html.includes("&& (!r.bid || String(r.bid).split('.')[0] === b.id));") || !html.includes("['', d.b.id].includes(dayRowSet.get(d.b.day).get(+d.row))")) fail('live copy: may take over a row with another box\'s code');
  if (!html.includes('dupeInfo = r.dupeInfo || {};') || !html.includes('if (c && c !== d.b.id) d.foreign = true;') || !html.includes("dupes.map((d, i) => d.foreign ? '' : `<button")
    || !html.includes('if (!d || d.foreign) return;')) fail('live copy: "mark as sent" offered for a row with another box\'s code');
  if (!sw.includes("const CACHE = 'intake-v39-copy-1';")) fail('live copy: cache name');
  if (man.name !== '700 Islands Intake (old v39)' || man.short_name !== 'Intake v39' || man.start_url !== './' || man.scope !== './') fail('live copy: manifest ' + JSON.stringify(man));
  if (!html.includes("S.askPieces = ls.get('askPieces') !== '0';") || !html.includes('<input type="checkbox" id="setAskPieces"> Ask for the piece count on each new box</label>')
    || !html.includes('<b id="pcTitle">How many pieces?</b>') || !html.includes('b = await newBox(pcTake());') || !html.includes("pieces: pcs || 1,") || !html.includes('data-field="pieces"')
    || !html.includes('finishCurrent(); askPieces(null, true);') || !html.includes('if (b) pcPrint(b); }')) fail('live copy: no piece count as in the current app');
  // only the expected lines differ from v39: gone are its theme colour, title, manifest link, IndexedDB name, its 3 ways
  // to take over a lost send's row and "mark as sent" on a repeat, its photo intakes Back waits for (page), its cache name, clean-up and offline copy
  // (service worker); the lines the piece count hooks into (Dec 9 2026: QUICK CAM, NEXT BOX, the camera's keys, the box a
  // photo starts and its pieces, numbered labels, automatic printing, the print pop-up); added are the bar, the storage
  // prefix, the Back button and the piece count (its pop-up, switch, card field and block)
  const gone = (a, b) => { const set = new Set(b.split('\n')); return a.split('\n').filter(l => !set.has(l)).map(l => l.trim().slice(0, 40)); };
  const added = (a, b) => gone(b, a).length;
  const gh = gone(git('258f790:index.html'), html), gs = gone(git('258f790:sw.js'), sw);
  if (JSON.stringify(gh) !== JSON.stringify(['<meta name="theme-color" content="#15191', '<title>700 Islands Intake</title>', '<link rel="manifest" href="manifest.webm', "const r = indexedDB.open('intake', 1);",
    'if (!b || b.sheetRow || b.day !== TODAY(', "$('#camBtn').addEventListener('click', (", "$('#newBoxBtn').addEventListener('click'", "document.addEventListener('keydown', e =",
    "$('#nativeCam').addEventListener('change", "} catch (e) { notice('A photo from the c", "$('#pickAll').addEventListener('change',",
    'async function newBox() {', 'const b = { id: uid(), day, seq, created', 'let hits;', 'hits = r.dupes;', 'try { dayRowSet.set(day, new Set(((await', 'const own = dupes.filter(d => isOwnLostR', 'if (S.autoPrint) for (const p of placed)',
    'function printJobs(b, n, numbered, from ', 'if (numbered && n > 1) return Array.from', 'async function printLabel(b, auto, n, nu', 'const jobs = printJobs(b, n, numbered, f', 'const own = t && allBoxes().find(b => !b',
    'const n = numbered ? 2 : 1;', "$('#ppName').textContent = numbered ? `$", "if (numbered) { $('#ppN').focus(); $('#p",
    '`<div class="muted" style="margin-top:6p', 'dupes.map((d, i) => `<button type="butto', 'const d = dupes[+btn.dataset.adopt]; if ']) || gs.length !== 3)
    fail(`live copy drops other v39 lines: ${JSON.stringify(gh)} ${JSON.stringify(gs)}`);
  if (added(git('258f790:index.html'), html) > 137) fail(`live copy adds ${added(git('258f790:index.html'), html)} lines to v39's page (want the bar, the storage prefix, the Back button and the piece count only)`);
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
  // a current app whose built-in backend is not the old app's (as after a backend move): a TEST copy on it is refused
  // too (the tool from a folder of its own with that app, v39 from this repo's git)
  const moved = path.join(tmp, 'moved');
  fs.mkdirSync(path.join(moved, 'tools'), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'tools', 'make_v39_copy.py'), path.join(moved, 'tools', 'make_v39_copy.py'));
  fs.writeFileSync(path.join(moved, 'index.html'), read(REPO, 'index.html').replace(/const DEFAULT_BACKEND = '[^']*';/, `const DEFAULT_BACKEND = '${TEST_URL}';`));
  const gitDir = cp.execFileSync('git', ['-C', REPO, 'rev-parse', '--absolute-git-dir'], { encoding: 'utf8' }).trim();
  const y = cp.spawnSync(PY, [path.join(moved, 'tools', 'make_v39_copy.py'), path.join(tmp, 'refused2'), '--test', '--backend', TEST_URL], { cwd: moved, encoding: 'utf8', env: Object.assign({}, process.env, { GIT_DIR: gitDir }) });
  if (y.status === 0) fail('the tool built a TEST copy on the current app\'s backend');
  else if (!/TEST address equals/.test(y.stderr + y.stdout)) fail('the TEST copy on the current app\'s backend stopped for another reason: ' + (y.stderr || y.stdout).trim().slice(0, 200));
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
