/**
 * 700 Islands Intake — backend v10 (Google Apps Script web app).
 *
 * v11 box codes: every row the app writes carries its box's code (its "stamp", <box id>.<device tag>) in the hidden column
 * ID_COL (default BK, right after the photo links). Every write after the send names that stamp, never a row number:
 * the backend finds the row by its stamp inside the lock, right before it writes (photosId, updateId, claim). A row moved
 * by hand (inserted, deleted, dragged, cut and pasted as a whole row, sorted) keeps its stamp; a copied row gives two
 * rows with one stamp (nothing is written until one is kept); an emptied row or a stamp gone with its row means the box
 * has no row (nothing is written). The sheet cells only ever pause a write (gate_) or, in a claim, stamp an unstamped
 * row the operator was shown, exactly as shown. setup() turns box codes on (ID_READY) once column ID_COL is empty.
 *
 * v11 holds (7 DEC 2026): a phone can hold a box (op "hold", by its code, under the lock). Its row's A..BJ turn solid red
 * (HOLD_COLOR) and a note on its customer cell says when, who and why; release puts back the colors the row had and adds
 * a RELEASED line. A hold never writes a cell value, and nothing else writes colors or notes, except an op that takes a
 * held box's code off its row (Not this box, Keep row N, Attach, Send as a new row, an older app's resend): it ends that
 * hold right there. The hold's truth is one script property per box on hold now (HOLD_<code>, HOLD_<code>:<tab>); ended
 * holds' keys are kept in HOLDS_DONE, so a retried request never brings a hold back. dayRows and locate tell every phone
 * which rows are held (from the properties already read: no extra Sheets read). New rows never land on a held row.
 *
 * v11 speed (9 DEC 2026; the phones still see v: 11, and many: 1 says printAddMany is here): printAddMany queues a box's
 * labels in one request, all or nothing; the label queue takes its own lock when the script is bound to the sheet (the
 * document lock; printLock in doGet), else the script lock as before; printWait looks every 0.5 s. A send reads each thing
 * it needs once (the spreadsheet, the watch list's place, column B, the rows around the free rows, the read-back) and
 * makes every check as before. A busy API is asked once more after 1.5 s; warm warms standard and fast mode (effort medium).
 *
 * v11 step times (9 DEC 2026, owner: measure on real phones): every answer also carries ms (this request's time here); a
 * send, claim, photo save and sheet check carry t (ms per step: lock wait, sheet reads and writes, repeat check, free rows,
 * read-back, cache), and a Claude call carries t.api (Claude's own time), fast ('used', 'fell' = the fast try failed and it
 * went again at standard speed, 'off', 'no') and calls (each try). Additive: the phones still see v: 11.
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
 * 5 minutes, at most 10 per device name and 50 total are handed out per 10 minutes, and 5 wrong numbers lock linking for 15 minutes.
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
 *   HOLD_COLOR         optional, default #ff0000: the solid red of a held row (#rrggbb or #rgb; anything else is ignored)
 *   HOLD_…             one per box on hold now (written by the app; HOLD_<code>, or HOLD_<code>:<tab> for another log)
 *   HOLDS_DONE         the keys of holds that ended (written by the app, kept small)
 *
 * Update all three deployments together: create one New version, then set the other two to that same version.
 * Open script.google.com → My projects and confirm this project lists all three deployments before editing.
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
  ID_COL: '63',                                        // BK: each row's box code (hidden; setup() turns it on)
};
const PROPS = PropertiesService.getScriptProperties();
const prop = k => PROPS.getProperty(k) || DEFAULTS[k] || '';
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const VERSION = 11;

// many: 1 — printAddMany is here (9 DEC 2026); printLock: which lock the label queue uses ('document': its own).
function doGet() { reqReset_(); return out({ ok: true, app: '700 Islands Intake backend', v: VERSION, ids: ids_() ? 1 : 0, hold: 1, many: 1, printLock: docLock_() ? 'document' : 'script' }); }

function doPost(e) {
  reqReset_();                                           // (read again for each request: setup() may have run meanwhile)
  try {
    const req = JSON.parse(e.postData.contents);
    T_.op = String(req.op || '').slice(0, 20); T_.n = Array.isArray(req.rows) ? req.rows.length : Array.isArray(req.jobs) ? req.jobs.length : 0;
    const token = PROPS.getProperty('INTAKE_TOKEN');
    if (!token) return out({ error: 'INTAKE_TOKEN is not set in the script’s Script properties.' });
    // Linking a new device needs no access code: it only gets one after a linked device types its number.
    if (req.op === 'pairStart') return out(pairStart_(req));
    if (req.op === 'pairPoll') return out(pairPoll_(req));
    if (req.op === 'printPeek') return out(printPeek_(!!authed_(req.token, token)));
    const who = authed_(req.token, token);
    if (!who) return out({ error: 'Wrong access code.' });
    switch (req.op) {
      case 'pairApprove': return out(pairApprove_(req, who));
      case 'devices': { const t = tabOf_(who); return out({ devices: devices_(isMain_(t) ? '' : t), self: who.id, tab: t, mainTab: mainTab_() }); }
      case 'unlink': return out(unlink_(req, who));
      // The app's "Logs into tab" picker (1 DEC 2026): the logs a new device may be linked to, main first.
      case 'tabs': { const t = tabOf_(who); return out({ tabs: isMain_(t) ? logTabs_() : [t], tab: t, mainTab: mainTab_() }); }
      case 'setTab': return out(setTab_(req, who));
      case 'ping': return out({ ok: true, v: VERSION, ids: ids_() ? 1 : 0, hold: 1, many: 1, model: model_(), fastModel: fastModel_(), tab: tabOf_(who), mainTab: mainTab_(), tabs: true, logs: logTabs_(), nextRow: +prop(key_('NEXT_ROW', tabOf_(who))), hasKey: !!PROPS.getProperty('ANTHROPIC_API_KEY') });
      case 'claude': return out(callClaude_(req));
      case 'warm': return out(warm_(req));
      case 'watch': return out({ names: watchList_() });
      case 'dupes': return out(findDupes_(req.trackings || [], who));
      case 'append': return out(appendRows_(req.rows || [], !!req.checkDupes, who, +req.cv || 0));
      case 'update': return out(updateRow_(req, who));
      case 'photos': return out(savePhotos_(req, who));
      case 'dayRows': return out(dayRows_(req, who));
      // Box codes (v11): every write after the send names the box's stamp, never a row number.
      case 'locate': return out(needIds_(() => locate_(req, who)));
      case 'photosId': return out(needIds_(() => photosId_(req, who)));
      case 'updateId': return out(needIds_(() => updateId_(req, who)));
      case 'claim': return out(needIds_(() => claim_(req, who)));
      case 'hold': return out(needIds_(() => hold_(req, who)));          // v11 holds: hold a box, or release it
      case 'photoGet': return out(photoGet_(req));
      case 'printAdd': return out(printAdd_(req, who));
      case 'printAddMany': return out(printAddMany_(req, who));        // 9 DEC 2026: a box's labels in one request
      case 'printTake': return out(printTake_());
      case 'printWait': return out(printWait_(req));
      case 'printDone': return out(printDone_(req));
    }
    return out({ error: 'Unknown request.' });
  } catch (err) {
    return out(Object.assign({ error: String(err && err.message || err) }, err && err.info || {}));   // a coded refusal: {code, ...}
  }
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(timed_(o))).setMimeType(ContentService.MimeType.JSON); }
/* Step times (owner, Dec 9 2026: measure on real phones): every answer says how long this request took here (ms), and one
   that marked its steps (a send, a claim, a photo save, a sheet check, a Claude call) says each step's ms (t). Clock marks
   only: nothing is read or written for them, and an app that doesn't know them ignores them. */
let T_ = null;
function tick_(k) { if (!T_) return; const n = Date.now(); T_.t[k] = (T_.t[k] || 0) + n - T_.last; T_.last = n; }
function timed_(o) {
  if (!T_ || !o || typeof o !== 'object' || Array.isArray(o)) return o;
  const x = Object.assign({}, o, { ms: Date.now() - T_.t0 });
  if (Object.keys(T_.t).length) x.t = Object.assign({}, T_.t, { rest: Date.now() - T_.last }, o.t || {});   // rest: after the last mark
  // The same step times are kept for 6 hours (the last STEPS_KEEP requests, the printer's waits left out), so they can be read
  // without a phone: run showSteps() from the editor (owner, Dec 9 2026: "use live to keep track"). Times and request kinds
  // only: no names, numbers or codes. A lost write when two requests end at once only drops a sample.
  if (T_.op && !/^print(Wait|Peek|Take|Done)$/.test(T_.op)) try {
    const c = cache_(); let a = []; try { a = JSON.parse(c.get('STEPS') || '[]'); } catch (e) {}
    a.push({ at: new Date().toISOString().slice(11, 19), op: T_.op, n: T_.n || 0, ms: x.ms, t: x.t || {}, calls: T_.calls.map(k => [k.speed, k.code, k.ms]), err: o.error ? String(o.error).slice(0, 80) : undefined });
    c.put('STEPS', JSON.stringify(a.slice(-STEPS_KEEP)), 21600);
  } catch (e) {}
  return x;
}
const STEPS_KEEP = 150;
/** Run from the editor (select showSteps → Run): the kept step times, newest last, one line each (UTC times). */
function showSteps() { JSON.parse(cache_().get('STEPS') || '[]').forEach(s => Logger.log(JSON.stringify(s))); }

/* ---------------- Access codes and linked devices ---------------- */
const PAIR_TTL = 300;                 // a link number lives 5 minutes
const PAIR_STARTS = 10;               // per name; shared cap is 50 in 10 minutes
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
  tick_('before');
  if (!lock.tryLock(20000)) throw new Error('The backend is busy. Try again in a moment.');
  tick_('lock');                                         // (step times: the wait for the lock)
  try { return fn(); } finally { lock.releaseLock(); }
}
/** 9 DEC 2026: the label queue's own lock, so a label doesn't wait behind a send (sends hold the script lock). It is the
 *  document lock when the script is bound to the sheet, and the script lock (as before) when it is not: Apps Script gives
 *  a stand-alone script no document lock (null). Every op that changes printQ takes this one lock, so they never mix.
 *  Not a CacheService "lock": the cache has no atomic put-if-absent (two requests can both see it free and both go on)
 *  and may drop an entry before its time, so a label could be lost or printed twice. printLock in doGet says which. */
