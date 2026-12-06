// UI MONKEY — an invariant fuzzer over the whole screen of the real app (index.html in Chromium) at phone sizes.
// A seeded PRNG (mulberry32) builds a list of operator actions: taps on whatever can be tapped, typing (empty, very
// long, emoji, quotes, HTML, leading spaces), photos from the phone camera, the gallery and QUICK CAM, the photo viewer,
// Settings and its sub-sheets, the print pop-up, the new card buttons (Still this box, Not this box, Keep row N, Attach
// to a row…, Send as a new row, the bar's "need checking"), double taps on them, rotating between 320 and 412 px,
// reloading, the network going away, hanging or losing answers, minutes passing — and the world around the phone: the
// office editing the sheet by hand (insert, delete, clear, fix a cell, retype, type a new row, copy, drag, cut, cut A:G,
// sort, an insert at the very moment of a write), another phone logging boxes and saving photos, the backend deployed,
// set up or rolled back, and this phone put back to app v39 and up again. After every action the app is left to settle
// and every invariant is checked against an oracle the harness keeps itself (tests/lib_fuzz_monkey.js: WORLD, TRUTH,
// MODEL).
//
// Operations: tap (whatever is on the top layer), card (a card's own buttons), field / typetap / type (typing), photo /
//   gallery / cam / camcard (phone camera, gallery, QUICK CAM; + Camera on a card in the sheet), finish, bar, filter,
//   search, day, settings, purge, lb (photo viewer), pp (print pop-up), pend, wait, rotate, reload, net, hold, release,
//   drain, misc; state (one tap on Still this box / Not this box / Keep row N / Attach… / Attach to row N / Send as a new
//   row / the bar's "need checking" / mark as sent), dbl (the same, tapped twice while the first tap's request is on its
//   way), fixrow (fix a field of a box in the sheet, then Update once or twice), typeread (type on a box's card while it is
//   being read), race (a tap the moment held answers arrive); office (hand edits of the sheet, also at the very moment of
//   a write), busy (an office edit, then the operator works on a box before the next sheet check), other (another phone
//   logs a box or adds a photo), backend (deploy v11 / setup() / roll back to v10), app (this phone back to v39, and up).
//
//   FUZZ_SEEDS=101,202,303   seeds (default: three fixed ones)        FUZZ_STEPS=34   actions per seed
//   FUZZ_BACKEND             ids | off | v10 | switch | fake | mix. Unset: the seeds take ids, fake, switch in turn
//                            (ids: backend/Code.gs with box codes; off: Code.gs without setup(), WAIT; v10: git 258f790,
//                            WAIT; switch: v10 → v11 → setup() → rollback … on one sheet; fake: tests/h.js's fake v10)
//   FUZZ_REPLAY=<file>       replay a saved operation list exactly    FUZZ_SKIP=inv,inv:sig   invariants (or one
//                            signature) a known, already reported bug breaks: counted, not failed on (FUZZ_IGNORE too)
//   FUZZ_SHRINK_MS=…         time for shrinking a failing list (with FUZZ_REPLAY too: the saved list is shrunk again)
//   FUZZ_VERBOSE=1           print every action (on a violation: the sheet as the TRUTH knows it)   FUZZ_TRACE=1 every request
//
// Invariants (each printed with how often it was really evaluated):
//   errors      no page error, no console error, no alert, typed text never becomes HTML
//   layout      the page never scrolls sideways; every control of the bottom bar (and of the camera, the photo viewer,
//               the print pop-up) is on screen, can be hit and overlaps no other; nothing sticks out sideways; no
//               button of the bar, the repeat panel or a card's state panel has its words cut off
//   typed       text typed into a field stays (as typed, or as the app says it keeps it) on screen and in storage, in
//               that card only, and the field keeps the focus while the operator does nothing else
//   busy        S.busy, sending, saving, ending, printing, the sheet check: none stays set with nothing on its way
//   hang        with the network hanging for five minutes, the send lock, the sheet check, photo saves and printing end
//   reload      what the app holds in memory is what its storage holds; after a reload the same boxes come back with
//               the same fields and photos
//   two-tap     no box, photo, device link or batch of old photos goes on a single tap where a second one is promised
//   double-tap  a double tap on a button (Not this box, Keep row N, Attach…, Send as a new row, Update, Send, Read
//               again, mark as sent, the bar) runs its action once: one claim, one append, one update, one paid read
//   writes      nothing is written to the sheet, linked or printed unless Send, Update, Print, Link was tapped (or the
//               setting that does it by itself is on); every photo link, Update and box code lands only on a row that
//               really is that box's (the TRUTH: who appended it, what the office did to it, what the operator said
//               with a tap), in this phone's own log; no link is taken out that nobody removed; a photo the operator
//               removed is never linked again; app v40 never writes by row number
//   harness     lib_g6's invariant on every Code.gs write: only the answered row, placed rows and separators change
//   once        no box is written to the sheet twice
//   auto-send   auto-send never takes a box that is being typed on, whose count was just fixed, that still needs a
//               check, or that is still in progress
//   no-loss     every photo the harness gave is in storage, in its box, until a confirmed action removes it; a purge
//               only takes photos Drive has and the box's own row links
//   linked      a card that says "photos linked in AV–BJ" has every photo of it linked in its own row
//   settings    a switch shows what the operator last set, and nothing switches by itself
//   tap-effect  a tap on a control does what the control says (the card opens, the count moves, Send sends or says why,
//               "N boxes need checking — tap to see them" shows them)
//   deleted     a card deleted here does not come back from its sheet row
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const M = require('./lib_fuzz_monkey.js');
const LIDS = require('./lib_ids.js');
const { KEY, NAME, REPO, H, sleep, mulberry32, Violation, HarnessError, T0, DAY, MAIN, MARC } = M;

const SEEDS = (process.env.FUZZ_SEEDS || '101,202,303').split(',').map(s => parseInt(s, 10)).filter(n => n >= 0);
const STEPS = Math.max(1, parseInt(process.env.FUZZ_STEPS || '34', 10) || 34);
const SKIP = (process.env.FUZZ_SKIP || '').split(',').concat((process.env.FUZZ_IGNORE || '').split(',')).map(s => s.trim()).filter(Boolean);
const BACKEND = (process.env.FUZZ_BACKEND || '').trim();
const VERBOSE = !!process.env.FUZZ_VERBOSE;
const STARTED = Date.now();
const SHRINK_MS = parseInt(process.env.FUZZ_SHRINK_MS || '0', 10) || 0;
const FOUND = path.join(__dirname, 'fuzz-found');
const INVARIANTS = ['errors', 'layout', 'typed', 'busy', 'hang', 'reload', 'two-tap', 'double-tap', 'writes', 'harness', 'once', 'auto-send', 'no-loss', 'linked', 'settings', 'tap-effect', 'deleted'];
const KINDS = ['ids', 'off', 'v10', 'switch', 'fake'];
const backendFor = (i, seedN) => BACKEND === 'mix' ? KINDS[(seedN + i) % KINDS.length] : KINDS.includes(BACKEND) ? BACKEND : ['ids', 'fake', 'switch'][i % 3];

// A route answered after its page is gone (a reload with requests held) rejects inside Playwright: not a test result.
const harnessNoise = [];
process.on('unhandledRejection', e => { const s = String(e && e.message || e); if (/route|Route|Target|closed|Request context|navigat|Protocol error|is already handled|detached/i.test(s)) harnessNoise.push(s.slice(0, 100)); else { console.error('HARNESS unhandled rejection: ' + (e && e.stack || s)); process.exitCode = 2; } });

// The copy of the site h.js made for this run is removed whatever happens (only this run's: other tests run beside it).
const mySites = new Set();
process.on('exit', () => { for (const d of mySites) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} } });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => process.exit(130));

