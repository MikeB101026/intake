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
};
const PROPS = PropertiesService.getScriptProperties();
const prop = k => PROPS.getProperty(k) || DEFAULTS[k] || '';
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const VERSION = 11;

function doGet() { return out({ ok: true, app: '700 Islands Intake backend', v: VERSION }); }

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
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
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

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
  const name = String(req.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw new Error('No customer name to print.');
  const piece = String(req.piece || '').replace(/[^0-9 \/]/g, '').trim().slice(0, 12) || '1 / 1';
  const copies = Math.min(5, Math.max(1, parseInt(req.copies, 10) || 1));
  const tag = labelTag_(tabOf_(who));                        // whose label: MBS (main log) or MRK (Marc's)
  return withLock_(() => {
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
function printTake_() {
  return withLock_(() => {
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
    Utilities.sleep(1000);
  }
  return { jobs: [] };
}
function printDone_(req) {
  const ids = (Array.isArray(req.ids) ? req.ids : []).map(String);
  return withLock_(() => {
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

function post_(body) {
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
  if (code !== 200 && body.speed === 'fast') {            // retry reads without fast mode; only an account restriction lasts an hour
    const msg = String(j.error && j.error.message || '');
    if (/fast.?mode.{0,45}(not available|unavailable|unsupported).{0,35}(account|organization)|(?:account|organization).{0,35}(cannot|can.t|not eligible|not allowed).{0,20}fast.?mode/i.test(msg)) CacheService.getScriptCache().put('fastOff', '1', 3600);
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
  // Older phones omit waiting and keep the old default; v40 pays for speed only when a worker waits.
  const speedPref = PROPS.getProperty('SPEED') || 'fast';
  if (!fast && speedPref === 'fast' && /opus/.test(model) && !CacheService.getScriptCache().get('fastOff') && (req.waiting === undefined || req.waiting)) body.speed = 'fast';
  const j = post_(body);
  if (j.stop_reason === 'refusal') throw new Error('Claude declined to read these photos.');
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  if (!text.trim()) throw new Error('Claude returned an empty answer. Try again.');
  return { text, model: j.model, usage: j.usage || null, truncated: j.stop_reason === 'max_tokens' };
}

/** Load the rules into the prompt cache before the first box is read (max_tokens 0 = nothing generated). */
function warm_(req) {
  if (!req.system) return { ok: true };
  const body = {
    model: model_(), max_tokens: 0,
    system: [{ type: 'text', text: String(req.system), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: 'ok' }],
  };
  try { const j = post_(body); return { ok: true, usage: j.usage || null }; } catch (e) { return { ok: false, error: String(e.message || e) }; }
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
  const sh = SpreadsheetApp.openById(prop('SHEET_ID')).getSheetByName(tab);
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
function watchStop_() { let w = null; try { w = watchRange_(sheet_()); } catch (e) {} return (w ? w.getRow() : (+prop('WATCH_START') || 999999)) - 1; }

/** Last row with something in column B (above the watch-list block on the main tab), plus the column values
 *  read on the way. Starts from the log's stored NEXT_ROW; a log the app never wrote to is searched upwards
 *  from its last usable row. */
function findEnd_(sh, tab) {
  tab = tab || mainTab_();
  const stop = stopOf_(sh, tab), hint = +prop(key_('NEXT_ROW', tab)) || 0;
  if (hint) {
    let from = Math.min(Math.max(2, hint - 1), stop);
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
    let hi = Math.min(Math.max(2, hint - 2), stop);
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
  throw new Error('Not enough empty rows above the watch list block (row ' + (stop + 1) + '). Insert rows above it in the sheet' +
    (sh.getParent().getRangeByName('WATCH_LIST') ? '.' : ', then name the watch list cells WATCH_LIST (Data → Named ranges).'));
}

/** Every row logged on one day, from any device or typed by hand (read-only; pages back up to 3,000 rows). */
function dayRows_(req, who) {
  const day = String(req.day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Bad day.');
  const tab = tabOf_(who), sh = sheetOf_(tab), end = findEnd_(sh, tab), floor = Math.max(2, end.L - 3000);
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
  const links = hit.length ? sh.getRange(from + hit[0], +prop('PHOTO_COL'), hit[hit.length - 1] - hit[0] + 1, 15).getFormulas() : [];
  const rows = hit.map(i => ({ row: from + i, cells: vals[i].slice(0, 8), pics: picsIn_(links[i - hit[0]]) }));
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
      try { sh = sheetOf_(tab); L = findEnd_(sh, tab).L; }
      catch (e) {                                   // a missing or empty log is skipped; any other error (Google busy)
        if (/not found in the sheet|find the end of the log/i.test(String(e && e.message))) return;   // stops the send:
        throw e;                                    // a repeat must never slip through because a check failed
      }
    }
    const lo = 2, seen = {}, colKey = tab + ':' + L;
    let B = columns.get(colKey);
    if (!B) { B = L >= 2 ? sh.getRange('B2:B' + L).getDisplayValues() : []; columns.set(colKey, B); }
    B.forEach((r, i) => { const k = dupKey_(r[0]); if (k && want[k]) seen[k] = i; });
    Object.keys(seen).forEach(k => {
      const i = seen[k], row = lo + i, r = sh.getRange(row, 1, 1, 8).getDisplayValues()[0];
      let day = isMain_(tab) ? dayOf_(r[7]) : null;                  // other logs: the separator above says the day, not H
      for (let j = i - 1; !day && j >= 0; j--) day = dayOf_(B[j][0]);
      if (!day && !isMain_(tab)) { const s = sepAbove_(sh, lo); day = s && s.day; }
      want[k].forEach(t => { hits[t] = row; info[t] = { tab, row, name: caps_(r[0]), day: day || dayOf_(r[7]) || String(r[7] || '') }; });
    });
  });
  return { hits, info };
}
function findDupes_(trackings, who) {
  const tab = tabOf_(who), sh = sheetOf_(tab);
  return dupesAll_(trackings, tab, sh, findEnd_(sh, tab).L);
}

/** A day's separator row (the date in B and H) on the first free row after L → its row number. */
function sepRow_(sh, L, day, stop, tab) {
  const r = nextFree_(sh, L + 1, 1, stop, tab), d = dateOf_(day);
  sh.getRange(r, 1, 1, 8).setValues([['', d, '', '', '', '', '', d]]);
  sh.getRange(r, 2).setNumberFormat('d mmm yyyy');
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
  const inBatch = {};
  for (const r of rows) {
    const k = dupKey_(r.cells && r.cells[1]); if (!k) continue;
    if (inBatch[k]) return { error: 'Two boxes in this send have the same tracking number: ' + caps_(inBatch[k].cells[0]) + ' and ' + caps_(r.cells[0]) + ' (' + r.cells[1] + '). Keep one and send again.' };
    inBatch[k] = r;
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const tab = tabOf_(who), sh = sheetOf_(tab), stop = stopOf_(sh, tab), main = isMain_(tab), c = cache_();
    const end = findEnd_(sh, tab);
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
    if (todo.length) {
      const d = dupesAll_(todo.map(r => String(r.cells[1] || '')), tab, sh, end.L), hit = Object.keys(d.hits);
      if (hit.length) {
        const other = hit.some(t => d.info[t].tab !== tab);
        if (checkDupes && (cv >= 38 || !other)) return { dupes: d.hits, dupeInfo: d.info, tab, placed: [] };
        return { error: dupMsg_(d.info, 'Not sent.'), dupes: d.hits, dupeInfo: d.info, tab, placed: [] };
      }
    }
    if (!todo.length) return { placed: again, nextRow: +prop(key_('NEXT_ROW', tab)) || end.L + 1, tab };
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
    PROPS.setProperty(key_('NEXT_ROW', tab), String(L + 1));
    PROPS.setProperty(key_('LAST_SEP', tab), JSON.stringify(sep));
    placed.forEach(p => c.put('sent:' + p.id, JSON.stringify({ tab, row: p.row, fp: fps[p.id], rq: rqs[p.id] }), 21600));   // a lost answer: see above
    return { placed: placed.concat(again), nextRow: L + 1, tab };
  } finally {
    lock.releaseLock();
  }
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
  if (alnum_(sh.getRange(row, 2).getDisplayValue()) !== alnum_(req.expectTracking) || !holdsCells_(sh, row, req)) throw new Error('Sheet row ' + row + ' no longer holds this box.');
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
    if (alnum_(sh.getRange(row, 2).getDisplayValue()) !== alnum_(req.expectTracking) || !holdsCells_(sh, row, req)) throw new Error('Sheet row ' + row + ' changed while photos were uploading. Links were not written.');
    const col = +prop('PHOTO_COL'), range = sh.getRange(row, col, 1, 15), formulas = range.getFormulas()[0], values = range.getValues()[0];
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
  const sh = sheet_();
  Logger.log('Sheet OK: ' + sh.getParent().getName() + ' → ' + sh.getName());
  Logger.log('API key set: ' + !!PROPS.getProperty('ANTHROPIC_API_KEY'));
  Logger.log('Access code set: ' + !!PROPS.getProperty('INTAKE_TOKEN'));
  Logger.log('Linked devices: ' + devices_().length);
  Logger.log('Models: ' + model_() + ' (reading), ' + fastModel_() + ' (sorting)');
  Logger.log('Photo folder: ' + DriveApp.getFolderById(prop('PHOTO_FOLDER_ID')).getName());
}
