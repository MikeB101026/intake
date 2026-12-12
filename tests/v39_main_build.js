// App v39 itself (git 258f790, live again after the rollback of Dec 9 2026) with the piece count added back, "same as v40"
// (owner, Dec 9 2026), built by tools/make_v39_main.py with the old version's copy's piece count (make_v39_copy.py's
// add_pieces, imported):
//  1) The page is 258f790's index.html with the piece count only: the lines it drops are exactly the ones the piece count
//     hooks into (QUICK CAM, NEXT BOX, the camera's keys, the photo intakes counted while they save, the box a photo starts
//     and its pieces, numbered labels, automatic printing, the print pop-up); every line it adds is a line of the copy's
//     piece count (its comments not calling it the copy's, its photo counter named photoSaves) or that counter itself, and
//     no more than the piece count's.
//  2) v39's own storage names (IndexedDB 'intake', localStorage unprefixed, the setting 'askPieces'), title, theme colour,
//     manifest link and built-in backend; no OLD VERSION bar, Back or foreign-row guard (the copy's); the inline script
//     passes node --check.
//  3) sw.js, the manifest and the icons are 258f790's, byte for byte, and nothing else is written.
//  4) tools/make_v39_copy.py (whose piece count is shared) still builds exactly the committed v39/.
//  5) Fast labels (owner, 9 DEC 2026: "IT NEEDS TO BE ALMOST INSTANT AFTER BEING SENT"; make_v39_main.py's FAST): each of
//     FAST's texts is in the page exactly once, and with them undone the page is exactly what 1) pins (1) runs on that page:
//     its pins are unchanged, so the piece count is still all it adds besides FAST); automatic printing is on unless the
//     new key autoPrint2 is '0' (the old autoPrint is never read or written), a Send's rows carry their labels
//     (sendPrint), and a box the backend labeled never prints again, nor one it answered full (labelsFull says so: label by
//     label it would queue part of the set), the old way prints the others (review, 9 DEC 2026: the pins of finishSend's
//     labeled line and its pcPrint now read full too).
//  6) Read while shooting and keep warm (owner, 9 DEC 2026; make_v39_main.py's READ and WARM): each of their texts is in
//     the page exactly once and, undone with FAST's, the page is again exactly what 1) pins; the early high re-read, the
//     tracking check per effort, byNoteOf and the 4-minute GET while on screen are there (their behaviour:
//     v39_main_read_ahead, v39_main_keep_warm).
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const NAME = 'v39_main_build';
const REPO = process.env.REPO || path.resolve(__dirname, '..'), PY = process.env.PYTHON || 'python';
const tool = (name, args) => cp.spawnSync(PY, [path.join(REPO, 'tools', name), ...args], { cwd: REPO, encoding: 'utf8' });
const gitBuf = spec => cp.execFileSync('git', ['-C', REPO, 'show', spec], { maxBuffer: 64 * 1024 * 1024 });
const git = spec => gitBuf(spec).toString('utf8').split('\r').join('');
// The cloud branch omits v39/. Compare with its last committed copy if the directory is absent.
const copyFile = f => fs.existsSync(path.join(REPO, 'v39'))
  ? fs.readFileSync(path.join(REPO, 'v39', f)) : gitBuf('19ee837:v39/' + f);
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v39main-build-'));
try {
  const out = path.join(tmp, 'out');
  let r = tool('make_v39_main.py', [out]);
  if (r.status) throw new Error('build failed: ' + (r.stderr || r.stdout));
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8'), src = git('258f790:index.html');
  if (html.includes('\r')) fail('the page has CR line ends');
  // 5) fast labels: FAST's replacements (as the tool has them), each new text once in the page; pc: the page with them undone
  const fr = cp.spawnSync(PY, ['-c', 'import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, "tools"); import make_v39_main as m; print(json.dumps(m.FAST))'], { cwd: REPO, encoding: 'utf8' });
  if (fr.status) throw new Error('FAST: ' + (fr.stderr || fr.stdout));
  const FAST = JSON.parse(fr.stdout);
  let pc = html;
  if (FAST.length !== 7) fail(`FAST has ${FAST.length} replacements (want 7)`);
  // 6) READ and WARM, undone first (they were made after FAST)
  const rw = cp.spawnSync(PY, ['-c', 'import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, "tools"); import make_v39_main as m; print(json.dumps([m.READ, m.WARM]))'], { cwd: REPO, encoding: 'utf8' });
  if (rw.status) throw new Error('READ/WARM: ' + (rw.stderr || rw.stdout));
  const [READ, WARM] = JSON.parse(rw.stdout);
  if (READ.length !== 6 || WARM.length !== 2) fail(`READ / WARM have ${READ.length} / ${WARM.length} replacements (want 6 / 2)`);
  // 7) Photo proof in step (10 DEC 2026), made last, undone first
  const pr = cp.spawnSync(PY, ['-c', 'import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, "tools"); import make_v39_main as m; print(json.dumps(m.PROOF))'], { cwd: REPO, encoding: 'utf8' });
  if (pr.status) throw new Error('PROOF: ' + (pr.stderr || pr.stdout));
  const PROOF = JSON.parse(pr.stdout);
  if (PROOF.length !== 10) fail(`PROOF has ${PROOF.length} replacements (want 10)`);
  // 8) Contents as bullets (10 DEC 2026), made after PROOF, undone before it
  const bu = cp.spawnSync(PY, ['-c', 'import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, "tools"); import make_v39_main as m; print(json.dumps(m.BULLETS))'], { cwd: REPO, encoding: 'utf8' });
  if (bu.status) throw new Error('BULLETS: ' + (bu.stderr || bu.stdout));
  const BULLETS = JSON.parse(bu.stdout);
  if (BULLETS.length !== 8) fail(`BULLETS has ${BULLETS.length} replacements (want 8)`);
  const an = cp.spawnSync(PY, ['-c', 'import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, "tools"); import make_v39_main as m; print(json.dumps(m.ANDROID))'], { cwd: REPO, encoding: 'utf8' });
  if (an.status) throw new Error('ANDROID: ' + (an.stderr || an.stdout));
  const ANDROID = JSON.parse(an.stdout);
  if (ANDROID.length !== 1) fail(`ANDROID has ${ANDROID.length} replacements (want 1)`);
  // Undo POLISH first, so all the earlier checks still pin the same underlying page.
  const ui = cp.spawnSync(PY, ['-c', 'import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, "tools"); import make_v39_main as m; print(json.dumps(m.POLISH))'], { cwd: REPO, encoding: 'utf8' });
  if (ui.status) throw new Error('POLISH: ' + (ui.stderr || ui.stdout));
  const POLISH = JSON.parse(ui.stdout);
  if (POLISH.length !== 56) fail(`POLISH has ${POLISH.length} replacements (want 56)`);
  for (const [old, now, what] of POLISH.slice().reverse()) {
    if (pc.split(now).length !== 2) fail('POLISH text is not in the page once: ' + what);
    else pc = pc.replace(now, () => old);
  }
  for (const [old, now] of ANDROID.slice().reverse()) { if (pc.split(now).length !== 2) fail('ANDROID text is not in the page once: ' + JSON.stringify(now.slice(0, 60))); else pc = pc.replace(now, () => old); }
  if (!html.includes('sendable().filter(b => !S.sending.has(b.id)).length + S.sending.size') || !html.includes('Capacitor.isNativePlatform()')) fail('ANDROID pending count or native guard missing');
  for (const [old, now] of BULLETS.slice().reverse()) { if (pc.split(now).length !== 2) fail('8) a BULLETS text is not in the page once: ' + JSON.stringify(now.slice(0, 60))); else pc = pc.replace(now, () => old); }
  for (const [old, now] of PROOF.slice().reverse()) { if (pc.split(now).length !== 2) fail('7) a PROOF text is not in the page once: ' + JSON.stringify(now.slice(0, 60))); else pc = pc.replace(now, () => old); }
  for (const s of ['function reProof(x, contents) {', 'function editLine(id, i, v, was) {', "if (field === 'proofline') { redraw.add(card.dataset.id); editLine(card.dataset.id, +f.dataset.i, v, f.dataset.was); return; }", 'if (typing) refocus(fresh, focus);',
    "if (field === 'contents' && (x.proof || []).length) { x.proof = reProof(x, v); x.row.contents = joinProof(x, x.proof); }", 'data-field="proofline"'])
    if (!html.includes(s)) fail('7) no ' + JSON.stringify(s.slice(0, 60)));
  for (const [old, now] of WARM.concat(READ).reverse()) { if (pc.split(now).length !== 2) fail('6) a READ / WARM text is not in the page once: ' + JSON.stringify(now.slice(0, 60))); else pc = pc.replace(now, () => old); }
  for (const s of ["if (!unsure(byNoteOf(r0, note))) return;", "startLabelRead(pre, labels, 'high', note).catch(() => {});", 'const EARLY_QUIET_MS = 3000;',
    "const labelUsable = lab => !!(lab && lab.res && typeof lab.res === 'object' && !(lab.res.tracking && !lab.v));", '(bx.read && bx.read.careful)',
    "document.addEventListener('visibilitychange', () => { if (!document.hidden) warmPing(); });", 'if (hi && pre.high.key === key && pre.high.p) return pre.high.p;',
    "c = pre.check[effort] || (pre.check[effort] = { key: '', p: null });", 'function byNoteOf(x, note) {', 'const byNote = x => byNoteOf(x, noteUsed);',
    'let KEEP_WARM_MS = 240000, KEEP_WARM_TICK = 15000;', "fetch(S.cfg.url, { method: 'GET', mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(() => {});", 'lastCall = Date.now();\n  let r;'])
    if (!html.includes(s)) fail('6) no ' + JSON.stringify(s.slice(0, 60)));
  if (/pre\.checkKey|pre\.checkP/.test(html)) fail('6) the old single tracking check is still used');
  for (const [old, now] of FAST) { if (pc.split(now).length !== 2) fail('fast labels\' text is not in the page once: ' + JSON.stringify(now.slice(0, 60))); else pc = pc.replace(now, () => old); }
  for (const s of ["autoPrint: ls.get('autoPrint2') !== '0',", "ls.set('autoPrint2', S.autoPrint ? '1' : '0');", 'cells: cells(b).slice(0, 7) }, sendPrint(b)));',
    "if (!S.autoPrint || !caps(b.row.customer) || n > PRINT_MAX) return {};", 'printJobs(b, n, true, 1, n, Math.min(5, S.autoPrintN)) : printJobs(b, Math.min(PRINT_MAX, S.autoPrintN), false)',
    'if (!r.dupes) return await finishSend(list, r.placed, r.nextRow, rows, r);', "r = await api('append', { rows }); await finishSend(list, r.placed, r.nextRow, rows, r); }",
    'const labeled = (ans && ans.labeled) || [], full = (ans && ans.full) || [];', 'if (b && !labeled.includes(p.id) && !full.includes(p.id)) pcPrint(b); }',
    'if (ans && ans.printerOnline === false) labelsWaiting(placed.filter(p => labeled.includes(p.id)), rows);', 'labelsFull(placed.filter(p => full.includes(p.id)), rows);',
    'function labelsFull(placed, rows) {'])
    if (!html.includes(s)) fail('fast labels: no ' + JSON.stringify(s.slice(0, 60)));
  if (/ls\.(?:get|set)\('autoPrint'/.test(html)) fail('the page still reads or writes the old autoPrint key');
  // 1) only the piece count (on the page with fast labels undone)
  const lines = s => s.split('\n');
  const gone = (a, b) => { const set = new Set(lines(b)); return lines(a).filter(l => !set.has(l)); };
  const dropped = gone(src, pc).map(l => l.trim().slice(0, 40)), added = gone(pc, src);
  if (JSON.stringify(dropped) !== JSON.stringify(['if (!b || b.sheetRow || b.day !== TODAY(', "$('#camBtn').addEventListener('click', (", "$('#newBoxBtn').addEventListener('click'",
    "document.addEventListener('keydown', e =", "$('#nativeCam').addEventListener('change", "} catch (e) { notice('A photo from the c", "$('#pickAll').addEventListener('change',",
    'async function newBox() {', 'const b = { id: uid(), day, seq, created', 'if (S.autoPrint) for (const p of placed)', 'function printJobs(b, n, numbered, from ',
    'if (numbered && n > 1) return Array.from', 'async function printLabel(b, auto, n, nu', 'const jobs = printJobs(b, n, numbered, f', 'const n = numbered ? 2 : 1;',
    "$('#ppName').textContent = numbered ? `$", "if (numbered) { $('#ppN').focus(); $('#p"]))
    fail('the page drops other v39 lines: ' + JSON.stringify(dropped));
  if (added.length > 98) fail(`the page adds ${added.length} lines to v39's (want the piece count's 98 at most)`);
  // every added line is the copy's piece count (as committed in v39/), or the photo counter's own lines
  const asMain = l => l.split('oldSaves').join('photoSaves').split('oldSaving').join('photoSaving').replace('OLD VERSION COPY: ', '').replace('(copy) ', '').replace('(copy: ', '(');
  const copyLines = new Set(lines(copyFile('index.html').toString('utf8').split('\r').join('')).map(asMain));
  const own = added.filter(l => !copyLines.has(l));
  if (JSON.stringify(own) !== JSON.stringify(['/* (piece count) photos on their way into this phone (phone camera, gallery, app camera): while one is saved, a tap',
    "   never asks a new box's piece count (startsBox: that photo starts or joins the box) */", 'let photoSaves = 0;']))
    fail('lines that are not the copy\'s piece count: ' + JSON.stringify(own.map(l => l.trim().slice(0, 60))));
  const has = s => html.includes(s);
  for (const s of ["S.askPieces = ls.get('askPieces') !== '0';", '<input type="checkbox" id="setAskPieces"> Ask for the piece count on each new box</label>', '<b id="pcTitle">How many pieces?</b>',
    'b = await newBox(pcTake());', 'pieces: pcs || 1,', 'data-field="pieces"', 'finishCurrent(); askPieces(null, true);', 'if (b) pcPrint(b); }', '!PC.open && (e.key',
    "const startsBox = () => !photoSaves && !(inProgress() || { photos: [] }).photos.length;", "$('#nativeCam').addEventListener('change', photoSaving(async e => {",
    "$('#pickAll').addEventListener('change', photoSaving(async e => {", '  photoSaves++;\n  nativeQ = nativeQ.then(', 'finally { photoSaves--; }\n  });',
    "const photoSaving = f => async (...a) => { photoSaves++; try { return await f(...a); } finally { photoSaves--; } };"])
    if (!pc.includes(s)) fail('no ' + JSON.stringify(s.slice(0, 60)));
  // the counter is set up before the listeners that use it (at the script's start)
  if (html.indexOf('let photoSaves = 0;') < 0 || html.indexOf('let photoSaves = 0;') > html.indexOf("photoSaving(async e =>") || html.indexOf("(function () {\n'use strict';\n/* (piece count) photos") < 0)
    fail('the photo counter is not set up at the script\'s start');
  // 2) v39's own storage, look and backend; nothing of the copy's
  const fixed = s => (s.match(/(?:indexedDB\.(?:open|deleteDatabase)|locks\.request|BroadcastChannel|sessionStorage\.(?:getItem|setItem|removeItem)|caches\.(?:open|delete|has))\(\s*['"`]|(?:window|self|globalThis)\.(?:localStorage|sessionStorage)/g) || []);
  if (!has("const r = indexedDB.open('intake', 1);") || JSON.stringify(fixed(html)) !== JSON.stringify(fixed(src)) || /intake-v39|const localStorage =|PARENT/.test(html))
    fail('storage names are not v39\'s own: ' + JSON.stringify(fixed(html)));
  if (!has('const ls = { get(k) { try { return localStorage.getItem(k); }') || (html.match(/askPieces'/g) || []).length !== 2 || !has("ls.set('askPieces', S.askPieces ? '1' : '0')"))
    fail('the setting is not v39\'s own unprefixed askPieces');
  if (!has('<title>700 Islands Intake</title>') || !has('<meta name="theme-color" content="#15191B">') || !has('<link rel="manifest" href="manifest.webmanifest">')) fail('title, theme colour or manifest link changed');
  const backendOf = s => (s.match(/const DEFAULT_BACKEND = '[^']*';/) || [''])[0];
  if (!backendOf(html) || backendOf(html) !== backendOf(src)) fail('built-in backend is not v39\'s');
  if (/OLD VERSION|OLD v39|oldVersionBar|oldBack|Back to the new version|location\.replace\('\.\.\/'\)|\(copy[):]|oldSaves|oldSaving/.test(html)) fail('the page has the old version\'s bar, Back or the copy\'s names');
  if (/d\.foreign|r\.bid|dupeInfo = r\.dupeInfo|\.\.\/manifest/.test(html)) fail('the page has the copy\'s foreign-row guards');
  const scripts = [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter(m => !/\bsrc=/.test(m[1] || ''));
  if (scripts.length !== 1) fail(`${scripts.length} inline scripts (v39 has 1)`);
  const js = path.join(tmp, 'inline.js');
  fs.writeFileSync(js, scripts.map(m => m[2]).join('\n'));
  const chk = cp.spawnSync(process.execPath, ['--check', js], { encoding: 'utf8' });
  if (chk.status) fail('node --check of the inline script: ' + (chk.stderr || '').split('\n').slice(0, 5).join(' '));
  // 3) the rest of the site is 258f790's
  for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'])
    if (!fs.existsSync(path.join(out, f)) || !fs.readFileSync(path.join(out, f)).equals(gitBuf('258f790:' + f))) fail(`${f} is not 258f790's byte for byte`);
  const files = fs.readdirSync(out).sort();
  if (JSON.stringify(files) !== JSON.stringify(['icon-192.png', 'icon-512.png', 'index.html', 'manifest.webmanifest', 'sw.js'])) fail('the build wrote ' + JSON.stringify(files));
  // 4) the old version's copy is still what is committed
  const copy = path.join(tmp, 'copy');
  r = tool('make_v39_copy.py', [copy]);
  if (r.status) throw new Error('copy build failed: ' + (r.stderr || r.stdout));
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) {
    const a = copyFile(f), b = fs.readFileSync(path.join(copy, f));
    const same = f.endsWith('.png') ? a.equals(b) : a.toString('utf8').replace(/\r/g, '') === b.toString('utf8');
    if (!same) fail(`v39/${f} is no longer what tools/make_v39_copy.py builds`);
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${why}`);
process.exit(ok ? 0 : 1);