/* ================= the app under the monkey ================= */
async function waitBoot(sess, ms = 20000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await sess.page.evaluate(() => { try { return typeof window.__ev === 'function' && !!window.__ev("typeof S !== 'undefined' && S.boxes && (S.ready === undefined || S.ready) && (PACE.ready || PACE.off)"); } catch (e) { return false; } }).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > ms) throw new HarnessError('the app did not start');
    await sleep(15);
  }
}
const probe = async sess => JSON.parse(await sess.t.ev(M.PROBE));
const quiet = (sess, p) => sess.world.busy() === 0 && !p.bw && !p.pl && !p.rz && !p.idb && !p.shots && !p.camStart;
const working = p => !!(p.busy || p.sending || p.saving || p.ending || p.active || p.readQ || p.linkRun || p.linking || p.sync || p.sorting || p.sortP || p.printing || p.pics);
// Settled: nothing on its way that the harness is not holding, no storage transaction, no picture being scaled, and the
// same state seen again. A state that says "working" with no request anywhere waits on a timer: seen a while longer.
async function settle(sess, max = 30000) {
  const w = sess.world, t0 = Date.now(); let last = '', same = 0;
  for (;;) {
    const p = await probe(sess), sig = JSON.stringify(p) + '|' + w.seq + '|' + w.inflight;
    if (quiet(sess, p) && sig === last) { same++; if (same >= (working(p) && !w.held.length ? 10 : 2)) { sess.sig = sig; return p; } } else same = 0;
    last = sig;
    if (w.seq - sess.seqAtStep > 600) throw new Violation('busy', 'request-loop', `${w.seq - sess.seqAtStep} backend requests after one action and still going: ${w.log.slice(-12).map(e => e.op).join(',')}`);
    if (Date.now() - t0 > max) throw new HarnessError(`the app did not settle in ${max} ms (in flight ${w.inflight}, held ${w.held.length}): ${sig.slice(0, 700)}`);
    await sleep(3);
  }
}
// Fake time moves in small pieces; after each one the app is left to finish what its timers started.
async function tick(sess, ms, q) {
  const m = sess.model, w = sess.world; let left = ms; q = q || (ms <= 3000 ? 50 : ms <= 10000 ? 100 : 250);
  while (left > 0) {
    const d = Math.min(q, left), seq = w.seq; if (m) m.now += d; else sess.now += d; left -= d;
    if (w.seedFilter && w.seedFilterUntil && (m ? m.now : sess.now) > w.seedFilterUntil) w.seedFilter = null;
    await sess.page.clock.runFor(d);
    const lite = await sess.t.ev(M.LITE);
    if (w.seq !== seq || w.busy() !== 0 || lite !== sess.lite) { await settle(sess); sess.lite = await sess.t.ev(M.LITE); }
  }
}
const hexOf = (s, n) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, n);
function addDevice(be, key, log, name) {                     // (lib_g6.device, but the same device every run)
  const id = hexOf('dev-id-' + key, 12), secret = hexOf('dev-secret-' + key, 64);
  be.props.set('DEV_' + id, JSON.stringify({ h: crypto.createHash('sha256').update(secret, 'utf8').digest('hex'), name, at: '1 DEC 2026 09:00', log }));
  return { id, token: 'dev_' + id + '_' + secret, name };
}
const b64 = k => M.pool.get(M.kstr(k)).toString('base64');
// Another phone (its own device code, app v39 shapes) logs a box: append, then its photos (by code on v11 with codes,
// by row number below that). Its row's owner and its photos' bytes are noted in the TRUTH.
function otherPhone(w, { id, day, lab, ins, sameAs, cells }) {
  const L = M.labelOf(sameAs != null ? sameAs : lab), c7 = cells || [L.customer, L.tracking, '1', L.weight || '1', L.shipper, 'NO INVOICE', ins.map(j => `${M.itemOf(j)} (1 TOTAL)`).join(' ///\n')];
  const r = w.call({ op: 'append', token: w.other.token, checkDupes: true, cv: 39, rows: [{ id, day, cells: c7 }] });
  const p = (r.placed || [])[0];
  if (!p) return { ok: false, why: r.error || (r.dupes ? 'repeat' : JSON.stringify(r).slice(0, 120)) };
  const tab = r.tab || MAIN, sh = w.sh(tab);
  w.setOwner(sh.rows.get(p.row), { kind: 'other', box: id });
  w.placed.set(id, [{ tab, row: p.row, step: w.step }]);
  const keys = [M.labelKey(lab)].concat(ins.map(j => M.insideKey(j)));
  keys.forEach(k => w.otherKeys.set(M.kstr(k), id));
  const photos = keys.map((k, i) => ({ label: i ? 'INSIDE ' + i : 'LABEL 1', photoId: id + 'p' + i, name: `intake ${id} ${id}p${i}.jpg`, b64: b64(k) }));
  if (w.idsOn() && p.stamp) w.call({ op: 'photosId', token: w.other.token, stamp: p.stamp, tab, row: p.row, expect: c7, photos });
  else w.call({ op: 'photos', token: w.other.token, row: p.row, expectTracking: c7[1], photos });
  return { ok: true, row: p.row, stamp: p.stamp || '' };
}
async function openSession(seedN, kind) {
  const rng = mulberry32(seedN ^ 0x5EED);
  const seed = kind === 'fake' ? M.buildSeed(rng) : M.buildSeedGs(rng, kind);
  const gs = kind !== 'fake';
  const world = M.makeWorld(gs ? (kind === 'switch' ? 'v10' : kind) : 'fake');
  world.kindRun = kind;
  let token = 'tok';
  if (gs) {
    world.other = addDevice(world.be, 'other-' + seedN, '', 'Other phone');
    addDevice(world.be, 'marc-' + seedN, MARC, 'Marc phone');
    if (seed.cfg.asDevice) { const d = addDevice(world.be, 'me-' + seedN, '', 'Monkey phone'); token = d.token; world.dev = d; }
    world.token = token;
  }
  const t = await H.start({ repo: REPO, backend: world.backend, token });
  mySites.add(path.join(__dirname, 'site-' + new URL(t.page.url()).port));
  const sess = { t, page: t.page, world, seed, seedN, kind, app: 'v40', model: null, now: T0 + 1000, step: -1, seqAtStep: 0, sig: '', count: { ops: {}, inv: {}, skip: {}, ignored: {}, states: {}, rowStates: {}, office: {} }, dialogs: [], dialogAccept: false, errSeen: 0, prev: null, busySince: {}, search: null, trace: [] };
  try {
    // nothing leaves this PC: only the test site, the fake backend and the (emptied) font files answer
    await t.ctx.route(u => !/^(http:\/\/127\.0\.0\.1[:/]|https:\/\/backend\.test\/|https:\/\/fonts\.)/.test(u.href), r => r.abort()).catch(() => {});
    sess.page.on('dialog', d => {
      const text = d.message(), accept = d.type() === 'confirm' && (sess.dialogAccept || sess.seeding);
      sess.dialogs.push({ type: d.type(), text: text.slice(0, 200), step: sess.step, accept });
      const m = sess.model, x = text.match(/^Box #(\d+)/);
      if (m && !accept && /^Attach box #/.test(text)) m.attachOk = null;
      if (m && !accept && /OK sends it as a new row/.test(text) && m.resendTap) m.resendArm.delete(m.resendTap);
      if (m && m.dbl) m.dbl.dialogs++;
      (accept ? d.accept() : d.dismiss()).catch(() => {});
    });
    // the phone's camera app and gallery: always answered by the harness (the files the operation carries, or none)
    sess.page.on('filechooser', fc => { const r = sess.chooserRes; sess.chooserRes = null; if (r) r(fc); else fc.setFiles([]).catch(() => {}); });
    await waitBoot(sess);
    await sess.page.setViewportSize({ width: seed.cfg.width, height: seed.cfg.height });
    await sess.page.clock.install({ time: T0 }); await sess.page.clock.pauseAt(T0 + 1000);
    await sess.page.addInitScript(M.INIT, seedN);
    const keys = []; for (let i = 0; i < M.POOL_LABELS; i++) keys.push(M.labelKey(i)); for (let j = 0; j < M.POOL_INSIDES; j++) keys.push(M.insideKey(j));
    await M.ensurePool(sess.page, keys);
    const U = 'https://backend.test/exec';
    if (!gs) {
      // (a phone that has been used before: it remembers the backend's version, its log and the last watch list)
      const ls = { autoSend: seed.cfg.autoSend ? '1' : '0', autoPrint: seed.cfg.autoPrint ? '1' : '0', curBox: seed.cfg.inProgress ? 'P1' : '', ['bv3:' + U]: '10', ['liveTab:' + U]: MAIN, nextRowSeen: String(10 + seed.rows.length), ['watchNames:' + U]: JSON.stringify(M.WATCH) };
      await sess.page.evaluate(M.SEEDSTORE, { ls, boxes: seed.boxes, photos: seed.photos.map(p => Object.assign({}, p, { b64: b64(p.key) })) });
      world.fake.rows[MAIN] = seed.rows.map(r => ({ id: r.id, day: r.day, cells: r.cells.slice(), pics: r.pics.map(p => Object.assign({}, p)) }));
      world.fake.rows[MAIN].forEach((r, i) => { const s = seed.rows[i]; world.setOwner(r, /^other-/.test(s.id) ? { kind: 'other', box: s.id } : { kind: 'own', box: s.id }); if (!/^other-/.test(s.id)) world.placed.set(s.id, [{ tab: MAIN, row: i + 10, step: -1 }]); });
      for (const d of seed.drive) { world.drive.set(d.id, { b64: b64(d.key), key: M.kstr(d.key), row: d.row, tab: MAIN, other: !!d.other }); if (d.other) world.otherKeys.set(M.kstr(d.key), 'other-' + d.row); }
      world.log.length = 0; world.seq = 0;
      sess.model = new M.Model(seed, world); world.now = () => sess.model.now;
      world.net = seed.cfg.net0;                            // some days the app is opened with no signal
      await sess.page.reload({ waitUntil: 'load' });
      await waitBoot(sess);
    } else { const t0 = Date.now(); await seedGs(sess, U); if (VERBOSE) console.log(`(seeded ${kind} in ${Date.now() - t0} ms: ${world.seq} requests since)`); }
    sess.seqAtStep = world.seq;
    await tick(sess, 50);
    await check(sess, { op: 'start' }, null);
  } catch (e) { await closeSession(sess); throw e; }
  return sess;
}
// The real Code.gs: the sheet is laid out (the office's and another phone's rows), the phone's storage gets its boxes,
// and the app itself sends the ones that are in the sheet (one Send; on v11 with codes their photos are saved too).
async function seedGs(sess, U) {
  const { world: w, seed } = sess, sh = w.sh(MAIN), marc = w.sh(MARC);
  w.now = () => sess.now;
  M.G6.sepRow(sh, 9, seed.older); M.G6.sepRow(marc, 9, seed.older);
  w.be.props.set('NEXT_ROW', '10'); w.be.props.set('LAST_SEP', JSON.stringify({ row: 9, day: seed.older })); w.be.props.set('NEXT_ROW:' + MARC, '10');
  sh.set(9070, 2, M.WATCH[0]);
  w.setOwner(sh.rows.get(9), { kind: 'sep' }); w.setOwner(marc.rows.get(9), { kind: 'sep' });
  for (const it of seed.plan) {
    if (it.sep) continue;
    if (it.typed) { w.hand.typeRow(it.tab, w.hand.end(it.tab), it.typed.day, it.typed.cells, { kind: 'typed', n: ++w.typedN }); continue; }
    if (it.other) otherPhone(w, it.other);
  }
  const ls = { autoSend: '0', autoPrint: '0', curBox: seed.cfg.inProgress ? 'mkp1nn' : '', ['bv3:' + U]: w.ver === 'v10' ? '10' : '11', ['liveTab:' + U]: MAIN, ['watchNames:' + U]: JSON.stringify(M.WATCH) };
  await sess.page.evaluate(M.SEEDSTORE, { ls, boxes: seed.boxes, photos: seed.photos.map(p => Object.assign({}, p, { b64: b64(p.key) })) });
  await sess.page.reload({ waitUntil: 'load' });
  await waitBoot(sess);
  sess.seeding = true;
  w.seedFilter = (op, body) => op === 'photosId' && seed.unsaved.includes(M.idPart(body.stamp));
  try {
    await tick(sess, 200);
    await sess.t.ev(`(planSend(${JSON.stringify(seed.send)}.map(id => S.boxes.get(id)).filter(Boolean)), 1)`);
    for (let i = 0; i < 240; i++) {
      await tick(sess, 500, 250);
      const snap = await sess.page.evaluate(M.IDBSNAP, false), mine = snap.boxes.filter(b => seed.send.includes(b.id));
      if (mine.length === seed.send.length && mine.every(b => b.sheetRow && (!w.idsOn() || b.linked || seed.unsaved.includes(b.id)))) break;
      if (i === 239) throw new HarnessError('the seeded boxes were not sent: ' + JSON.stringify(mine.map(b => [b.id, b.sheetRow, b.linked])));
    }
  } finally { sess.seeding = false; }
  // (seeding ends at the same fake moment in every run, however long the sends took: timers then fire alike)
  const target = T0 + 1000 + 150000;
  if (sess.now > target) throw new HarnessError(`seeding took ${sess.now - T0} ms of fake time`);
  await tick(sess, target - sess.now, 250);
  await settle(sess);
  w.log.length = 0; w.seq = 0;
  sess.model = new M.Model(seed, w); w.now = () => sess.model.now; sess.model.now = sess.now;
  for (const p of sess.model.photos) if (w.driveHasKey(p.key)) p.inDrive = true;
  // (the three boxes whose photos did not get through keep failing for the first minutes of the run: bad signal there)
  const until = T0 + 7 * 60000; w.seedFilterUntil = until;
  // the day goes on: the phone is opened again with the operator's settings (an auto-send at start is judged too)
  await sess.page.evaluate(M.SETLS, { autoSend: seed.cfg.autoSend ? '1' : '0', autoPrint: seed.cfg.autoPrint ? '1' : '0' });
  w.net = seed.cfg.net0;
  await sess.page.reload({ waitUntil: 'load' });
  await waitBoot(sess);
}
async function closeSession(sess) { try { sess.world.kill(); } catch (e) {} try { await sess.t.close(); } catch (e) {} }

/* ================= operations ================= */
const TEXT = {
  customer: ['', ' ', 'maria lopez', '  John   Smith  ', 'O\'BRIEN & SONS "LTD"', 'ÉLODIE Ñandú', '📦 BOX KING 🔥', '<img src=x onerror="window.__mkX=1">', 'A'.repeat(60), 'ACCOUNTS.PAYABLE@VERYLONGCOMPANYNAME.COM', 'VERY LONG CUSTOMER NAME '.repeat(6), 'WANDA WATCHED', 'x', 'NO NAME ON LABEL', '   leading', 'trailing   ', '<b data-mk=1>bold</b>', 'אבג دهف', 'Zoë O’Neil-Smith'],
  tracking: ['', '1Z999AA10123456784', '1z 999 aa1 0123 456 784', 'TBA123456789012', 'tba-1234', '9622001900000000000000776632517510', 'DELIVERED BY ACME', 'DELIVERED BY XPO BOL: 55443322', '??', 'NOT IN FRAME — RESHOOT', '   ', '"><svg onload=window.__mkX=1>', '1ZA1B2C31000628374', '1ZA1B2C31000000000', 'TBA100000007919'],
  weight: ['', '5', '12.6', '1,5', 'abc', '-3', '2 kg', '0', '0.4', '007', '99999', ' 8 ', '8lb', '📦'],
  shipper: ['', 'AMAZON', 'amazon.com services', '  Dock   9 supply, 1 Pier Rd ', 'Ünïcode & "quotes" <tag>', 'S'.repeat(90)],
  note: ['', 'Damaged box', '10 of the green, 5 of the pink', '  spaces around  ', 'it\'s "fragile" <b>', '📦📦', 'long note '.repeat(30), 'COUNT UNSURE', 'no invoice', '<img src=x onerror="window.__mkX=1">'],
  contents: ['', 'ALPHA SHOE (2 TOTAL)', 'one\ntwo\nthree', 'A /// B /// C', 'red shirt (3 total) ///\nblue shirt', '   ', '<script data-mk>1</script>', 'LINE OF CONTENTS '.repeat(40), 'emoji 🎁 gift', '"quoted" & <tags>', '\n\nleading blank lines'],
  search: ['', 'john', 'TBA', '1z', '8374', 'zzzz', ' ', 'amazon', '"', '📦', 'smith  ', 'WANDA'],
  number: ['', '0', '1', '2', '5', '12', '99', '100', '-1', '7'],
  any: ['', 'x', 'hello world', '123456', '📦', '<b data-mk=1>b</b>', '  spaced  ', 'https://example.invalid/exec'],
};
const HOSTILE = ['<img src=x onerror="window.__mkX=1">', '<b data-mk=1>bold</b>', '"><svg onload=window.__mkX=1>', 'O\'BRIEN & SONS "LTD"', '</textarea><script data-mk>1</script>', '&lt;b&gt; &amp; "x" \'y\''];
const DT = [[50, 30], [150, 24], [400, 14], [800, 10], [1600, 8], [2600, 6], [9000, 4], [16000, 1], [31000, 2], [61000, 1]];
const HOLDS = [['claude'], ['dayRows'], ['append'], ['photos', 'photosId'], ['updateId', 'locate', 'dayRows'], ['watch', 'ping'], ['printAdd'], ['claim'], 'all'];
const STATE_ACTS = ['still', 'notthis', 'keep', 'attach', 'attach-row', 'attach-hint', 'attach-close', 'resend', 'checkbar', 'adopt'];
const DBL_ACTS = ['notthis', 'keep', 'attach-hint', 'attach-row', 'still', 'resend', 'upd', 'send1', 'reread', 'attach', 'adopt', 'checkbar', 'del-yes', 'ok'];
const OFFICE = ['insert', 'delete', 'clear', 'weight', 'customer', 'tracking', 'retype', 'type', 'typeSame', 'copy', 'move', 'cut', 'cutCells', 'sort', 'sortAH', 'race', 'movePhone'];
// v1: the fake backend's seed as the fuzzer had it on 3126e3b (its replay files); v2 adds the world's operations.
function genOps(seedN, n, kind) {
  const r = mulberry32(seedN), ops = [];
  const pick = a => a[Math.floor(r() * a.length)];
  const W = pairs => { let x = r() * pairs.reduce((s, p) => s + p[1], 0); for (const p of pairs) { x -= p[1]; if (x < 0) return p[0]; } return pairs[0][0]; };
  const files = () => ({ n: W([[1, 8], [0, 1], [2, 1]]), label: r() < 0.4 });
  const text = f => r() < 0.2 ? pick(HOSTILE) : pick(TEXT[f]);
  const gs = kind !== 'fake';
  for (let i = 0; i < n; i++) {
    const kind_ = W([['tap', 18], ['card', 17], ['field', 10], ['typetap', 4], ['type', 3], ['photo', 4], ['gallery', 2], ['cam', 5], ['finish', 2], ['bar', 6], ['filter', 3], ['search', 2], ['day', 2], ['settings', 5], ['lb', 5], ['pp', 2], ['pend', 2],
      ['wait', 6], ['rotate', 2], ['reload', 3], ['net', 3], ['hold', 3], ['release', 1], ['drain', 3], ['misc', 3],
      ['office', gs ? 22 : 4], ['other', gs ? 4 : 0], ['state', 14], ['dbl', 5], ['purge', 3], ['camcard', 6], ['busy', gs ? 7 : 0], ['typeread', 3], ['fixrow', gs ? 4 : 1], ['backend', kind === 'switch' ? 7 : 0], ['app', gs ? 1 : 0], ['race', 1]]);
    const o = { op: kind_, dt: W(DT) };
    switch (kind_) {
      case 'tap': o.u = r(); o.v = r(); o.files = files(); break;
      case 'card': o.box = r(); o.u = r(); o.nudge = r() < 0.15; o.act = W([['toggle', 8], ['send1', 7], ['ok', 5], ['inv', 3], ['del', 3], ['del-yes', 3], ['del-no', 1], ['cam', 3], ['print', 2], ['printn', 1], ['reread', 2], ['totals', 2], ['upd', 5], ['upd-undo', 1], ['lineqty', 6], ['linesame', 1], ['notephrase', 3], ['thumb', 3], ['resend', 1], ['qty', 2]]); if (o.act === 'qty') o.text = pick(TEXT.number); break;
      case 'field': o.box = r(); o.field = W([['customer', 3], ['tracking', 3], ['weight', 5], ['shipper', 1], ['note', 4], ['contents', 3]]); o.text = text(o.field); o.how = r() < 0.3 ? 'keys' : 'fill'; o.then = W([['stay', 45], ['tab', 35], ['enter', 20]]); o.ready = r() < 0.35; o.nudge = r() < 0.25; break;
      case 'typetap': o.box = r(); o.u = r(); o.field = W([['customer', 2], ['tracking', 2], ['weight', 5], ['note', 5], ['contents', 2]]); o.text = text(o.field); o.nudge = r() < 0.15; o.act = W([['send1', 6], ['ok', 3], ['inv', 2], ['toggle', 2], ['del', 1], ['notephrase', 2], ['lineqty', 2], ['print', 1], ['upd', 3]]); break;
      case 'type': o.u = r(); o.text = pick(r() < 0.5 ? TEXT.any : TEXT.number); o.then = W([['stay', 4], ['tab', 4], ['enter', 2]]); break;
      case 'photo': o.via = W([['top', 2], ['bar', 3], ['next', 3]]); o.files = { n: 1, label: r() < 0.4 }; break;
      case 'gallery': o.files = { n: 1 + Math.floor(r() * 4), label: r() < 0.6 }; break;
      case 'cam': o.what = W([['open', 2], ['shoot', 6], ['next', 1], ['done', 2], ['close', 1], ['key', 1]]); o.u = r(); break;
      case 'bar': o.what = W([['send', 7], ['copy', 1], ['skip', 2], ['cancel', 1], ['adopt', 3]]); break;
      case 'filter': o.u = r(); break;
      case 'search': o.text = pick(TEXT.search); o.then = W([['stay', 6], ['tab', 2], ['enter', 2]]); break;
      case 'day': o.u = r(); break;
      case 'settings': o.what = W([['open', 2], ['back', 2], ['toggle', 8], ['purge', 5], ['devices', 2], ['unlink', 3], ['move', 2], ['ap', 2], ['advanced', 1], ['linkAgain', 1], ['pairStart', 1], ['pairCancel', 1], ['pairApprove', 1], ['save', 1]]); o.u = r(); o.v = r(); break;
      case 'lb': o.what = W([['open', 4], ['close', 2], ['zoom', 1], ['move', 3], ['kind', 2], ['del', 6]]); o.u = r(); o.v = r(); break;
      case 'pp': o.what = W([['open', 2], ['plus', 2], ['minus', 1], ['n', 2], ['number', 1], ['go', 4], ['cancel', 1]]); o.u = r(); o.text = pick(TEXT.number); break;
      case 'pend': o.what = W([['clear', 3], ['yes', 3], ['no', 1], ['sort', 3], ['thumb', 1]]); o.u = r(); break;
      case 'wait': o.dt = W([[300, 2], [800, 3], [1600, 3], [2600, 3], [9000, 2], [16000, 1], [31000, 4], [61000, 2], [130000, 1]]); break;
      case 'rotate': o.w = pick([320, 360, 375, 390, 412]); o.h = pick([568, 640, 667, 740, 844, 915]); break;
      case 'net': o.mode = W([['off', 3], ['on', 4], ['lossy', 2]]); break;
      case 'hold': o.kinds = pick(HOLDS); break;
      case 'misc': o.what = W([['visibility', 2], ['online', 2], ['escape', 2], ['enter', 2], ['space', 1], ['dialog', 3], ['notice', 2], ['pace', 2], ['midnight', 1]]); o.u = r(); break;
      case 'office': o.what = W(OFFICE.map(x => [x, { weight: 4, delete: 3, clear: 2, tracking: 2, customer: 2, insert: 3, retype: 2, type: 2, typeSame: 1, copy: 2, move: 2, cut: 1, cutCells: 2, sort: 1, sortAH: 1, race: 1, movePhone: 1 }[x] || 1])); o.u = r(); o.v = r(); o.mine = r() < 0.8; o.anyDay = r(); break;
      case 'other': o.what = W([['append', 3], ['sameAs', 2], ['photo', 2]]); o.u = r(); break;
      case 'state': o.act = W(STATE_ACTS.map(x => [x, { still: 3, notthis: 2, keep: 2, attach: 5, 'attach-row': 3, 'attach-hint': 2, 'attach-close': 1, resend: 2, checkbar: 2, adopt: 2 }[x]])); o.u = r(); o.accept = r() < 0.8; break;
      case 'dbl': o.act = W(DBL_ACTS.map(x => [x, ['notthis', 'keep', 'attach-hint', 'attach-row', 'resend', 'adopt'].includes(x) ? 3 : 1])); o.u = r(); o.gap = pick([120, 300, 700]); o.accept = r() < 0.85; break;
      case 'backend': o.u = r(); break;
      case 'app': o.to = r() < 0.6 ? 'v39' : 'v40'; break;
      case 'race': o.what = W([['shoot', 2], ['tap', 1]]); o.u = r(); break;
      case 'fixrow': o.u = r(); o.field = W([['weight', 3], ['customer', 2], ['contents', 1], ['tracking', 1]]); o.text = o.field === 'weight' ? pick(['7', '12', '3', '19']) : o.field === 'tracking' ? pick(['TBA555000111222', '1ZA1B2C31009999999']) : o.field === 'contents' ? pick(TEXT.contents.slice(1, 5)) : pick(['MARIA LOPEZ', 'OBRIEN & SONS', 'ZOË O’NEIL']); o.twice = r() < 0.45; o.gap = pick([120, 300, 700]); break;
      case 'purge': o.gap = pick([300, 2600, 9000]); break;
      case 'typeread': o.field = W([['weight', 2], ['customer', 1], ['note', 1]]); o.text = o.field === 'weight' ? pick(['7', '12', '3']) : o.field === 'note' ? pick(TEXT.note) : pick(TEXT.customer); break;
      case 'camcard': o.u = r(); o.v = r(); o.n = W([[1, 5], [2, 3], [4, 1], [17, 1]]); o.leave = r() < 0.25; break;
      // the office edits the sheet and, before the phone's next sheet check, the operator works on a box in it
      case 'busy': o.what = W([['insert', 4], ['delete', 3], ['weight', 2], ['tracking', 2], ['clear', 1], ['copy', 1], ['retype', 1], ['cutCells', 1], ['move', 1]]); o.u = r(); o.v = r(); o.mine = r() < 0.85;
        o.then = W([['camcard', 5], ['update', 3], ['state', 2]]); o.u2 = r(); o.v2 = r(); o.text = pick(['7', '12', '3', '25']); o.anyDay = r(); break;
    }
    ops.push(o);
  }
  return ops;
}
const INPUTS = 'input[type=text], input[type=search], input[type=url], input[type=password], input[type=number], input:not([type]), textarea';
const scan = (sess, q) => sess.page.evaluate(M.SCAN, q);
// A tap is a finger, not an instant: it goes down, rests while the phone's storage answers what the touch started (a
// field that lost the focus saves itself), then lifts. (A click sent in one go would always win that race.)
async function press(sess, x, y) {
  const page = sess.page, t0 = Date.now(); let calm = 0;
  await page.mouse.move(x, y); await page.mouse.down();
  while (calm < 2 && Date.now() - t0 < 500) { calm = (await sess.t.ev("[typeof BOXWRITE === 'undefined' ? 0 : BOXWRITE.size, window.__mkI ? window.__mkI() : 0, typeof resizeActive === 'undefined' ? 0 : resizeActive].join()")) === '0,0,0' ? calm + 1 : 0; if (calm < 2) await sleep(3); }
  await page.mouse.up();
}
// QUICK CAM is pointed at the next photo (its own size): once the preview shows it, a shot of it is that photo.
async function aim(sess, label) {
  const m = sess.model, k = m.take(label); if (!k) return null;
  await sess.page.evaluate(k => window.__mkCam && window.__mkCam(k.w, k.h), k);
  const t0 = Date.now();
  while (Date.now() - t0 < 1500) { const ok = await sess.page.evaluate(k => { const v = document.querySelector('#video'); return !!v && v.videoWidth === k.w && v.videoHeight === k.h; }, k); if (ok) return k; await sleep(10); }
  sess.count.skip.aim = (sess.count.skip.aim || 0) + 1; return null;
}
const camCount = sess => sess.page.evaluate(() => +(document.querySelector('#camCount') || {}).textContent || 0);
// One real tap on what SCAN found (a file chooser it opens gets the photos the operation carries).
async function tapInfo(sess, info, files) {
  if (!info || !info.n) { sess.count.skip.absent = (sess.count.skip.absent || 0) + 1; return null; }
  const d = info.desc, m = sess.model;
  if (!info.ok) { sess.count.skip.covered = (sess.count.skip.covered || 0) + 1; return null; }
  if (d.id === 'shutter' && sess.app !== 'v39') {
    const k = await aim(sess, files && files.label);
    m.beforeTap(d, sess.prev.dom, sess.prev.snap);
    const n0 = await camCount(sess);
    await press(sess, info.x, info.y);
    const n1 = await camCount(sess);
    if (k && n1 > n0) m.track({ pid: null, key: M.kstr(k), box: undefined, inDrive: false, state: 'given', step: m.step, via: 'QUICK CAM' });
    return { kind: 'tap', d, x: info.x, y: info.y, shot: !!k };
  }
  m.beforeTap(d, sess.prev.dom, sess.prev.snap);
  if (d.tag === 'SELECT') return { kind: 'select', d };
  if (d.htmlFor === 'nativeCam' || d.htmlFor === 'pickAll' || d.id === 'phoneCamBtn') {
    const want = files || { n: 0 }, n = d.htmlFor === 'pickAll' ? want.n : Math.min(1, want.n), keys = [];
    for (let i = 0; i < n; i++) { const k = m.take(i === 0 && want.label); if (k) keys.push(k); }
    const got = new Promise(res => { sess.chooserRes = res; });
    await press(sess, info.x, info.y);
    const fc = await Promise.race([got, sleep(1500).then(() => null)]); sess.chooserRes = null;
    if (fc) {
      await fc.setFiles(keys.map((k, i) => ({ name: `IMG_${m.step}_${i}.jpg`, mimeType: 'image/jpeg', buffer: M.pool.get(M.kstr(k)) })));
      for (const k of keys) m.track({ pid: null, key: M.kstr(k), box: undefined, inDrive: false, state: 'given', step: m.step, via: d.htmlFor === 'pickAll' ? 'gallery' : 'phone camera' });
      if (keys.length) m.inProgress = null;                 // (which box it joins is learned from storage)
    }
    return { kind: 'tap', d, files: keys.length };
  }
  await press(sess, info.x, info.y);
  return { kind: 'tap', d, x: info.x, y: info.y };
}
const tapSel = async (sess, sel, u = 0, files) => tapInfo(sess, await scan(sess, { mode: 'sel', sel, u }), files);
async function typeInfo(sess, info, text, how, then) {
  if (!info || !info.n) { sess.count.skip.absent = (sess.count.skip.absent || 0) + 1; return null; }
  if (!info.ok) { sess.count.skip.covered = (sess.count.skip.covered || 0) + 1; return null; }
  const d = info.desc, m = sess.model, page = sess.page;
  m.beforeTap(d, sess.prev.dom, sess.prev.snap);
  await press(sess, info.x, info.y);
  const act = () => page.evaluate(() => { const a = document.activeElement; return a ? { id: a.id || '', field: (a.dataset || {}).field || '', act: (a.dataset || {}).act || '', card: (a.closest('[data-id]') || { dataset: {} }).dataset.id || '', tag: a.tagName, value: typeof a.value === 'string' ? a.value : null } : null; });
  const mine = a => !!a && (a.tag === 'INPUT' || a.tag === 'TEXTAREA') && a.id === d.id && a.field === d.field && a.card === d.card && a.act === d.act;
  if (!mine(await act())) return { kind: 'tap', d };          // the tap did not put the cursor there: only a tap
  await page.keyboard.press('Control+A');
  if (text === '') await page.keyboard.press('Delete');
  else if (d.type === 'number' || how === 'keys') await page.keyboard.type(text.slice(0, 40));
  else await page.keyboard.insertText(text);
  if (then === 'enter') { if (d.id === 'pairInput') m.auth.pairApprove = true; await page.keyboard.press('Enter'); }
  const a = await act(); let value = a && mine(a) ? a.value : null;
  if (value == null) return { kind: 'tap', d };
  if (then === 'tab') await page.keyboard.press('Tab');
  const stay = then !== 'tab';
  if (d.field && d.card && value === d.value && !m.typed.has(d.card + '|' + d.field)) { if (stay) m.focus = { box: d.card, field: d.field, raw: value, id: '' }; return { kind: 'type', d, value, then, same: true }; }   // (nothing changed: no edit)
  if (d.field && d.card) m.setTyped(d.card, d.field, value, stay);
  else if (d.id === 'curNote' && d.noteBox) m.setTyped(d.noteBox, 'note', value, stay, 'curNote');
  else if (d.id === 'daySearch') sess.search = value;
  else if (d.act === 'lineqty-input' && then !== 'stay') { m.countFixAt.set(d.card, { at: m.now, seq: sess.world.seq }); m.release(d.card, 'contents'); m.unblock(d.card, ['count-unsure']); }
  return { kind: 'type', d, value, then };
}
const closeSel = (layer, u) => ({ oneCopy: '#oneUseHere', lb: '#lbClose', cam: u < 0.5 ? '#camDone' : '#camClose', paceDlg: '#paceClose', printPrompt: '#ppCancel', settings: '#setBack' }[layer]);
// Where a new card button is: on an open card that has it; else a card that shows a red chip (needs checking) is opened.
const actSel = act => act === 'adopt' ? '#plan [data-adopt]' : act === 'checkbar' ? '#sendBtn[data-mode="check"]' : `#boxes [data-act="${act}"]`;
const ANY_STATE = ['still', 'notthis', 'keep', 'attach-hint', 'attach-row', 'resend', 'attach', 'upd'].map(a => `#boxes [data-act="${a}"]`).join(', ');
async function findAct(sess, act, u) {
  const info = await scan(sess, { mode: 'sel', sel: actSel(act), u });
  if (info.n) return { info };
  if (act !== 'checkbar' && act !== 'adopt') { const any = await scan(sess, { mode: 'sel', sel: ANY_STATE, u }); if (any.n) return { info: any }; }
  const dom = sess.prev.dom;
  if (act !== 'adopt' && act !== 'checkbar') {
    const red = dom.cards.filter(c => !c.expanded && (c.chips || []).some(x => /ROW|CONFIRM|CHECK THIS/.test(x)));
    if (red.length) return { open: red[Math.floor(u * red.length)] };
    if (dom.send.mode === 'check') return { bar: true };
  }
  return {};
}
async function exec(sess, op) {
  const page = sess.page, m = sess.model, w = sess.world, dom = sess.prev.dom, top = dom.layers[0] || '';
  const main = async fn => top ? tapSel(sess, closeSel(top, op.u == null ? 0.3 : op.u)) : fn();      // a main-screen action with a sheet open: the sheet is left first
  const cardOf = u => dom.cards.length ? dom.cards[Math.min(dom.cards.length - 1, Math.floor(u * dom.cards.length))] : null;
  if (sess.app === 'v39' && !['tap', 'wait', 'rotate', 'reload', 'net', 'hold', 'release', 'drain', 'office', 'other', 'backend', 'app', 'card', 'bar', 'photo', 'field'].includes(op.op)) { await reloadAs(sess, 'v40'); return { kind: 'reload', what: 'app v40 (updated again)' }; }
  switch (op.op) {
    case 'tap': {
      const info = await scan(sess, { mode: 'monkey', u: op.u, pick: op.v });
      return tapInfo(sess, info, op.files);
    }
    case 'card': return main(async () => {
      const c = cardOf(op.box); if (!c) return null;
      const base = `[data-id="${c.id}"] `;
      if (['lineqty', 'linesame', 'ok', 'qty'].includes(op.act) && op.u < 0.7) {
        const sel = op.act === 'qty' ? '[data-act="lineqty-input"]' : `[data-act="${op.act}"]`;
        const hot = await scan(sess, { mode: 'sel', sel: `#boxes article:has(.st.check) ${sel}`, u: op.box });
        if (hot.n) {
          const did = op.act === 'qty' ? await typeInfo(sess, hot, op.text, 'keys', op.box < 0.5 ? 'enter' : 'tab') : await tapInfo(sess, hot);
          if (did && (op.nudge || op.box < 0.45)) { await tick(sess, 150); await page.evaluate(() => window.dispatchEvent(new Event('online'))); }   // the signal comes back just then
          return did;
        }
        const shut = await scan(sess, { mode: 'sel', sel: '#boxes article:has(.st.check) [data-act="toggle"][aria-expanded="false"]', u: op.box });
        if (shut.n) return tapInfo(sess, shut);
      }
      if (op.act === 'toggle') return tapSel(sess, base + '[data-act="toggle"]');
      // the control on the card picked; when that card is closed or has none, on another open card that has it; when
      // no open card has it, the card picked is opened (or, open already, another of its buttons is tapped)
      const sel = op.act === 'thumb' ? '[data-photo]' : op.act === 'qty' ? '[data-act="lineqty-input"]' : `[data-act="${op.act}"]`;
      let info = c.expanded ? await scan(sess, { mode: 'sel', sel: base + sel, u: op.u }) : { n: 0 };
      if (!info.n && op.act === 'del-yes' && c.expanded) return tapSel(sess, base + '[data-act="del"]');
      if (!info.n) info = await scan(sess, { mode: 'sel', sel: '#boxes ' + sel, u: op.u });
      if (!info.n && !c.expanded) return tapSel(sess, base + '[data-act="toggle"]');
      if (info.n && op.act === 'qty') return typeInfo(sess, info, op.text, 'keys', op.u < 0.5 ? 'enter' : 'tab');
      const did = await (info.n ? tapInfo(sess, info) : tapSel(sess, base + 'button', op.u));
      if (op.nudge && did) { await tick(sess, 150); await page.evaluate(() => window.dispatchEvent(new Event('online'))); }   // the signal comes back just then
      return did;
    });
    case 'field': return main(async () => {
      const ready = op.ready ? dom.cards.filter(x => x.status === 'Ready') : [];
      const c = ready.length ? ready[Math.floor(op.box * ready.length)] : cardOf(op.box); if (!c) return null;
      const base = `[data-id="${c.id}"] `;
      if (!c.expanded) { await tapSel(sess, base + '[data-act="toggle"]'); await tick(sess, 50); await settle(sess); }
      const did = await typeInfo(sess, await scan(sess, { mode: 'sel', sel: base + `[data-field="${op.field}"]`, u: 0 }), op.text, op.how, op.then);
      if (did && op.nudge && op.then === 'stay') { await tick(sess, 150); await page.evaluate(() => window.dispatchEvent(new Event('online'))); }   // the signal comes back while typing
      return did;
    });
    case 'typeread': return main(async () => {           // a box is finished; while it is read, the operator already types on its card
      if (!dom.cur.shown || !dom.cur.box) {                // (no box in progress: one is shot first, its label and one inside)
        await tapSel(sess, '.start label[for="nativeCam"]', 0, { n: 1, label: true }); await tick(sess, 200); await settle(sess);
        await tapSel(sess, '#curBar label[for="nativeCam"]', 0, { n: 1, label: false }); await tick(sess, 200); await settle(sess);
        sess.prev.dom = await page.evaluate(M.GATHER);
        if (!sess.prev.dom.cur.shown || !sess.prev.dom.cur.box) return null;
      }
      const id = sess.prev.dom.cur.box, hold0 = w.hold; w.hold = ['claude'];
      try {
        const a = await tapSel(sess, '#curFinish'); if (!a) return null;
        await tick(sess, 100); await settle(sess);
        const card = `[data-id="${id}"] `;
        const open = await scan(sess, { mode: 'sel', sel: card + '[data-act="toggle"][aria-expanded="false"]', u: 0 });
        if (open.n) { await tapInfo(sess, open); await tick(sess, 50); await settle(sess); }
        return await typeInfo(sess, await scan(sess, { mode: 'sel', sel: card + `[data-field="${op.field}"]`, u: 0 }), op.text, 'fill', 'stay');
      } finally { w.hold = hold0; const keep = []; for (const h of w.held.splice(0)) { if (w.hold && (w.hold === 'all' || w.hold.includes(h.e.op))) keep.push(h); else h.res(); } w.held.push(...keep); }
    });
    case 'typetap': return main(async () => {
      const c = cardOf(op.box); if (!c) return null;
      const base = `[data-id="${c.id}"] `;
      if (!c.expanded) { await tapSel(sess, base + '[data-act="toggle"]'); await tick(sess, 50); await settle(sess); }
      const typed = await typeInfo(sess, await scan(sess, { mode: 'sel', sel: base + `[data-field="${op.field}"]`, u: 0 }), op.text, 'fill', 'stay');
      const info = await scan(sess, { mode: 'sel', sel: base + `[data-act="${op.act}"]`, u: op.u });
      const did = info.n ? await tapInfo(sess, info) : typed;
      if (op.nudge && did) { await tick(sess, 150); await page.evaluate(() => window.dispatchEvent(new Event('online'))); }
      return did;
    });
    case 'type': return typeInfo(sess, await scan(sess, { mode: 'sel', sel: INPUTS, u: op.u }), op.text, 'fill', op.then);
    case 'photo': return main(() => tapSel(sess, op.via === 'bar' ? '#phoneCamBtn' : op.via === 'next' && dom.cur.shown ? '#curBar label[for="nativeCam"]' : '.start label[for="nativeCam"]', 0, op.files));
    case 'gallery': return main(() => tapSel(sess, 'label[for="pickAll"]', 0, op.files));
    case 'cam':
      if (top && top !== 'cam') return tapSel(sess, closeSel(top, op.u));
      if (!top) { const info = op.u < 0.5 ? null : await scan(sess, { mode: 'sel', sel: '#boxes [data-act="cam"]', u: op.u }); const a = await (info && info.n ? tapInfo(sess, info) : tapSel(sess, '#camBtn')); if (!a || op.what === 'open') return a; await tick(sess, 100); await settle(sess); }
      if (op.what === 'key') { const k = await aim(sess, false), n0 = await camCount(sess); await page.keyboard.press('Space'); await sleep(20); if (k && await camCount(sess) > n0) m.track({ pid: null, key: M.kstr(k), box: undefined, inDrive: false, state: 'given', step: m.step, via: 'QUICK CAM (key)' }); return { kind: 'key' }; }
      return tapSel(sess, { shoot: '#shutter', open: '#shutter', next: '#newBoxBtn', done: '#camDone', close: '#camClose' }[op.what]);
    case 'finish': return main(() => tapSel(sess, '#curFinish'));
    case 'bar': return main(() => tapSel(sess, { send: '#sendBtn', copy: '#copyBtn', skip: '#planSkip', cancel: '#planCancel', adopt: '#plan [data-adopt]' }[op.what]));
    case 'filter': return main(() => tapSel(sess, '#dayChips [data-status-filter]', op.u));
    case 'search': return main(async () => typeInfo(sess, await scan(sess, { mode: 'sel', sel: '#daySearch', u: 0 }), op.text, 'fill', op.then));
    case 'day': return main(async () => tapInfo(sess, await scan(sess, { mode: 'sel', sel: '#daySel', u: 0, pick: op.u })));
    case 'settings': {
      if (top && top !== 'settings') return tapSel(sess, closeSel(top, op.u));
      if (!top) { const a = await tapSel(sess, '#gearBtn'); if (!a || op.what === 'open' || op.what === 'back') return a; await tick(sess, 100); await settle(sess); }
      switch (op.what) {
        case 'back': return tapSel(sess, op.u < 0.8 ? '#setBack' : '#setClose');
        case 'toggle': return tapSel(sess, '#settings input[type=checkbox]', op.u);
        case 'purge': { const a = await tapSel(sess, '#purgeBtn'); if (!a || op.v < 0.4) return a; await tick(sess, 300); return tapSel(sess, '#purgeBtn'); }
        case 'devices': return tapSel(sess, '#devListBtn');
        case 'unlink': { const info = await scan(sess, { mode: 'sel', sel: '#devList .dev-row button.danger', u: op.u }); if (!info.n) return tapSel(sess, '#devListBtn'); const a = await tapInfo(sess, info); if (op.v < 0.5) return a; await tick(sess, 200); return tapInfo(sess, await scan(sess, { mode: 'sel', sel: '#devList .dev-row button.danger', u: op.u })); }
        case 'move': { const go = await scan(sess, { mode: 'sel', sel: '#devList [data-move]', u: 0 }); if (go.n && op.v < 0.7) return tapInfo(sess, go); const s = await scan(sess, { mode: 'sel', sel: '#devList select', u: op.u, pick: op.v }); return s.n ? tapInfo(sess, s) : tapSel(sess, '#devListBtn'); }
        case 'ap': return tapSel(sess, op.u < 0.6 ? '#apPlus' : '#apMinus');
        case 'advanced': return tapSel(sess, '#settingsAdvanced summary');
        case 'linkAgain': return tapSel(sess, '#linkAgain');
        case 'pairStart': return tapSel(sess, '#pairStartBtn');
        case 'pairCancel': return tapSel(sess, '#pairCancel');
        case 'pairApprove': {
          const code = await page.evaluate(() => (document.querySelector('#pairShow').hidden ? '' : document.querySelector('#pairCode').textContent).replace(/\D/g, ''));
          const tabSel = await scan(sess, { mode: 'sel', sel: '#pairTab', u: 0, pick: op.v }); if (tabSel.n) await tapInfo(sess, tabSel);
          await typeInfo(sess, await scan(sess, { mode: 'sel', sel: '#pairInput', u: 0 }), code.length === 6 && op.u < 0.8 ? code : '123456', 'keys', 'stay');
          return tapSel(sess, '#pairApproveBtn');
        }
        case 'save': return tapSel(sess, '#setSave');
        default: return tapSel(sess, '#settings button, #settings input[type=checkbox]', op.u);
      }
    }
    case 'lb': {
      if (top && top !== 'lb') return tapSel(sess, closeSel(top, op.u));
      if (!top) {
        let a = await tapSel(sess, '#boxes [data-photo], #curThumbs [data-photo], #pendThumbs [data-photo]', op.u);
        if (!a) { const c = cardOf(op.u); return c ? tapSel(sess, `[data-id="${c.id}"] [data-act="toggle"]`) : null; }   // no photo on screen: a card is opened
        if (op.what === 'open' || op.what === 'close') return a;
        await tick(sess, 100); await settle(sess);
      }
      switch (op.what) {
        case 'close': return tapSel(sess, '#lbClose');
        case 'zoom': return tapSel(sess, '#lbImg');
        case 'move': { const s = await scan(sess, { mode: 'sel', sel: '#lbMove', u: 0, pick: op.v }); if (s.n) await tapInfo(sess, s); return tapSel(sess, '#lbMoveBtn'); }
        case 'kind': return tapSel(sess, '#lbKind');
        default: { const a = await tapSel(sess, '#lbDel'); if (!a || op.v < 0.5) return a; await tick(sess, 200); return tapSel(sess, '#lbDel'); }
      }
    }
    case 'pp': {
      if (top && top !== 'printPrompt') return tapSel(sess, closeSel(top, op.u));
      if (!top) {
        const info = await scan(sess, { mode: 'sel', sel: '#boxes [data-act="print"], #boxes [data-act="printn"]', u: op.u });
        if (!info.n) { const c = cardOf(op.u); return c ? tapSel(sess, `[data-id="${c.id}"] [data-act="toggle"]`) : null; }
        const a = await tapInfo(sess, info); if (!a || op.what === 'open' || op.what === 'cancel') return a;
        await tick(sess, 100); await settle(sess);
      }
      switch (op.what) {
        case 'plus': return tapSel(sess, '#ppPlus');
        case 'minus': return tapSel(sess, '#ppMinus');
        case 'n': return typeInfo(sess, await scan(sess, { mode: 'sel', sel: '#ppN, #ppFrom, #ppTo', u: op.u }), op.text, 'keys', 'tab');
        case 'number': return tapSel(sess, '#ppNumber');
        case 'cancel': return tapSel(sess, '#ppCancel');
        default: return tapSel(sess, '#ppGo');
      }
    }
    case 'pend': return main(() => tapSel(sess, { clear: '#pendClear', yes: '#pendClearYes', no: '#pendClearNo', sort: '#pendSort', thumb: '#pendThumbs [data-photo]' }[op.what], op.u));
    case 'wait': return { kind: 'wait' };
    case 'rotate': await page.setViewportSize({ width: op.w, height: op.h }); return { kind: 'rotate' };
    case 'reload': await reload(sess); return { kind: 'reload' };
    case 'net': w.net = op.mode; await page.evaluate(mode => { if (mode !== 'lossy') window.dispatchEvent(new Event(mode === 'off' ? 'offline' : 'online')); }, op.mode); return { kind: 'net' };
    case 'hold': w.hold = op.kinds; return { kind: 'hold' };
    case 'release': w.hold = null; w.release(); return { kind: 'release' };
    case 'drain': await drain(sess); return { kind: 'drain' };
    case 'misc': switch (op.what) {
      case 'visibility': await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return { kind: 'event' };
      case 'online': await page.evaluate(() => window.dispatchEvent(new Event('online'))); return { kind: 'event' };
      case 'escape': await page.keyboard.press('Escape'); return { kind: 'key' };
      case 'enter': case 'space': {                        // on a button that has the focus this is a tap on it
        const info = await scan(sess, { mode: 'active', u: 0 });
        if (info && info.n && /^(BUTTON|SUMMARY)$/.test(info.desc.tag)) m.beforeTap(info.desc, sess.prev.dom, sess.prev.snap);
        else if (info && info.n && op.what === 'enter' && info.desc.id === 'pairInput') m.auth.pairApprove = true;
        else if (info && info.n && info.desc.type === 'checkbox' && op.what === 'space') m.beforeTap(info.desc, sess.prev.dom, sess.prev.snap);
        else if (info && info.n && /^(INPUT|TEXTAREA|SELECT)$/.test(info.desc.tag)) return { kind: 'key' };   // (typing is the type operations' job)
        await page.keyboard.press(op.what === 'enter' ? 'Enter' : 'Space');
        return info && info.n ? { kind: 'tap', d: info.desc, key: true } : { kind: 'key' };
      }
      case 'dialog': sess.dialogAccept = op.u < 0.5; return { kind: 'dialog' };
      case 'notice': return tapSel(sess, '#notice button');
      case 'pace': return top === 'paceDlg' ? tapSel(sess, '#paceClose') : main(() => tapSel(sess, '#paceBtn'));
      case 'midnight': {
        const d = new Date(m.now), next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 40).getTime();
        await page.clock.fastForward(next - m.now); m.now = next; m.inProgress = null;   // the phone slept through midnight
        return { kind: 'midnight' };
      }
    }
    case 'camcard': return main(async () => {          // more photos of a box already in the sheet: + Camera on its card
      const sent = dom.cards.filter(c => /^✓ Row|Changed|Not in sheet/.test(c.status)), pool = sent.length && op.u < 0.85 ? sent : dom.cards;
      if (!pool.length) return null;
      const c = pool[Math.floor(op.v * pool.length)], base = `[data-id="${c.id}"] `;
      if (!c.expanded) { const a = await tapSel(sess, base + '[data-act="toggle"]'); if (!a) return null; await tick(sess, 50); await settle(sess); }
      const a = await tapSel(sess, base + '[data-act="cam"]'); if (!a) return null;
      await tick(sess, 300); await settle(sess);
      for (let i = 0; i < op.n; i++) { await tapSel(sess, '#shutter', 0, { label: false }); await tick(sess, 150); await settle(sess); }
      if (op.leave) return { kind: 'tap', d: a.d };                 // (the camera stays open: the next action comes with it open)
      return tapSel(sess, '#camDone');
    });
    // Settings → "Delete photos of boxes already in the sheet", tapped twice (the operator clears old photos on purpose)
    case 'purge': {
      if (top && top !== 'settings') return tapSel(sess, closeSel(top, 0.3));
      if (!top) { const a = await tapSel(sess, '#gearBtn'); if (!a) return null; await tick(sess, 100); await settle(sess); }
      const a = await tapSel(sess, '#purgeBtn'); if (!a) return null;
      await tick(sess, op.gap); await settle(sess);
      return tapSel(sess, '#purgeBtn');
    }
    // a field of a box already in the sheet is fixed on its card, then Update — tapped once, or twice in a row
    case 'fixrow': return main(async () => {
      const sent = dom.cards.filter(c => /^✓ Row|Changed/.test(c.status)); if (!sent.length) return null;
      const c = sent[Math.floor(op.u * sent.length)], base = `[data-id="${c.id}"] `;
      if (!c.expanded) { await tapSel(sess, base + '[data-act="toggle"]'); await tick(sess, 50); await settle(sess); }
      await typeInfo(sess, await scan(sess, { mode: 'sel', sel: base + `[data-field="${op.field}"]`, u: 0 }), op.text, 'fill', 'tab');
      await tick(sess, 800); await settle(sess);
      sess.prev.dom = await page.evaluate(M.GATHER);
      return exec(sess, op.twice ? { op: 'dbl', act: 'upd', u: 0, gap: op.gap, accept: true, only: c.id } : { op: 'state', act: 'upd', u: 0, accept: true });
    });
    // ---- the world around the phone ----
    case 'busy': {
      const a = office(sess, { op: 'office', what: op.what, u: op.u, v: op.v, mine: op.mine, anyDay: op.anyDay }, dom);
      const next = op.then === 'camcard' ? { op: 'camcard', u: op.u2, v: op.v2, n: 1, leave: false }
        : op.then === 'update' ? { op: 'typetap', box: op.v2, u: 0, field: 'weight', text: op.text, nudge: false, act: 'upd' }
        : { op: 'state', act: ['still', 'attach', 'resend', 'keep'][Math.floor(op.u2 * 4)], u: op.v2, accept: true };
      if (op.then === 'update') { const sent = dom.cards.filter(c => /^✓ Row|Changed/.test(c.status)); if (sent.length) next.box = (dom.cards.indexOf(sent[Math.floor(op.v2 * sent.length)]) + 0.5) / dom.cards.length; }
      const b = await exec(sess, next);
      return b || a;
    }
    case 'office': return office(sess, op, dom);
    case 'other': return otherOp(sess, op);
    case 'backend': {
      if (w.kind !== 'gs') return null;
      const to = w.ver === 'v10' ? 'v11' : !w.idsOn() ? 'setup' : 'v10';
      const ok = w.switchTo(to); sess.count.office['backend:' + to] = (sess.count.office['backend:' + to] || 0) + 1;
      return ok ? { kind: 'world', what: 'backend ' + to } : null;
    }
    case 'app': {
      if (op.to === sess.app) return null;
      await reloadAs(sess, op.to); return { kind: 'reload', what: 'app ' + op.to };
    }
    // ---- the new card buttons, one tap or two ----
    case 'state': return main(async () => {
      const f = await findAct(sess, op.act, op.u);
      if (f.open) return tapSel(sess, `[data-id="${f.open.id}"] [data-act="toggle"]`);
      if (f.bar) return tapSel(sess, '#sendBtn');
      if (!f.info) { const c = dom.cards.filter(x => !x.expanded && /^✓ Row|Not in sheet|Changed/.test(x.status)); return c.length ? tapSel(sess, `[data-id="${c[Math.floor(op.u * c.length)].id}"] [data-act="toggle"]`) : null; }
      sess.dialogAccept = op.accept;
      return tapInfo(sess, f.info);
    });
    case 'dbl': return main(async () => {
      const f = await findAct(sess, op.act, op.u);
      if (f.open) return tapSel(sess, `[data-id="${f.open.id}"] [data-act="toggle"]`);
      if (f.bar && op.act !== 'checkbar') return tapSel(sess, '#sendBtn');
      if (!f.info || !f.info.n || !f.info.ok) return tapInfo(sess, f.info);
      // both taps land while what the first one asked of the backend is still on its way (an Apps Script answer takes
      // about a second); then everything answers
      sess.dialogAccept = op.accept;
      const d = f.info.desc;
      m.dbl = { act: d.act || (d.adopt !== '' ? 'adopt' : d.id === 'sendBtn' ? 'checkbar' : op.act), card: d.card || (op.act === 'adopt' ? 'adopt' : ''), appends: 0, claims: [], updates: 0, reads: 0, dialogs: 0, step: m.step, text: d.text.slice(0, 60) };
      const pause0 = w.pauseAll; w.pauseAll = true;
      try {
        const a = await tapInfo(sess, f.info);
        if (op.act === 'adopt' && m.adoptTap) m.dbl.card = m.adoptTap;
        await sess.page.clock.runFor(op.gap); m.now += op.gap;
        // what is under the finger for the second tap (the screen may have changed after the first)
        m.dbl.second = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y), b = el && el.closest('button, [data-act]'); return b ? { act: (b.dataset || {}).act || '', id: b.id || '', text: (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) } : null; }, { x: f.info.x, y: f.info.y });
        m.beforeTap(d, sess.prev.dom, sess.prev.snap);
        await press(sess, f.info.x, f.info.y);
        await sleep(30);
        return a ? Object.assign({}, a, { kind: 'dbl' }) : null;
      } finally { w.pauseAll = pause0; const keep = []; for (const h of w.held.splice(0)) { if (w.hold && (w.hold === 'all' || w.hold.includes(h.e.op))) keep.push(h); else h.res(); } w.held.push(...keep); }
    });
    // ---- a tap the very moment what was held answers (no settling in between: the app may be in the middle of it) ----
    case 'race': {
      if (!w.held.length) return null;
      w.hold = null;
      const info = op.what === 'shoot' && top === 'cam' ? await scan(sess, { mode: 'sel', sel: '#shutter', u: 0 }) : await scan(sess, { mode: 'monkey', u: op.u });
      if (!info.n || !info.ok) { w.release(); return null; }
      const k = info.desc.id === 'shutter' ? await aim(sess, false) : null, n0 = k ? await camCount(sess) : 0;
      m.beforeTap(info.desc, sess.prev.dom, sess.prev.snap);
      w.release();
      await sess.page.mouse.click(info.x, info.y);
      if (k && await camCount(sess) > n0) m.track({ pid: null, key: M.kstr(k), box: undefined, inDrive: false, state: 'given', step: m.step, via: 'QUICK CAM (race)' });
      return { kind: 'tap', d: info.desc, race: true };
    }
  }
  return null;
}
// The office edits the sheet by hand (the TRUTH follows every row it moves). Mostly rows of the day on screen, and
// mostly this phone's own rows (mine), else any row of that day.
function office(sess, op, dom) {
  const w = sess.world, m = sess.model, tab = w.myTab(), day = dom.day || m.seed.today;
  const all = w.rowsOf(tab).filter(x => !x.sep && x.ag.slice(0, 7).some(v => String(v).trim()));
  let pool = (op.anyDay != null ? op.anyDay < 0.25 : op.v > 0.8) ? all.slice() : all.filter(x => x.day === day);   // (mostly the day on screen; now and then any day)
  if (op.mine) { const own = pool.filter(x => { const o = w.owner(x.obj); return o && (op.v < 0.75 ? o.kind === 'own' : o.kind === 'typed' || o.kind === 'other'); }); if (own.length) pool = own; }
  if (!pool.length) pool = all;
  const x = pool.length ? pool[Math.min(pool.length - 1, Math.floor(op.u * pool.length))] : null;
  const end = w.hand.end(tab), note = s => { sess.count.office[op.what] = (sess.count.office[op.what] || 0) + 1; return { kind: 'world', what: 'office ' + op.what + ' ' + s }; };
  const H8 = r => w.kind === 'gs' ? w.sh(tab).row(r) : null;
  const newCells = () => { const i = ++w.typedN; return [`OFFICE PKG ${i}`, 'TBA72' + String(1000000000 + i * 7177), '1', String(1 + i % 7), 'AMAZON', 'NO INVOICE', `THING ${i} (1 TOTAL)`]; };
  switch (op.what) {
    case 'type': { const c = newCells(); w.hand.typeRow(tab, end, day, c, { kind: 'typed', n: w.typedN }); return note(`row ${end}: ${c[0]}`); }
    case 'movePhone': {                                    // an admin moves this phone (a linked device) to another log, or back
      if (w.kind !== 'gs' || !w.dev) return null;
      const to = w.myTab() === MAIN ? MARC : MAIN, r = w.call({ op: 'setTab', token: 'tok', id: w.dev.id, tab: to });
      return r && !r.error ? note('to ' + to) : null;
    }
  }
  if (!x) return null;
  switch (op.what) {
    case 'insert': w.hand.insertAbove(tab, x.r); return note(`above row ${x.r}`);
    case 'delete': w.hand.deleteRow(tab, x.r); return note(`row ${x.r} (${x.ag[0]})`);
    case 'clear': w.hand.clearRow(tab, x.r); return note(`A:G of row ${x.r} (${x.ag[0]})`);
    case 'weight': return w.hand.editCell(tab, x.r, 4, w.kind === 'gs' ? (parseInt(x.ag[3], 10) || 0) + 1 + Math.floor(op.v * 3) : String((parseInt(x.ag[3], 10) || 0) + 1)) ? note(`row ${x.r} weight ${x.ag[3]} → +1`) : null;
    case 'customer': return w.hand.editCell(tab, x.r, 1, String(x.ag[0]) + (op.v < 0.5 ? ' JR' : 'S')) ? note(`row ${x.r} customer ${x.ag[0]}`) : null;
    case 'tracking': { const t = String(x.ag[1]); if (!/\d$/.test(t)) return w.hand.editCell(tab, x.r, 2, t + ' 2') ? note(`row ${x.r} tracking ${t}`) : null; return w.hand.editCell(tab, x.r, 2, t.slice(0, -1) + ((+t.slice(-1) + 1) % 10)) ? note(`row ${x.r} tracking ${t}`) : null; }
    case 'retype': {                                       // deleted by mistake and typed in again (no code, no links)
      const o = w.owner(x.obj), c = x.ag.slice(0, 7);
      w.hand.deleteRow(tab, x.r);
      const at = op.v < 0.5 ? x.r : w.hand.end(tab);
      // (the same package typed again: the row keeps who it is — a box's, another phone's box's or the same typed row)
      w.hand.typeRow(tab, at, x.day || day, c, o && (o.box || o.kind === 'typed') ? { kind: 'typed', n: o.n != null ? o.n : ++w.typedN, box: o.box, retyped: true } : { kind: 'typed', n: ++w.typedN });
      return note(`row ${x.r} → row ${at}`);
    }
    case 'typeSame': w.hand.typeRow(tab, end, x.day || day, x.ag.slice(0, 7), { kind: 'typed', n: ++w.typedN }); return note(`row ${end} = row ${x.r}`);
    case 'copy': return w.hand.copyRow(tab, x.r, x.r + 1) ? note(`row ${x.r} → ${x.r + 1}`) : null;
    case 'move': { const to = Math.max(10, x.r + (op.v < 0.5 ? -2 : 2)); return w.hand.moveRow(tab, x.r, Math.min(to, end - 1)) ? note(`row ${x.r} → ${to}`) : null; }
    case 'cut': return w.kind === 'gs' && w.hand.cutRow(tab, x.r, end) ? note(`row ${x.r} → ${end}`) : null;
    case 'cutCells': return w.hand.cutCells(tab, x.r, end) ? note(`A:G of row ${x.r} → ${end}`) : null;
    case 'sort': case 'sortAH': {
      if (w.kind !== 'gs') return null;
      const rs = all.filter(y => y.day === x.day).map(y => y.r), r1 = Math.min(...rs), r2 = Math.max(...rs);
      if (r2 <= r1 || w.rowsOf(tab).some(y => y.sep && y.r > r1 && y.r < r2)) return null;
      w.hand.sort(tab, r1, r2, op.what === 'sortAH' ? 8 : undefined); return note(`rows ${r1}–${r2}`);
    }
    case 'race': {                                         // an insert above row x at the very moment of the next write
      if (w.kind !== 'gs') return null;
      const r = x.r, del = op.v < 0.3;
      w.raceArm = { what: (del ? 'race delete row ' : 'race insert above ') + r, fn: () => (del ? w.hand.deleteRow(tab, r) : w.hand.insertAbove(tab, r)) };
      return note(`armed ${del ? 'delete of' : 'insert above'} row ${r}`);
    }
  }
  return null;
}
function otherOp(sess, op) {
  const w = sess.world, m = sess.model; if (w.kind !== 'gs' || !w.other) return null;
  w.otherN = (w.otherN || 0) + 1;
  const n = w.otherN, lab = M.OTHER_LABELS[0] + (n % (M.OTHER_LABELS[1] - M.OTHER_LABELS[0])), ins = [M.OTHER_INSIDES[0] + (n % (M.OTHER_INSIDES[1] - M.OTHER_INSIDES[0]))];
  const day = sess.prev.dom.day || m.seed.today, id = 'oth' + String(n).padStart(3, '0') + 'z' + sess.seedN;
  sess.count.office['other:' + op.what] = (sess.count.office['other:' + op.what] || 0) + 1;
  if (op.what === 'photo') {                               // one more photo on one of its rows (beside what is there)
    const mine = [...w.placed.entries()].filter(([k]) => /^oth/.test(k)); if (!mine.length) return null;
    const [oid, at] = mine[Math.floor(op.u * mine.length)], sh = w.sh(at[0].tab);
    const k = M.insideKey(M.OTHER_INSIDES[0] + ((n + 5) % 10)), stamp = oid + '.' + M.devTag(w.other.id);
    w.otherKeys.set(M.kstr(k), oid);
    const rows = w.rowsOf(at[0].tab).filter(x => x.bk === stamp);
    const ph = [{ label: 'INSIDE 9', photoId: oid + 'q' + n, name: `intake ${oid} ${oid}q${n}.jpg`, b64: b64(k) }];
    if (w.idsOn()) w.call({ op: 'photosId', token: w.other.token, stamp, tab: at[0].tab, row: rows.length ? rows[0].r : 0, expect: rows.length ? rows[0].ag : [], photos: ph });
    return { kind: 'world', what: 'other photo ' + oid };
  }
  // a new box of its own, or one with the tracking of a box waiting on this phone (a repeat)
  let sameAs = null;
  if (op.what === 'sameAs') { const ready = (sess.prev.snap.boxes || []).filter(b => !b.sheetRow && !b.imported && b.row && b.row.tracking && /\d{6}/.test(b.row.tracking)); if (ready.length) { const b = ready[Math.floor(op.u * ready.length)]; sameAs = [b.row.customer, b.row.tracking, '1', String(b.row.weight || 3), b.row.shipper || 'AMAZON', 'NO INVOICE', b.row.contents || 'SAME (1 TOTAL)']; } }
  const own = [`OTHER PHONE ${n} ${['ROLLE', 'BAIN', 'MOXEY', 'DEAN'][n % 4]}`, 'TBA73' + String(1000000000 + n * 6143 + sess.seedN), '1', String(2 + n % 9), 'AMAZON', 'NO INVOICE', `${M.itemOf(ins[0])} (1 TOTAL)`];
  const r = otherPhone(w, { id, day, lab, ins, cells: sameAs || own });
  return { kind: 'world', what: `other ${op.what} ${r.ok ? 'row ' + r.row : r.why}` };
}
// The page is loaded again. The network answers nothing until what came back from storage has been compared.
async function reload(sess, html) {
  const m = sess.model, w = sess.world, before = sess.prev.snap;
  w.pauseAll = true; w.kill();
  if (html != null) fs.writeFileSync(path.join(__dirname, 'site-' + new URL(sess.page.url()).port, 'index.html'), html);
  await sess.page.reload({ waitUntil: 'load' });
  await waitBoot(sess);
  Object.assign(m, { focus: null, armedDel: null, lbArmed: false, pendArmed: false, purgeTapAt: null, sendAll: false, updOk: false, printOk: false, autoGrace: false, printGrace: false, inProgress: null, attachOk: null });
  // (a Send tapped on a box stays its due after a restart: a send that got no answer goes again by itself; what only lives
  // in the page — a count being fixed — ends with it)
  m.unlinkArmed.clear(); m.countFixAt.clear(); sess.search = null; sess.busySince = {};
  for (const t of m.typed.values()) if (t.state === 'typing') { t.state = 'due'; t.flushed = true; }   // typed, not saved yet: the app saves it as the page goes
  await settle(sess);
  const mem = JSON.parse(await sess.t.ev(M.MEMORY)), ev = () => { sess.count.inv.reload = (sess.count.inv.reload || 0) + 1; };
  try {
    if (html == null) for (const b0 of before.boxes) {
      ev();
      const b1 = mem.find(x => x.id === b0.id), who = `box ${b0.id} (#${b0.seq} of ${b0.day})`;
      if (!b1) fail(sess, 'reload', 'box-lost', `${who} was in storage before the reload and is not in the app after it`);
      else {
        for (const f of ['customer', 'tracking', 'weight', 'shipper', 'contents']) if (!m.typed.has(b0.id + '|' + f) && !M.same(f, (b0.row || {})[f], (b1.row || {})[f])) fail(sess, 'reload', 'field-changed', `${who}: ${f} was ${JSON.stringify((b0.row || {})[f])} in storage before the reload and is ${JSON.stringify((b1.row || {})[f])} after it`);
        if (!m.typed.has(b0.id + '|note') && b0.note !== b1.note) fail(sess, 'reload', 'field-changed', `${who}: its note was ${JSON.stringify(b0.note)} before the reload and is ${JSON.stringify(b1.note)} after it`);
        if (b0.photos.join() !== b1.photos.join()) fail(sess, 'reload', 'photos-changed', `${who} had ${b0.photos.length} photos in storage before the reload and lists ${b1.photos.length} after it`);
        if (b1.have !== b1.photos.length) fail(sess, 'reload', 'photos-not-loaded', `${who} lists ${b1.photos.length} photos after the reload but only ${b1.have} came back from storage`);
        if (b0.sheetRow && b0.sheetRow !== b1.sheetRow) fail(sess, 'reload', 'row-changed', `${who} was at sheet row ${b0.sheetRow} before the reload and is at ${b1.sheetRow} after it`);
      }
    }
  } finally { w.pauseAll = false; const keep = []; for (const h of w.held.splice(0)) { if (w.hold && (w.hold === 'all' || w.hold.includes(h.e.op))) keep.push(h); else h.res(); } w.held.push(...keep); }
}
// This phone put back to app v39 (same storage) or up again to this v40 (lib_ids.asApp does the same with real timers).
async function reloadAs(sess, to) {
  const site = path.join(__dirname, 'site-' + new URL(sess.page.url()).port), file = path.join(site, 'index.html');
  sess.v40html = sess.v40html || fs.readFileSync(file, 'utf8');
  let html = sess.v40html;
  if (to === 'v39') {
    html = M.v39html().split(String.fromCharCode(13)).join('');
    const end = html.lastIndexOf('})();\n</script>');
    html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
    html = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");
  }
  sess.app = to; sess.world.app = to;
  await reload(sess, html);
}
// The end of a stretch of work: a network that hangs is left hanging for five minutes (what must give up by itself has
// to), then everything answers again and the app has a minute and a half to come to rest.
async function drain(sess) {
  const w = sess.world, m = sess.model, ev = k => { sess.count.inv[k] = (sess.count.inv[k] || 0) + 1; };
  if (w.held.length) {
    await tick(sess, 310000, 1000);
    const p = await settle(sess); ev('hang');
    // which hanging request each lock can be waiting on (the send lock: the version check, the day's rows, the write)
    const WAITS = { busy: ['ping', 'dayRows', 'append', 'dupes', 'update', 'updateId', 'locate', 'claim'], sync: ['dayRows', 'locate'], printing: ['printAdd'], linkRun: ['photos', 'photosId', 'ping', 'dayRows', 'photoGet', 'claim'] };
    const heldNow = [...new Set(w.held.map(h => h.e.op))];
    for (const k of ['busy', 'sync', 'printing', 'linkRun']) {
      if (!p[k]) continue;
      const on = WAITS[k].filter(o => heldNow.includes(o)).join('+') || '?';
      // the send lock waiting on the day's rows after the sheet answered "already there": the repeat bar's extra read
      const repeat = k === 'busy' && on === 'dayRows' && w.log.some(e => e.op === 'append' && e.dupes && e.n > (sess.lastIdleSeq || 0));
      fail(sess, 'hang', `${k}:${on}${repeat ? ':after-repeat' : ''}`, `after 310 s of a network that does not answer, ${{ busy: 'the app is still locked in “Sending…”/“Updating…” (S.busy)', sync: 'the sheet check is still running (no other check starts)', printing: 'Print is still switched off (S.printing)', linkRun: 'the photo saves are still stuck behind one request' }[k]}: its ${on} request has no time limit${repeat ? ' (the read of the day’s rows before the repeat bar opens)' : ''}. Hanging now: ${heldNow.sort().join(', ')}; last tap ${m.tapText()}`);
    }
  }
  w.hold = null; w.release();
  if (w.net !== 'on') { w.net = 'on'; await sess.page.evaluate(() => window.dispatchEvent(new Event('online'))); }
  let p = await settle(sess), spent = 0;
  while (working(p) && spent < 90000) { await tick(sess, 500, 250); spent += 500; p = await settle(sess); }
  const asToday = sess.app === 'v39' && !(w.idsOn && w.idsOn()) && w.ver !== 'v11';   // (app v39 on the live v10: the phones as they are today)
  if (!asToday) ev('busy');
  if (working(p) && !asToday) fail(sess, 'busy', 'never-idle:' + ['busy', 'sending', 'saving', 'ending', 'active', 'readQ', 'linkRun', 'linking', 'sync', 'sorting', 'sortP', 'printing', 'pics'].filter(k => p[k]).join('+'), `with the network answering and nothing on its way, 90 s later the app still says it is working: ${JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k, v]) => v && /busy|sending|saving|ending|active|readQ|link|sync|sort|printing|pics/.test(k))))}`);
}

