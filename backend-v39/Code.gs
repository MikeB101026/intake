/**
 * 700 Islands Intake — backend v10 (Google Apps Script web app).
 *
 * v10: one log per person. A device is linked to a log (a tab): MAIN LOG (MBS) unless another one from the
 * Script property LOGS (default "MARC") is picked when it is linked; the main access code always writes to
 * MAIN LOG (MBS). append, dupes, dayRows, update and photos all work on the device's own tab; the watch list
 * is always read from the main tab. A repeat is looked for in EVERY log (with dupeInfo: which tab, row, name,
 * day), matching carrier barcode forms (FedEx 96…, USPS 420…) to the plain number, and is NEVER written — not by
 * append without checkDupes, not by update. A resent box (same id) whose first answer got lost gets its row back.
 * In another person's log, rows holding only the pre-filled PC COUNT 1 and NO INVOICE count as empty (the MARC
 * tab is prepared that way) and a row's day is the separator above it (its column H is pre-filled).
 * 3 DEC 2026: each label job says whose log asked for it (tag): MRK for a device of MARC, MBS for the main log;
 * the print helper puts it in the label's footer.
 * 9 DEC 2026, fast labels: a box's labels ride along in its Send (append: each row's print [{piece, copies}]) and are
 * queued the moment its repeat check has passed, before its row is written; a repeat never gets one, and a box sent
 * again (same id) never gets a second set (lbl:<box id>, 6 hours). The answer says which boxes are labeled. The print
 * helper's printWait / printTake / printPeek / printDone no longer wait for the script lock that a send holds while it
 * writes (per-job marks in the cache: taken pt:<job id>, printed pd:<job id>). Up to 400 labels wait (was 100); a box
 * whose set doesn't fit gets none (the answer says full: the app then says so instead of printing part of it).
 * doGet says labels: 1. ALL THREE deployments must run this same version (one label queue, one lock: see
 * backend-v39/DEPLOY.md); an older v10 next to it would cut the queue to 100 and ignore the marks.
 * 9 DEC 2026, faster sends (same answers, same rows, still v: 10):
 *  - Repeat check by Sheets' search (Script property SHEET_FIND = on; unset or off: as before). checkFinder(), run once
 *    from the editor, turns it on only after seeing the search find what a whole read finds on this sheet. The search only
 *    narrows: each log's same last 3,000 rows are searched, only the cells it finds are read, and every one is checked
 *    with dupKey_ exactly as before (see "Sheet search"). A key it can't express, or a search that fails: that log is
 *    read whole, as before.
 *  - One sheet opened per request (it was opened again for each log), its fixed settings read once per request.
 *  - dayRows: its photo links are read only for the rows it hands out. Its answer CAN be kept a few seconds per log and day
 *    (Script property DAY_CACHE: seconds; unset or 0 = off, the default), dropped at once by this backend's own writes
 *    (append, update, photos). Off by default: the app's Update sheet row writes back the cells dayRows gave it, so a
 *    kept answer could put an old value back over a hand edit (see DEPLOY.md before turning it on).
 *  - Step times of the last 150 requests (printer requests left out) kept 6 hours: run listSteps() from the editor. Times
 *    and request kinds only: no names, numbers, codes or error texts.
 *  - warm (the camera's rules pre-load) loads them for fast mode too, which the reads use (v40's "warm both modes"); a
 *    fast warm that fails never switches fast mode off. Its answer is as before.
 *
 * v9: an end-of-log row typed by hand without a tracking number is skipped, never written over.
 *
 * v8: same boxes on every device: dayRows also gives each row's photo files, photoGet hands one over
 * (only from the intake photo folder), so another device can open and re-read the box.
 *
 * v7: dayRows — every device can list all of a day's rows from the sheet, whichever device logged them.
 *
 * v6: faster labels. The print helper holds one request open (printWait) that answers the moment a
 * label is waiting, instead of asking every 5 seconds and then fetching it in a second request.
 *
 * v5: label printing. "Print label" in the app queues a job (printAdd); the print helper on the laptop
 * asks for waiting jobs (printPeek, a count only, then printTake) and confirms each one (printDone).
 *
 * v4: link another device without typing the access code. The new device asks for a 6-digit number
 * (pairStart, no code needed), shows it and waits (pairPoll); an already-linked device types the number
 * (pairApprove). The new device then gets its OWN access code, stored here only as a hash under
 * DEV_<id>, so one device can be unlinked without changing INTAKE_TOKEN. Numbers are single-use, live
 * 5 minutes, at most 10 are handed out per 10 minutes, and 5 wrong numbers lock linking for 15 minutes.
 *
 * v3: the app trusts "append" with checkDupes only from v3 or later, because an earlier v2 build
 * ignored checkDupes. Fast mode switches itself off for an hour if the account can't use it.
 *
 * Speed:
 *  - Sorting (label vs inside) runs on Claude Haiku 5.5: about a second per photo instead of several.
 *  - The long rules prompt is sent as a cached system block, so every read after the first skips re-reading it.
 *  - "warm" pre-loads that cache when the camera opens.
 *  - "append" can check for repeats and write the rows in ONE round trip (checkDupes: true).
 *
 * Script properties (Project Settings → Script properties):
 *   ANTHROPIC_API_KEY  your key from console.anthropic.com      (required)
 *   INTAKE_TOKEN       the access code the phone app uses        (required)
 *   MODEL              optional, default claude-opus-5-5   (reads labels and contents)
 *   FAST_MODEL         optional, default claude-haiku-5-5  (sorts photos)
 *   SPEED              optional, default "fast" = Opus fast mode (up to 2.5x faster replies, 2x the price);
 *                      set it to "normal" to switch fast mode off
 *   DEV_…              one per linked device (written by the app; delete one to unlink that device)
 *   LOGS               optional, default "MARC": other people's tabs a device can be linked to, '|' between
 *                      names. Setting it replaces the default list, so adding a person is "MARC|KEVIN".
 *   SHEET_FIND         on: the repeat check lets Sheets search column B (set by checkFinder(), run once from the
 *                      editor); unset or off: column B is read whole, as before
 *   DAY_CACHE          optional, default 0 (off): seconds a dayRows answer is kept (at most 30; see DEPLOY.md first)
 *
 * Update: paste this whole file over Code.gs → Save → Deploy → Manage deployments → ✏️ Edit the first
 *         → Version: New version → Deploy; then ✏️ Edit EACH of the other two → that same version → Deploy (all three
 *         share the label queue and the lock: backend-v39/DEPLOY.md). The /exec addresses stay the same.
 */

const DEFAULTS = {
  SHEET_ID: '1PiWEM-XXEGY2cjo2YBsydi0q5wU20NsSPRMRActFpwQ',
  TAB: 'MAIN LOG (MBS)',
  WATCH_RANGE: 'B9070:B9110',
  WATCH_START: '9070',
  NEXT_ROW: '8480',
  PHOTO_FOLDER_ID: '1LVsQwAzpHMGiKzrJL0Cw1Q-l9LkalZ-w',
  PHOTO_COL: '48',                                     // AV
  LOGS: 'MARC',                                        // other tabs a device can be linked to, '|' between names
};
const PROPS = PropertiesService.getScriptProperties();
// 9 DEC 2026 (faster sends): the settings that never change while a request runs are read once per request (reqReset_);
// NEXT_ROW and LAST_SEP are always read fresh (another send may have just moved them).
const FIXED_ = { SHEET_ID: 1, WATCH_START: 1, WATCH_RANGE: 1, PHOTO_COL: 1, PHOTO_FOLDER_ID: 1 };
let propV_ = {};
const prop = k => {
  if (FIXED_[k] && Object.prototype.hasOwnProperty.call(propV_, k)) return propV_[k];
  const v = PROPS.getProperty(k) || DEFAULTS[k] || '';
  if (FIXED_[k]) propV_[k] = v;
  return v;
};
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const VERSION = 10;

function doGet() { return out({ ok: true, app: '700 Islands Intake backend', v: VERSION, labels: 1 }); }