const docLock_ = () => (LockService.getDocumentLock ? LockService.getDocumentLock() : null);
function printLock_(fn) {
  const lock = docLock_() || LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('The backend is busy. Try again in a moment.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/** New device: get a 6-digit number for its screen, plus a private pair id only this device knows (used to poll).
 *  (Don't use the word s-h-o-w in comments here: Apps Script then asks for an extra UI permission and the web app stops.) */
function pairStart_(req) {
  return withLock_(() => {
    // Apps Script does not expose the caller IP; use its device name so one caller cannot spend every slot.
    const caller = sha_(String(req.name || 'Unnamed device').trim().toLowerCase()).slice(0, 16);
    const c = cache_(), bucket = 'pairStarts:' + caller + ':' + Math.floor(Date.now() / 600000);
    const n = +(c.get(bucket) || 0), allBucket = 'pairStarts:all:' + Math.floor(Date.now() / 600000), all = +(c.get(allBucket) || 0);
    if (n >= PAIR_STARTS || all >= PAIR_STARTS * 5) throw new Error('Too many link requests. Wait 10 minutes and try again.');
    c.put(bucket, String(n + 1), 600); c.put(allBucket, String(all + 1), 600);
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
   v11: the queue keeps at most PRINT_MAX_Q jobs, and a job the helper has not taken yet is never cut to make room (the
   old q.slice(-100) dropped the OLDEST waiting labels while answering ok). Past the limit only jobs already handed out
   go, oldest first; when every job is still waiting, a new one is refused with an error, so the phone says it didn't
   go. `max` in the answer tells the phone where the limit is. */
const PRINT_TTL = 21600, PRINT_MAX_Q = 200;          // 200 jobs stay well under the cache's 100 KB per value
const printQ_ = c => JSON.parse(c.get('printQ') || '[]');
/** The initials in a label's footer, by the log of the device that asked for it (3 DEC 2026: Marc's labels say MRK).
 *  A log not listed here prints MBS, like every label before. */
const LABEL_TAGS = { MARC: 'MRK' };
const labelTag_ = tab => Object.prototype.hasOwnProperty.call(LABEL_TAGS, tab) ? LABEL_TAGS[tab] : 'MBS';
function printPeek_(markOnline) {
  const c = cache_(), now = Date.now();
  if (markOnline) c.put('printSeen', String(now), PRINT_TTL);
  return { n: printQ_(c).filter(j => !j.taken || now - j.taken > 120000).length };
}
function printAdd_(req, who) {
  const name = printName_(req), { piece, copies } = printJob_(req);
  const tag = labelTag_(tabOf_(who));                        // whose label: MBS (main log) or MRK (Marc's)
  return printLock_(() => {
    const c = cache_(), q = printQ_(c), now = Date.now();
    const waiting = q.filter(j => !j.taken || now - j.taken > 120000).length;
    if (waiting >= PRINT_MAX_Q) throw new Error(`The label queue is full: ${waiting} labels are waiting for the label printer on the laptop. Start it, then print this label again.`);
    const job = { id: rand_().slice(0, 16), name, piece, copies, tag, at: now };
    q.push(job);
    while (q.length > PRINT_MAX_Q) { const i = q.findIndex(j => j.taken); if (i < 0) break; q.splice(i, 1); }   // handed out already: the helper has it
    c.put('printQ', JSON.stringify(q), PRINT_TTL);
    const seen = +(c.get('printSeen') || 0);
    return { ok: true, id: job.id, waiting: waiting + 1, max: PRINT_MAX_Q, printerOnline: now - seen < 60000 };
  });
}
/** 9 DEC 2026, printAddMany {name, jobs: [{piece, copies}]}: a box's whole set of labels in ONE request (one lock), all or
 *  nothing: when the queue can't take every one of them none goes, and the error says how many fit. Each job is checked
 *  as printAdd checks one (piece cleaned, copies 1–5); at most PRINT_MANY jobs (one box's numbered set: the app prints up
 *  to 99). They go into the queue in the order given, so the helper prints them in that order. → {ok, ids (in that
 *  order), waiting, max, printerOnline} (as printAdd's). printAdd stays for older apps. */
const PRINT_MANY = 99;
function printAddMany_(req, who) {
  const name = printName_(req), list = req.jobs;
  if (!Array.isArray(list) || !list.length) throw new Error('No labels to print.');
  if (list.length > PRINT_MANY) throw new Error(`Too many labels in one request (${list.length}): at most ${PRINT_MANY}. Nothing was queued.`);
  const jobs = list.map(j => printJob_(j || {})), tag = labelTag_(tabOf_(who)), n = jobs.length;
  return printLock_(() => {
    const c = cache_(), q = printQ_(c), now = Date.now();
    const waiting = q.filter(j => !j.taken || now - j.taken > 120000).length, room = Math.max(0, PRINT_MAX_Q - waiting);
    if (n > room) throw new Error(`The label queue is full: ${waiting} labels are waiting for the label printer on the laptop, so only ${room} more fit and none of these ${n} went. Start it, then print these labels again.`);
    const add = jobs.map(j => ({ id: rand_().slice(0, 16), name, piece: j.piece, copies: j.copies, tag, at: now }));
    q.push.apply(q, add);
    while (q.length > PRINT_MAX_Q) { const i = q.findIndex(j => j.taken); if (i < 0) break; q.splice(i, 1); }   // (only jobs handed out already go)
    c.put('printQ', JSON.stringify(q), PRINT_TTL);
    const seen = +(c.get('printSeen') || 0);
    return { ok: true, ids: add.map(j => j.id), waiting: waiting + n, max: PRINT_MAX_Q, printerOnline: now - seen < 60000 };
  });
}
function printName_(req) {
  const name = String(req.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw new Error('No customer name to print.');
  return name;
}
const printJob_ = j => ({ piece: String(j.piece || '').replace(/[^0-9 \/]/g, '').trim().slice(0, 12) || '1 / 1', copies: Math.min(5, Math.max(1, parseInt(j.copies, 10) || 1)) });
function printTake_() {
  return printLock_(() => {
    const c = cache_(), q = printQ_(c), now = Date.now();
    const jobs = q.filter(j => !j.taken || now - j.taken > 120000);
    jobs.forEach(j => { j.taken = now; });
    c.put('printQ', JSON.stringify(q), PRINT_TTL);
    c.put('printSeen', String(now), PRINT_TTL);
    return { jobs: jobs.map(j => ({ id: j.id, name: j.name, piece: j.piece, copies: j.copies, at: j.at, tag: j.tag || 'MBS' })) };   // a job queued before tags: MBS
  });
}
/** Label printer, v6: one request that waits up to ~20 s and answers the moment a label is waiting
 *  (instead of asking every few seconds), so a label starts printing right after "Print" is tapped. */
function printWait_(req) {
  const c = cache_(), until = Date.now() + Math.min(20, Math.max(1, +req.wait || 20)) * 1000;
  c.put('printSeen', String(Date.now()), PRINT_TTL);
  while (Date.now() < until) {
    const now = Date.now();
    if (printQ_(c).some(j => !j.taken || now - j.taken > 120000)) return printTake_();
    Utilities.sleep(500);                                // 9 DEC 2026: every half second (was 1 s)
  }
  return { jobs: [] };
}
function printDone_(req) {
  const ids = (Array.isArray(req.ids) ? req.ids : []).map(String);
  return printLock_(() => {
    const c = cache_();
    c.put('printQ', JSON.stringify(printQ_(c).filter(j => ids.indexOf(j.id) < 0)), PRINT_TTL);
    return { ok: true };
  });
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
  // A device never moves itself off the main log: it could not move itself back (only a main-log device may move one).
  if (who.id && id === who.id && !isMain_(tab)) throw new Error('A device can’t move itself to ' + logName_(tab) + ' (it couldn’t move back). Move it from another device of ' + mainTab_() + '.');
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

/** again: the one retry (9 DEC 2026) was used, or isn't wanted (warm). A busy or failing API (429, 500, 502, 503, 529,
 *  "overloaded") is asked once more after 1.5 s, when the failed try came back within 30 s (the whole request then stays
 *  far under Apps Script's 6 minutes); never a refused request (400, 401, 403). */
const RETRY_CODES_ = [429, 500, 502, 503, 529];
function post_(body, again) {
  const key = PROPS.getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set in the script’s Script properties.');
  const headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  const betas = [];
  if (/opus|fable|sonnet-5-5/.test(body.model)) { body.fallbacks = 'default'; betas.push('server-side-fallback-2026-07-01'); }
  if (body.speed === 'fast') betas.push('fast-mode-2026-02-01');
  if (betas.length) headers['anthropic-beta'] = betas.join(',');
  const t0 = Date.now();
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', headers, payload: JSON.stringify(body), muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) {}
  // step times: each try's speed, answer and ms (a fast try that failed and went again at standard speed shows here)
  if (T_) T_.calls.push(Object.assign({ speed: body.speed === 'fast' ? 'fast' : 'standard', code, ms: Date.now() - t0 }, code !== 200 ? { why: String(j.error && (j.error.type + ': ' + j.error.message) || '').slice(0, 160) } : {}));
  if (code !== 200 && body.speed === 'fast') {            // retry reads without fast mode; only an account restriction lasts an hour
    const msg = String(j.error && j.error.message || '');
    if (/fast.?mode.{0,45}(not available|unavailable|unsupported).{0,35}(account|organization)|(?:account|organization).{0,35}(cannot|can.t|not eligible|not allowed).{0,20}fast.?mode/i.test(msg)) CacheService.getScriptCache().put('fastOff', '1', 3600);
    delete body.speed; return post_(body, again);
  }
  const busy = RETRY_CODES_.indexOf(code) >= 0 || (code !== 200 && [400, 401, 403].indexOf(code) < 0 && /overloaded/i.test(String(j.error && (j.error.type + ' ' + j.error.message) || '')));
  if (busy && !again && Date.now() - t0 < 30000) { Utilities.sleep(1500); return post_(body, true); }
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
  // Older phones omit waiting and keep the old default; v40 pays for speed only when a worker waits.
  const speedPref = PROPS.getProperty('SPEED') || 'fast';
  if (!fast && speedPref === 'fast' && /opus/.test(model) && !CacheService.getScriptCache().get('fastOff') && (req.waiting === undefined || req.waiting)) body.speed = 'fast';
  const asked = body.speed === 'fast', off = !fast && !asked && speedPref === 'fast' && /opus/.test(model) && (req.waiting === undefined || !!req.waiting);
  let j;
  try { j = post_(body); } finally { claudeTimes_(asked, off); }
  if (j.stop_reason === 'refusal') throw new Error('Claude declined to read these photos.');
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  if (!text.trim()) throw new Error('Claude returned an empty answer. Try again.');
  return Object.assign({ text, model: j.model, usage: j.usage || null, truncated: j.stop_reason === 'max_tokens' }, T_ && T_.fast ? { fast: T_.fast, calls: T_.calls } : {});
}
/** Step times of a Claude call: t.api the last try's ms (Claude's own time for this answer), t.tries, t.waits (the 1.5 s
 *  wait before a busy API's retry); fast: 'used' | 'fell' (the fast try failed and the read went again at standard speed:
 *  calls says why) | 'off' (fast mode switched off for an hour after an account refusal) | 'no' (not asked). */
function claudeTimes_(asked, off) {
  if (!T_ || !T_.calls.length) return;
  const last = T_.calls[T_.calls.length - 1], all = T_.calls.reduce((a, c) => a + c.ms, 0);
  T_.t.api = last.ms; T_.t.tries = T_.calls.length; T_.t.waits = Math.max(0, Date.now() - T_.last - all);
  T_.fast = asked ? (last.speed === 'fast' ? 'used' : 'fell') : off ? 'off' : 'no';
  T_.last = Date.now();
}

/** Load the rules into the prompt cache before the first box is read (max_tokens 0 = nothing generated). 9 DEC 2026: as the
 *  reads use it — effort medium (a label read's), in standard AND fast mode (a read a worker waits on: callClaude_), since
 *  a cache entry is only used by requests of the same speed and effort. Fast only where callClaude_ would use it. No retry
 *  (best effort: the first read warms it anyway). */
function warm_(req) {
  if (!req.system) return { ok: true };
  const body = () => ({
    model: model_(), max_tokens: 0, output_config: { effort: 'medium' },
    system: [{ type: 'text', text: String(req.system), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: 'ok' }],
  });
  const fast = (PROPS.getProperty('SPEED') || 'fast') === 'fast' && /opus/.test(model_()) && !CacheService.getScriptCache().get('fastOff');
  const one = b => { try { const j = post_(b, true); return { ok: true, usage: j.usage || null }; } catch (e) { return { ok: false, error: String(e.message || e) }; } };
  const quick = fast ? one(Object.assign(body(), { speed: 'fast' })) : null, std = one(body());   // (fast first: a worker waits on it)
  return quick ? Object.assign({}, std, { ok: std.ok && quick.ok, fast: quick }) : std;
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
/* 9 DEC 2026 (speed): what a request reads of the sheet that can't change under it is read once per request (reqReset_):
   the spreadsheet and its tabs, the watch list's place, and column B (findEnd_ wide, colB_). Each check is as before. */
let ssMemo_ = null, shMemo_ = {}, stopMemo_ = null, bMemo_ = {};
function reqReset_() { idsMemo_ = null; ssMemo_ = null; shMemo_ = {}; stopMemo_ = null; bMemo_ = {}; T_ = { t0: Date.now(), last: Date.now(), t: {}, calls: [] }; }
function sheetOf_(tab) {
  if (shMemo_[tab]) return shMemo_[tab];
  const sh = (ssMemo_ || (ssMemo_ = SpreadsheetApp.openById(prop('SHEET_ID')))).getSheetByName(tab);
  if (!sh) throw new Error('Tab "' + tab + '" not found in the sheet.');
  return (shMemo_[tab] = sh);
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
function watchRange_(sh) {
  const ss = sh.getParent(); let r = ss.getRangeByName('WATCH_LIST');
  const a1 = r ? '' : PROPS.getProperty('WATCH_RANGE');
  if (a1) {
    try { r = sh.getRange(a1); } catch (e) { throw new Error('The WATCH_RANGE script property (' + a1 + ') is not a valid range.'); }
    ss.setNamedRange('WATCH_LIST', r);
  }
  if (r && r.getSheet().getName() !== sh.getName()) throw new Error('The named range WATCH_LIST is not on the main log tab.');
  if (r) try {
    const at = r.getA1Notation(), row = String(r.getRow());
    if (PROPS.getProperty('WATCH_RANGE') !== at) PROPS.setProperty('WATCH_RANGE', at);
    if (PROPS.getProperty('WATCH_START') !== row) PROPS.setProperty('WATCH_START', row);
  } catch (e) {}
  return r;
}
function watchStop_() {                               // (once per request: the backend never moves rows)
  if (stopMemo_ !== null) return stopMemo_;
  let w = null; try { w = watchRange_(sheet_()); } catch (e) {} return (stopMemo_ = (w ? w.getRow() : (+prop('WATCH_START') || 999999)) - 1);
}

/** Last row with something in column B (above the watch-list block on the main tab), plus the column values
 *  read on the way. Starts from the log's stored NEXT_ROW; a log the app never wrote to is searched upwards
 *  from its last usable row. */
function findEnd_(sh, tab, wide) {
  tab = tab || mainTab_();
  const stop = stopOf_(sh, tab), hint = +prop(key_('NEXT_ROW', tab)) || 0;
  // wide (a send, a repeat check): column B from row 2 comes in the same read, for dupesAll_ (colB_): one read, not two
  const readB = (lo, hi) => wide ? colB_(sh, tab, hi).slice(lo - 2, hi - 1) : sh.getRange('B' + lo + ':B' + hi).getDisplayValues();
  if (hint) {
    let from = Math.min(Math.max(2, hint - 1), stop);
    for (let hop = 0; hop < 60; hop++) {
      const to = Math.min(from + 300, stop);
      if (to < from) break;
      const vals = readB(from, to);
      let last = -1;
      vals.forEach((r, i) => { if (String(r[0]).trim() !== '') last = i; });
      if (last < 0) break;
      if (last === vals.length - 1 && to < stop) { from = to + 1; continue; }
      return { L: from + last, vals: vals.slice(0, last + 1), from };
    }
    let hi = Math.min(Math.max(2, hint - 2), stop);
    for (let i = 0; i < 100 && hi >= 2; i++) {
      const lo = Math.max(2, hi - 59);
      const vals = readB(lo, hi);
      let last = -1;
      vals.forEach((r, k) => { if (String(r[0]).trim() !== '') last = k; });
      if (last >= 0) return { L: lo + last, vals: vals.slice(0, last + 1), from: lo };
      hi = lo - 1;
    }
  }
  for (let hi = stop; hi >= 2;) {                                     // no usable hint: look up from the bottom
    const lo = Math.max(2, hi - 299);
    const vals = readB(lo, hi);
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
/** Column B of a tab as shown, rows 2 … hi (index i is row i + 2): read once per request, then only extended (the part not
 *  read yet). Only a request's repeat check reads it (findEnd_ wide, dupesAll_), before that request writes anything. */
function colB_(sh, tab, hi) {
  const m = bMemo_[tab] || (bMemo_[tab] = { to: 1, vals: [] });
  if (hi > m.to) { m.vals = m.vals.concat(sh.getRange('B' + (m.to + 1) + ':B' + hi).getDisplayValues()); m.to = hi; }
  return m.vals;
}
function lastSep_(vals, from) {
  for (let i = vals.length - 1; i >= 0; i--) { const d = dayOf_(vals[i][0]); if (d) return { row: from + i, day: d }; }
  return null;
}
/** First of n consecutive rows with free A–G and no photo formulas. An old link can belong to a delivery the office
 *  intends to restore. Leave it there; clearing it separately by row number can hit a live row moved by hand.
 *  v11 holds: nor a row a hold keeps (heldIn_): a held row emptied or cleared by hand stays as it is until it is released. */
function nextFree_(sh, row, n, stop, tab, near) {
  while (row + n - 1 <= stop) {
    let hit = -1;
    sh.getRange(row, idCfg_().photo, n, 15).getFormulas().forEach((r, i) => { if (r.some(Boolean)) hit = i; });
    if (hit < 0 && !near) sh.getRange(row, 1, n, 7).getDisplayValues().forEach((r, i) => { if (!freeRow_(r, tab)) hit = i; });
    if (hit < 0) hit = heldIn_(sh, row, n, tab);
    // near(row, n) (a send, 9 DEC 2026): A–G from its one read of the rows around them (cutStart_), made last, right before
    // the write (the first rows that pass every check are the same whatever order the checks run in)
    if (hit < 0 && near) near(row, n).forEach((r, i) => { if (!freeRow_(r, tab)) hit = i; });
    if (hit < 0) return row;
    row += hit + 1;
  }
  if (tab && !isMain_(tab)) throw new Error('The ' + tab + ' tab is full (row ' + stop + '). Add rows at the bottom of that tab.');
  throw new Error('Not enough empty rows above the watch list block (row ' + (stop + 1) + '). Insert rows above it in the sheet' +
    (sh.getParent().getRangeByName('WATCH_LIST') ? '.' : ', then name the watch list cells WATCH_LIST (Data → Named ranges).'));
}

/** Every row logged on one day, from any device or typed by hand (read-only; pages back up to 3,000 rows). With box codes
 *  each row also gives its stamp (bid, '' for none), and the answer says the version and whether codes are on. A held
 *  box's row also gives its hold (from the properties already read: no extra Sheets read). */
function dayRows_(req, who) {
  const day = String(req.day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Bad day.');
  tick_('before');
  const tab = tabOf_(who), b = dayBlock_(sheetOf_(tab), tab, day), on = ids_(), held = on ? holds_(tab) : {};
  tick_('read');
  const rows = b.rows.map(r => !on ? { row: r.row, cells: r.cells, pics: r.pics } : r.bid && held[r.bid] ? Object.assign({}, r, { hold: pub_(held[r.bid]) }) : r);
  return { rows, tab, from: b.from, v: VERSION, ids: on ? 1 : 0, hold: 1, many: 1 };
}
/** A day's block of rows → {rows: [{row, cells: A–H as shown, pics, bid}], from} (bid read only with box codes on). */
function dayBlock_(sh, tab, day) {
  const end = findEnd_(sh, tab), floor = Math.max(2, end.L - 3000);
  const to = Math.min(end.L + 50, stopOf_(sh, tab));                     // a few past the end: rows typed without a tracking number
  let from = Math.max(2, end.L - 500), vals = sh.getRange(from, 1, to - from + 1, 8).getDisplayValues();
  // Another person's log: a row's day is the separator above it, and a late box for an earlier day X adds "sep X, its
  // row, sep of the newest day again" at the bottom (appendRows_). So the topmost separator read for the day starts its
  // first block only when the one before it is an earlier day's that is no late box's (the one before THAT is not later
  // than it); or nothing of the day is above when every separator read is an earlier day's (a late block always ends
  // with the newest day's separator). Otherwise it reads further back, as before (up to 3,000 rows).
  const started = () => {
    const seps = vals.map(r => !String(r[0]).trim() && dayOf_(r[1])).filter(Boolean);
    if (isMain_(tab)) return seps.some(d => d <= day);
    const i = seps.indexOf(day);
    if (i < 0) return seps.length > 0 && seps.every(d => d < day);
    return i >= 2 && seps[i - 1] < day && seps[i - 2] <= seps[i - 1];
  };
  while (from > floor && !started()) {
    const lo = Math.max(floor, from - 500);
    vals = sh.getRange(lo, 1, from - lo, 8).getDisplayValues().concat(vals);
    from = lo;
  }
  const hit = []; let separatorDay = !isMain_(tab) ? ((sepAbove_(sh, from) || {}).day || '') : '';
  vals.forEach((r, i) => {
    if (!String(r[0]).trim() && dayOf_(r[1])) { separatorDay = dayOf_(r[1]); return; } // MARC hand-entered rows use their separator day
    const rowDay = isMain_(tab) ? dayOf_(r[7]) : (separatorDay || dayOf_(r[7]));
    if (rowDay === day && !freeRow_(r, tab)) hit.push(i);
  });
  const span = hit.length ? hit[hit.length - 1] - hit[0] + 1 : 0;
  const links = span ? sh.getRange(from + hit[0], idCfg_().photo, span, 15).getFormulas() : [];
  const bids = span && ids_() ? sh.getRange(from + hit[0], idCol_(), span, 1).getValues() : [];
  const bidOf = i => bids.length ? String(bids[i - hit[0]][0] == null ? '' : bids[i - hit[0]][0]).trim() : '';
  const rows = hit.map(i => ({ row: from + i, cells: vals[i].slice(0, 8), pics: picsIn_(links[i - hit[0]]), bid: bidOf(i) }));
  return { rows, tab, from };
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
/* ---------------- Box codes (v11) ----------------
   A row's box code (stamp) is "<box id>.<device tag>" in column ID_COL. Only the backend writes or clears one: it writes
   one when it appends a row and when a claim succeeds; it clears one on keep and release, on a separator row, and when
   "Send as a new row" finds the box's old stamp on an emptied row. It is an ordinary cell, so it moves with its row (a
   whole row inserted, deleted, dragged, cut and pasted, or sorted) and is copied with a copied row (two rows, one code:
   nothing is written until one is kept). A part of a row moved (A:G only) leaves it behind: the gate catches that. */
let idsMemo_ = null;
function idCfg_() {                                    // once per request (doPost resets it): no Properties read per row
  if (idsMemo_) return idsMemo_;
  const all = PROPS.getProperties() || {}, get = k => all[k] || DEFAULTS[k] || '';
  return (idsMemo_ = { ready: get('ID_READY') === '1', col: +get('ID_COL') || 63, photo: +get('PHOTO_COL') || 48, all });   // (all: the hold records, holds_)
}
const ids_ = () => idCfg_().ready;
const idCol_ = () => idCfg_().col;
const STAMP_RE_ = /^[0-9a-z]{4,40}\.[0-9a-f]{4}$/, BOXID_RE_ = /^[0-9a-z]{4,40}$/;
/** The device part of a stamp: a device's own code (the main access code: 'main'), so every phone's boxes differ. */
const devTag_ = who => sha_((who && who.id) || 'main').slice(0, 4);
const stampOf_ = (boxId, who) => boxId + '.' + devTag_(who);
const idPart_ = s => String(s).split('.')[0];
function needIds_(fn) {
  if (!ids_()) refuse_('NO_IDS', 'Box codes are not set up: run setup() in the script editor.');
  return fn();
}
/** A refusal the app acts on: {error, code, ...extra}. Nothing was written. */
function refuse_(code, msg, extra) { const e = new Error(msg); e.info = Object.assign({ code }, extra || {}); throw e; }
/** Column ID_COL from row 2 to the last row the app may write (one read) → trimmed strings; index i is row i + 2. Read it
 *  again inside the lock right before a write: a row moved by hand meanwhile makes an earlier read wrong. */
function readIds_(sh, tab) {
  const last = Math.min(sh.getLastRow(), stopOf_(sh, tab));
  if (last < 2) return [];
  return sh.getRange(2, idCol_(), last - 1, 1).getValues().map(r => String(r[0] == null ? '' : r[0]).trim());
}
const rowsWith_ = (ids, stamp) => ids.reduce((a, s, i) => (s === stamp ? a.concat(i + 2) : a), []);
const rowsOfBox_ = (ids, boxId) => ids.reduce((a, s, i) => (s && idPart_(s) === boxId ? a.concat(i + 2) : a), []);
/** A real tracking number: it alone tells a box's row from its neighbours'. A vendor's name or a freight BOL (pallets of
 *  one delivery share it) doesn't. */
const strongTrk_ = t => !!dupKey_(t) && !/^(DELIVERED BY|PICK ?UP BY|PICKED UP)/.test(caps_(t));
/** Does the row still look like the box the operator last accepted (exp7, A–G)? '' = yes, 'CHECK' = the write waits for a
 *  tap on the phone. A real tracking number: only the tracking counts (a weight fixed by hand is fine). Otherwise A–G. */
function gate_(live7, exp7) {
  if (!Array.isArray(exp7) || exp7.length !== 7) return 'CHECK';
  if (strongTrk_(exp7[1])) return dupKey_(live7[1]) !== dupKey_(exp7[1]) ? 'CHECK' : '';
  return live7.slice(0, 7).some((v, i) => cellKey_(v, i) !== cellKey_(exp7[i], i)) ? 'CHECK' : '';
}
const exact_ = (a, b) => Array.isArray(b) && b.length === 7 && a.slice(0, 7).every((v, i) => cellKey_(v, i) === cellKey_(b[i], i));
const empty_ = (row8, tab) => freeRow_(row8, tab);
function seven_(a, what) {
  if (!Array.isArray(a) || a.length !== 7) throw new Error('Missing ' + what + '.');
  return a.map(v => String(v == null ? '' : v));
}
const idAt_ = (sh, row) => { const v = sh.getRange(row, idCol_()).getValue(); return String(v == null ? '' : v).trim(); };
function rowLog_(line) {                               // the last 20 writes a hand insert or delete may have shifted (MOVED)
  const was = String(PROPS.getProperty('ROWLOG') || '').split('\n').filter(Boolean);
  PROPS.setProperty('ROWLOG', was.concat(line).slice(-20).join('\n'));
}
function moved_(sh, R, stamp, what) {                  // after the write: still the stamp's row? (never prevented, always said)
  if (idAt_(sh, R) === stamp) return;
  rowLog_('MOVED ' + stamp + ' ' + R + ' ' + nowText_());
  refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row ' + R + ' was ' + what + '. Check rows ' + Math.max(2, R - 1) + '–' + (R + 1) + ' (File → Version history).', { row: R });
}
/** After a write by row number that only takes a box code off rows (claim keep and release, attach's old code, a resend's
 *  emptied row) or puts one on (a pre-codes row's code): a row inserted or deleted by hand in that instant sends it one
 *  row off, onto another box's row. ids0: the code column as read before (readIds_); Rs: the rows written; mine(code):
 *  the codes it meant to change; ok(ids): they are where they belong now; put: the code it put on (it comes off again).
 *  If not, the write missed its row: the rows moved by d (read from where every row of the code meant went, or else from
 *  how many rows the column gained or lost), so the row now at R came from R − d, and the code it had, gone from the sheet
 *  now, goes back. Either way the answer is MOVED with a ROWLOG line, as for every other write by code (a code gone with
 *  a row deleted by hand meanwhile is only said). → the code column as it is now. */
function codesCheck_(sh, tab, ids0, Rs, mine, ok, put) {
  SpreadsheetApp.flush();
  const ids1 = readIds_(sh, tab), col = idCol_();
  const tally = a => a.reduce((m, s) => { if (s) m[s] = (m[s] || 0) + 1; return m; }, {}), n0 = tally(ids0), n1 = tally(ids1);
  const lost = Object.keys(n0).filter(s => !mine(s) && (n1[s] || 0) < n0[s]), missed = !ok(ids1);
  if (!lost.length && !missed) return ids1;
  const at = a => a.reduce((o, s, i) => (s && mine(s) ? o.concat(i + 2) : o), []), was = at(ids0);
  if (put) rowsWith_(ids1, put).forEach(r => { sh.getRange(r, col).setValue(''); ids1[r - 2] = ''; });
  const now = at(ids1), dm = was.length && now.length === was.length && now.every((r, i) => r - was[i] === now[0] - was[0]) ? now[0] - was[0] : 0;
  const d = missed ? dm || ids1.length - ids0.length : 0, back = [];
  Rs.forEach(R => {
    const x = d ? ids0[R - d - 2] : '';
    if (x && lost.indexOf(x) >= 0 && back.indexOf(x) < 0 && !ids1[R - 2]) { sh.getRange(R, col).setValue(x); ids1[R - 2] = x; back.push(x); }
  });
  SpreadsheetApp.flush();
  const still = lost.filter(x => back.indexOf(x) < 0);
  rowLog_('MOVED ' + Rs.map(R => ids0[R - 2] || put || '-').join(',') + ' ' + Rs.join(',') + ' ' + nowText_() + (back.length ? ' put back ' + back.join(',') : '') + (still.length ? ' lost ' + still.join(',') : ''));
  refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row ' + Rs[0] + ' was changed. Check rows ' + Math.max(2, Rs[0] - 1) + '–' + (Rs[Rs.length - 1] + 1) + ' (File → Version history).', { row: Rs[0] });
}
function tabCheck_(req, who) {
  const tab = tabOf_(who);
  if (String(req.tab || '') !== tab) refuse_('OTHER_TAB', 'This box’s row is in ' + (req.tab || 'another log') + ', but this device logs into ' + tab + '. Nothing was written.', { tab });
  return tab;
}
function stampCheck_(stamp) {
  if (!STAMP_RE_.test(String(stamp || ''))) refuse_('BAD_STAMP', 'This box has no valid box code. Nothing was written.');
  return String(stamp);
}
/** The one row carrying the stamp, read now → its number; none: NO_ROW, two or more: TWO_ROWS. */
function oneRow_(sh, tab, stamp) {
  const hit = rowsWith_(readIds_(sh, tab), stamp);
  if (!hit.length) refuse_('NO_ROW', 'This box’s row is no longer in the sheet (deleted, or its box code was removed). Nothing was written.');
  if (hit.length > 1) refuse_('TWO_ROWS', 'Rows ' + hit.join(' and ') + ' both carry this box’s code (a row copied in the sheet?). Nothing was written.', { rows: hit });
  return hit[0];
}
/** The day of a row: its column H on the main log, the separator above it in another person's log. */
const rowDay_ = (sh, tab, row, h) => isMain_(tab) ? dayOf_(h) : ((sepAbove_(sh, row) || {}).day || dayOf_(h));

/** locate {stamps (20 at most), tab}: where each box's row is now → {at: {stamp: [{row, cells, day, empty, linkIds, hold?}]},
 *  noRowHold: {stamp: hold}} (5 rows at most each; hold: the box is held). noRowHold: each code asked that is on no row
 *  and still held (its row deleted, or cleared as a whole): a code on no row missing there is held no more — released on
 *  another phone, or ended — so its phone lets go of it too. Writes nothing. */
function locate_(req, who) {
  const tab = tabCheck_(req, who), sh = sheetOf_(tab), ids = readIds_(sh, tab), col = idCfg_().photo, held = holds_(tab);
  const stamps = (Array.isArray(req.stamps) ? req.stamps : []).map(String).filter(s => STAMP_RE_.test(s)).slice(0, 20), at = {}, noRowHold = {};
  stamps.forEach(st => {
    at[st] = rowsWith_(ids, st).slice(0, 5).map(row => {
      const v = sh.getRange(row, 1, 1, 8).getDisplayValues()[0];
      const o = { row, cells: v.slice(0, 7), day: rowDay_(sh, tab, row, v[7]) || '', empty: empty_(v, tab), linkIds: picsIn_(sh.getRange(row, col, 1, 15).getFormulas()[0]).map(p => p.id) };
      return held[st] ? Object.assign(o, { hold: pub_(held[st]) }) : o;
    });
    if (!at[st].length && held[st]) noRowHold[st] = pub_(held[st]);
  });
  return { hold: 1, at, tab, noRowHold };
}

/** photosId {stamp, tab, row (a hint for messages only), expect: A–G accepted, photos: [{label, photoId, name, b64}], keep:
 *  [{id, label}] (Drive files the box has already), drop: [driveId], dropNames: [name] (lost upload answers): the photos go to Drive (one already there by its name
 *  is reused, so a retry makes no new file), then their links go into the row that carries the stamp, found inside the
 *  lock right before the write, beside the links already there. → {ok, row, saved, links, dropped, missing, linkIds}. */
function photosId_(req, who) {
  const tab = tabCheck_(req, who), stamp = stampCheck_(req.stamp), sh = sheetOf_(tab);
  const expect = seven_(req.expect, 'the cells this box was accepted with');
  const photos = Array.isArray(req.photos) ? req.photos : [];
  const keep = (Array.isArray(req.keep) ? req.keep : []).filter(k => k && /^[\w-]{10,}$/.test(String(k.id)));
  const drop = (Array.isArray(req.drop) ? req.drop : []).map(String).filter(id => /^[\w-]{10,}$/.test(id));
  const dropNames = [...new Set((Array.isArray(req.dropNames) ? req.dropNames : []).map(String).filter(name => /^intake [\w-]+ [\w-]+\.jpg$/.test(name)))];
  oneRow_(sh, tab, stamp);                             // no row, or two: nothing is uploaded
  tick_('row');
  const folderId = prop('PHOTO_FOLDER_ID'), folder = DriveApp.getFolderById(folderId);
  const saved = photos.map(p => {
    const name = String(p.name || 'photo.jpg');
    const found = p.photoId ? folder.getFilesByName(name) : { hasNext: () => false };
    let file = null;
    while (found.hasNext()) { const candidate = found.next(); if (!candidate.isTrashed()) { file = candidate; break; } }
    if (!file) file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(p.b64), 'image/jpeg', name));
    return { label: p.label, id: file.getId(), url: file.getUrl() };
  });
  tick_('drive');                                      // (the uploads: outside the lock)
  const missing = [], kept = [];                       // files the box had already: only ones in the photo folder
  keep.forEach(k => {
    try {
      const f = DriveApp.getFileById(String(k.id)), parents = f.getParents();
      let inFolder = false;
      while (parents.hasNext()) if (parents.next().getId() === folderId) inFolder = true;
      if (inFolder && !f.isTrashed()) kept.push({ label: String(k.label || ''), id: f.getId(), url: f.getUrl() }); else missing.push(String(k.id));
    } catch (e) { missing.push(String(k.id)); }
  });
  const col = idCfg_().photo, dropping = new Set(drop);
  for (const name of dropNames) {
    const found = folder.getFilesByName(name);
    while (found.hasNext()) dropping.add(found.next().getId());
  }
  const links = kept.concat(saved).filter(l => !dropping.has(l.id)).slice(0, 15);
  tick_('keep');
  return withLock_(() => {
    const R = oneRow_(sh, tab, stamp), live = sh.getRange(R, 1, 1, 8).getDisplayValues()[0];
    tick_('check');
    if (empty_(live, tab)) refuse_('CLEARED', 'Row ' + R + ', which carries this box’s code, was emptied in the sheet. Nothing was written.', { row: R });
    if (gate_(live.slice(0, 7), expect)) refuse_('CHECK', 'Row ' + R + ' was changed in the sheet. Its photos wait until the box is checked.', { row: R, cells: live.slice(0, 7) });
    const range = sh.getRange(R, col, 1, 15), formulas = range.getFormulas()[0], values = range.getValues()[0];
    // A cell with a plain value (typed or pasted by hand) stays taken and is never written: only formulas are links,
    // and only the cells that change are written.
    const cells = formulas.slice(), taken = i => !!cells[i] || (!formulas[i] && values[i] !== '' && values[i] != null), changed = new Set();
    const linkId = f => (picsIn_([f])[0] || {}).id;
    for (let i = 0; i < 15; i++) if (dropping.has(linkId(formulas[i]))) { cells[i] = ''; changed.add(i); }
    let slot = 0;
    for (const l of links) {
      if (cells.some(f => linkId(f) === l.id)) continue;
      while (slot < 15 && taken(slot)) slot++;
      if (slot < 15) { cells[slot] = '=HYPERLINK("' + l.url + '","' + l.label + '")'; changed.add(slot++); }
    }
    changed.forEach(i => sh.getRange(R, col + i).setValue(cells[i]));
    SpreadsheetApp.flush();
    tick_('write');
    moved_(sh, R, stamp, 'written');
    const linkIds = picsIn_(sh.getRange(R, col, 1, 15).getFormulas()[0]).map(p => p.id);
    tick_('back');
    return { ok: true, row: R, saved, links, dropped: [...dropping], missing, linkIds, ...(dropNames.length ? { droppedNames: dropNames } : {}) };
  });
}

/** updateId {stamp, tab, expect: A–G accepted, expectCells: A–G as read just before, cells: A–G to write}: rewrites A–G of
 *  the row that carries the stamp. A corrected tracking already logged (in any log) is refused, as Update always was. */
function updateId_(req, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const tab = tabCheck_(req, who), stamp = stampCheck_(req.stamp), sh = sheetOf_(tab);
    const expect = seven_(req.expect, 'the cells this box was accepted with');
    const expectCells = seven_(req.expectCells, 'the sheet values checked before this update'), c = seven_(req.cells, 'the cells to write');
    const R = oneRow_(sh, tab, stamp), live = sh.getRange(R, 1, 1, 8).getDisplayValues()[0], live7 = live.slice(0, 7);
    if (empty_(live, tab)) refuse_('CLEARED', 'Row ' + R + ', which carries this box’s code, was emptied in the sheet. Nothing was written.', { row: R });
    if (gate_(live7, expect)) refuse_('CHECK', 'Row ' + R + ' was changed in the sheet. The change waits until the box is checked.', { row: R, cells: live7 });
    if (live7.some((v, i) => String(v == null ? '' : v) !== expectCells[i])) refuse_('CHANGED', 'Sheet row ' + R + ' changed while it was being checked. Try again.', { row: R, cells: live7 });
    const k = dupKey_(c[1]);
    if (k && k !== dupKey_(live7[1])) {
      const d = dupesAll_([String(c[1] || '')], tab, sh, findEnd_(sh, tab).L);
      if (Object.keys(d.hits).length) return { error: dupMsg_(d.info, 'Row ' + R + ' was not changed.'), code: 'REPEAT', dupes: d.hits, dupeInfo: d.info, tab };
    }
    sh.getRange(R, 2).setNumberFormat('@');
    const wt = c[3] === '' || c[3] == null || isNaN(Number(c[3])) ? (c[3] || '') : Number(c[3]);
    sh.getRange(R, 1, 1, 7).setValues([[caps_(c[0]), String(c[1] || ''), Number(c[2]) || 1, wt, caps_(c[4]), c[5], String(c[6] || '')]]);
    SpreadsheetApp.flush();
    moved_(sh, R, stamp, 'written');
    return { ok: true, row: R, cells: sh.getRange(R, 1, 1, 7).getDisplayValues()[0] };
  } finally {
    lock.releaseLock();
  }
}

/** claim {mode, tab, ...}: the one place a stamp goes onto a row the app didn't write, or comes off one.
 *  attach {boxId, day, expectCells}: the one row of that day holding exactly expectCells (what the operator was shown), with
 *    no stamp, gets this box's. byTracking {boxId, expectCells}: the same, found by a real tracking number among the last
 *    3,000 rows. Either: a box already on a filled row gets that row back (again).
 *  keep {stamp, expectCells}: of the rows carrying the stamp, the one holding exactly expectCells keeps it; the rest lose it.
 *  release {stamp, expectCells}: the stamp comes off its one row (which holds exactly expectCells). */
function claim_(req, who) {
  const lock = LockService.getScriptLock();
  tick_('before');
  lock.waitLock(30000);
  tick_('lock');                                         // (the rest: its work, timed_)
  try {
    const tab = tabCheck_(req, who), sh = sheetOf_(tab), col = idCol_(), mode = String(req.mode || '');
    const cellsAt = row => sh.getRange(row, 1, 1, 8).getDisplayValues()[0];
    if (mode === 'keep' || mode === 'release') {
      const stamp = stampCheck_(req.stamp), exp = seven_(req.expectCells, 'the cells shown'), ids = readIds_(sh, tab), hit = rowsWith_(ids, stamp);
      if (mode === 'release') {
        if (!hit.length) refuse_('NO_ROW', 'This box’s row is no longer in the sheet. Nothing was changed.');
        if (hit.length > 1) refuse_('TWO_ROWS', 'Rows ' + hit.join(' and ') + ' both carry this box’s code. Nothing was changed.', { rows: hit });
        if (!exact_(cellsAt(hit[0]), exp)) refuse_('NOT_EXACT', 'Row ' + hit[0] + ' changed in the sheet since it was shown. Nothing was changed.', { row: hit[0] });
        sh.getRange(hit[0], col).setValue('');
        codesCheck_(sh, tab, ids, [hit[0]], x => x === stamp, a => !rowsWith_(a, stamp).length);   // (read back: MOVED)
        lift_(sh, tab, stamp, hit[0], who, 'not this box');   // (held: the red comes off with the code)
        return { ok: true, row: hit[0] };
      }
      const same = hit.filter(r => exact_(cellsAt(r), exp));
      if (!same.length) refuse_('NOT_EXACT', 'No row carrying this box’s code holds what was shown (changed in the sheet since?). Nothing was changed.');
      if (same.length > 1) refuse_('TWINS', 'Rows ' + same.join(' and ') + ' hold exactly the same, so the app can’t tell which to keep. Nothing was changed.', { rows: same });
      const others = hit.filter(r => r !== same[0]);
      if (!others.length) return { ok: true, row: same[0], stamp };
      others.forEach(r => { if (idAt_(sh, r) === stamp) sh.getRange(r, col).setValue(''); });
      // read back: the stamp is on the one row holding what was shown, or the answer is MOVED
      const left = rowsWith_(codesCheck_(sh, tab, ids, others, x => x === stamp, a => { const at = rowsWith_(a, stamp); return at.length === 1 && exact_(cellsAt(at[0]), exp); }), stamp);
      // Held: the copies lose the red with the code (a NOT HELD line on a copy of the hold's note); the hold stays on the kept row.
      const rec = readHold_(stamp, tab);
      if (rec) {
        const by = holdBy_(who), now = nowText_();
        others.forEach(r => { restore_(sh, r, rec); noteLine_(sh, r, rec, 'NOT HELD ' + now + ' · ' + by + ' — copy of row ' + left[0] + '; the hold stays on row ' + left[0]); });
        rec.row = left[0]; saveHold_(stamp, tab, rec);
      }
      return { ok: true, row: left[0], stamp };
    }
    if (mode !== 'attach' && mode !== 'byTracking') throw new Error('Unknown claim.');
    const boxId = String(req.boxId || '');
    if (!BOXID_RE_.test(boxId)) refuse_('BAD_STAMP', 'This box has no valid box code. Nothing was attached.');
    const exp = seven_(req.expectCells, 'the cells shown'), s = stampOf_(boxId, who), ids = readIds_(sh, tab);
    const own = rowsOfBox_(ids, boxId), filled = own.filter(r => !empty_(cellsAt(r), tab));
    if (filled.length > 1) refuse_('TWO_ROWS', 'Rows ' + filled.join(' and ') + ' both carry this box’s code. Nothing was attached.', { rows: filled });
    if (filled.length === 1) return { row: filled[0], stamp: ids[filled[0] - 2], again: true, cells: cellsAt(filled[0]).slice(0, 7) };
    let cand;
    if (mode === 'attach') {
      const day = String(req.day || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Bad day.');
      cand = dayBlock_(sh, tab, day).rows.filter(r => exact_(r.cells, exp)).map(r => r.row);
      if (!cand.length) refuse_('NOT_EXACT', 'No row of ' + capsDay_(day) + ' holds exactly what was shown (changed in the sheet since?). Nothing was attached.');
    } else {
      if (!strongTrk_(exp[1])) refuse_('NOT_STRONG', 'This box’s tracking can’t find its row by itself. Nothing was attached.');
      const end = findEnd_(sh, tab), lo = Math.max(2, end.L - 3000), k = dupKey_(exp[1]), same = [];
      sh.getRange('B' + lo + ':B' + end.L).getDisplayValues().forEach((r, i) => { if (dupKey_(r[0]) === k) same.push(lo + i); });
      if (!same.length) refuse_('NOT_FOUND', 'This box’s tracking is not in the sheet’s last 3,000 rows. Nothing was attached.');
      cand = same.filter(r => exact_(cellsAt(r), exp));
      if (!cand.length) refuse_('NOT_EXACT', 'Its tracking is in row ' + same.join(', ') + ', but that row changed since this phone sent it. Nothing was attached.', { rows: same });
    }
    if (cand.length > 1) refuse_('TWINS', 'Rows ' + cand.join(' and ') + ' hold exactly this, so the app can’t tell which is this box. Nothing was attached.', { rows: cand });
    const R = cand[0], had = idAt_(sh, R);
    if (had) refuse_('TAKEN', 'Row ' + R + ' already belongs to another box. Nothing was attached.', { row: R, bid: had });
    heldOther_(sh, tab, R, boxId);                      // (another box's hold still on R: refused)
    own.forEach(r => { const v = idAt_(sh, r); if (v && idPart_(v) === boxId) sh.getRange(r, col).setValue(''); });   // its old code on an emptied row
    if (own.length) codesCheck_(sh, tab, ids, own, x => idPart_(x) === boxId, a => !rowsOfBox_(a, boxId).length);   // (read back: MOVED)
    own.forEach(r => lift_(sh, tab, ids[r - 2], r, who, 'attached to row ' + R));   // (held: the red comes off with the code)
    // its code held while it had no row (or another code of this box: its phone linked again since) ends here; row R may
    // be that hold's own row, moved or typed back by hand (its HELD block, no code): its colors come back first
    Object.keys(holds_(tab)).filter(x => x === s || (idPart_(x) === boxId && !rowsWith_(ids, x).length)).forEach(x => endNoRow_(sh, tab, x, who, R));
    sh.getRange(R, col).setValue(s);
    SpreadsheetApp.flush();
    if (!exact_(cellsAt(R), exp) || idAt_(sh, R) !== s) {
      if (idAt_(sh, R) === s) sh.getRange(R, col).setValue('');
      rowLog_('MOVED ' + s + ' ' + R + ' ' + nowText_());
      refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row ' + R + ' was attached, so nothing was attached. Check rows ' + Math.max(2, R - 1) + '–' + (R + 1) + '.', { row: R });
    }
    return { row: R, stamp: s, cells: cellsAt(R).slice(0, 7) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Holds (v11) ----------------
   A phone holds a box (Hold box on its card, with a reason): the row carrying the box's code turns solid red, A..BJ (every
   column of the log left of the code; never BK, never a value), and a note on its customer cell (A) says HELD, when, who,
   the box's tracking and why. Release puts back the colors the row had (only where the hold red is still there: a cell
   the office recolored meanwhile keeps the office's color; white goes back to "no fill") and adds a RELEASED line. The note
   is only ever added to, and RELEASED / NOT HELD lines go only on a note that holds this hold's own HELD line.
   The hold's truth is its record, HOLD_<code> (HOLD_<code>:<tab> for another log), which exists exactly while the box is
   held: the key of the tap that made it (k), who and when, the reasons, the red it painted (c), the row's colors before
   (bg, run-length), the row it was last written on, whether its write finished (painted), and the other phones that held
   it too (also, the last 10). A record is saved before the row is painted, so a red row always has a record behind it;
   a write cut off (an error, a lost run, a row inserted by hand at that instant: MOVED) is finished by its retry with the
   same key, and a cell already red keeps its saved original. Release deletes the record and keeps its keys in HOLDS_DONE:
   a retried hold or release by such a key is answered "released" and writes nothing. */
const HOLD_WHY_ = ['Damaged', 'Wrong count', 'Missing items', 'Opened/customs', 'Wrong label'];   // the app's quick reasons
const HOLD_KEY_RE_ = /^[0-9a-z]{8,40}$/, HOLD_PROP_RE_ = /^HOLD_([^:]+)(?::(.+))?$/, HOLD_DONE_MAX = 8000;
const holdKey_ = (stamp, tab) => key_('HOLD_' + stamp, tab);
const parseHold_ = v => { try { const r = JSON.parse(v); return r && typeof r === 'object' && typeof r.k === 'string' ? r : null; } catch (e) { return null; } };   // (a value edited by hand: none)
/** The hold records of a log, from the properties the request read once (idCfg_) → {stamp: record}. */
function holds_(tab) {
  const cfg = idCfg_(), memo = cfg.holds || (cfg.holds = {});
  if (memo[tab]) return memo[tab];
  const out = {};
  Object.keys(cfg.all).forEach(k => {
    const m = k.match(HOLD_PROP_RE_);
    if (!m || !STAMP_RE_.test(m[1]) || (m[2] ? isMain_(m[2]) || m[2] !== tab : !isMain_(tab))) return;
    const rec = parseHold_(cfg.all[k]); if (rec) out[m[1]] = rec;
  });
  return (memo[tab] = out);
}
// Inside the lock a record is read again: another request may have changed it since this one read the properties.
const readHold_ = (stamp, tab) => parseHold_(PROPS.getProperty(holdKey_(stamp, tab)) || '');
const saveHold_ = (stamp, tab, rec) => PROPS.setProperty(holdKey_(stamp, tab), JSON.stringify(rec));
const holdKeys_ = rec => [rec.k].concat((rec.also || []).map(a => a.k));
/** A record as the phones get it (not its colors or note header). */
const pub_ = rec => ({ k: rec.k, at: rec.at, when: rec.when, by: rec.by, why: rec.why || [], txt: rec.txt || '', also: rec.also || [], painted: rec.painted ? 1 : 0 });
function doneList_() { try { const v = JSON.parse(PROPS.getProperty('HOLDS_DONE') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
/** A hold ends: its record goes, its keys are kept (newest last, the oldest dropped past HOLD_DONE_MAX characters). */
function done_(stamp, tab, rec, when, by) {
  PROPS.deleteProperty(holdKey_(stamp, tab));
  const list = doneList_().concat({ ks: holdKeys_(rec), when, by });
  let s = JSON.stringify(list);
  while (s.length > HOLD_DONE_MAX && list.length > 1) { list.shift(); s = JSON.stringify(list); }
  PROPS.setProperty('HOLDS_DONE', s);
}
function doneOf_(key) { const l = doneList_(); for (let i = l.length - 1; i >= 0; i--) if ((l[i].ks || []).indexOf(key) >= 0) return l[i]; return null; }
/** Who held: the device's own name from its record (never one the request gives); the main access code: 'main code'. */
function holdBy_(who) {
  if (!who || !who.id) return 'main code';
  let name = ''; try { name = (JSON.parse(idCfg_().all['DEV_' + who.id] || '{}') || {}).name || ''; } catch (e) {}
  return String(name).replace(/[\r\n]+/g, ' ').trim().slice(0, 40) || 'a linked device';
}
/** HOLD_COLOR as Sheets reports colors (#rrggbb, lowercase), so a release always finds its red; default solid red. */
function holdColor_() {
  let c = String(idCfg_().all.HOLD_COLOR || '').trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(c)) c = '#' + c.slice(1).split('').map(x => x + x).join('');
  return /^#[0-9a-f]{6}$/.test(c) ? c : '#ff0000';
}
const holdColors_ = tab => { const s = new Set([holdColor_()]); Object.values(holds_(tab)).forEach(r => { if (r.c) s.add(String(r.c)); }); return s; };
/** nextFree_: the last of rows row … row+n-1 a hold keeps (its A cell is a hold red, or its code is held) → its index, or -1. */
function heldIn_(sh, row, n, tab) {
  const red = holdColors_(tab), bgs = sh.getRange(row, 1, n, 1).getBackgrounds(), codes = ids_() ? sh.getRange(row, idCol_(), n, 1).getValues() : [];
  let hit = -1;
  for (let i = 0; i < n; i++) {
    const c = codes.length ? String(codes[i][0] == null ? '' : codes[i][0]).trim() : '';
    if (red.has(String(bgs[i][0]).toLowerCase()) || (c && STAMP_RE_.test(c) && PROPS.getProperty(holdKey_(c, tab)))) hit = i;
  }
  return hit;
}
const rle_ = a => a.reduce((o, c) => { const l = o[o.length - 1]; if (l && l[0] === c) l[1]++; else o.push([c, 1]); return o; }, []);
function unrle_(runs, n) {
  const o = []; (Array.isArray(runs) ? runs : []).forEach(x => { for (let i = 0; i < +x[1] && o.length < n; i++) o.push(String(x[0])); });
  while (o.length < n) o.push('');
  return o;
}
const timeText_ = ms => Utilities.formatDate(new Date(ms), 'America/New_York', 'd MMM yyyy HH:mm').toUpperCase();
const reasonLine_ = (why, txt) => (why || []).length ? why.join(', ') + (txt ? ': ' + txt : '') : (txt || '');
/** The note with lines added: a HELD block after a blank line, any other line on the next line. */
function noteJoin_(old, lines) {
  let s = String(old || '').replace(/\s+$/, '');
  lines.forEach(l => { s = s ? s + (/^HELD /.test(l) ? '\n\n' : '\n') + l : l; });
  return s;
}
/** The note holds this hold's HELD block, and nothing ended it since: no RELEASED or NOT HELD line this backend wrote
 *  (they all carry " · ") and no newer HELD block (always after a blank line) below it. The block's reason line, right
 *  under its header, is never read as an end: a reason typed as "HELD AT DOCK" or "RELEASED seal broken" is the
 *  operator's text. Nor is a line the office adds ("HELD UNTIL FRIDAY"). A retry never writes the block twice; a new
 *  hold on the row in the same minute as an earlier one (the same header) writes its own. */
const HOLD_END_RE_ = /\n(\nHELD |(RELEASED|NOT HELD) [^\n]* · )/;
function ownNote_(note, rec) {
  const s = String(note || ''), i = rec.hdr ? s.lastIndexOf(rec.hdr) : -1;
  return i >= 0 && !HOLD_END_RE_.test(s.slice(i + rec.hdr.length).replace(/^\n[^\n]*/, ''));   // (its reason line skipped)
}
/** A line added to the hold's own note only (read now): the office's or another delivery's note is left as it is. */
function noteLine_(sh, R, rec, line) {
  const n = sh.getRange(R, 1).getNote();
  if (ownNote_(n, rec)) sh.getRange(R, 1).setNote(noteJoin_(n, [line]));
}
/** Row R's colors back: a cell still the hold's red gets its saved color ("no fill" for white or none); one the office
 *  recolored keeps the office's. Written in runs of equal neighbours. → {restored, kept} */
function restore_(sh, R, rec) {
  const n = idCol_() - 1, cur = sh.getRange(R, 1, 1, n).getBackgrounds()[0].map(c => String(c).toLowerCase()), orig = unrle_(rec.bg, n);
  const want = cur.map((c, i) => c === rec.c ? (!orig[i] || orig[i] === '#ffffff' ? null : orig[i]) : undefined);
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && want[j + 1] === want[i]) j++;
    if (want[i] !== undefined) sh.getRange(R, i + 1, 1, j - i + 1).setBackground(want[i]);
    i = j + 1;
  }
  const restored = want.filter(w => w !== undefined).length;
  return { restored, kept: n - restored };
}
/** A held code on no row (its row deleted, or cleared as a whole with its code): its own cleared row is a row with no code
 *  whose note holds this hold's HELD block — its colors come back and it gets a RELEASED line (cleaned). The row it was
 *  last written on (rec.row) is looked at first; when that row doesn't prove it (the office inserted, deleted or dragged
 *  rows since), every row of the log is, by its note (one read of column A's notes, and the code column: memo.ids, or
 *  read): the one EMPTY row with no code and the hold's block is cleaned. A copy of the cells still holding a delivery
 *  is never touched; two or more such empty rows can't be told apart: nothing is written and the first is said (redLeft),
 *  as is an empty row with no code all in the hold red at rec.row that can't be shown to be its own. Never a row with a
 *  code (another box's row moved up there, held or not) nor one holding a delivery (the office's own red): recoloring it
 *  would take the red off something else. The hold ends. memo {ids, notes}: reads shared by the caller (pruneHolds_).
 *  to: the row the box is attached to now (claim), first: with no code and this hold's own block, it is the hold's row. */
function noRowEnd_(sh, tab, stamp, rec, by, memo, to) {
  const out = {}, now = nowText_(), r = +rec.row, n = idCol_() - 1, m = memo || {};
  const isEmpty = row => empty_(sh.getRange(row, 1, 1, 8).getDisplayValues()[0], tab);
  let at = 0, red = 0;
  if (to >= 2 && !idAt_(sh, to) && ownNote_(sh.getRange(to, 1).getNote(), rec)) at = to;
  else if (r >= 2 && r <= sh.getMaxRows() && !idAt_(sh, r)) {
    if (ownNote_(sh.getRange(r, 1).getNote(), rec)) at = r;
    else if (isEmpty(r) && sh.getRange(r, 1, 1, n).getBackgrounds()[0].every(c => String(c).toLowerCase() === rec.c)) red = r;
  }
  if (!at && rec.hdr) {                                  // rec.row doesn't prove it: the hold's own block, wherever its row is now
    // (to the last row the app may write, not only the last with content: a row cleared as a whole at the end of the log,
    // or dragged below it, has none; a row past the code column's last value has no code)
    const ids = m.ids || (m.ids = readIds_(sh, tab)), last = Math.max(ids.length + 1, Math.min(stopOf_(sh, tab), sh.getMaxRows()));
    const notes = m.notes || (m.notes = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getNotes().map(x => String(x[0] || '')) : []);
    const mine = [];
    notes.forEach((t, i) => { if (t && !ids[i] && i + 2 !== r && t.indexOf(rec.hdr) >= 0 && ownNote_(t, rec) && isEmpty(i + 2)) mine.push(i + 2); });
    if (mine.length === 1) { at = mine[0]; red = 0; }
    else if (mine.length > 1) red = red || mine[0];
  }
  if (at) { restore_(sh, at, rec); noteLine_(sh, at, rec, 'RELEASED ' + now + ' · ' + by); out.cleaned = at; }
  else if (red) out.redLeft = red;
  done_(stamp, tab, rec, now, by);
  return out;
}
/** appendRows_ and claim, before a code goes onto a row: that code's hold, if any (it has no row by then), ends. to: claim's row. */
function endNoRow_(sh, tab, stamp, who, to) {
  if (!stamp || !holds_(tab)[stamp]) return;
  const rec = readHold_(stamp, tab);
  if (rec) noRowEnd_(sh, tab, stamp, rec, holdBy_(who), null, to);
}
/** claim attach: row R (no code) still carries another box's hold — its record, its own HELD block in R's note, its red
 *  still on R (a held row cleared as a whole and another delivery typed in). Refused: nothing is un-held silently; once
 *  that hold is released, the same Attach works (owner, Dec 9 2026). */
function heldOther_(sh, tab, R, boxId) {
  const other = Object.keys(holds_(tab)).filter(st => idPart_(st) !== boxId && holds_(tab)[st].hdr);
  const note = other.length ? String(sh.getRange(R, 1).getNote() || '') : '';
  const mine = note ? other.map(st => readHold_(st, tab)).filter(rec => rec && ownNote_(note, rec)) : [];
  if (!mine.length) return;
  const bg = sh.getRange(R, 1, 1, idCol_() - 1).getBackgrounds()[0].map(c => String(c).toLowerCase());
  if (mine.some(rec => bg.indexOf(rec.c) >= 0)) refuse_('HELD_OTHER', 'This row is still held for another box — release that hold first. Nothing was attached.', { row: R });
}
/** An op took code stamp off row R (its read-back confirmed it): a hold of that code ends there, for every app build. */
function lift_(sh, tab, stamp, R, who, why) {
  const rec = stamp && readHold_(stamp, tab);
  if (!rec) return;
  const by = holdBy_(who), now = nowText_();
  restore_(sh, R, rec);
  noteLine_(sh, R, rec, 'NOT HELD ' + now + ' · ' + by + ' — box code taken off this row (' + why + ')');
  done_(stamp, tab, rec, now, by);
}
/** More than 20 boxes on hold: a record older than 30 days whose code is on no row of its log ends ('pruned'), as a
 *  release of it would: its own cleared row, if one is found, goes back to its colors with a RELEASED line (noRowEnd_). */
function pruneHolds_() {
  const isRec = k => k !== 'HOLD_COLOR' && HOLD_PROP_RE_.test(k);
  if (Object.keys(idCfg_().all).filter(isRec).length <= 20) return;   // (counted from this request's one read: no extra read)
  const all = PROPS.getProperties() || {}, keys = Object.keys(all).filter(isRec);
  if (keys.length <= 20) return;
  const old = Date.now() - 30 * 86400000, logs = {};
  keys.forEach(k => {
    const m = k.match(HOLD_PROP_RE_), stamp = m[1], tab = m[2] || mainTab_(), rec = parseHold_(all[k]);
    if (!STAMP_RE_.test(stamp) || !rec || !(+rec.at < old)) return;
    if (!(tab in logs)) { try { const sh = sheetOf_(tab); logs[tab] = { sh, memo: { ids: readIds_(sh, tab) } }; } catch (e) { logs[tab] = null; } }   // (can't read it now: kept)
    const l = logs[tab];
    if (!l || rowsWith_(l.memo.ids, stamp).length) return;
    try { noRowEnd_(l.sh, tab, stamp, rec, 'pruned', l.memo); } catch (e) {}   // (a Sheets error: kept, pruned another time)
  });
}
/** hold {mode: 'hold', stamp, tab, row (a hint), key, tap (ms), expect: A–G accepted, why: [quick reasons], text} or
 *  {mode: 'release', stamp, tab, key, expect}. Found by the box's code only, under the lock.
 *  → hold: {ok, row, hold} (added: another phone's hold had it; again: this key's, done already; released: {when, by}: this
 *  key's hold was released since, nothing written). release: {ok, row, hold: null, restored, kept} (noRow, cleaned,
 *  redLeft: its row is gone; again / released: nothing of it was held). Refused (nothing written): BAD_KEY, NO_REASON,
 *  NO_ROW, TWO_ROWS, CLEARED, CHECK, HOLD_CHANGED (a release by an older key), MOVED (a row inserted or deleted by hand at
 *  that instant: the retry with the same key finishes it). */
function hold_(req, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const tab = tabCheck_(req, who), stamp = stampCheck_(req.stamp), sh = sheetOf_(tab), key = String(req.key || '');
    if (!HOLD_KEY_RE_.test(key)) refuse_('BAD_KEY', 'This hold has no valid key. Nothing was written.');
    if (req.mode === 'release') return release_(req, who, tab, stamp, sh, key);
    if (req.mode !== 'hold') throw new Error('Unknown hold.');
    const given = (Array.isArray(req.why) ? req.why : []).map(String), why = HOLD_WHY_.filter(w => given.indexOf(w) >= 0);
    const txt = String(req.text == null ? '' : req.text).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!why.length && (txt.match(/[\p{L}\p{N}]/gu) || []).length < 2) refuse_('NO_REASON', 'Say why the box is held. Nothing was written.');
    const expect = seven_(req.expect, 'the cells this box was accepted with');
    pruneHolds_();
    let rec = readHold_(stamp, tab);
    const R = oneRow_(sh, tab, stamp), mine = !!rec && holdKeys_(rec).indexOf(key) >= 0;
    if (mine && rec.painted) return { ok: true, row: R, hold: pub_(rec), again: true };   // (a lost answer: nothing to write)
    if (!mine) {                                         // released since: never brought back, not even as an ALSO line
      const d = doneOf_(key);
      if (d) return { ok: true, row: R, hold: rec ? pub_(rec) : null, released: { when: d.when, by: d.by } };
    }
    const live = sh.getRange(R, 1, 1, 8).getDisplayValues()[0], live7 = live.slice(0, 7);
    if (empty_(live, tab)) refuse_('CLEARED', 'Row ' + R + ', which carries this box’s code, was emptied in the sheet. Nothing was written.', { row: R });
    if (gate_(live7, expect)) refuse_('CHECK', 'Row ' + R + ' was changed in the sheet. The hold waits until the box is checked.', { row: R, cells: live7 });
    const n = idCol_() - 1, cur = sh.getRange(R, 1, 1, n).getBackgrounds()[0].map(c => String(c).toLowerCase());
    const now = Date.now(), by = holdBy_(who), tap = Number(req.tap);
    // A tap made with no signal and sent more than 5 minutes later: the HELD line shows when it was tapped.
    const late = isFinite(tap) && tap <= now + 60000 && tap >= now - 30 * 86400000 && tap < now - 300000, when = late ? timeText_(tap) : nowText_();
    const lines = [];
    let also = null;
    if (rec && !mine) {                                  // held already, by another tap (another phone)
      if (rec.painted && cur.indexOf(rec.c) < 0) {      // the office took the red off by hand: that hold ended there
        const seen = nowText_();
        done_(stamp, tab, rec, seen, 'the sheet (red taken off by hand)');
        lines.push('RELEASED in the sheet (red taken off by hand), seen ' + seen);
        rec = null;
      } else also = { k: key, at: now, when, by, why, txt };
    }
    const fresh = !rec;
    if (fresh) {                                         // a new hold: its record first, then the red
      const id = (String(live[1] || '').trim() || String(live[0] || '').trim()).slice(0, 40);
      rec = { k: key, at: now, tap: isFinite(tap) ? tap : now, when, by, hdr: 'HELD ' + when + (late ? ' (in the sheet ' + nowText_() + ')' : '') + ' · ' + by + ' · ' + id,
        why, txt, c: holdColor_(), bg: rle_(cur), row: R, painted: 0, also: [] };
      saveHold_(stamp, tab, rec);
    } else if (!rec.painted) {                           // its write was cut off: a cell red from it keeps its saved original
      const orig = unrle_(rec.bg, n);
      rec.bg = rle_(cur.map((c, i) => c === rec.c ? orig[i] : c)); rec.row = R;
      saveHold_(stamp, tab, rec);
    }
    if (!rec.painted) sh.getRange(R, 1, 1, n).setBackground(rec.c);   // (a painted hold keeps the colors the office gave it)
    const note0 = sh.getRange(R, 1).getNote();
    // (never twice: a retry finds its own block; a new hold always writes its own, even when an ended hold of the same
    // minute, phone and box has the very same header)
    if (fresh || !ownNote_(note0, rec)) lines.push(rec.hdr + '\n' + reasonLine_(rec.why, rec.txt));
    if (also) lines.push('ALSO ' + when + ' · ' + by + ': ' + reasonLine_(why, txt));
    if (lines.length) sh.getRange(R, 1).setNote(noteJoin_(note0, lines));
    SpreadsheetApp.flush();
    if (idAt_(sh, R) !== stamp) {                        // a row inserted or deleted by hand at that instant: said, and the retry finishes it
      rowLog_('MOVED ' + stamp + ' ' + R + ' ' + nowText_() + ' (hold)');
      refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row ' + R + ' was made red. Check rows ' + Math.max(2, R - 1) + '–' + (R + 1) + ' (File → Version history).', { row: R });
    }
    if (also) rec.also = (rec.also || []).concat(also).slice(-10);
    rec.painted = 1; rec.row = R;
    saveHold_(stamp, tab, rec);
    return Object.assign({ ok: true, row: R, hold: pub_(rec) }, also ? { added: true } : {});
  } finally {
    lock.releaseLock();
  }
}
/** Release (under hold_'s lock): by a key of the current hold only. The row carrying the code gets its colors back if
 *  its note is the hold's own, it is emptied, or it still passes the gate — otherwise it may hold another delivery now
 *  (part of it moved by hand), and nothing is written (CHECK). */
function release_(req, who, tab, stamp, sh, key) {
  const rec = readHold_(stamp, tab), by = holdBy_(who);
  if (!rec) { const d = doneOf_(key); return d ? { ok: true, row: 0, hold: null, released: { when: d.when, by: d.by } } : { ok: true, row: 0, hold: null, again: true }; }
  if (holdKeys_(rec).indexOf(key) < 0) refuse_('HOLD_CHANGED', 'Box was held again since (' + rec.by + ', ' + rec.when + '). Nothing was released.', { hold: pub_(rec) });
  const ids = readIds_(sh, tab), hit = rowsWith_(ids, stamp);
  if (hit.length > 1) refuse_('TWO_ROWS', 'Rows ' + hit.join(' and ') + ' both carry this box’s code (a row copied in the sheet?). Nothing was released.', { rows: hit });
  if (!hit.length) return Object.assign({ ok: true, row: 0, hold: null, noRow: true }, noRowEnd_(sh, tab, stamp, rec, by, { ids }));
  const R = hit[0], live = sh.getRange(R, 1, 1, 8).getDisplayValues()[0], own = ownNote_(sh.getRange(R, 1).getNote(), rec);
  const expect = Array.isArray(req.expect) && req.expect.length === 7 ? req.expect.map(v => String(v == null ? '' : v)) : null;
  if (!own && !empty_(live, tab) && gate_(live.slice(0, 7), expect)) refuse_('CHECK', 'Row ' + R + ' was changed in the sheet. The release waits until the box is checked.', { row: R, cells: live.slice(0, 7) });
  const r = restore_(sh, R, rec), now = nowText_();
  noteLine_(sh, R, rec, 'RELEASED ' + now + ' · ' + by);
  SpreadsheetApp.flush();
  if (idAt_(sh, R) !== stamp) {                          // the record stays: the retry releases the real row
    rowLog_('MOVED ' + stamp + ' ' + R + ' ' + now + ' (release)');
    refuse_('MOVED', 'A row was inserted or deleted in the sheet at the moment row ' + R + ' was released. Check rows ' + Math.max(2, R - 1) + '–' + (R + 1) + ' (File → Version history).', { row: R });
  }
  done_(stamp, tab, rec, now, by);
  return { ok: true, row: R, hold: null, restored: r.restored, kept: r.kept };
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
  const sh = sheet_(), w = watchRange_(sh);
  const names = (w || sh.getRange(prop('WATCH_RANGE'))).getDisplayValues().map(r => String(r[0]).trim()).filter(Boolean);
  if (w && !names.length) throw new Error('The watch list (named range WATCH_LIST) has no names in it.');
  return names;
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
 *  → { hits: {tracking: row}, info: {tracking: {tab, row, name, day}} }; an own-tab hit wins over another tab's. */
function dupesAll_(trackings, ownTab, ownSh, ownL) {
  const want = {};
  trackings.forEach(t => { const k = dupKey_(t); if (k) (want[k] = want[k] || []).push(t); });
  const hits = {}, info = {};
  if (!Object.keys(want).length) return { hits, info };
  const tabs = logTabs_().filter(t => t !== ownTab).concat([ownTab]), columns = new Map();   // own tab last, so its hits win
  tabs.forEach(tab => {
    let sh = ownSh, L = ownL;
    if (tab !== ownTab) {
      try { sh = sheetOf_(tab); L = findEnd_(sh, tab, true).L; }
      catch (e) {                                   // a missing or empty log is skipped; any other error (Google busy)
        if (/not found in the sheet|find the end of the log/i.test(String(e && e.message))) return;   // stops the send:
        throw e;                                    // a repeat must never slip through because a check failed
      }
    }
    const lo = 2, seen = {}, colKey = tab + ':' + L;
    let B = columns.get(colKey);
    if (!B) { B = L >= 2 ? colB_(sh, tab, L).slice(0, L - 1) : []; columns.set(colKey, B); }
    B.forEach((r, i) => { const k = dupKey_(r[0]); if (k && want[k]) seen[k] = i; });
    Object.keys(seen).forEach(k => {
      const i = seen[k], row = lo + i, r = sh.getRange(row, 1, 1, 8).getDisplayValues()[0];
      let day = isMain_(tab) ? dayOf_(r[7]) : null;                  // other logs: the separator above says the day, not H
      for (let j = i - 1; !day && j >= 0; j--) day = dayOf_(B[j][0]);
      if (!day && !isMain_(tab)) { const s = sepAbove_(sh, lo); day = s && s.day; }
      const bid = ids_() ? idAt_(sh, row) : undefined;               // box codes: whose row it is (the phone's "mark as sent")
      want[k].forEach(t => { hits[t] = row; info[t] = Object.assign({ tab, row, name: caps_(r[0]), day: day || dayOf_(r[7]) || String(r[7] || ''), cells: r.slice(0, 7) }, bid === undefined ? {} : { bid }); });
    });
  });
  return { hits, info };
}
function findDupes_(trackings, who) {
  const tab = tabOf_(who), sh = sheetOf_(tab);
  return dupesAll_(trackings, tab, sh, findEnd_(sh, tab, true).L);
}

/** A day's separator row (the date in B and H) on the first free row after L → its row number. A separator is no box's
 *  row: a code left there (a box emptied out of it by hand) comes off, read back as every other write that only clears a
 *  code (codesCheck_: a row inserted or deleted by hand in that instant sends the clear onto another box's row, which gets
 *  its code back; MOVED). Only a row that carries a code is written. */
function sepRow_(sh, L, day, stop, tab) {
  const r = nextFree_(sh, L + 1, 1, stop, tab), d = dateOf_(day);
  sh.getRange(r, 1, 1, 8).setValues([['', d, '', '', '', '', '', d]]);
  const had = ids_() ? idAt_(sh, r) : '';
  if (had) {
    const ids0 = readIds_(sh, tab), n0 = rowsWith_(ids0, had).length;
    sh.getRange(r, idCol_()).setValue('');
    codesCheck_(sh, tab, ids0, [r], x => x === had, a => rowsWith_(a, had).length < n0);   // (one row fewer: a copy stays)
  }
  sh.getRange(r, 2).setNumberFormat('d mmm yyyy').setFontSize(41);   // the date as big as the office's own separators
  sh.getRange(r, 8).setNumberFormat('d mmm yyyy');
  return r;
}

/** rows: [{id, day:'YYYY-MM-DD', cells:[customer, tracking, pieces, weight, shipper, invoice, contents]}]
 *  Written to the device's own log. A tracking already in ANY log is never written (v10, whatever the app asks):
 *  with checkDupes the answer is {dupes: {tracking: row}, dupeInfo: {tracking: {tab, row, name, day}}}; without
 *  it (an older app's "Send all anyway"), or when an app older than v38 (cv) meets another person's row, it is
 *  an error that says where. A box sent again after its answer got lost (same box id, and its row still holds
 *  its number) gets that row back and nothing is written twice. */
function appendRows_(rows, checkDupes, who, cv) {
  if (!rows.length) return { placed: [] };
  // Box codes (v11, ids_()): rows[i] may carry retry (the phone tried this box before) and fresh ("Send as a new row").
  // A box whose code is on a filled row gets that row back (again, whatever was done to the row by hand), one whose code
  // is on an emptied row is gone (or, fresh, written anew), one whose code is on two rows is twoRows, and one tried before
  // that went to another log is elsewhere: nothing is written for any of them. Only an app that knows those answers gets
  // them (cv 40 and later: the round-8 app). An older one (v39 sends no cv, the round-7 test build sends 39) knows only
  // placed, dupes and error: it gets v10's answers (againIds_).
  const inBatch = {};
  for (const r of rows) {
    const k = dupKey_(r.cells && r.cells[1]); if (!k) continue;
    if (inBatch[k]) return { error: 'Two boxes in this send have the same tracking number: ' + caps_(inBatch[k].cells[0]) + ' and ' + caps_(r.cells[0]) + ' (' + r.cells[1] + '). Keep one and send again.' };
    inBatch[k] = r;
  }
  const lock = LockService.getScriptLock();
  tick_('before');
  lock.waitLock(30000);
  tick_('lock');                                                       // (step times: t, see timed_)
  try {
    const tab = tabOf_(who), sh = sheetOf_(tab), stop = stopOf_(sh, tab), main = isMain_(tab), c = cache_();
    tick_('open');
    const end = findEnd_(sh, tab, true), idsOn = ids_(), old = !(cv >= 40), gone = [], twoRows = {}, elsewhere = {};
    tick_('end');
    const again = [];                                                  // [{id, row}] written by an earlier try
    const said = () => idsOn && !old ? idsAnswer_(gone, twoRows, elsewhere) : {};   // (an older app: v10's answer shapes)
    const sent = c.getAll(Array.from(new Set(rows.map(r => 'sent:' + r.id).concat(rows.map(r => 'sent:' + String(r.id || ''))))));   // (one cache read for the send)
    tick_('cache');
    const todo = idsOn ? againIds_(rows, who, tab, sh, c, again, gone, twoRows, elsewhere, old, sent) : rows.filter(r => {
      const p = JSON.parse(sent['sent:' + r.id] || 'null');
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
        const more = idsOn && !old ? Object.assign({ placed: again }, said()) : { placed: [] };   // (codes: what was found is said too)
        if (checkDupes && (cv >= 38 || !other)) return Object.assign({ dupes: d.hits, dupeInfo: d.info, tab }, more);
        return Object.assign({ error: dupMsg_(d.info, 'Not sent.'), dupes: d.hits, dupeInfo: d.info, tab }, more);
      }
    }
    if (!todo.length) return Object.assign({ placed: again, nextRow: +prop(key_('NEXT_ROW', tab)) || end.L + 1, tab }, said());
    // v11 holds: a box about to get a row whose code is held with no row (its row deleted, or cleared as a whole): that
    // hold ends first (the phone holds the new row under a new key)
    if (idsOn) todo.forEach(r => { if (BOXID_RE_.test(String(r.id || ''))) endNoRow_(sh, tab, stampOf_(String(r.id), who), who); });
    tick_('holds');
    let L = end.L;
    // Another person's log is also typed by hand, so its last separator is looked up in the sheet itself.
    let sep = lastSep_(end.vals, end.from) || (main ? JSON.parse(prop('LAST_SEP') || 'null') : sepAbove_(sh, end.from));
    const days = Array.from(new Set(todo.map(r => r.day))).sort();
    const placed = [], fps = {}, rqs = {};
    for (const day of days) {
      const group = todo.filter(r => r.day === day);
      // Another person's log reads a row's day from the separator above it (its H is pre-filled), so a box of an
      // older day gets its own separator, and the newer day's separator follows it again.
      const newer = !main && sep && day < sep.day ? sep.day : null;
      if (!sep || day > sep.day || newer) { L = sepRow_(sh, L, day, stop, tab); sep = { row: L, day }; }
      const k = group.length;
      const stamps = group.map(g => BOXID_RE_.test(String(g.id || '')) ? stampOf_(String(g.id), who) : '');   // (codes: each row its box's)
      // box codes: the rows around the free rows are read once (cutStart_), and nextFree_ checks their A–G in that read
      let near = null;
      const around = (row, n) => { near = cutStart_(sh, row - 1, n, stamps); return near.cells.slice(row - near.from, row - near.from + n); };
      tick_('sep');
      L = nextFree_(sh, L + 1, k, stop, tab, idsOn ? around : null) - 1;
      tick_('free');
      const vals = group.map(g => {
        const c = g.cells;
        const pcs = Number(c[2]) || 1, wt = c[3] === '' || c[3] == null || isNaN(Number(c[3])) ? (c[3] || '') : Number(c[3]);
        return [caps_(c[0]), String(c[1] || ''), pcs, wt, caps_(c[4]), c[5], String(c[6] || ''), dateOf_(day)];
      }), w7 = vals.map(v => v.slice(0, 7).map(x => String(x == null ? '' : x)));
      let wroteCells = false;
      if (idsOn) {
        // A send cut off part-way (an error, or a row inserted or deleted by hand while it was written) leaves a mark
        // (pend: the row it was writing, and what): its retry is written when nothing of it reached the sheet, and gets
        // its row back when that row holds exactly what was written there and no code (againIds_), never a second row.
        const pend = {};
        group.forEach((g, i) => { pend['sent:' + g.id] = JSON.stringify({ tab, row: L + 1 + i, pend: true, day: g.day, w: w7[i] }); });
        c.putAll(pend, 21600);
      }
      try {
        if (idsOn) {
          if (!near || near.L !== L) near = cutStart_(sh, L, k, stamps);
          if (near.cells.slice(L + 1 - near.from, L + 1 - near.from + k).some(r => !freeRow_(r, tab)))
            throw new Error('The sheet changed while finding empty rows for this send. Try again.');
        }
        sh.getRange(L + 1, 2, k, 1).setNumberFormat('@');
        sh.getRange(L + 1, 1, k, 8).setValues(vals);
        wroteCells = true;
        sh.getRange(L + 1, 8, k, 1).setNumberFormat('d mmm yyyy');
        if (idsOn) sh.getRange(L + 1, idCol_(), k, 1).setValues(stamps.map(x => [x]));
        SpreadsheetApp.flush();
        tick_('write');
      } catch (e) {
        // An error while they were written (a Sheets error): each box's mark is set from what of it reached the sheet
        // (none: no mark, its retry writes it). The mark stays as it is if the sheet can't be read now either.
        if (idsOn) try {
          if (near) pendCut_(sh, tab, c, near, group, stamps, w7, null, wroteCells);
          else c.removeAll(group.map(g => 'sent:' + g.id));
        } catch (e2) {}
        throw e;
      }
      // read back in one read, A … the code column as shown; a code not shown as written is read again as a value (as before)
      const wideBack = sh.getRange(L + 1, 1, k, idsOn ? Math.max(8, idCol_()) : 8).getDisplayValues(), back = wideBack.map(r => r.slice(0, 8));
      let backIds = idsOn ? wideBack.map(r => [r[idCol_() - 1]]) : [];
      if (idsOn && backIds.some((x, i) => String(x[0] == null ? '' : x[0]).trim() !== stamps[i])) backIds = sh.getRange(L + 1, idCol_(), k, 1).getValues();
      const bad = group.findIndex((g, i) => !writtenBox_(back[i], w7[i], g.day) || (idsOn && String(backIds[i][0] == null ? '' : backIds[i][0]).trim() !== stamps[i]));
      if (bad >= 0) {
        if (idsOn) cutOff_(sh, tab, c, near, group, stamps, w7);
        throw new Error('Sheet row ' + (L + 1 + bad) + ' didn’t read back as written. Check the sheet.');
      }
      tick_('back');
      group.forEach((g, i) => {
        placed.push(idsOn && stamps[i] ? { id: g.id, row: L + 1 + i, stamp: stamps[i] } : { id: g.id, row: L + 1 + i });
        fps[g.id] = back[i].slice(0, 7).join('\u0001'); rqs[g.id] = JSON.stringify(g.cells);
      });
      L += k;
      if (newer) { L = sepRow_(sh, L, newer, stop, tab); sep = { row: L, day: newer }; }
    }
    PROPS.setProperty(key_('NEXT_ROW', tab), String(L + 1));
    PROPS.setProperty(key_('LAST_SEP', tab), JSON.stringify(sep));
    tick_('props');
    const marks = {};
    placed.forEach(p => { marks['sent:' + p.id] = JSON.stringify(Object.assign({ tab, row: p.row, fp: fps[p.id], rq: rqs[p.id] }, p.stamp ? { stamped: true } : {})); });
    if (placed.length) c.putAll(marks, 21600);                          // a lost answer: see above (one cache write)
    tick_('cache');
    return Object.assign({ placed: placed.concat(again), nextRow: L + 1, tab }, said());
  } finally {
    lock.releaseLock();
  }
}
/** Box codes: what an append found for boxes it didn't write, besides again (in placed) — each only when non-empty. */
function idsAnswer_(gone, twoRows, elsewhere) {
  const o = { ids: 1 };
  if (gone.length) o.gone = gone;
  if (Object.keys(twoRows).length) o.twoRows = twoRows;
  if (Object.keys(elsewhere).length) o.elsewhere = elsewhere;
  return o;
}
/** appendRows_, box codes: the code column around the rows about to be written (L+1 … L+k), read just before, with
 *  those rows' codes as they will be. A row inserted or deleted by hand while they are written: cutOff_ puts it right. */
const CUT_NEAR_ = 20;
const writtenBox_ = (row, cells, day) => !!row && dayOf_(row[7]) === day && exact_(row, cells);
function cutStart_(sh, L, k, stamps) {
  const from = Math.max(2, L + 1 - CUT_NEAR_), to = Math.min(L + k + CUT_NEAR_, sh.getMaxRows());
  const ids = sh.getRange(from, idCol_(), to - from + 1, 1).getValues().map(r => String(r[0] == null ? '' : r[0]).trim());
  stamps.forEach((s, i) => { ids[L + 1 + i - from] = s; });
  const cells = sh.getRange(from, 1, to - from + 1, 8).getDisplayValues();
  return { L, k, from, ids, cells };
}
/** appendRows_, box codes: the rows just written didn't read back as written, so a row was inserted or deleted by hand
 *  meanwhile. It moved them by d rows: the one count (within CUT_NEAR_) that puts every box's cells on a row holding
 *  exactly what was written for it (none, or two such counts: not known). A code this send wrote onto a row that is not
 *  its box's gets back the code that row had (the one d rows away in cutStart_'s read; d not known: none), but only when
 *  that code is gone from the sheet now: a row inserted by hand right at the row being written came from nowhere, and
 *  the code of the row d rows away is still on that row. Where each box's cells went, its pend mark says (pendCut_); a
 *  ROWLOG line says where. */
function cutOff_(sh, tab, c, near, group, stamps, w7) {
  const col = idCol_(), D = CUT_NEAR_, L = near.L, k = near.k, top = near.from, max = sh.getMaxRows();
  const cells = sh.getRange(top, 1, Math.min(L + k + D, max) - top + 1, 8).getDisplayValues();
  const holds = (r, i) => writtenBox_(cells[r - top], w7[i], group[i].day);
  const fits = [];
  for (let d = -D; d <= D; d++) if (group.every((g, i) => holds(L + 1 + i + d, i))) fits.push(d);
  const d = fits.length === 1 ? fits[0] : 0, live = readIds_(sh, tab);
  for (let n = L + 1; n <= L + k; n++) {
    const cur = idAt_(sh, n), i = stamps.indexOf(cur);
    if (!cur || i < 0 || holds(n, i)) continue;                    // (not this send's code, or on its box's row)
    let want = d ? near.ids[n - d - top] || '' : '';
    if (want && stamps.indexOf(want) < 0 && live.indexOf(want) >= 0) want = '';   // (still on its own row: not this one's)
    const j = want ? stamps.indexOf(want) : -1;
    sh.getRange(n, col).setValue(j < 0 || holds(n, j) ? want : '');
  }
  SpreadsheetApp.flush();
  pendCut_(sh, tab, c, near, group, stamps, w7, fits.length === 1 ? fits[0] : null, true);
  rowLog_('MOVED ' + stamps.filter(Boolean).join(',') + ' ' + (L + 1) + (k > 1 ? '-' + (L + k) : '') + ' ' + nowText_() + ' (append' + (d ? ', rows moved ' + d : '') + ')');
}
/** A cut-off append can recover a newly written row of the expected day when the pre-write window held no matching
 *  delivery. An existing twin is no evidence of this send. If the cells may have reached the sheet but their row
 *  cannot be proved, keep a mark that pauses v40 rather than repeating the append. */
function pendCut_(sh, tab, c, near, group, stamps, w7, d, wrote) {
  const { L } = near;
  const D = CUT_NEAR_, k = group.length, top = Math.max(2, L + 1 - D), n = Math.min(L + k + D, sh.getMaxRows()) - top + 1;
  const cells = sh.getRange(top, 1, n, 8).getDisplayValues(), codes = sh.getRange(top, idCol_(), n, 1).getValues().map(r => String(r[0] == null ? '' : r[0]).trim());
  group.forEach((g, i) => {
    const R = L + 1 + i, st = stamps[i], same = row => writtenBox_(row, w7[i], g.day);
    const before = near.cells.filter(same).length, hits = [];
    cells.forEach((row, j) => { if (same(row)) hits.push(top + j); });
    const seen = !!st && codes.includes(st);
    const q = !before && (d != null ? (hits.includes(R + d) ? R + d : 0) : hits.length === 1 ? hits[0] : 0);
    const key = 'sent:' + g.id, mark = o => c.put(key, JSON.stringify(Object.assign({ tab, pend: true, day: g.day, w: w7[i] }, o)), 21600);
    if (q && (wrote || (seen && codes[q - top] === st)) && (!codes[q - top] || codes[q - top] === st)) mark({ row: q, found: true });
    else if (!wrote && hits.length <= before && !seen) c.remove(key);
    else mark({ row: R });
  });
}
/** Box codes (appendRows_, under its lock): which boxes of this send are in the sheet already, by their code → the rest
 *  (to write). again: [{id, row, stamp, again, cells}]; gone: [id]; twoRows: {id: [{row, stamp, cells}]}; elsewhere:
 *  {id: {tab, row}}. A box sent before codes (backend v10, or before setup) is found by the cache as before; its row then
 *  gets its code. An interrupted send gets its recorded row back when that row still holds the recovered delivery,
 *  including its date, and has no code. An empty or changed row cannot prove an interrupted send wrote nothing.
 *  old: an app before round 8 (no cv 40) knows only placed, dupes and error, so it gets v10's answers: again is {id, row}
 *  (and its code); a box whose code is on an emptied row, or whose cache entry no longer matches, is written again as a
 *  new row (v10 wrote it again too); two rows with its code, or its row in another log, are an error it shows. */
function againIds_(rows, who, tab, sh, c, again, gone, twoRows, elsewhere, old, sent) {
  let ids = readIds_(sh, tab);
  const col = idCol_(), ownOf = id => BOXID_RE_.test(id) ? rowsOfBox_(ids, id) : [];
  if (old) rows.forEach(r => {                         // (before anything is changed for any box of the send)
    const own = ownOf(String(r.id || ''));
    if (own.length >= 2) throw new Error('Not sent: rows ' + own.join(' and ') + ' of the sheet both carry the box code of ' + caps_(r.cells && r.cells[0]) + ' (a row copied by hand?). Delete the extra row in the sheet, then send again.');
  });
  let others = null;
  return rows.filter(r => {
    const id = String(r.id || ''), own = ownOf(id);
    const p = r.fresh ? null : JSON.parse((sent ? sent['sent:' + id] : c.get('sent:' + id)) || 'null'), mine = p && p.tab === tab && p.row >= 2;
    if (own.length >= 2) { twoRows[id] = own.map(n => ({ row: n, stamp: ids[n - 2], cells: sh.getRange(n, 1, 1, 7).getDisplayValues()[0] })); return false; }
    if (own.length === 1) {
      const n = own[0], live = sh.getRange(n, 1, 1, 8).getDisplayValues()[0], s = ids[n - 2];
      // An older app has no gate of its own (the round-8 app gates the cells it gets back): its box takes that row only
      // while the row still holds it — what it sends now, or exactly what was written there. A row emptied by hand and
      // typed again with another delivery keeps the box's code: the code comes off, and the box is written anew (v10
      // wrote it anew too: its row no longer matched).
      const l7 = live.slice(0, 7), w7 = mine ? (p.fp ? String(p.fp).split('\u0001') : p.w) || null : null;
      const theirs = old && !empty_(live, tab) && !!gate_(l7, (r.cells || []).slice(0, 7).map(v => String(v == null ? '' : v))) && !(w7 && exact_(l7, w7));
      if (theirs) {
        sh.getRange(n, col).setValue('');
        ids = codesCheck_(sh, tab, ids, [n], x => x === s, a => !rowsWith_(a, s).length);   // (read back: MOVED)
        lift_(sh, tab, s, n, who, 'sent as a new row');  // (held: the red comes off with the code)
        return true;
      }
      if (!empty_(live, tab)) { again.push(old ? { id, row: n, stamp: s } : { id, row: n, stamp: s, again: true, cells: l7 }); return false; }
      // Its code on an emptied row goes for "Send as a new row" (fresh), for an older app, and for a send of its own cut off
      // after its code (pend); the box is then written anew, or (cut off) found as below. Otherwise it is gone.
      if (!r.fresh && !old && !(mine && p.pend)) { gone.push(id); return false; }
      sh.getRange(n, col).setValue('');
      ids = codesCheck_(sh, tab, ids, [n], x => x === s, a => !rowsWith_(a, s).length);
      lift_(sh, tab, s, n, who, 'sent as a new row');
      if (r.fresh || !mine) return true;
    } else if (r.retry && BOXID_RE_.test(id)) {        // tried before: it may have gone to another log (the device was moved)
      others = others || logTabs_().filter(t => t !== tab).map(t => { try { const s2 = sheetOf_(t); return { t, ids: readIds_(s2, t) }; } catch (e) { return null; } }).filter(Boolean);
      for (const o of others) {
        const hit = rowsOfBox_(o.ids, id);
        if (!hit.length) continue;
        if (old) throw new Error('Not sent: ' + caps_(r.cells && r.cells[0]) + ' is in ' + o.t + ' (row ' + hit[0] + '), the log this device wrote to before. Look for it there.');
        elsewhere[id] = { tab: o.t, row: hit[0] }; return false;
      }
    }
    if (mine) {
      if (p.stamped) { if (old) return true; gone.push(id); return false; }   // its code went with its row (deleted, or the code removed)
      const live = sh.getRange(p.row, 1, 1, 8).getDisplayValues()[0], was = live.slice(0, 7), had = idAt_(sh, p.row);
      const same = p.pend ? p.found && !had && writtenBox_(live, p.w, p.day)
        : p.fp && p.rq                                        // written before codes: today's check, as before
          ? p.rq === JSON.stringify(r.cells) && was.join('\u0001') === p.fp
          : caps_(was[0]) === caps_(r.cells[0]) && alnum_(was[1]) === alnum_(r.cells[1]);
      if (!same) { if (old) return true; gone.push(id); return false; }
      const st = BOXID_RE_.test(id) ? stampOf_(id, who) : '';
      let row = p.row;
      if (st && !had) {                                // its row gets its code (read back: a row moved by hand then is MOVED)
        sh.getRange(row, col).setValue(st);
        ids = codesCheck_(sh, tab, ids, [row], x => x === st, a => {
          const at = rowsWith_(a, st);
          if (at.length !== 1) return false;
          const back = sh.getRange(at[0], 1, 1, 8).getDisplayValues()[0];
          return p.pend ? writtenBox_(back, p.w, p.day) : exact_(back, was);
        }, st);
        row = rowsWith_(ids, st)[0];
      }
      const code = st && (!had || had === st) ? { stamp: st } : {};
      again.push(Object.assign(old ? { id, row } : { id, row, again: true, cells: was }, code));
      return false;
    }
    return true;
  });
}

/** Update sheet row: rewrites A–G of the box's own row. A corrected tracking number that is already logged
 *  (in any log) is refused with {error, dupes, dupeInfo} and nothing is written. */
function updateRow_(req, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const tab = tabOf_(who), sh = sheetOf_(tab), row = Number(req.row);
    if (!(row >= 2)) throw new Error('Bad row number.');
    const was = sh.getRange(row, 2).getDisplayValue();
    if (alnum_(was) !== alnum_(req.expectTracking)) throw new Error('Sheet row ' + row + ' no longer holds this box. Fix it by hand.');
    let expectCells = null;
    if (req.expectCells != null) {
      if (!Array.isArray(req.expectCells) || req.expectCells.length !== 7) throw new Error('Missing the sheet values checked before this update.');
      expectCells = req.expectCells.map(v => String(v == null ? '' : v));
    }
    const c = req.cells, k = dupKey_(c[1]);
    if (k && k !== dupKey_(was)) {
      const d = dupesAll_([String(c[1] || '')], tab, sh, findEnd_(sh, tab).L);
      if (Object.keys(d.hits).length) return { error: dupMsg_(d.info, 'Row ' + row + ' was not changed.'), dupes: d.hits, dupeInfo: d.info, tab };
    }
    if (expectCells) {
      const live = sh.getRange(row, 1, 1, 7).getDisplayValues()[0];
      if (alnum_(live[1]) !== alnum_(req.expectTracking)) throw new Error('Sheet row ' + row + ' no longer holds this box. Fix it by hand.');
      if (live.some((v, i) => String(v == null ? '' : v) !== expectCells[i])) throw new Error('Sheet row ' + row + ' changed while it was being checked. Try again.');
    }
    sh.getRange(row, 2).setNumberFormat('@');
    const wt = c[3] === '' || c[3] == null || isNaN(Number(c[3])) ? (c[3] || '') : Number(c[3]);
    sh.getRange(row, 1, 1, 7).setValues([[caps_(c[0]), String(c[1] || ''), Number(c[2]) || 1, wt, caps_(c[4]), c[5], String(c[6] || '')]]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** A–G of a row the way the app compares them (its rowFromCells): pieces as a number, the invoice cell as yes/no,
 *  the rest without case, spaces or punctuation. */
const cellKey_ = (v, i) => i === 2 ? String(parseInt(v, 10) || 1) : i === 5 ? (/INVOICE INCLUDED/i.test(String(v == null ? '' : v)) ? 'Y' : 'N') : alnum_(v);
/** The row still holds the A–G the phone last synced for the box (expectCells, sent by app v40+): a vendor's name or one
 *  BOL on two rows matches a neighbour's tracking too. A phone that sends none is checked by the tracking only. */
function holdsCells_(sh, row, req) {
  if (req.expectCells == null) return true;
  if (!Array.isArray(req.expectCells) || req.expectCells.length !== 7) return false;
  const live = sh.getRange(row, 1, 1, 7).getDisplayValues()[0];
  return live.every((v, i) => cellKey_(v, i) === cellKey_(req.expectCells[i], i));
}

/** photos: [{label, name, b64}] → files in Drive; only the first 15 get sheet links. drop: Drive file ids of photos the
 *  phone removed from this box — only those links leave the row (never another phone's, never a value typed by hand). */
function savePhotos_(req, who) {
  const row = Number(req.row), photos = req.photos || [];
  const drop = (Array.isArray(req.drop) ? req.drop : []).map(String).filter(id => /^[\w-]{10,}$/.test(id));
  if (!(row >= 2) || (!photos.length && !drop.length)) return { links: [] };
  // App v39 (no photo ids, nothing to drop) sends its box's whole set each time, and the same set again after an answer
  // it lost: its links REPLACE the row's links, as backend v10 did (a value typed by hand still stays).
  const whole = photos.length > 0 && !drop.length && photos.every(p => !p.photoId);
  const sh = sheetOf_(tabOf_(who));
  // Box codes: a phone still on v39 saves by row number. A row whose code is another device's box is that box's: v39
  // would replace its links (owner question 4). A row with no code, or this device's own, is saved as before.
  const foreign = () => { if (!ids_()) return false; const v = idAt_(sh, row); return !!v && !(STAMP_RE_.test(v) && v.split('.')[1] === devTag_(who)); };
  if (alnum_(sh.getRange(row, 2).getDisplayValue()) !== alnum_(req.expectTracking) || !holdsCells_(sh, row, req) || foreign()) throw new Error('Sheet row ' + row + ' no longer holds this box.');
  const folder = DriveApp.getFolderById(prop('PHOTO_FOLDER_ID'));
  const saved = photos.map(p => {
    const name = String(p.name || 'photo.jpg');
    const found = p.photoId ? folder.getFilesByName(name) : { hasNext: () => false };
    let file = null;
    while (found.hasNext()) { const candidate = found.next(); if (!candidate.isTrashed()) { file = candidate; break; } }
    if (!file) file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(p.b64), 'image/jpeg', name));
    return { label: p.label, id: file.getId(), url: file.getUrl() };
  });
  const links = saved.slice(0, 15);
  withLock_(function() {
    if (foreign()) throw new Error('Sheet row ' + row + ' no longer holds this box.');
    if (alnum_(sh.getRange(row, 2).getDisplayValue()) !== alnum_(req.expectTracking) || !holdsCells_(sh, row, req)) throw new Error('Sheet row ' + row + ' changed while photos were uploading. Links were not written.');
    const col = idCfg_().photo, range = sh.getRange(row, col, 1, 15), formulas = range.getFormulas()[0], values = range.getValues()[0];
    // A cell with a plain value (typed or pasted by hand) stays taken and is never written: only formulas are links,
    // and only the cells that change are written.
    const cells = formulas.slice(), taken = i => !!cells[i] || (!formulas[i] && values[i] !== '' && values[i] != null), changed = new Set();
    for (let i = 0; i < 15; i++) if (formulas[i] && (whole || drop.some(id => formulas[i].includes('/d/' + id)))) { cells[i] = ''; changed.add(i); }
    // Keep links from earlier sends; a phone may only have the newly added photos.
    let slot = 0;
    for (const l of links) {
      if (cells.some(f => String(f).includes('/d/' + l.id))) continue;
      while (slot < 15 && taken(slot)) slot++;
      if (slot < 15) { cells[slot] = '=HYPERLINK("' + l.url + '","' + l.label + '")'; changed.add(slot++); }
    }
    changed.forEach(i => sh.getRange(row, col + i).setValue(cells[i]));
  });
  return { links, saved, dropped: drop };
}

/** Run once from the editor (select setup → Run) to approve access and check the key and the sheet. */
function setup() {
  reqReset_();                                           // (the editor's run: nothing read before counts)
  const sh = sheet_();
  Logger.log('Sheet OK: ' + sh.getParent().getName() + ' → ' + sh.getName());
  Logger.log('API key set: ' + !!PROPS.getProperty('ANTHROPIC_API_KEY'));
  Logger.log('Access code set: ' + !!PROPS.getProperty('INTAKE_TOKEN'));
  Logger.log('Linked devices: ' + devices_().length);
  Logger.log('Models: ' + model_() + ' (reading), ' + fastModel_() + ' (sorting)');
  Logger.log('Photo folder: ' + DriveApp.getFolderById(prop('PHOTO_FOLDER_ID')).getName());
  setupIds_();
}
/** Box codes (v11): turned on (ID_READY) only once column ID_COL is right of the photo links and empty below row 1 on
 *  every log tab; then its header is written, the column hidden and protected with a warning only. */
function setupIds_() {
  idsMemo_ = null;
  const col = +prop('ID_COL') || 63, photo = +prop('PHOTO_COL') || 48, tabs = logTabs_(), on = PROPS.getProperty('ID_READY') === '1';
  if (!(col > photo + 14)) { Logger.log('Box codes: NOT turned on. ID_COL (' + col + ') must be right of the photo links (past column ' + (photo + 14) + ').'); return false; }
  const sheets = [], filled = [];
  for (const tab of tabs) {
    let sh;
    try { sh = sheetOf_(tab); } catch (e) { Logger.log('Box codes: NOT turned on. ' + e.message); return false; }
    if (sh.getMaxColumns() < col) sh.insertColumnsAfter(sh.getMaxColumns(), col - sh.getMaxColumns());
    sheets.push({ tab, sh });
    const last = sh.getLastRow();
    if (!on && last >= 2) sh.getRange(2, col, last - 1, 1).getValues().forEach((r, i) => { if (String(r[0] == null ? '' : r[0]).trim() !== '' && filled.length < 10) filled.push(tab + ' row ' + (i + 2) + ': ' + r[0]); });
  }
  if (filled.length) { Logger.log('Box codes: NOT turned on. Column ' + col + ' must be empty below row 1 on every log; filled: ' + filled.join('; ')); return false; }
  for (const { sh } of sheets) {
    sh.getRange(1, col).setValue('APP BOX ID - do not edit');
    try { sh.hideColumns(col); } catch (e) {}
    try { const pr = sh.getRange(1, col, sh.getMaxRows(), 1).protect(); pr.setDescription('APP BOX ID - do not edit'); pr.setWarningOnly(true); } catch (e) {}
  }
  if (!on) PROPS.setProperty('ID_READY', '1');
  idsMemo_ = null;
  Logger.log('Box codes: ready (' + tabs.join(', ') + ')');
  return true;
}