/* ================= invariants ================= */
const skipped = sig => SKIP.some(x => sig === x || sig.startsWith(x + ':') || (x.includes(':') && sig.startsWith(x)));
function fail(sess, inv, sig, detail) {
  const v = new Violation(inv, sig, detail);
  if (skipped(v.sig)) { sess.count.ignored[v.sig] = (sess.count.ignored[v.sig] || 0) + 1; return; }
  throw v;
}
async function check(sess, op, did) {
  const m = sess.model, w = sess.world, page = sess.page, v39 = sess.app === 'v39';
  const ev = (k, n = 1) => { sess.count.inv[k] = (sess.count.inv[k] || 0) + n; };
  let p = await probe(sess);
  if (!quiet(sess, p) || JSON.stringify(p) + '|' + w.seq + '|' + w.inflight !== sess.sig) p = await settle(sess);
  let dom = await page.evaluate(M.GATHER);
  const snap = await page.evaluate(M.IDBSNAP, false), mem = JSON.parse(await sess.t.ev(M.MEMORY));
  const prev = sess.prev, cur = { p, dom, snap, mem }, step = sess.step;
  m.snap = snap;
  m.judgeUpdates(snap);
  const F = (inv, sig, detail) => fail(sess, inv, sig, detail);
  for (const k of Object.keys(m.evals)) { ev(k, m.evals[k]); delete m.evals[k]; }

  // ---- writes / once / auto-send / second taps the backend sees: judged when each request arrived and was answered
  ev('writes');
  for (const v of m.pending.splice(0)) F(v.inv, v.sig.slice(v.inv.length + 1), v.detail);
  if (w.kind === 'gs') { ev('harness'); const hv = w.harnessViolations.splice(0); if (hv.length) F('harness', 'code-gs-write', `${hv[0].op} at step ${hv[0].step}: ${hv[0].v}`); }

  // ---- double-tap: what the two taps asked for
  if (m.dbl) {
    const d = m.dbl; m.dbl = null; ev('double-tap');
    const kinds = d.claims.reduce((o, k) => (o[k] = (o[k] || 0) + 1, o), {});
    const twice = Object.entries(kinds).filter(([, n]) => n > 1).map(([k, n]) => `${n} claims (${k})`);
    if (d.appends > 1) twice.push(`${d.appends} appends of the box`);
    if (d.updates > 1) twice.push(`${d.updates} updates of its row`);
    if (d.reads > 1) twice.push(`${d.reads} paid reads of the box`);
    if (d.dialogs > 1) twice.push(`${d.dialogs} questions`);
    if (twice.length) F('double-tap', d.act, `a double tap on "${d.text}" (card ${d.card || '-'}) ran its action twice: ${twice.join(', ')}`);
  }

  // ---- two-tap / no-loss / deleted: the phone's storage against what the harness did
  const boxById = new Map(snap.boxes.map(b => [b.id, b])), phById = new Map(snap.photos.map(x => [x.id, x]));
  for (const b of m.boxes.values()) if (!b.gone) {
    ev('two-tap');
    if (boxById.has(b.id)) continue;
    if (m.auth.delBox === b.id) { b.gone = true; b.goneStep = step; m.release(b.id); m.sendBox.delete(b.id); for (const o of m.aliasOf(b.id)) if (o !== b.id || (prev && (prev.snap.boxes.find(x => x.id === b.id) || {}).imported)) m.deletedOwners.add(o); }
    else if (b.imported) {                                 // a card of a row the app does not own: it goes when its row goes (3.4 step 5)
      b.gone = true; b.goneStep = step; sess.count.skip['card-left'] = (sess.count.skip['card-left'] || 0) + 1;
      const typed = [...m.typed.values()].filter(t => t.box === b.id && t.field !== 'note');
      m.release(b.id);
      if (typed.length) F('typed', 'typing-lost-with-card', `card ${b.id} (another phone's or a typed row) left the phone, and with it what the operator typed into it: ${typed.map(t => t.field + ' ' + JSON.stringify(t.raw.slice(0, 30))).join(', ')}`);
    }
    else F('two-tap', 'box-deleted', `box ${b.id} is gone from the phone, but its Delete was not confirmed by a second tap (last tap ${m.tapText()})`);
  }
  for (const b of snap.boxes) {
    if (!m.boxes.has(b.id)) {
      m.boxes.set(b.id, { id: b.id, seeded: false, gone: false, blockers: new Set(), imported: b.imported, born: step });
      if (b.imported) {                                   // a card of another phone's or a typed row: whose row it shows
        const owners = m.ownersByCells([b.row.customer, b.row.tracking, '1', b.row.weight], b.day);
        for (const o of owners) m.addAlias(b.id, o);
        ev('deleted');
        if (owners.size && [...owners].every(o => m.deletedOwners.has(o))) F('deleted', 'card-came-back', `a card deleted here (${[...owners].join(', ')}) came back as a new card (${b.id}, ${b.row.customer}, sheet row ${b.sheetRow})`);
      }
    }
    for (const pid of b.photos) { ev('no-loss'); if (!phById.has(pid)) F('no-loss', 'box-lists-missing-photo', `box ${b.id} (#${b.seq}) lists photo ${pid}, which is not in the phone's storage`); }
  }
  if (m.auth.delPhoto && m.lbPid && prev) { const r = prev.snap.photos.find(x => x.id === m.lbPid); if (r) m.dropped.add(r.w + 'x' + r.h); }
  if (m.auth.movePhoto && m.lbPid && prev) { const r = prev.snap.photos.find(x => x.id === m.lbPid); if (r) m.moved.add(r.w + 'x' + r.h); }
  let delUsed = false;
  const claimed = new Set(m.photos.filter(x => x.pid).map(x => x.pid));
  // a photo is linked for its box: in a row that is the box's (TRUTH), or in the row that still carries its code
  const linkedOwn = (k, box) => {
    if (w.kind !== 'gs') return true;
    const al = m.aliasOf(box);
    for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) if ((al.has(M.ownerId(w.owner(x.obj))) || (x.bk && al.has(M.idPart(x.bk)))) && x.links.some(id => w.fileKey(id) === k)) { m.everLinked.add(box + '|' + k); return true; }
    return false;
  };
  for (const ph of m.photos) {
    if (ph.state === 'gone' || ph.state === 'nosave') continue;
    ev('no-loss');
    const rec = ph.pid ? phById.get(ph.pid) : snap.photos.find(x => x.w + 'x' + x.h === ph.key && !claimed.has(x.id));
    const box = ph.box ? m.boxes.get(ph.box) : null;
    if (!rec) {
      if (ph.state === 'given') {
        if (/NOT saved|couldn’t be saved|couldn’t be opened|was skipped/.test(dom.notice + ' ' + dom.cam.msg)) { ph.state = 'nosave'; continue; }
        F('no-loss', 'photo-not-stored', `the photo ${ph.key} given through the ${ph.via} at step ${ph.step} is not in the phone's storage, and no notice says it was not saved (notice: ${JSON.stringify(dom.notice.slice(0, 80))})`);
        ph.state = 'nosave'; continue;
      }
      if ((m.auth.delPhoto || (v39 && m.lastTap && m.lastTap.id === 'lbDel' && m.lastTapStep === step)) && !delUsed && (!m.lbPid || m.lbPid === ph.pid)) { delUsed = true; m.dropped.add(ph.key); }
      else if (box && box.gone && box.goneStep === step) { /* its box was deleted, confirmed */ }
      else if (m.auth.clearPending && !ph.box) { /* the waiting photos were cleared, confirmed */ }
      else if (m.auth.purge) {
        if (!ph.inDrive && !(w.kind === 'gs' && w.driveHasKey(ph.key))) F('no-loss', 'purge-erased-unsaved', `the purge erased photo ${ph.pid} (${ph.key}) of box ${ph.box} from the phone, but Drive never got it`);
        else if (ph.box && !linkedOwn(ph.key, ph.box)) F('no-loss', 'purge-erased-unlinked', `the purge erased photo ${ph.pid} (${ph.key}) of box ${ph.box} from the phone; Drive has it, but no row of that box links it (its row: ${[...m.aliasOf(ph.box)].join(', ')})`);
      }
      else F('two-tap', 'photo-removed', `photo ${ph.pid} (${ph.key}) of box ${ph.box || '(waiting)'} is gone from the phone without a confirmed second tap (last tap ${m.tapText()})`);
      ph.state = 'gone'; continue;
    }
    if (!ph.pid) { ph.pid = rec.id; m.byPid.set(rec.id, ph); claimed.add(rec.id); ph.box = rec.box; ph.state = 'stored'; }
    if (!rec.size) F('no-loss', 'photo-bytes-gone', `photo ${ph.pid} (${ph.key}) is listed on the phone but its picture is empty`);
    if (rec.box !== ph.box) {
      if (m.auth.movePhoto || (!ph.box && (m.sortTapped || m.auth.sort)) || (box && box.gone) || ph.box === undefined) { if (m.auth.movePhoto && ph.box && rec.box) { ph.prevBox = ph.box; ph.movedStep = step; m.moved.add(ph.key); } ph.box = rec.box; }
      else { F('no-loss', 'photo-changed-box', `photo ${ph.pid} (${ph.key}) was in box ${ph.box || '(waiting)'} and is now in ${rec.box || '(waiting)'}, though nobody moved it (last tap ${m.tapText()})`); ph.box = rec.box; }
    }
    if (rec.box) { const bx = boxById.get(rec.box); if (!bx) F('no-loss', 'photo-of-no-box', `photo ${ph.pid} (${ph.key}) belongs to box ${rec.box}, which does not exist`); else if (!bx.photos.includes(rec.id)) F('no-loss', 'photo-not-in-its-box', `photo ${ph.pid} (${ph.key}) says it belongs to box ${rec.box}, but that box does not list it: it shows nowhere`); }
  }
  if (m.auth.sort) m.sortTapped = true;
  m.judgePhotos();
  for (const v of m.pending.splice(0)) F(v.inv, v.sig.slice(v.inv.length + 1), v.detail);
  // QUICK CAM: every shot the counter showed is a photo in storage (or the camera said it was not saved)
  if (dom.cam.open && prev && prev.dom.cam.open && did && did.kind === 'tap' && did.d.id === 'shutter') {
    ev('no-loss');
    const dn = (+dom.cam.count || 0) - (+prev.dom.cam.count || 0), ds = snap.photos.length - prev.snap.photos.length;
    if (dn > 0 && ds < dn && !/NOT saved/.test(dom.cam.msg)) F('no-loss', 'shot-not-stored', `the camera counted ${dn} more photo(s) but storage has ${ds} more, and the camera did not say one was lost`);
  }

  // ---- errors
  ev('errors');
  const errs = sess.t.errs.slice(sess.errSeen).filter(e => !/^console: Failed to load resource/.test(e)); sess.errSeen = sess.t.errs.length;
  if (errs.length) F('errors', 'page-error', errs.slice(0, 3).join(' | ').slice(0, 500) + ` (last tap ${m.tapText()})`);
  const odd = sess.dialogs.filter(d => d.step === step && d.type !== 'confirm' && d.type !== 'beforeunload');
  if (odd.length) F('errors', 'unexpected-dialog', `${odd[0].type}: ${odd[0].text}`);
  if (dom.html) F('errors', 'typed-text-became-html', 'text typed into a field was put on the page as HTML');

  // ---- states the cards show (counted: the world must reach them) and the app's own (for the report only)
  for (const c of dom.cards) { const s = M.cardState(c); if (s) { const k = s + ':' + c.id; if (!m.stateSeen[k]) { m.stateSeen[k] = 1; sess.count.states[s] = (sess.count.states[s] || 0) + 1; } } }
  for (const b of snap.boxes) if (b.rowState) { const k = b.rowState + ':' + b.id; if (!m.rowStateSeen[k]) { m.rowStateSeen[k] = 1; sess.count.rowStates[b.rowState] = (sess.count.rowStates[b.rowState] || 0) + 1; } }
  if (dom.send.mode === 'check') sess.count.states['bar:check'] = (sess.count.states['bar:check'] || 0) + 1;

  // ---- linked: a card that says its photos are linked in AV–BJ has them linked in its own row (TRUTH)
  if (w.kind === 'gs' && w.idsOn() && !v39) for (const c of dom.cards) {
    if (!c.linked || !/photos linked in AV–BJ/.test(c.linked) || /not saved to Drive|more in the Drive photo folder|previous app version/.test(c.linked)) continue;
    const sb = boxById.get(c.id); if (!sb || sb.photos.length > 15) continue;
    const keys = sb.photos.map(pid => (m.byPid.get(pid) || {}).key).filter(Boolean);
    if (!keys.length) continue;
    ev('linked');
    const al = [...m.aliasOf(c.id)], miss = keys.filter(k => !linkedOwn(k, c.id) && !al.some(a => m.everLinked.has(a + '|' + k)));
    if (miss.length) F('linked', 'says-linked', `card ${c.id} (${c.who}) says “${c.linked.slice(0, 90)}”, but ${miss.length} of its ${keys.length} photos (${miss.slice(0, 3).join(', ')}) are linked in no row of that box (${[...m.aliasOf(c.id)].join(', ')})`);
  }

  // ---- typed (a blank typed on a card in the sheet never erases a cell: the row's value comes back)
  // (a card bound to its row shows the row's cells once what was typed is in the sheet: a value the box's own row holds
  // now — the row carrying its code, or the row that is the box's by the TRUTH — came from the sheet, not from nowhere)
  const COL = { customer: 0, tracking: 1, weight: 3, shipper: 4, contents: 6 };
  const key = (f, v) => COL[f] + '|' + (f === 'contents' ? M.canon(v) : M.alnum(v));
  // (and only once what was typed had reached the sheet: written by Send or Update into the box's row)
  const sent = t => [...m.aliasOf(t.box)].some(b => (m.wrote.get(b) || new Set()).has(key(t.field, t.norm)));
  const fromRow = (box, f, v) => { if (w.kind !== 'gs' || COL[f] == null) return false; const al = m.aliasOf(box); return [MAIN, MARC].some(tab => w.rowsOf(tab).some(x => (al.has(M.ownerId(w.owner(x.obj))) || (x.bk && al.has(M.idPart(x.bk)))) && (f === 'contents' ? M.canon(x.ag[6]) === M.canon(v) : M.alnum(x.ag[COL[f]]) === M.alnum(v)))); };
  if (!v39) for (const t of m.typed.values()) {
    if (t.state === 'typing' && m.now - t.at >= 750) t.state = 'due';
    const sb = boxById.get(t.box); if (!sb) continue;
    const card = dom.cards.find(c => c.id === t.box);
    if (card && card.fields[t.field] != null) { ev('typed'); const v = card.fields[t.field]; if (!M.same(t.field, v, t.raw) && !M.same(t.field, v, t.norm)) { if ((sent(t) || t.norm === '') && fromRow(t.box, t.field, v)) { m.typed.delete(t.box + '|' + t.field); continue; } F('typed', 'changed-on-screen', `box ${t.box}: ${JSON.stringify(t.raw.slice(0, 80))} was typed into ${t.field} at step ${t.step}; the field now shows ${JSON.stringify(String(v).slice(0, 80))}`); m.typed.delete(t.box + '|' + t.field); continue; } }
    if (t.state === 'due') { ev('typed'); const sv = t.field === 'note' ? sb.note : (sb.row || {})[t.field]; if (!M.same(t.field, sv, t.norm) && (sent(t) || t.norm === '') && fromRow(t.box, t.field, sv)) { m.typed.delete(t.box + '|' + t.field); continue; } if (!M.same(t.field, sv, t.norm)) { F('typed', t.flushed ? 'lost-in-reload' : 'not-saved', `box ${t.box}: ${JSON.stringify(t.raw.slice(0, 80))} was typed into ${t.field} at step ${t.step}${t.flushed ? ' just before a reload' : ''}; storage holds ${JSON.stringify(String(sv).slice(0, 80))} (expected ${JSON.stringify(t.norm.slice(0, 80))})`); m.typed.delete(t.box + '|' + t.field); } }
  }
  if (!v39 && m.focus && did && (['wait', 'rotate', 'net', 'hold', 'release', 'event', 'dialog', 'world'].includes(did.kind) || (did.kind === 'type' && did.then !== 'tab'))) {
    ev('typed');
    const f = dom.focus, ok = f && (m.focus.id ? f.id === m.focus.id : f.card === m.focus.box && f.field === m.focus.field);
    if (!ok) F('typed', 'focus-lost', `the operator was typing into ${m.focus.field} of box ${m.focus.box} and did nothing else, but the field lost the focus (now on ${f ? (f.id || f.field || f.act || 'another control') + (f.card ? ' of ' + f.card : '') : 'nothing'}): the keyboard closes mid-word`);
    else if (f.value !== m.focus.raw) F('typed', 'changed-while-typing', `the field being typed in (${m.focus.field} of box ${m.focus.box}) changed under the cursor: ${JSON.stringify(m.focus.raw.slice(0, 60))} became ${JSON.stringify(f.value.slice(0, 60))}`);
  }
  if (!v39 && sess.search != null) { ev('typed'); if (dom.search !== sess.search) F('typed', 'search-lost', `the search box held ${JSON.stringify(sess.search)} and now shows ${JSON.stringify(dom.search)}`); }
  if (!v39 && prev) for (const c of dom.cards) for (const [f, v] of Object.entries(c.fields)) {
    if (typeof v !== 'string' || v.length < 8) continue;
    const pc = prev.dom.cards.find(x => x.id === c.id), own = m.typed.get(c.id + '|' + f);
    if (!pc || pc.fields[f] == null || pc.fields[f] === v || (own && (M.same(f, v, own.raw) || M.same(f, v, own.norm)))) continue;
    ev('typed');
    const from = [...m.typed.values()].find(t => t.box !== c.id && t.field === f && (t.raw === v || t.norm === v));
    const inSheet = w.kind === 'gs' ? [MAIN, MARC].some(tab => w.rowsOf(tab).some(x => x.ag.some(a => M.alnum(a) && M.alnum(a) === M.alnum(v)))) : false;
    if (from && !inSheet) F('typed', 'moved-to-another-card', `${JSON.stringify(v.slice(0, 60))}, typed into ${f} of box ${from.box}, now shows in ${f} of box ${c.id}`);
  }

  // ---- reload: memory is storage
  for (const b of mem) {
    ev('reload');
    const sb = boxById.get(b.id);
    if (!sb) { F('reload', 'box-only-in-memory', `box ${b.id} (#${b.seq}) is on screen but not in storage: a restart loses it`); continue; }
    for (const f of ['customer', 'tracking', 'weight', 'shipper', 'contents', 'invoice']) if (String((b.row || {})[f] == null ? '' : b.row[f]) !== String((sb.row || {})[f] == null ? '' : sb.row[f])) F('reload', 'memory-not-saved', `box ${b.id} (#${b.seq}): ${f} is ${JSON.stringify(String((b.row || {})[f]).slice(0, 60))} in the app but ${JSON.stringify(String((sb.row || {})[f]).slice(0, 60))} in storage, with nothing left to save: a restart loses it`);
    if (b.note !== sb.note) F('reload', 'memory-not-saved', `box ${b.id} (#${b.seq}): its note is ${JSON.stringify(b.note.slice(0, 60))} in the app but ${JSON.stringify(sb.note.slice(0, 60))} in storage`);
    if (b.photos.join() !== sb.photos.join()) F('reload', 'memory-not-saved', `box ${b.id} (#${b.seq}) lists ${b.photos.length} photos in the app but ${sb.photos.length} in storage`);
    if ((b.sheetRow || null) !== (sb.sheetRow || null)) F('reload', 'memory-not-saved', `box ${b.id} (#${b.seq}) is at sheet row ${b.sheetRow} in the app but ${sb.sheetRow} in storage`);
  }
  for (const sb of snap.boxes) if (!mem.some(b => b.id === sb.id)) F('reload', 'box-only-in-storage', `box ${sb.id} (#${sb.seq}) is in storage but not in the app: it comes back at the next start`);

  // ---- layout (app v40 only: v39's screen is as it is on the phones today)
  if (!v39) {
    ev('layout');
    const at = `at ${dom.vw}×${dom.vh}`, lw = dom.longWord ? ':long-word' : '';      // (a word of 30+ characters is on screen: it cannot wrap)
    if (dom.sw > dom.vw + 1) F('layout', 'page-wider-than-screen' + lw, `the page is ${dom.sw} px wide on a ${dom.vw} px screen ${at}: ${(dom.wide || []).join('; ')}${/#notice/.test((dom.wide || []).join()) ? ' — notice: ' + JSON.stringify(dom.notice.slice(0, 200)) : ''}`);
    if (dom.small.length) F('layout', 'control-too-small:' + dom.small[0].replace(/ \d.*$/, '').replace(/[^A-Za-z0-9#]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 30), `${at}: ${dom.small.join('; ')} (the sizes the owner asked for: bar and main card action 52 px, + Camera / Print 48, the rest 44; Send at least 40% of the bar)`);
    if (dom.scrollX > 1) F('layout', 'page-scrolled-sideways', `the page is scrolled ${dom.scrollX} px sideways ${at}`);
    if (dom.off.length) F('layout', 'control-sticks-out:' + dom.off[0].replace(/ x=.*$/, '').replace(/[^A-Za-z0-9#]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 30) + lw, `${at}: ${dom.off.join('; ')}`);
    if (dom.cut.length) F('layout', 'words-cut-off:' + (/adopt|#plan/.test(dom.cut[0]) ? 'repeat-bar' : dom.cut[0].replace(/ \(.*$/, '').replace(/[^A-Za-z0-9#]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 24)) + lw, `${at}: ${dom.cut.join('; ')}`);
    const offScreen = c => c.r.x < -1 || c.r.r > dom.vw + 1 || c.r.y < -1 || c.r.b > dom.vh + 1;
    if (!dom.layers.length) {
      if (dom.barRect.h > dom.vh + 1) F('layout', 'bar-taller-than-screen' + (dom.plan ? ':repeat-bar' : ''), `the bottom bar is ${Math.round(dom.barRect.h)} px tall on a ${dom.vh} px screen ${at}: its top ${Math.round(dom.barRect.h - dom.vh)} px can't be reached${dom.plan ? ' (the repeat panel: ' + JSON.stringify(dom.planText.slice(0, 120)) + ')' : ''}`);
      for (const c of dom.bar) { if (offScreen(c)) F('layout', 'bar-control-off-screen' + (dom.plan ? ':repeat-bar' : '') + lw, `${c.name} of the bottom bar is off the screen ${at} (x ${Math.round(c.r.x)}..${Math.round(c.r.r)}, y ${Math.round(c.r.y)}..${Math.round(c.r.b)})`); else if (!c.hit) F('layout', 'bar-control-covered', `${c.name} of the bottom bar is covered by ${c.by} ${at}`); }
      for (let i = 0; i < dom.bar.length; i++) for (let j = i + 1; j < dom.bar.length; j++) { const a = dom.bar[i].r, b = dom.bar[j].r; if (a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1) F('layout', 'bar-controls-overlap', `${dom.bar[i].name} overlaps ${dom.bar[j].name} ${at}`); }
      if (dom.pad + 1 < dom.barRect.h && dom.barRect.h <= dom.vh) { await sleep(120); dom = cur.dom = await page.evaluate(M.GATHER); if (dom.pad + 1 < dom.barRect.h) F('layout', 'last-card-under-bar', `the bottom bar is ${Math.round(dom.barRect.h)} px tall but the page leaves ${dom.pad} px for it ${at}: the last card hides under it`); }
    } else {
      if (dom.topSw > dom.topCw + 1) F('layout', 'sheet-wider-than-screen:' + dom.layers[0] + lw, `${dom.layers[0]} is ${dom.topSw} px wide on ${dom.topCw} px ${at}`);
      for (const c of dom.topCtl || []) { if (offScreen(c) && dom.layers[0] !== 'settings') F('layout', 'sheet-control-off-screen:' + dom.layers[0] + lw, `${c.name} of ${dom.layers[0]} is off the screen ${at} (x ${Math.round(c.r.x)}..${Math.round(c.r.r)}, y ${Math.round(c.r.y)}..${Math.round(c.r.b)})`); else if (!c.hit && dom.layers[0] !== 'settings') F('layout', 'sheet-control-covered', `${c.name} of ${dom.layers[0]} is covered by ${c.by} ${at}`); }
    }
  }

  // ---- busy: nothing on its way, so nothing may stay "working" (but for a timer, and not for long)
  if (w.busy() === 0 && !w.held.length) {
    ev('busy');
    for (const k of ['busy', 'sending', 'saving', 'ending', 'printing', 'sync', 'sorting']) {
      if (!p[k]) { delete sess.busySince[k]; continue; }
      if (sess.busySince[k] == null) sess.busySince[k] = m.now;
      else if (m.now - sess.busySince[k] > 90000) F('busy', 'stuck:' + k, `${k} has been set for ${Math.round((m.now - sess.busySince[k]) / 1000)} s with no request on its way and none held: the app stays locked`);
    }
    if (!p.busy && !p.sending && !p.plan) { sess.lastIdleSeq = w.seq; if (!p.sendAfter && !p.active && !p.readQ) m.sendAll = false; m.updOk = false; m.autoGrace = false; }
    if (!p.printing) { m.printOk = false; m.printGrace = false; }
  } else sess.busySince = {};

  // ---- settings
  if (!v39) {
    ev('settings');
    if (p.autoSend !== m.settings.setAutoSend) F('settings', 'auto-send-switched-by-itself', `auto-send is ${p.autoSend ? 'on' : 'off'} in the app, but the operator last set it ${m.settings.setAutoSend ? 'on' : 'off'}`);
    if (p.autoPrint !== m.settings.setAutoPrint) F('settings', 'auto-print-switched-by-itself', `auto-print is ${p.autoPrint ? 'on' : 'off'} in the app, but the operator last set it ${m.settings.setAutoPrint ? 'on' : 'off'}`);
    if (dom.settings.open) {
      for (const [id, v] of Object.entries(m.settings)) { ev('settings'); if (dom.settings.checks[id] !== v) F('settings', 'switch-shows-wrong', `Settings shows ${id} ${dom.settings.checks[id] ? 'on' : 'off'}, but the operator last set it ${v ? 'on' : 'off'}`); }
      if (dom.settings.apN !== String(m.apN)) F('settings', 'labels-per-box', `Settings shows ${dom.settings.apN} labels per box; the operator set ${m.apN}`);
    }
  }

  // ---- tap-effect
  if (!v39 && did && did.kind === 'tap' && prev && !did.key && !did.race) effect(sess, did.d, prev, cur, ev, F);
  if (!dom.lb.open) m.lbArmed = false;
  m.inProgress = dom.cur.shown && dom.cur.box ? dom.cur.box : m.inProgress && boxById.has(m.inProgress) && p.cur === m.inProgress ? m.inProgress : null;
  sess.prev = cur;
}
function effect(sess, d, prev, cur, ev, F) {
  const m = sess.model, w = sess.world, card = cur.dom.cards.find(c => c.id === d.card), pcard = prev.dom.cards.find(c => c.id === d.card);
  const read = w.log.some(e => e.step === sess.step && e.op === 'claude'), calm = w.net === 'on' && !w.hold && !w.held.length;
  const said = () => !!cur.dom.notice || cur.dom.plan;
  if (d.act === 'toggle' && card) { ev('tap-effect'); if (card.expanded === d.expanded) F('tap-effect', 'card-toggle', `a tap on card ${d.card} (${card.who}) did not ${d.expanded ? 'close' : 'open'} it`); }
  else if (d.id === 'gearBtn') { ev('tap-effect'); if (!cur.dom.settings.open) F('tap-effect', 'settings-open', 'a tap on Settings did not open it'); }
  else if (d.id === 'setBack' || d.id === 'setClose') { ev('tap-effect'); if (cur.dom.settings.open) F('tap-effect', 'settings-close', `a tap on ${d.text} did not close Settings`); }
  else if (d.act === 'del' && card && card.expanded) { ev('tap-effect'); if (!card.confirm) F('tap-effect', 'delete-confirm', `a tap on Delete box (card ${d.card}) did not ask to confirm`); }
  else if (d.act === 'del-no' && card) { ev('tap-effect'); if (card.confirm) F('tap-effect', 'delete-keep', `a tap on Keep (card ${d.card}) left the delete question open`); }
  else if (d.act === 'inv' && card && card.expanded && !read) { ev('tap-effect'); if (card.inv === d.cls) F('tap-effect', 'invoice-toggle', `a tap on the invoice button of card ${d.card} changed nothing`); }
  else if (d.filter) { const a = cur.dom.chips.find(c => c.key === d.filter); if (a) { ev('tap-effect'); if (a.on === /\bactive\b/.test(d.cls)) F('tap-effect', 'filter-chip', `a tap on the "${d.text}" chip did not switch the filter`); } }
  else if (d.photo && !prev.dom.lb.open) { ev('tap-effect'); if (!cur.dom.lb.open) F('tap-effect', 'photo-viewer', `a tap on a photo (${d.photo}) did not open the photo viewer`); }
  else if (d.id === 'lbClose') { ev('tap-effect'); if (cur.dom.lb.open) F('tap-effect', 'photo-viewer-close', 'a tap on Close left the photo viewer open'); }
  else if (d.act === 'print' || d.act === 'printn') { ev('tap-effect'); if (!cur.dom.pp.open) F('tap-effect', 'print-prompt', `a tap on ${d.text} (card ${d.card}) did not open the print pop-up`); }
  else if (d.id === 'ppCancel') { ev('tap-effect'); if (cur.dom.pp.open) F('tap-effect', 'print-cancel', 'a tap on Cancel left the print pop-up open'); }
  else if ((d.id === 'ppPlus' || d.id === 'ppMinus') && prev.dom.pp.open && cur.dom.pp.open && /^\d+$/.test(prev.dom.pp.n)) { ev('tap-effect'); const want = Math.min(99, Math.max(1, +prev.dom.pp.n + (d.id === 'ppPlus' ? 1 : -1))); if (+cur.dom.pp.n !== want) F('tap-effect', 'print-count', `the print count was ${prev.dom.pp.n}; a tap on ${d.id === 'ppPlus' ? '+' : '−'} made it ${cur.dom.pp.n}`); }
  else if (d.id === 'paceBtn') { ev('tap-effect'); if (!cur.dom.pace) F('tap-effect', 'work-meter', 'a tap on the work meter did not open its details'); }
  else if (d.id === 'paceClose') { ev('tap-effect'); if (cur.dom.pace) F('tap-effect', 'work-meter-close', 'a tap on Close left the work meter open'); }
  else if (d.type === 'checkbox' && d.id in m.settings && cur.dom.settings.open) { ev('tap-effect'); if (cur.dom.settings.checks[d.id] === d.checked) F('tap-effect', 'switch', `a tap on ${d.id} did not switch it`); }
  else if (d.act === 'ok' && d.status === 'Check' && card && !read) { ev('tap-effect'); if (card.status === 'Check') F('tap-effect', 'looks-good', `a tap on Looks good left card ${d.card} on Check`); }
  else if (d.act === 'lineqty' && card && pcard && !read && card.qty.length === pcard.qty.length && pcard.qty[+d.i] != null) { ev('tap-effect'); const want = String(Math.max(1, (+pcard.qty[+d.i] || 1) + (+d.d))); if (card.qty[+d.i] !== want) F('tap-effect', 'count-step', `card ${d.card}: the count of line ${+d.i + 1} was ${pcard.qty[+d.i]}; a tap on ${+d.d > 0 ? '+' : '−'} made it ${card.qty[+d.i]} (expected ${want})`); }
  else if (d.act === 'totals' && card && card.expanded && !read) { ev('tap-effect'); if (card.totals === d.text) F('tap-effect', 'totals-toggle', `a tap on "${d.text}" (card ${d.card}) changed nothing`); }
  else if (d.act === 'send1' && d.status === 'Ready' && calm && !cur.p.busy && !cur.p.active && !cur.p.readQ && !cur.p.sending) {
    ev('tap-effect');
    if (!m.rowsOf(d.card).length && !said() && (!card || card.status === 'Ready')) F('tap-effect', 'send-tap-lost', `a tap on “Send to sheet” of card ${d.card} sent nothing and said nothing: the box is still Ready and not in the sheet`);
  } else if (d.id === 'sendBtn' && d.mode === 'send' && calm && !cur.p.busy && !cur.p.active && !cur.p.readQ && !cur.p.sending) {
    ev('tap-effect');
    if (!w.log.some(e => e.step === sess.step && e.op === 'append') && !said() && cur.dom.send.mode === 'send' && cur.dom.send.text === d.text) F('tap-effect', 'send-tap-lost', `a tap on “${d.text}” sent nothing and said nothing`);
  } else if (d.id === 'sendBtn' && d.mode === 'check') {
    // "N boxes need checking — tap to see them": the list shows them, and one of them is on the screen
    ev('tap-effect');
    const chip = cur.dom.chips.find(c => c.key === 'needs');
    if (!chip || !chip.on) F('tap-effect', 'check-bar-filter', `a tap on “${d.text}” did not show only the boxes that need checking`);
    else if (!cur.dom.cards.some(c => (c.chips || []).some(x => /ROW|CONFIRM|CHECK THIS/.test(x)) && c.top < cur.dom.vh - cur.dom.barRect.h - 8 && c.bottom > 8)) F('tap-effect', 'check-bar-shows-nothing', `after a tap on “${d.text}” no box that needs checking is on the screen (between the top and the bottom bar)`);
  } else if (['still', 'notthis', 'keep', 'attach', 'attach-row', 'attach-hint', 'resend'].includes(d.act) && calm && !cur.p.busy && !(d.act === 'attach' && pcard && pcard.acts.includes('attach-close'))) {   // (Attach with its list already open: nothing new to show)
    // a new card button: something on the screen changes where the operator is looking (the card, the bar, a notice)
    ev('tap-effect');
    const same = card && pcard && card.panel === pcard.panel && card.muted === pcard.muted && card.status === pcard.status && JSON.stringify(card.chips) === JSON.stringify(pcard.chips) && JSON.stringify(card.acts) === JSON.stringify(pcard.acts);
    const asked = sess.dialogs.some(x => x.step === sess.step);
    if (same && !asked && cur.dom.notice === prev.dom.notice && cur.dom.send.text === prev.dom.send.text) F('tap-effect', 'state-button-dead:' + d.act, `a tap on “${d.text}” (card ${d.card}) changed nothing on the screen and asked nothing`);
  }
}

// (FUZZ_VERBOSE, on a violation: the sheet as the TRUTH knows it, and what the world did)
async function dumpWorld(sess) {
  const w = sess.world, m = sess.model;
  if (process.env.FUZZ_DUMP) console.log('  app: ' + await sess.t.ev(process.env.FUZZ_DUMP));
  for (const tab of [MAIN, MARC]) for (const x of w.rowsOf(tab)) console.log(`  ${tab.slice(0, 4)}!${x.r} ${M.ownerId(w.owner(x.obj)).padEnd(14)} ${x.sep ? '(separator ' + x.day + ')' : x.ag.slice(0, 4).join(' / ').slice(0, 70)} | ${x.day} | bk ${x.bk || '-'} | links ${x.links.map(id => w.fileKey(id)).join(' ')}`);
  console.log('  notes: ' + JSON.stringify(w.notes) + ' switches: ' + JSON.stringify(w.switches || []));
  console.log('  aliases: ' + JSON.stringify([...m.alias].map(([k, v]) => [k, [...v]])));
  console.log('  ever linked: ' + [...m.everLinked].join(' '));
  console.log('  requests: ' + w.log.slice(-40).map(e => `${e.n}:${e.op}@${e.step}${e.code ? '[' + e.code + ']' : ''}${e.out !== 'ok' ? '(' + e.out + ')' : ''}`).join(' '));
}
/* ================= one run ================= */
const short = op => { const o = Object.assign({}, op); for (const k of ['u', 'v', 'box']) if (typeof o[k] === 'number') o[k] = +o[k].toFixed(3); if (typeof o.text === 'string' && o.text.length > 30) o.text = o.text.slice(0, 27) + '…'; return JSON.stringify(o); };
async function run(seedN, ops, totals, quietRun, kind) {
  let sess = null, done = 0;
  const out = { violation: null, step: -1, error: null, steps: 0 };
  try {
    sess = await openSession(seedN, kind);
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i]; sess.step = i; sess.world.step = i; sess.model.stepStart(i); sess.seqAtStep = sess.world.seq;
      sess.count.ops[op.op] = (sess.count.ops[op.op] || 0) + 1;
      out.step = i;
      const t0 = Date.now(), did = await exec(sess, op), t1 = Date.now();
      await tick(sess, op.dt || 50);
      const t2 = Date.now();
      await check(sess, op, did);
      if (VERBOSE && !quietRun) console.log(`[${t1 - t0}+${t2 - t1}+${Date.now() - t2} ms]` + `  ${String(i).padStart(3)} ${short(op)} -> ${did ? did.kind + (did.what ? ' ' + did.what : '') + (did.d ? ' ' + (did.d.id ? '#' + did.d.id : did.d.act ? '[' + did.d.act + ']' : did.d.field ? '<' + did.d.field + '>' : did.d.tag) + (did.d.card ? '@' + did.d.card : '') + ' "' + String(did.d.text || '').slice(0, 30) + '"' : '') : 'nothing'}`);
      if (!did) sess.count.skip.noop = (sess.count.skip.noop || 0) + 1;
      done++;
    }
    out.step = ops.length; sess.step = ops.length; sess.world.step = ops.length; sess.model.stepStart(ops.length); sess.seqAtStep = sess.world.seq;
    if (sess.app === 'v39') await reloadAs(sess, 'v40');   // (the phone is updated again before the end)
    await drain(sess);                                   // every run ends with the network back and the app at rest
    await check(sess, { op: 'end' }, { kind: 'drain' });
  } catch (e) {
    if (e instanceof Violation && VERBOSE && sess && !quietRun) console.log(`  (failed at step ${out.step}: ${short(ops[out.step] || {})}; last tap ${sess.model ? sess.model.tapText() : '-'})`);
    if (e instanceof Violation && VERBOSE && sess && !quietRun) await dumpWorld(sess).catch(err => console.log('  (dump failed: ' + err.message + ')'));
    if (e instanceof Violation) out.violation = { invariant: e.inv, sig: e.sig, detail: e.detail };
    else out.error = e;
  } finally {
    out.steps = done;
    if (sess) {
      if (totals) for (const k of ['ops', 'inv', 'skip', 'ignored', 'states', 'rowStates', 'office']) for (const [a, n] of Object.entries(sess.count[k])) totals[k][a] = (totals[k][a] || 0) + n;
      if (totals) totals.switches += sess.world.switches ? sess.world.switches.length : 0;
      await closeSession(sess);
    }
  }
  return out;
}
// Delta debugging: chunks of the list are left out while the same invariant still breaks.
async function shrink(seedN, ops, v, budgetMs, kind) {
  const until = Date.now() + budgetMs; let cur = ops.slice(), runs = 0;
  const fails = async list => { runs++; const r = await run(seedN, list, null, true, kind); return r.violation && r.violation.invariant === v.invariant ? r : null; };
  let n = 2;
  while (cur.length >= 2 && Date.now() < until) {
    const size = Math.ceil(cur.length / n); let cut = false;
    for (let i = 0; i < cur.length && Date.now() < until; i += size) {
      const cand = cur.slice(0, i).concat(cur.slice(i + size));
      if (!cand.length) continue;
      const r = await fails(cand);
      if (r) { cur = cand.slice(0, Math.min(cand.length, r.step + 1)); n = Math.max(2, n - 1); cut = true; break; }
    }
    if (!cut) { if (size <= 1) break; n = Math.min(cur.length, n * 2); }
  }
  return { ops: cur, runs, complete: Date.now() < until };
}

(async () => {
  const totals = { ops: {}, inv: {}, skip: {}, ignored: {}, states: {}, rowStates: {}, office: {}, switches: 0 };
  const report = () => {
    console.log(`operations run: ${Object.entries(totals.ops).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}` + (Object.keys(totals.skip).length ? ` (no effect: ${Object.entries(totals.skip).map(([k, n]) => `${k} ${n}`).join(', ')})` : ''));
    if (Object.keys(totals.office).length || totals.switches) console.log(`world: ${Object.entries(totals.office).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}${totals.switches ? `, backend switches ${totals.switches}` : ''}`);
    console.log(`card states reached (shown): ${['OK', 'CHECK', 'GONE', 'DUP', 'OTHER LOG', 'LEGACY', 'typed', 'WAIT', 'bar:check'].map(k => `${k} ${totals.states[k] || 0}`).join(', ')}; app's own: ${Object.entries(totals.rowStates).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`);
    console.log(`invariants evaluated: ${INVARIANTS.map(k => `${k} ${totals.inv[k] || 0}`).join(', ')}`);
    if (Object.keys(totals.ignored).length) console.log(`skipped (FUZZ_SKIP): ${Object.entries(totals.ignored).map(([k, n]) => `${k} ×${n}`).join(', ')}`);
  };
  try {
    if (process.env.FUZZ_REPLAY) {
      // a file saved by this fuzzer (any version): its seed, its backend (the fake one when it does not say), its operations
      const saved = JSON.parse(fs.readFileSync(process.env.FUZZ_REPLAY, 'utf8')), kind = KINDS.includes(BACKEND) ? BACKEND : KINDS.includes(saved.backend) ? saved.backend : 'fake';
      const r = await run(saved.seed, saved.ops, totals, false, kind);
      report();
      if (r.error) throw r.error;
      if (r.violation) {
        console.log(`FAIL ${NAME} seed=${saved.seed} step=${r.step} ${r.violation.invariant} [${r.violation.sig}] ${r.violation.detail}`);
        if (SHRINK_MS) {                                     // FUZZ_SHRINK_MS with FUZZ_REPLAY: the saved list is shrunk further and saved again
          const failing = saved.ops.slice(0, r.step + 1), s = await shrink(saved.seed, failing, r.violation, SHRINK_MS, kind), again = await run(saved.seed, s.ops, null, true, kind);
          const same = !!again.violation && again.violation.invariant === r.violation.invariant, file = path.join(FOUND, `${KEY}-seed${saved.seed}-${r.violation.invariant}.json`);
          fs.mkdirSync(FOUND, { recursive: true });
          fs.writeFileSync(file, JSON.stringify(Object.assign({}, saved, { key: KEY, version: 2, backend: kind, skip: SKIP, violation: same ? again.violation : r.violation, shrunkFrom: failing.length, shrinkRuns: s.runs, shrinkComplete: s.complete, replaysTheSame: same, ops: s.ops }), null, 1));
          console.log(`minimal operation list (${s.ops.length} of ${failing.length}, ${s.runs} replays; replay ${same ? 'breaks the same invariant' : 'DID NOT break it again'}) saved to ${file}:`);
          for (const [k, op] of s.ops.entries()) console.log(`  ${k} ${short(op)}`);
        }
        process.exit(1);
      }
      console.log(`PASS ${NAME} replay of ${path.basename(process.env.FUZZ_REPLAY)} (backend ${kind}): ${saved.ops.length} operations, no violation`);
      process.exit(0);
    }
    for (const [i, seedN] of SEEDS.entries()) {
      const kind = backendFor(i, seedN), ops = genOps(seedN, STEPS, kind), r = await run(seedN, ops, totals, false, kind);
      if (r.error) throw r.error;
      if (!r.violation) { if (VERBOSE) console.log(`seed ${seedN} (${kind}): ${r.steps} operations, no violation`); continue; }
      const v = r.violation;
      console.log(`FAIL ${NAME} seed=${seedN} step=${r.step} ${v.invariant} [${v.sig}] (backend ${kind}) ${v.detail}`);
      report();
      const failing = ops.slice(0, Math.min(ops.length, r.step + 1));
      const budget = SHRINK_MS || Math.max(3000, 52000 - (Date.now() - STARTED));   // (the default run ends in under 60 s)
      const s = await shrink(seedN, failing, v, budget, kind);
      const again = await run(seedN, s.ops, null, true, kind);
      const same = !!again.violation && again.violation.invariant === v.invariant;
      const file = path.join(FOUND, `${KEY}-seed${seedN}-${v.invariant}.json`);
      fs.mkdirSync(FOUND, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ key: KEY, version: 2, seed: seedN, backend: kind, steps: STEPS, skip: SKIP, violation: same ? again.violation : v, firstSeenAtStep: r.step, shrunkFrom: failing.length, shrinkRuns: s.runs, shrinkComplete: s.complete, replaysTheSame: same, ops: s.ops }, null, 1));
      console.log(`minimal operation list (${s.ops.length} of ${failing.length}, ${s.runs} replays${s.complete ? '' : ', time ran out: may shrink further with FUZZ_SHRINK_MS'}; replay ${same ? 'breaks the same invariant' : 'DID NOT break it again: not deterministic'}) saved to ${file}:`);
      for (const [k, op] of s.ops.entries()) console.log(`  ${k} ${short(op)}`);
      if (same) console.log(`  -> ${again.violation.invariant} [${again.violation.sig}] ${again.violation.detail}`);
      process.exit(1);
    }
    report();
    console.log(`PASS ${NAME} ${SEEDS.length} seeds × ${STEPS} operations (${SEEDS.map((s, i) => backendFor(i, s)).join(', ')}), ${INVARIANTS.reduce((s, k) => s + (totals.inv[k] || 0), 0)} invariant checks, ${((Date.now() - STARTED) / 1000).toFixed(1)} s`);
    process.exit(0);
  } catch (e) {
    report();
    console.log(`FAIL ${NAME} harness error: ${e && e.stack || e}`);
    process.exit(2);
  }
})();