function doPost(e) {
  reqReset_();
  try {
    const req = JSON.parse(e.postData.contents);
    stepsOp_(req);
    // The label printer asks "anything waiting?" every few seconds; the answer is only a count.
    if (req.op === 'printPeek') return out(printPeek_());
    const token = PROPS.getProperty('INTAKE_TOKEN');
    if (!token) return out({ error: 'INTAKE_TOKEN is not set in the script’s Script properties.' });
    // Linking a new device needs no access code: it only gets one after a linked device types its number.
    if (req.op === 'pairStart') return out(pairStart_(req));
    if (req.op === 'pairPoll') return out(pairPoll_(req));
    const who = authed_(req.token, token);
    if (!who) return out({ error: 'Wrong access code.' });
    switch (req.op) {
      case 'pairApprove': return out(pairApprove_(req, who));
      case 'devices': { const t = tabOf_(who); return out({ devices: devices_(isMain_(t) ? '' : t), self: who.id, tab: t, mainTab: mainTab_() }); }
      case 'unlink': return out(unlink_(req, who));
      // The app's "Logs into tab" picker (1 DEC 2026): the logs a new device may be linked to, main first.
      case 'tabs': { const t = tabOf_(who); return out({ tabs: isMain_(t) ? logTabs_() : [t], tab: t, mainTab: mainTab_() }); }
      case 'setTab': return out(setTab_(req, who));
      case 'ping': return out({ ok: true, v: VERSION, model: model_(), fastModel: fastModel_(), tab: tabOf_(who), mainTab: mainTab_(), tabs: true, logs: logTabs_(), nextRow: +prop(key_('NEXT_ROW', tabOf_(who))), hasKey: !!PROPS.getProperty('ANTHROPIC_API_KEY') });
      case 'claude': return out(callClaude_(req));
      case 'warm': return out(warm_(req));
      case 'watch': return out({ names: watchList_() });
      case 'dupes': return out(findDupes_(req.trackings || [], who));
      case 'append': return out(appendRows_(req.rows || [], !!req.checkDupes, who, +req.cv || 0));
      case 'update': return out(updateRow_(req, who));
      case 'photos': return out(savePhotos_(req, who));
      case 'dayRows': return out(dayRows_(req, who));
      case 'photoGet': return out(photoGet_(req));
      case 'printAdd': return out(printAdd_(req, who));
      case 'printTake': return out(printTake_());
      case 'printWait': return out(printWait_(req));
      case 'printDone': return out(printDone_(req));
    }
    return out({ error: 'Unknown request.' });
  } catch (err) {
    return out({ error: String(err && err.message || err) });
  }
}
function out(o) { stepsKeep_(o); return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------------- Step times (9 DEC 2026, faster sends) ----------------
   Each request's time, and the time of its steps (tick_: the wait for the lock, the end of the log, the repeat check, the
   write …), kept in the script cache for 6 hours: the last STEPS_KEEP requests, the print helper's requests left out (it
   asks all the time). Run listSteps() from the editor to read them. Times, request kinds, counts and fixed step names
   only: never a name, tracking number, box id, code or error text (err: 1 says the request failed). The answer to the
   phone is not changed. Two requests ending at the same moment may drop one sample (no lock: never worth a wait).
   (Its editor function is not named after the word s-h-o-w: see pairStart_.) */
const STEPS_KEEP = 150;
const STEP_OPS_ = /^(pairStart|pairPoll|pairApprove|devices|unlink|tabs|setTab|ping|claude|warm|watch|dupes|append|update|photos|dayRows|photoGet|printAdd)$/;
let T_ = null, ssV_ = null, findV_ = null, findMode_ = null;
/** Everything kept for one request only, cleared as each request starts. */
function reqReset_() {
  propV_ = {}; mainTabV_ = null; logTabsV_ = null; ssV_ = null; findV_ = null;
  T_ = { t0: Date.now(), last: Date.now(), t: {}, x: {}, op: '', n: 0 };
}
function stepsOp_(req) {
  if (!T_ || !req) return;
  const op = String(req.op || '');
  T_.op = STEP_OPS_.test(op) ? op : /^print/.test(op) ? '' : 'other';
  T_.n = Array.isArray(req.rows) ? req.rows.length : Array.isArray(req.trackings) ? req.trackings.length : Array.isArray(req.photos) ? req.photos.length : 0;
}
/** The time since the last mark added to step k (a fixed name). */
function tick_(k) { if (!T_) return; const n = Date.now(); T_.t[k] = (T_.t[k] || 0) + n - T_.last; T_.last = n; }
/** A fixed fact about this request (find: on / off / whole / fell; hit: a kept dayRows answer). */
function stepNote_(k, v) { if (T_) T_.x[k] = v; }
function stepsKeep_(o) {
  if (!T_ || !T_.op) return;
  try {
    const c = cache_(), now = Date.now();
    let a = []; try { a = JSON.parse(c.get('STEPS') || '[]'); } catch (e) {}
    if (!Array.isArray(a)) a = [];
    const s = { at: new Date(now).toISOString().slice(11, 19), op: T_.op, n: T_.n, ms: now - T_.t0 };
    if (Object.keys(T_.t).length) s.t = Object.assign({}, T_.t, { rest: now - T_.last });
    if (Object.keys(T_.x).length) s.x = T_.x;
    if (o && o.error) s.err = 1;
    a.push(s);
    c.put('STEPS', JSON.stringify(a.slice(-STEPS_KEEP)), 21600);
  } catch (e) {}
  T_ = null;
}
/** Run from the editor (select listSteps → Run): the kept step times, oldest first, one line each (times in UTC). */
function listSteps() {
  let a = []; try { a = JSON.parse(cache_().get('STEPS') || '[]'); } catch (e) {}
  a.forEach(s => Logger.log(JSON.stringify(s)));
  return a;
}

/* ---------------- Access codes and linked devices ---------------- */
const PAIR_TTL = 300;                 // a link number lives 5 minutes
const PAIR_STARTS = 10;               // link numbers handed out per 10 minutes
const PAIR_BAD = 5;                   // wrong numbers before linking locks for 15 minutes
const hex_ = bytes => bytes.map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
const sha_ = s => hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
const rand_ = () => Utilities.getUuid().replace(/-/g, '');            // 122 random bits (SecureRandom)
const cache_ = () => CacheService.getScriptCache();                    // shared by all three deployments
// A fixed zone: reading the script's own time zone setting needs a Google permission the web app doesn't have.
const nowText_ = () => Utilities.formatDate(new Date(), 'America/New_York', 'd MMM yyyy HH:mm').toUpperCase();

/** The main access code → {id: ''}; a linked device's own code (dev_<id>_<secret>) → {id}; anything else → null. */
function authed_(given, token) {
  if (typeof given !== 'string' || !given) return null;
  if (given === token) return { id: '', log: '' };
  const m = given.match(/^dev_([0-9a-f]{12})_([0-9a-f]{64})$/);
  if (!m) return null;
  const rec = PROPS.getProperty('DEV_' + m[1]);
  if (!rec) return null;
  const r = JSON.parse(rec);
  return r.h === sha_(m[2]) ? { id: m[1], log: r.log || r.tab || '' } : null;   // log: the tab this device writes to ('' = main)
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('The backend is busy. Try again in a moment.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/** New device: get a 6-digit number for its screen, plus a private pair id only this device knows (used to poll).
 *  (Don't use the word s-h-o-w in comments here: Apps Script then asks for an extra UI permission and the web app stops.) */
function pairStart_(req) {
  return withLock_(() => {
    const c = cache_(), bucket = 'pairStarts:' + Math.floor(Date.now() / 600000);
    const n = +(c.get(bucket) || 0);
    if (n >= PAIR_STARTS) throw new Error('Too many link requests. Wait 10 minutes and try again.');
    c.put(bucket, String(n + 1), 600);
    let code = '';
    for (let i = 0; i < 20 && !code; i++) {
      const k = String(parseInt(rand_().slice(0, 12), 16) % 1000000).padStart(6, '0');
      if (!c.get('pair:' + k)) code = k;
    }
    if (!code) throw new Error('Couldn’t make a link number. Try again.');
    const id = rand_() + rand_();
    const name = String(req.name || '').replace(/[^\w .,()+\/-]/g, '').trim().slice(0, 40) || 'Unnamed device';
    c.put('pair:' + code, JSON.stringify({ id, name, state: 'wait', exp: Date.now() + PAIR_TTL * 1000 }), PAIR_TTL);
    c.put('pairId:' + id, code, PAIR_TTL);
    return { code, pairId: id, ttl: PAIR_TTL };
  });
}

/** New device, every few seconds: {state: 'wait' | 'gone'}, or once approved {state: 'ok', token} — given out once. */
function pairPoll_(req) {
  const id = String(req.pairId || '');
  if (!/^[0-9a-f]{64}$/.test(id)) return { state: 'gone' };
  const c = cache_(), code = c.get('pairId:' + id);
  if (!code) return { state: 'gone' };
  const p0 = JSON.parse(c.get('pair:' + code) || 'null');
  if (!p0 || p0.id !== id) return { state: 'gone' };
  if (p0.state !== 'ok') return { state: 'wait' };
  return withLock_(() => {
    const p = JSON.parse(c.get('pair:' + code) || 'null');
    if (!p || p.id !== id || p.state !== 'ok') return { state: 'gone' };
    c.removeAll(['pair:' + code, 'pairId:' + id]);                       // single use
    const devId = rand_().slice(0, 12), secret = rand_() + rand_();
    PROPS.setProperty('DEV_' + devId, JSON.stringify({ h: sha_(secret), name: p.name, at: nowText_(), by: p.by, log: p.log || '' }));
    return { state: 'ok', token: 'dev_' + devId + '_' + secret, name: p.name, log: p.log || mainTab_(), tab: p.log || mainTab_() };
  });
}

/** Linked device: approve the number shown on the new device. A device of the main log links into any log;
 *  a device of another person's log only into that log (its own). */
function pairApprove_(req, who) {
  const own = tabOf_(who);
  const log = String(req.log || req.tab || '').trim() || (isMain_(own) ? '' : own);   // the tab the new device will write to ("tab": the app's picker)
  if (log && logTabs_().indexOf(log) < 0) throw new Error('Unknown log "' + log + '".');
  if (!isMain_(own) && log !== own) throw new Error('This device can only link devices to ' + logName_(own) + '.');
  return withLock_(() => {
    const c = cache_(), bad = +(c.get('pairBad') || 0);
    if (bad >= PAIR_BAD) throw new Error('Too many wrong numbers. Linking is locked for 15 minutes.');
    const code = String(req.code || '').replace(/\D/g, '');
    const p = code.length === 6 ? JSON.parse(c.get('pair:' + code) || 'null') : null;
    if (!p || p.state !== 'wait' || p.exp < Date.now()) {
      c.put('pairBad', String(bad + 1), 900);
      throw new Error(bad + 1 >= PAIR_BAD ? 'Wrong number. Linking is now locked for 15 minutes.'
        : 'That number isn’t waiting to be linked (wrong, already used or expired). ' + (PAIR_BAD - bad - 1) + ' tries left.');
    }
    p.state = 'ok'; p.by = who.id || 'main'; p.log = log && !isMain_(log) ? log : '';
    const left = Math.max(120, Math.round((p.exp - Date.now()) / 1000));   // time for the new device to pick it up
    c.put('pair:' + code, JSON.stringify(p), left);
    c.put('pairId:' + p.id, code, left);
    return { ok: true, name: p.name, log: p.log || mainTab_(), tab: p.log || mainTab_() };
  });
}

/* ---------------- Label printing ----------------
   "Print label" in the app puts a job here; the print helper on the laptop (tools/print_agent.py) picks it
   up and prints the 700 Islands label on the D520. Jobs wait in the script cache for up to 6 hours. A job
   taken but not confirmed printed is handed out again after 2 minutes.
   9 DEC 2026 (fast labels): printQ is only ever rewritten under the script lock (printAdd_, a send's labels in
   appendRows_, a tidy that gets the lock at once), and every rewrite drops the jobs printed. The print helper's side
   never waits for that lock, which a send holds for its whole sheet write: a job handed out is marked pt:<job id> =
   {t, k: that request's own token} and a job printed pd:<job id>, a cache key each, so it never rewrites printQ.
   (No other lock: a web app has no document lock, and the cache has no atomic put-if-absent.) Trade-offs: two print
   requests at the same moment both mark a job and only the one whose token is still on it when it reads back hands
   it out; one that marked and read back entirely inside the other's gap between its look and its mark would hand it
   out too, which needs that request to stall for longer than two cache calls, and only the helper's own overlapping
   requests can race at all. A pd mark the cache evicts before the next tidy prints that label once more.
   The cache keeps at most 1000 items (over that it drops the ones nearest their end: link numbers first), so the marks
   don't pile up: pt lives 10 minutes (only its last 2 count), and a job's marks are removed once it has been out of
   printQ for a minute, at a later rewrite (a take may still hold the printQ it read before: they must stay until then). */
const PRINT_TTL = 21600;
const PRINT_MAX = 400;                                       // labels waiting at most (one box can have 99); was 100
const PRINT_AGAIN = 120000;                                  // taken, never confirmed: handed out again after 2 minutes
const PRINT_TOOK = 600;                                      // a pt mark lives 10 minutes
const PRINT_GONE = 60000;                                    // a job's marks go 1 minute after it left printQ (printGone)
const printQ_ = c => JSON.parse(c.get('printQ') || '[]');
/** The initials in a label's footer, by the log of the device that asked for it (3 DEC 2026: Marc's labels say MRK).
 *  A log not listed here prints MBS, like every label before. */
const LABEL_TAGS = { MARC: 'MRK' };
const labelTag_ = tab => Object.prototype.hasOwnProperty.call(LABEL_TAGS, tab) ? LABEL_TAGS[tab] : 'MBS';
/** The jobs' marks in one read: pt:<id> (taken) and pd:<id> (printed). */
function printMarks_(c, q) { const k = []; q.forEach(j => k.push('pt:' + j.id, 'pd:' + j.id)); return k.length ? c.getAll(k) : {}; }
/** Waiting: not printed, and not handed out in the last 2 minutes (pt, or j.taken written by v10 before the switch). */
function printWaiting_(j, m, now) {
  if (m['pd:' + j.id]) return false;
  let t = +j.taken || 0;
  try { t = Math.max(t, +JSON.parse(m['pt:' + j.id] || '{}').t || 0); } catch (e) {}
  return now - t > PRINT_AGAIN;
}
const printOut_ = j => ({ id: j.id, name: j.name, piece: j.piece, copies: j.copies, at: j.at, tag: j.tag || 'MBS' });   // a job queued before tags: MBS
const printOnline_ = c => Date.now() - (+(c.get('printSeen') || 0)) < 60000;
/** printQ rewritten, ONLY under the script lock: printed jobs leave, sets (one box's labels each, all or none) go in
 *  while they fit. Over PRINT_MAX, the oldest jobs handed out but not confirmed go first; a waiting job is never
 *  dropped: a set that would need that is not queued, and the caller says so. → {fit: [indexes of the sets queued], n} */
function printPut_(c, sets) {
  const now = Date.now(), had = c.getAll(['printQ', 'printGone']), q = JSON.parse(had.printQ || '[]'), m = printMarks_(c, q), fit = [];
  const fits = l => l.length <= PRINT_MAX && JSON.stringify(l).length < 95000;   // (a cache value holds 100 KB)
  let keep = q.filter(j => !m['pd:' + j.id]);
  sets.forEach((s, i) => {
    const old = keep.filter(j => !printWaiting_(j, m, now)), gone = old.splice(0, Math.max(0, keep.length + s.length - PRINT_MAX));
    let next = keep.filter(j => gone.indexOf(j) < 0).concat(s);
    while (!fits(next) && old.length) { const j = old.shift(); next = next.filter(x => x !== j); }   // (over 95 KB: one by one)
    if (fits(next)) { keep = next; fit.push(i); }
  });
  if (fit.length || keep.length !== q.length) c.put('printQ', JSON.stringify(keep), PRINT_TTL);
  printForget_(c, had.printGone, q.filter(j => keep.indexOf(j) < 0), now);
  return { fit, n: keep.length };
}
/** The marks of jobs out of printQ for a minute removed (see above); left: the jobs this rewrite took out. printGone:
 *  [[job id, when it left]], the newest 1500. */
function printForget_(c, was, left, now) {
  let gone = [];
  try { gone = JSON.parse(was || '[]'); } catch (e) {}
  const old = gone.filter(g => now - g[1] >= PRINT_GONE), keep = gone.filter(g => now - g[1] < PRINT_GONE).concat(left.map(j => [j.id, now])).slice(-1500);
  if (old.length) c.removeAll([].concat(...old.map(g => ['pt:' + g[0], 'pd:' + g[0]])));
  if (old.length || left.length) c.put('printGone', JSON.stringify(keep), PRINT_TTL);
}
/** Printed jobs out of printQ, only if the script lock is free this instant (never waits: a send may be writing). */
function printTidy_(c) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return false;
  try { printPut_(c, []); return true; } finally { lock.releaseLock(); }
}
function printPeek_() {
  const c = cache_(), now = Date.now(), q = printQ_(c), m = printMarks_(c, q);
  c.put('printSeen', String(now), PRINT_TTL);
  return { n: q.filter(j => printWaiting_(j, m, now)).length };
}
function printAdd_(req, who) {
  const name = String(req.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw new Error('No customer name to print.');
  const piece = String(req.piece || '').replace(/[^0-9 \/]/g, '').trim().slice(0, 12) || '1 / 1';
  const copies = Math.min(5, Math.max(1, parseInt(req.copies, 10) || 1));
  const tag = labelTag_(tabOf_(who));                        // whose label: MBS (main log) or MRK (Marc's)
  return withLock_(() => {                                   // (phones still send these 4 at a time: printQ under the lock)
    const c = cache_(), job = { id: rand_().slice(0, 16), name, piece, copies, tag, at: Date.now() };
    const r = printPut_(c, [[job]]);
    if (!r.fit.length) throw new Error('Too many labels are waiting for the label printer on the laptop. Start it, then print this label again.');
    return { ok: true, id: job.id, waiting: r.n, printerOnline: printOnline_(c) };
  });
}
/** The waiting jobs, marked handed out to this request (no lock, see above) → {jobs: the ones it got, done: how many
 *  printed jobs printQ still holds}. */
function printClaim_(c) {
  const now = Date.now(), q = printQ_(c);
  if (!q.length) return { jobs: [], done: 0 };
  const m = printMarks_(c, q), want = q.filter(j => printWaiting_(j, m, now)), done = q.filter(j => m['pd:' + j.id]).length;
  if (!want.length) return { jobs: [], done };
  const k = rand_(), mine = {};
  want.forEach(j => { mine['pt:' + j.id] = JSON.stringify({ t: now, k }); });
  c.putAll(mine, PRINT_TOOK);
  const back = c.getAll(Object.keys(mine));                  // a job another request marked after this one is that one's
  return { jobs: want.filter(j => { try { return JSON.parse(back['pt:' + j.id]).k === k; } catch (e) { return false; } }), done };
}
function printTake_() {
  const c = cache_(), r = printClaim_(c);
  c.put('printSeen', String(Date.now()), PRINT_TTL);
  return { jobs: r.jobs.map(printOut_) };
}
/** Label printer, v6: one request that waits up to ~20 s and answers the moment a label is waiting
 *  (instead of asking every few seconds), so a label starts printing right after "Print" is tapped.
 *  9 DEC 2026: it never waits for the script lock (a send's write), and looks every 0.25 s (was 0.4). */
function printWait_(req) {
  const c = cache_(), until = Date.now() + Math.min(25, Math.max(1, +req.wait || 20)) * 1000;
  c.put('printSeen', String(Date.now()), PRINT_TTL);
  let tidied = 0;
  while (Date.now() < until) {
    const r = printClaim_(c);
    if (r.jobs.length) { c.put('printSeen', String(Date.now()), PRINT_TTL); return { jobs: r.jobs.map(printOut_) }; }
    if (r.done && Date.now() - tidied > 1000) { tidied = Date.now(); printTidy_(c); }   // printed jobs a send's lock kept in printQ
    Utilities.sleep(250);
  }
  return { jobs: [] };
}
/** 9 DEC 2026: marked printed at once (pd); out of printQ now if no send is writing, else at the next rewrite. */
function printDone_(req) {
  const ids = (Array.isArray(req.ids) ? req.ids : []).map(String).filter(id => id && id.length <= 64).slice(0, 1000), c = cache_(), done = {};
  ids.forEach(id => { done['pd:' + id] = '1'; });
  if (ids.length) c.putAll(done, PRINT_TTL);
  printTidy_(c);
  return { ok: true };
}

/** Linked devices; only: just the devices of that log (a device of another person's log sees only its own log's). */
function devices_(only) {
  const all = PROPS.getProperties();
  return Object.keys(all).filter(k => /^DEV_[0-9a-f]{12}$/.test(k)).map(k => {
    const r = JSON.parse(all[k]);
    const log = r.log || r.tab || mainTab_();
    return { id: k.slice(4), name: r.name, at: r.at, log, tab: log };
  }).filter(d => !only || d.log === only);
}
/** A device of the main log unlinks any device; a device of another person's log only the devices of that log
 *  (never the operator's devices or the label printer). */
function unlink_(req, who) {
  const id = String(req.id || '');
  if (!/^[0-9a-f]{12}$/.test(id)) throw new Error('Unknown device.');
  const t = tabOf_(who);
  if (!isMain_(t)) {
    const rec = PROPS.getProperty('DEV_' + id), r = rec ? JSON.parse(rec) : null;
    if (!r || (r.log || mainTab_()) !== t) throw new Error('This device can only unlink devices of ' + logName_(t) + '.');
  }
  PROPS.deleteProperty('DEV_' + id);
  return { ok: true };
}
/** Linked devices list in the app: move a device to another log ({id, tab}). Only a device of the main log may. */
function setTab_(req, who) {
  if (!isMain_(tabOf_(who))) throw new Error('Only a device of ' + mainTab_() + ' can change which log a device writes to.');
  const id = String(req.id || '');
  if (!/^[0-9a-f]{12}$/.test(id)) throw new Error('Unknown device.');
  const tab = String(req.tab || req.log || '').trim() || mainTab_();
  if (logTabs_().indexOf(tab) < 0) throw new Error('Unknown log "' + tab + '".');
  return withLock_(() => {
    const rec = PROPS.getProperty('DEV_' + id);
    if (!rec) throw new Error('Unknown device.');
    const r = JSON.parse(rec);
    r.log = isMain_(tab) ? '' : tab; delete r.tab;
    PROPS.setProperty('DEV_' + id, JSON.stringify(r));
    return { ok: true, tab };
  });
}

/* ---------------- Claude ---------------- */
function model_() { return PROPS.getProperty('MODEL') || 'claude-opus-5-5'; }
function fastModel_() { return PROPS.getProperty('FAST_MODEL') || 'claude-haiku-5-5'; }

function post_(body, warmOnly) {                         // warmOnly: warm_'s fast-mode warm (see there)
  const key = PROPS.getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set in the script’s Script properties.');
  const headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  const betas = [];
  if (/opus|fable|sonnet-5-5/.test(body.model)) { body.fallbacks = 'default'; betas.push('server-side-fallback-2026-07-01'); }
  if (body.speed === 'fast') betas.push('fast-mode-2026-02-01');
  if (betas.length) headers['anthropic-beta'] = betas.join(',');
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', headers, payload: JSON.stringify(body), muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) {}
  if (code !== 200 && body.speed === 'fast') {            // fast mode is a research preview: never let it break a read
    if (warmOnly) throw new Error('fast warm: ' + code);  // (a warm never switches fast mode off for the reads, nor goes again)
    if (code !== 429) CacheService.getScriptCache().put('fastOff', '1', 3600);   // not available to this account: off for an hour
    delete body.speed; return post_(body);
  }
  if (code === 429) throw new Error('Claude is busy (rate limit). Try again in a minute.');
  if (code === 401) throw new Error('The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.');
  if (code === 400 && /credit|billing|balance/i.test(JSON.stringify(j))) throw new Error('Your Anthropic account is out of credit. Add credit at console.anthropic.com.');
  if (code !== 200) throw new Error('Claude API error ' + code + (j.error && j.error.message ? ': ' + j.error.message : ''));
  return j;
}

/** req: {prompt, images:[b64 jpeg], system?, effort?, fast?, careful?} */
function callClaude_(req) {
  const fast = !!req.fast;
  const model = fast ? fastModel_() : model_();
  const content = (req.images || []).map(b64 => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }));
  content.push({ type: 'text', text: String(req.prompt || '') });
  const body = {
    model,
    max_tokens: fast ? 2000 : 16000,
    output_config: { effort: fast ? 'low' : (req.effort || 'medium') },
    messages: [{ role: 'user', content }],
  };
  // The rules never change, so they sit in a cached system block: after the first box they cost a fraction and read faster.
  if (req.system) body.system = [{ type: 'text', text: String(req.system), cache_control: { type: 'ephemeral' } }];
  if (!fast && (PROPS.getProperty('SPEED') || 'fast') === 'fast' && /opus/.test(model) && !CacheService.getScriptCache().get('fastOff')) body.speed = 'fast';
  const j = post_(body);
  if (j.stop_reason === 'refusal') throw new Error('Claude declined to read these photos.');
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  if (!text.trim()) throw new Error('Claude returned an empty answer. Try again.');
  return { text, model: j.model, usage: j.usage || null, truncated: j.stop_reason === 'max_tokens' };
}

/** Load the rules into the prompt cache before the first box is read (max_tokens 0 = nothing generated). */
function warm_(req) {
  if (!req.system) return { ok: true };
  const body = () => ({
    model: model_(), max_tokens: 0,
    system: [{ type: 'text', text: String(req.system), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: 'ok' }],
  });
  const one = (b, f) => { try { const j = post_(b, f); return { ok: true, usage: j.usage || null }; } catch (e) { return { ok: false, error: String(e.message || e) }; } };
  // 9 DEC 2026 (v40's R4, "warm both modes"): the reads go at fast speed (callClaude_), which keeps its own prompt cache,
  // so the rules are loaded for fast mode too, where reads use it (first: a worker waits on it). The answer stays as before
  // (the standard one's): a fast warm that fails changes nothing (no fastOff, no second try: the standard warm follows).
  if ((PROPS.getProperty('SPEED') || 'fast') === 'fast' && /opus/.test(model_()) && !CacheService.getScriptCache().get('fastOff')) one(Object.assign(body(), { speed: 'fast' }), true);
  return one(body());
}

/* ---------------- Sheet ---------------- */
/* Logs (v10): the main tab (TAB) plus the tabs in LOGS. A device writes to the log it was linked to; the
   main access code to the main tab. NEXT_ROW and LAST_SEP are kept per log ("NEXT_ROW:MARC"). */
// Read once per request: a Script property read for every sheet row ran into Google's daily limit.
let mainTabV_ = null, logTabsV_ = null;
const mainTab_ = () => mainTabV_ !== null ? mainTabV_ : (mainTabV_ = prop('TAB'));
const isMain_ = tab => tab === mainTab_();
/** LOGS replaces the default list: to add a person, set it to e.g. "MARC|KEVIN" (never "KEVIN" alone). */
function logTabs_() {
  if (logTabsV_) return logTabsV_;
  const all = [mainTab_()].concat(String(prop('LOGS') || '').split('|').map(s => s.trim()).filter(Boolean));
  return (logTabsV_ = all.filter((t, i) => all.indexOf(t) === i));
}
/** The tab a request writes to. A device linked to a log that is no longer in LOGS stops, never falls back to the main tab. */
function tabOf_(who) {
  const t = who && who.log;
  if (!t || isMain_(t)) return mainTab_();
  if (logTabs_().indexOf(t) < 0) throw new Error('This device writes to the tab "' + t + '", which is no longer in the Script property LOGS. Add it back, or link this device again.');
  return t;
}
/** "MAIN LOG (MBS)" / "MARC’S LOG", and 2026-11-30 → 30 NOV 2026, for messages. */
const logName_ = t => isMain_(t) ? t : String(t).replace(/'S LOG$/i, '') + '’S LOG';
const capsDay_ = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? +d.slice(8) + ' ' + MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : String(d || '');
function dupMsg_(info, what) {
  return Object.keys(info).map(t => {
    const i = info[t];
    return 'ALREADY LOGGED in ' + logName_(i.tab) + ', row ' + i.row + (i.name ? ' (' + i.name + (i.day ? ', ' + capsDay_(i.day) : '') + ')' : '') + ': ' + t;
  }).join('; ') + '. ' + what + ' Check the tracking number.';
}
function sheetOf_(tab) {
  const sh = (ssV_ || (ssV_ = SpreadsheetApp.openById(prop('SHEET_ID')))).getSheetByName(tab);   // (opened once per request)
  if (!sh) throw new Error('Tab "' + tab + '" not found in the sheet.');
  return sh;
}
function sheet_() { return sheetOf_(mainTab_()); }
const key_ = (name, tab) => isMain_(tab) ? name : name + ':' + tab;
/** Last row the app may write on: above the watch list on the main tab, the last row of the grid elsewhere. */
const stopOf_ = (sh, tab) => isMain_(tab) ? watchStop_() : sh.getMaxRows();
/** A row the app may fill. The main log: A–G all empty (as before). Another person's log: A, B, D, E and G empty,
 *  C empty or the pre-filled 1, F empty or the pre-filled NO INVOICE (the MARC tab is prepared that way).
 *  H often holds a pre-filled date, which is fine to overwrite. */
function freeRow_(r, tab) {
  const t = i => String(r[i] == null ? '' : r[i]).trim();
  if (!tab || isMain_(tab)) return [0, 1, 2, 3, 4, 5, 6].every(i => !t(i));
  return !t(0) && !t(1) && !t(3) && !t(4) && !t(6) && (t(2) === '' || t(2) === '1') && (t(5) === '' || /^NO INVOICE$/i.test(t(5)));
}
const alnum_ = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const caps_ = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
function dayOf_(s) {
  const m = String(s || '').trim().match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/);
  if (!m) return null;
  const i = MON.indexOf(m[2].toUpperCase());
  return i < 0 ? null : m[3] + '-' + ('0' + (i + 1)).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}
function dateOf_(day) { const p = day.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
function watchStop_() { return (+prop('WATCH_START') || 999999) - 1; }

/** Last row with something in column B (above the watch-list block on the main tab), plus the column values
 *  read on the way. Starts from the log's stored NEXT_ROW; a log the app never wrote to is searched upwards
 *  from its last usable row. */
function findEnd_(sh, tab) {
  tab = tab || mainTab_();
  const stop = stopOf_(sh, tab), hint = +prop(key_('NEXT_ROW', tab)) || 0;
  if (hint) {
    let from = Math.max(2, hint - 1);
    for (let hop = 0; hop < 60; hop++) {
      const to = Math.min(from + 300, stop);
      if (to < from) break;
      const vals = sh.getRange('B' + from + ':B' + to).getDisplayValues();
      let last = -1;
      vals.forEach((r, i) => { if (String(r[0]).trim() !== '') last = i; });
      if (last < 0) break;
      if (last === vals.length - 1 && to < stop) { from = to + 1; continue; }
      return { L: from + last, vals: vals.slice(0, last + 1), from };
    }
    let hi = Math.max(2, hint - 2);
    for (let i = 0; i < 100 && hi >= 2; i++) {
      const lo = Math.max(2, hi - 59);
      const vals = sh.getRange('B' + lo + ':B' + hi).getDisplayValues();
      let last = -1;
      vals.forEach((r, k) => { if (String(r[0]).trim() !== '') last = k; });
      if (last >= 0) return { L: lo + last, vals: vals.slice(0, last + 1), from: lo };
      hi = lo - 1;
    }
  }
  for (let hi = stop; hi >= 2;) {                                     // no usable hint: look up from the bottom
    const lo = Math.max(2, hi - 299);
    const vals = sh.getRange('B' + lo + ':B' + hi).getDisplayValues();
    let last = -1;
    vals.forEach((r, k) => { if (String(r[0]).trim() !== '') last = k; });
    if (last >= 0) {
      if (!isMain_(tab)) PROPS.setProperty(key_('NEXT_ROW', tab), String(lo + last + 1));   // next time: start there
      return { L: lo + last, vals: vals.slice(0, last + 1), from: lo };
    }
    hi = lo - 1;
  }
  throw new Error('Couldn’t find the end of the log.');
}
function lastSep_(vals, from) {
  for (let i = vals.length - 1; i >= 0; i--) { const d = dayOf_(vals[i][0]); if (d) return { row: from + i, day: d }; }
  return null;
}
/** First of n rows in a row from `row` down with A–G empty (H often holds a pre-filled date, which is fine to overwrite).
 *  Skips anything filled, such as a row typed without a tracking number; never writes over it. */
function nextFree_(sh, row, n, stop, tab) {
  while (row + n - 1 <= stop) {
    let hit = -1;
    sh.getRange(row, 1, n, 7).getDisplayValues().forEach((r, i) => { if (!freeRow_(r, tab)) hit = i; });
    if (hit < 0) return row;
    row += hit + 1;
  }
  if (tab && !isMain_(tab)) throw new Error('The ' + tab + ' tab is full (row ' + stop + '). Add rows at the bottom of that tab.');
  throw new Error('Not enough empty rows above the watch list block (row ' + (stop + 1) + '). Insert rows in the sheet first.');
}

/** Every row logged on one day, from any device or typed by hand (read-only; looks back 500 rows). */
function dayRows_(req, who) {
  const day = String(req.day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Bad day.');
  const tab = tabOf_(who), keep = dayKeep_(), c = keep ? cache_() : null, k = 'dr:' + tab + ':' + day;
  // 9 DEC 2026 (faster sends): every phone asks for its day every 30 s. With DAY_CACHE set (default 0: off), the answer is
  // kept DAY_CACHE seconds for
  // every phone of this log, and only while no write of this backend to this log came since it was read (drg:<tab>, a
  // new value after each append, update and photo save, set once the write is in the sheet). A row typed by hand appears
  // at most DAY_CACHE seconds later. Any cache trouble: the sheet is read, as before.
  let had = null;
  if (c) try { had = c.getAll(['drg:' + tab, k]); } catch (e) { had = null; }
  if (had) {
    try { const e = JSON.parse(had[k] || 'null'); if (e && e.g === (had['drg:' + tab] || '') && e.a && Array.isArray(e.a.rows)) { stepNote_('hit', 1); return e.a; } } catch (e) {}
  }
  const sh = sheetOf_(tab), end = findEnd_(sh, tab), from = Math.max(2, end.L - 500);
  tick_('end');
  const to = Math.min(end.L + 50, stopOf_(sh, tab));                     // a few past the end: rows typed without a tracking number
  const rows = [], at = [];
  // The main log: each row's own date (H). Another person's log: the day of the separator above the row
  // (their H is pre-filled with one date for every row).
  let sepDay = null;
  if (!isMain_(tab)) { const s = sepAbove_(sh, from); sepDay = s && s.day; }
  const vals = sh.getRange(from, 1, to - from + 1, 8).getDisplayValues();
  vals.forEach((r, i) => {
    if (!String(r[0]).trim() && dayOf_(r[1])) { sepDay = dayOf_(r[1]); return; }   // the day's separator row
    if ((isMain_(tab) ? dayOf_(r[7]) : sepDay || dayOf_(r[7])) !== day) return;
    if (!freeRow_(r, tab)) at.push(i);
  });
  // (faster sends) the photo links of the rows handed out only: from the first to the last of them
  const links = at.length ? sh.getRange(from + at[0], +prop('PHOTO_COL'), at[at.length - 1] - at[0] + 1, 15).getFormulas() : [];
  at.forEach(i => rows.push({ row: from + i, cells: vals[i].slice(0, 8), pics: picsIn_(links[i - at[0]]) }));
  tick_('read');
  const ans = { rows, tab };
  if (had) try { const s = JSON.stringify({ g: had['drg:' + tab] || '', a: ans }); if (s.length < 95000) c.put(k, s, keep); } catch (e) {}
  return ans;
}
/** Seconds a dayRows answer is kept (Script property DAY_CACHE, at most 30; unset or 0: never, the default. Review,
 *  9 DEC 2026: app v39's Update sheet row calls dayRows right before its update and writes the unchanged cells back from
 *  that answer, so a kept answer could put an old value back over a hand edit; only with a fresh bypass for that). */
function dayKeep_() {
  const v = PROPS.getProperty('DAY_CACHE');
  const n = v == null || String(v).trim() === '' ? 0 : Math.floor(Number(v));
  return n > 0 ? Math.min(30, n) : 0;
}
/** This backend wrote to the log (its rows are in the sheet now): the kept dayRows answers of that log are dropped. */
function dayDrop_(tab) {
  try { cache_().put('drg:' + tab, rand_().slice(0, 12), 21600); } catch (e) {}
}
/** The photo links a box's row holds in AV… → [{id, label}] of the Drive files. */
function picsIn_(formulas) {
  const pics = [];
  formulas.forEach(f => {
    const m = String(f).match(/\/d\/([\w-]{20,})[^"]*"\s*,\s*"([^"]*)"/);
    if (m) pics.push({ id: m[1], label: m[2] });
  });
  return pics;
}
/** One photo of a box, by Drive file id. Only files in the intake photo folder are handed out. */
function photoGet_(req) {
  const file = DriveApp.getFileById(String(req.id || ''));
  const parents = file.getParents(), folder = prop('PHOTO_FOLDER_ID');
  let inFolder = false;
  while (parents.hasNext()) if (parents.next().getId() === folder) inFolder = true;
  if (!inFolder) throw new Error('Not an intake photo.');
  return { b64: Utilities.base64Encode(file.getBlob().getBytes()) };
}

function watchList_() {
  return sheet_().getRange(prop('WATCH_RANGE')).getDisplayValues().map(r => String(r[0]).trim()).filter(Boolean);
}

/** What makes a package unique when looking for repeats. Carrier barcode strings match the plain number:
 *  FedEx 96 + 32 digits = the last 12, FedEx 96 + 20 digits = the last 15, USPS 420 + ZIP + 22 digits = the last 22.
 *  Text without a 4-digit number ("DELIVERED BY VENDOR", "NOT IN FRAME — RESHOOT", "PICK UP BY 700 ISLANDS") is
 *  never a repeat; a freight row counts only by its BOL / PRO number (the app's rule too). */
function dupKey_(s) {
  const t = String(s == null ? '' : s).trim().toUpperCase();
  if (!/\d{4}/.test(t)) return '';
  if (/^(DELIVERED BY|PICK ?UP BY|PICKED UP)/.test(t)) {
    const m = t.match(/\b(?:BOL|PRO|PROBILL|BILL OF LADING)\b\s*(?:#|NO\.?|NUMBER)?\s*:?\s*([A-Z0-9][A-Z0-9-]*)\s*$/) || t.match(/\(([^()]*)\)\s*$/);
    const f = m ? alnum_(m[1].replace(/\b(PROBILL|PRO|BOL|BILL OF LADING|REF|NO|NUMBER)\b/g, '')) : '';
    return f.length >= 4 ? 'F' + f : '';
  }
  let k = alnum_(t);
  if (/^96\d{32}$/.test(k)) k = k.slice(-12);
  else if (/^96\d{20}$/.test(k)) k = k.slice(-15);
  else if (/^420\d{27}$/.test(k) || /^420\d{31}$/.test(k)) k = k.slice(-22);
  return k.length >= 8 ? k : '';
}
/** The last separator row (a date in column B) above `row`, looking back at most 3,000 rows → {row, day} or null.
 *  Other people's logs say a row's day only there: their column H is pre-filled with one date. */
function sepAbove_(sh, row) {
  for (let hi = row - 1, n = 0; hi >= 2 && n < 10; n++) {
    const lo = Math.max(2, hi - 299), vals = sh.getRange('B' + lo + ':B' + hi).getDisplayValues();
    for (let i = vals.length - 1; i >= 0; i--) { const d = dayOf_(vals[i][0]); if (d) return { row: lo + i, day: d }; }
    hi = lo - 1;
  }
  return null;
}
/** Looks for the trackings in the last 3,000 rows of the device's own tab AND of every other log.
 *  → { hits: {tracking: row}, info: {tracking: {tab, row, name, day}} }; an own-tab hit wins over another tab's.
 *  9 DEC 2026 (faster sends): with SHEET_FIND on, Sheets searches the same rows (keyRows_) and only the cells it finds are
 *  read and keyed as before; the day above a hit is read upwards from it over the same rows as before (dayAbove_). */
function dupesAll_(trackings, ownTab, ownSh, ownL) {
  const want = {};
  trackings.forEach(t => { const k = dupKey_(t); if (k) (want[k] = want[k] || []).push(t); });
  const hits = {}, info = {};
  if (!Object.keys(want).length) return { hits, info };
  const tabs = logTabs_().filter(t => t !== ownTab).concat([ownTab]);   // own tab last, so its hits win
  const res = findOn_() ? keysRe_(Object.keys(want)) : null;           // null: column B read whole (search off, or a key it can't put)
  stepNote_('find', !findOn_() ? 'off' : res ? 'on' : 'whole');
  tabs.forEach(tab => {
    let sh = ownSh, L = ownL;
    if (tab !== ownTab) {
      try { sh = sheetOf_(tab); L = findEnd_(sh, tab).L; }
      catch (e) {                                   // a missing or empty log is skipped; any other error (Google busy)
        if (/not found in the sheet|find the end of the log/i.test(String(e && e.message))) return;   // stops the send:
        throw e;                                    // a repeat must never slip through because a check failed
      }
    }
    const lo = Math.max(2, L - 3000), seen = {};
    let B = null, cells = res ? keyRows_(sh, lo, L, res) : null;        // null: the search failed (read whole, as before)
    if (!cells) {
      B = sh.getRange('B' + lo + ':B' + L).getDisplayValues();
      cells = B.map((r, i) => ({ row: lo + i, v: r[0] }));
    }
    cells.forEach(x => { const k = dupKey_(x.v); if (k && want[k]) seen[k] = x.row - lo; });   // (rows in order: its last row)
    Object.keys(seen).forEach(k => {
      const i = seen[k], row = lo + i, r = sh.getRange(row, 1, 1, 8).getDisplayValues()[0];
      let day = isMain_(tab) ? dayOf_(r[7]) : null;                  // other logs: the separator above says the day, not H
      if (B) for (let j = i - 1; !day && j >= 0; j--) day = dayOf_(B[j][0]);
      else if (!day) day = dayAbove_(sh, row, lo);                     // (the same rows, read 300 at a time)
      if (!day && !isMain_(tab)) { const s = sepAbove_(sh, lo); day = s && s.day; }
      want[k].forEach(t => { hits[t] = row; info[t] = { tab, row, name: caps_(r[0]), day: day || dayOf_(r[7]) || String(r[7] || '') }; });
    });
  });
  return { hits, info };
}

/* ---------------- Sheet search (9 DEC 2026, faster sends) ----------------
   A send held the script lock while column B of the last 3,000 rows of EVERY log was read into the script (getDisplayValues)
   for the repeat check. With SHEET_FIND on, Sheets searches those same rows itself (TextFinder, one search per log) and
   only the cells it finds are read. The search only narrows, never decides: its pattern matches every cell whose dupKey_
   can be one of the keys (and maybe more), and every cell read is keyed with dupKey_ exactly as before. dupKey_ only drops
   characters (spaces, dashes, letters' case, a freight cell's BOL / PRO words), keeps the end of a carrier's barcode or a
   freight cell's last part, so a cell's key keeps its digits together and in order: the pattern is a key's digits with
   nothing but non-digits between them. A key without a digit (a freight BOL of letters only): that request reads column B
   whole, as before; a search that fails: that log is read whole, as before. SHEET_FIND unset or off: whole, as before.
   checkFinder() turns it on. */
const FIND_GAP_ = 40, FIND_READS_ = 6, FIND_ALT_ = 30;
const findOn_ = () => findMode_ !== null ? findMode_ : findV_ !== null ? findV_ : (findV_ = PROPS.getProperty('SHEET_FIND') === 'on');
/** Repeat keys → search patterns (regular expressions, FIND_ALT_ keys to a pattern); null: a key without a digit. */
function keysRe_(keys) {
  const ds = keys.map(k => String(k).replace(/[^0-9]/g, ''));
  if (ds.some(d => !d)) return null;
  const parts = Array.from(new Set(ds)).map(d => d.split('').join('[^0-9]*')), o = [];
  for (let i = 0; i < parts.length; i += FIND_ALT_) o.push(parts.slice(i, i + FIND_ALT_).join('|'));
  return o;
}
/** Column B, rows lo … L, the cells the search finds → [{row, v: as displayed}] in row order (rows close together, FIND_GAP_,
 *  in one read; more than FIND_READS_ reads: one read from the first to the last); null if the search failed. */
function keyRows_(sh, lo, L, res) {
  let rows;
  try {
    const at = new Set();
    res.forEach(re => sh.getRange(lo, 2, L - lo + 1, 1).createTextFinder(re).useRegularExpression(true).matchCase(false).findAll()
      .forEach(g => { const n = g.getRow(); if (n >= lo && n <= L) at.add(n); }));
    rows = Array.from(at).sort((a, b) => a - b);
  } catch (e) { stepNote_('find', 'fell'); return null; }
  const spans = [];
  rows.forEach(r => { const s = spans[spans.length - 1]; if (s && r - s[1] <= FIND_GAP_) s[1] = r; else spans.push([r, r]); });
  if (spans.length > FIND_READS_) spans.splice(0, spans.length, [rows[0], rows[rows.length - 1]]);
  const out = [];
  spans.forEach(s => sh.getRange('B' + s[0] + ':B' + s[1]).getDisplayValues().forEach((r, i) => out.push({ row: s[0] + i, v: r[0] })));
  return out;
}
/** The day of the nearest separator (a date in B) above row, no higher than row lo (300 rows a read) → 'YYYY-MM-DD' or null. */
function dayAbove_(sh, row, lo) {
  for (let hi = row - 1; hi >= lo;) {
    const a = Math.max(lo, hi - 299), vals = sh.getRange('B' + a + ':B' + hi).getDisplayValues();
    for (let i = vals.length - 1; i >= 0; i--) { const d = dayOf_(vals[i][0]); if (d) return d; }
    hi = a - 1;
  }
  return null;
}
function findDupes_(trackings, who) {
  const tab = tabOf_(who), sh = sheetOf_(tab);
  return dupesAll_(trackings, tab, sh, findEnd_(sh, tab).L);
}

/** A day's separator row (the date in B and H) on the first free row after L → its row number. */
function sepRow_(sh, L, day, stop, tab) {
  const r = nextFree_(sh, L + 1, 1, stop, tab), d = dateOf_(day);
  sh.getRange(r, 1, 1, 8).setValues([['', d, '', '', '', '', '', d]]);
  sh.getRange(r, 2).setNumberFormat('d mmm yyyy').setFontSize(45);   // owner, 10 DEC 2026: the new day's date at 45
  sh.getRange(r, 8).setNumberFormat('d mmm yyyy');
  return r;
}

/** 9 DEC 2026 (fast labels): a send's labels, queued by appendRows_ (under the script lock) once its repeat check found
 *  nothing and before its rows are written. rows: the boxes about to be written, each with print [{piece, copies}]
 *  (cleaned as printAdd_ cleans them; at most 99; anything else is ignored) and its customer (A) as the name; again: the
 *  boxes an earlier try wrote. A box's set goes in once: lbl:<box id> (6 h) is set after it is queued, and a box that
 *  has it never queues another. → {labeled: the ids queued now or by an earlier try, full: the ids whose set didn't fit
 *  (too many labels waiting: none of it queued, the app says so instead of printing it label by label), printerOnline} */
function sendLabels_(c, rows, again, tab) {
  const ids = rows.concat(again).map(r => String(r.id)), had = c.getAll(ids.map(id => 'lbl:' + id));
  const tag = labelTag_(tab), at = Date.now(), sets = [], whose = [], now = {};
  rows.forEach(r => {
    const name = caps_((r.cells || [])[0]).slice(0, 80), id = String(r.id);
    const jobs = (Array.isArray(r.print) ? r.print : []).filter(p => p && typeof p === 'object' && !Array.isArray(p)).slice(0, 99);
    if (!name || !jobs.length || had['lbl:' + id] || whose.indexOf(id) >= 0) return;
    sets.push(jobs.map(p => ({ id: rand_().slice(0, 16), name, piece: String(p.piece || '').replace(/[^0-9 \/]/g, '').trim().slice(0, 12) || '1 / 1',
      copies: Math.min(5, Math.max(1, parseInt(p.copies, 10) || 1)), tag, at })));
    whose.push(id);
  });
  const fit = sets.length ? printPut_(c, sets).fit : [];                                       // printQ written once, in box order
  fit.forEach(i => { now['lbl:' + whose[i]] = '1'; });
  if (fit.length) c.putAll(now, PRINT_TTL);                                                    // then the marks
  return { labeled: ids.filter((id, i) => ids.indexOf(id) === i && (had['lbl:' + id] || now['lbl:' + id])), full: whose.filter((id, i) => fit.indexOf(i) < 0),
    printerOnline: printOnline_(c) };
}

/** rows: [{id, day:'YYYY-MM-DD', cells:[customer, tracking, pieces, weight, shipper, invoice, contents]}]
 *  Written to the device's own log. A tracking already in ANY log is never written (v10, whatever the app asks):
 *  with checkDupes the answer is {dupes: {tracking: row}, dupeInfo: {tracking: {tab, row, name, day}}}; without
 *  it (an older app's "Send all anyway"), or when an app older than v38 (cv) meets another person's row, it is
 *  an error that says where. A box sent again after its answer got lost (same box id, and its row still holds
 *  its number) gets that row back and nothing is written twice.
 *  9 DEC 2026 (fast labels): a row may carry print [{piece, copies}], its box's labels (see sendLabels_); the answer then
 *  also says labeled (the boxes whose labels are queued), full (the ones that didn't fit) and printerOnline. Rows without
 *  print: as before. */
function appendRows_(rows, checkDupes, who, cv) {
  if (!rows.length) return { placed: [] };
  const lock = LockService.getScriptLock();
  tick_('before');
  lock.waitLock(30000);
  tick_('lock');                                                       // (step times: the wait for the lock)
  let wrote = '';                                                      // the log written to (its dayRows answers go)
  try {
    const tab = tabOf_(who), sh = sheetOf_(tab), stop = stopOf_(sh, tab), main = isMain_(tab), c = cache_();
    tick_('open');
    const end = findEnd_(sh, tab);
    tick_('end');
    const again = [];                                                  // [{id, row}] written by an earlier try
    const todo = rows.filter(r => {
      const p = JSON.parse(c.get('sent:' + r.id) || 'null');
      if (p && p.tab === tab && p.row >= 2) {        // its row must still hold exactly what was written there (A–G),
        const was = sh.getRange(p.row, 1, 1, 7).getDisplayValues()[0];   // not just the same text: "DELIVERED BY VENDOR"
        const same = p.fp && p.rq                                        // is on many rows, and rows get moved by hand;
          ? p.rq === JSON.stringify(r.cells) && was.join('\u0001') === p.fp   // and the box sent again exactly as before
          : caps_(was[0]) === caps_(r.cells[0]) && alnum_(was[1]) === alnum_(r.cells[1]);   // (a send before 1 DEC 2026)
        if (same) { again.push({ id: r.id, row: p.row }); return false; }
      }
      return true;
    });
    tick_('again');
    if (todo.length) {
      const d = dupesAll_(todo.map(r => String(r.cells[1] || '')), tab, sh, end.L), hit = Object.keys(d.hits);
      tick_('repeat');
      if (hit.length) {
        const other = hit.some(t => d.info[t].tab !== tab);
        if (checkDupes && (cv >= 38 || !other)) return { dupes: d.hits, dupeInfo: d.info, tab, placed: [] };
        return { error: dupMsg_(d.info, 'Not sent.'), dupes: d.hits, dupeInfo: d.info, tab, placed: [] };
      }
    }
    // 9 DEC 2026 (fast labels): the repeat check found nothing (a repeat never gets here, so never a label), so the labels
    // are queued now, before the write, and the print helper takes them while the rows are written. If the write below
    // fails, they stay queued: the box's lbl: mark stops a second set when the app sends the box again.
    const lab = rows.some(r => r && Array.isArray(r.print)) ? sendLabels_(c, todo, again, tab) : null;
    if (lab) tick_('labels');
    if (!todo.length) return Object.assign({ placed: again, nextRow: +prop(key_('NEXT_ROW', tab)) || end.L + 1, tab }, lab);
    let L = end.L;
    // Another person's log is also typed by hand, so its last separator is looked up in the sheet itself.
    let sep = lastSep_(end.vals, end.from) || (main ? JSON.parse(prop('LAST_SEP') || 'null') : sepAbove_(sh, end.from));
    const days = Array.from(new Set(todo.map(r => r.day))).sort();
    const placed = [], fps = {}, rqs = {};
    wrote = tab;
    for (const day of days) {
      const group = todo.filter(r => r.day === day);
      // Another person's log reads a row's day from the separator above it (its H is pre-filled), so a box of an
      // older day gets its own separator, and the newer day's separator follows it again.
      const newer = !main && sep && day < sep.day ? sep.day : null;
      if (!sep || day > sep.day || newer) { L = sepRow_(sh, L, day, stop, tab); sep = { row: L, day }; }
      const k = group.length;
      L = nextFree_(sh, L + 1, k, stop, tab) - 1;
      sh.getRange(L + 1, 2, k, 1).setNumberFormat('@');
      sh.getRange(L + 1, 1, k, 8).setValues(group.map(g => {
        const c = g.cells;
        const pcs = Number(c[2]) || 1, wt = c[3] === '' || c[3] == null || isNaN(Number(c[3])) ? (c[3] || '') : Number(c[3]);
        return [caps_(c[0]), String(c[1] || ''), pcs, wt, caps_(c[4]), c[5], String(c[6] || ''), dateOf_(day)];
      }));
      sh.getRange(L + 1, 8, k, 1).setNumberFormat('d mmm yyyy');
      SpreadsheetApp.flush();
      const back = sh.getRange(L + 1, 1, k, 7).getDisplayValues();
      group.forEach((g, i) => {
        if (caps_(back[i][0]) !== caps_(g.cells[0]) || alnum_(back[i][1]) !== alnum_(g.cells[1]))
          throw new Error('Sheet row ' + (L + 1 + i) + ' didn’t read back as written. Check the sheet.');
        placed.push({ id: g.id, row: L + 1 + i });
        fps[g.id] = back[i].join('\u0001'); rqs[g.id] = JSON.stringify(g.cells);
      });
      L += k;
      if (newer) { L = sepRow_(sh, L, newer, stop, tab); sep = { row: L, day: newer }; }
    }
    tick_('write');
    PROPS.setProperty(key_('NEXT_ROW', tab), String(L + 1));
    PROPS.setProperty(key_('LAST_SEP', tab), JSON.stringify(sep));
    placed.forEach(p => c.put('sent:' + p.id, JSON.stringify({ tab, row: p.row, fp: fps[p.id], rq: rqs[p.id] }), 21600));   // a lost answer: see above
    tick_('keep');
    return Object.assign({ placed: placed.concat(again), nextRow: L + 1, tab }, lab);
  } finally {
    if (wrote) { try { SpreadsheetApp.flush(); } catch (e) {} dayDrop_(wrote); }   // (even a write cut off: it may be in the sheet)
    lock.releaseLock();
  }
}

/** Update sheet row: rewrites A–G of the box's own row. A corrected tracking number that is already logged
 *  (in any log) is refused with {error, dupes, dupeInfo} and nothing is written. */
function updateRow_(req, who) {
  const lock = LockService.getScriptLock();
  tick_('before');
  lock.waitLock(30000);
  tick_('lock');
  let wrote = '';
  try {
    const tab = tabOf_(who), sh = sheetOf_(tab), row = Number(req.row);
    if (!(row >= 2)) throw new Error('Bad row number.');
    const was = sh.getRange(row, 2).getDisplayValue();
    if (alnum_(was) !== alnum_(req.expectTracking)) throw new Error('Sheet row ' + row + ' no longer holds this box. Fix it by hand.');
    const c = req.cells, k = dupKey_(c[1]);
    if (k && k !== dupKey_(was)) {
      const d = dupesAll_([String(c[1] || '')], tab, sh, findEnd_(sh, tab).L);
      tick_('repeat');
      if (Object.keys(d.hits).length) return { error: dupMsg_(d.info, 'Row ' + row + ' was not changed.'), dupes: d.hits, dupeInfo: d.info, tab };
    }
    wrote = tab;
    sh.getRange(row, 2).setNumberFormat('@');
    const wt = c[3] === '' || c[3] == null || isNaN(Number(c[3])) ? (c[3] || '') : Number(c[3]);
    sh.getRange(row, 1, 1, 7).setValues([[caps_(c[0]), String(c[1] || ''), Number(c[2]) || 1, wt, caps_(c[4]), c[5], String(c[6] || '')]]);
    tick_('write');
    return { ok: true };
  } finally {
    if (wrote) { try { SpreadsheetApp.flush(); } catch (e) {} dayDrop_(wrote); }   // (the row is in the sheet, then its log's dayRows answers go)
    lock.releaseLock();
  }
}

/** photos: [{label, name, b64}] → files in the photo folder, links in AV… of the box's row. */
function savePhotos_(req, who) {
  const row = Number(req.row), photos = (req.photos || []).slice(0, 15);
  if (!(row >= 2) || !photos.length) return { links: [] };
  const tab = tabOf_(who), sh = sheetOf_(tab);
  if (alnum_(sh.getRange(row, 2).getDisplayValue()) !== alnum_(req.expectTracking)) throw new Error('Sheet row ' + row + ' no longer holds this box.');
  const folder = DriveApp.getFolderById(prop('PHOTO_FOLDER_ID'));
  const links = photos.map(p => {
    const blob = Utilities.newBlob(Utilities.base64Decode(p.b64), 'image/jpeg', String(p.name || 'photo.jpg'));
    return { label: p.label, url: folder.createFile(blob).getUrl() };
  });
  tick_('drive');
  const cells = links.map(l => '=HYPERLINK("' + l.url + '","' + l.label + '")');
  while (cells.length < 15) cells.push('');
  try { sh.getRange(row, +prop('PHOTO_COL'), 1, 15).setValues([cells]); }
  finally { try { SpreadsheetApp.flush(); } catch (e) {} dayDrop_(tab); }   // (the links are in the sheet, then its log's dayRows answers go)
  tick_('write');
  return { links };
}

/** Run once from the editor (select setup → Run) to approve access and check the key and the sheet. */
function setup() {
  const sh = sheet_();
  Logger.log('Sheet OK: ' + sh.getParent().getName() + ' → ' + sh.getName());
  Logger.log('API key set: ' + !!PROPS.getProperty('ANTHROPIC_API_KEY'));
  Logger.log('Access code set: ' + !!PROPS.getProperty('INTAKE_TOKEN'));
  Logger.log('Linked devices: ' + devices_().length);
  Logger.log('Models: ' + model_() + ' (reading), ' + fastModel_() + ' (sorting)');
  Logger.log('Photo folder: ' + DriveApp.getFolderById(prop('PHOTO_FOLDER_ID')).getName());
}

/** Run once from the editor after deploying (select checkFinder → Run) (9 DEC 2026, faster sends). Turns Sheets' search on
 *  (SHEET_FIND = on) only once it has been seen to find what whole reads find, here: (1) in a scratch spreadsheet made for
 *  it (put in the trash after; the logs are never written), column B cells like the logs' — a tracking with spaces, a
 *  carrier barcode, a freight BOL, a number in a rounded format, a number with commas, a date, a cell of two lines — in a
 *  hidden row, a hidden column and a row a filter hides, are each found by the search the repeat check makes; (2) on every
 *  log, over the rows the repeat check looks at, the search for a digit finds exactly the rows a whole read has one in,
 *  and the search for each of up to 25 of its trackings finds that tracking's row. Anything else: SHEET_FIND = off (whole
 *  reads, as before). Set SHEET_FIND to off (or delete it) to go back at any time; run this again after Google changes
 *  something, or to turn it back on. Logs what it found (no names or numbers). */
function checkFinder() {
  reqReset_();
  const bad = [], t0 = Date.now();
  PROPS.setProperty('SHEET_FIND', 'off');               // (first: a run that stops partway never leaves an earlier "on")
  findMode_ = true;
  try {
    let tmp = null;
    try {
      tmp = SpreadsheetApp.create('700 Islands intake: search check (in the trash after)');
      const s = tmp.getSheets()[0];
      const B = ['TRACKING', '1Z 999 AA1 0123 4567 84', '9622 0019 0123 4567 8901 2345 6789 0123 45', 'DELIVERED BY ACME (BOL 4471-09 REF 22)',
        'FILTER ME 7712 3456 7890', 'TWO LINES\n4201 2345 9400 1000 0000 0000 0000 00', 123456789.6, 'HIDDEN ROW 5550 1234 999', 987654321012,
        new Date(2026, 11, 9, 12), 'ups 1z-999-aa1-0123-4567-85', '9400 1000\n0000 0000 0000 0000 02'];   // (last: a line break between digit groups)
      const n = B.length;
      s.getRange(1, 2, n, 1).setValues(B.map(v => [v]));
      s.getRange(7, 2).setNumberFormat('0');                         // (seen as 123456790: the search must find it so)
      s.getRange(9, 2).setNumberFormat('#,##0');
      s.getRange(10, 2).setNumberFormat('d mmm yyyy');
      s.hideRows(8); s.hideColumns(2);
      s.getRange(1, 1, n, 3).createFilter().setColumnFilterCriteria(2, SpreadsheetApp.newFilterCriteria().whenTextDoesNotContain('FILTER ME').build());
      SpreadsheetApp.flush();
      s.getRange(2, 2, n - 1, 1).getDisplayValues().forEach((r, i) => {
        const k = dupKey_(r[0]), re = k && keysRe_([k]), got = re && keyRows_(s, 2, n, re);
        if (!k) return;                                              // (no key, e.g. 987,654,321,012 shown with commas: never searched)
        if (!got || got.filter(x => x.row === i + 2 && dupKey_(x.v) === k).length !== 1) bad.push('scratch: B' + (i + 2) + ' not found');
      });
      // a search of FIND_ALT_ keys in one pattern (a big send): every scratch row with one of them found
      const keys = s.getRange(2, 2, n - 1, 1).getDisplayValues().map(r => dupKey_(r[0])).filter(Boolean);
      for (let j = 0; keys.length < FIND_ALT_; j++) keys.push(String(7300000000 + j * 7919));   // (made-up keys, in no cell)
      const many = keysRe_(keys.slice(0, FIND_ALT_)), all = many && keyRows_(s, 2, n, many);
      if (!many || many.length !== 1) bad.push('scratch: ' + FIND_ALT_ + ' keys are not one pattern');
      else if (!all) bad.push('scratch: the search of ' + FIND_ALT_ + ' keys failed');
      else s.getRange(2, 2, n - 1, 1).getDisplayValues().forEach((r, i) => { if (dupKey_(r[0]) && !all.some(x => x.row === i + 2)) bad.push('scratch: B' + (i + 2) + ' not found by the ' + FIND_ALT_ + '-key search'); });
    } catch (e) {
      bad.push('scratch: ' + (e && e.message || e));
    } finally {
      if (tmp) try { DriveApp.getFileById(tmp.getId()).setTrashed(true); } catch (e) { Logger.log('Delete the spreadsheet "' + tmp.getName() + '" from Drive by hand.'); }
    }
    logTabs_().forEach(tab => {                          // the logs themselves: read only
      try {
        const sh = sheetOf_(tab), L = findEnd_(sh, tab).L, lo = Math.max(2, L - 3000), g = sh.getRange('B' + lo + ':B' + L);
        const all = g.getDisplayValues().map((r, i) => ({ row: lo + i, v: String(r[0]) }));
        const want = all.filter(x => /[0-9]/.test(x.v)).map(x => x.row).join();
        const got = g.createTextFinder('[0-9]').useRegularExpression(true).matchCase(false).findAll().map(r => r.getRow()).sort((a, b) => a - b).join();
        if (got !== want) bad.push(tab + ': the search for a digit and a whole read differ');
        const keyed = all.filter(x => { const k = dupKey_(x.v); return k && /[0-9]/.test(k); });
        const step = Math.max(1, Math.floor(keyed.length / 25)), picked = [];
        for (let i = 0; i < keyed.length; i += step) {
          const x = keyed[i], k = dupKey_(x.v), found = keyRows_(sh, lo, L, keysRe_([k]));
          picked.push(x);
          if (!found || !found.some(f => f.row === x.row)) { bad.push(tab + ': row ' + x.row + ' not found by its tracking'); break; }
        }
        // the same trackings, up to FIND_ALT_ of them in one pattern (a big send): every one's row found
        const some = picked.slice(0, FIND_ALT_), re = some.length ? keysRe_(some.map(x => dupKey_(x.v))) : null, got2 = re && keyRows_(sh, lo, L, re);
        if (some.length && (!got2 || some.some(x => !got2.some(f => f.row === x.row)))) bad.push(tab + ': a search of ' + some.length + ' trackings at once missed a row');
      } catch (e) {
        if (!/not found in the sheet|find the end of the log/i.test(String(e && e.message))) bad.push(tab + ': ' + (e && e.message || e));   // (a missing or empty log: skipped, as by the repeat check)
      }
    });
  } finally {
    findMode_ = null;
  }
  PROPS.setProperty('SHEET_FIND', bad.length ? 'off' : 'on');
  Logger.log(bad.length ? 'Sheet search: NOT turned on (whole reads, as before). ' + bad.join('; ')
    : 'Sheet search: on (' + logTabs_().join(', ') + '; checked in ' + Math.round((Date.now() - t0) / 1000) + ' s).');
  return !bad.length;
}
