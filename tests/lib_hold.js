// Helpers for the hold tests (SPEC-HOLD, not a test itself). Not in lib_ids.js, whose hold() pauses photo saves.
// Backend side: a held row's colors and note as lib_g6's fake sheet keeps them, the hold records in the script
// properties, and the request bodies. App side: the operator's taps (Hold box → reason sheet → Hold box; Release hold
// twice, 0.7 s apart) and what the card shows.
'use strict';
const crypto = require('crypto');
const MAIN = 'MAIN LOG (MBS)', RED = '#ff0000', WHY = ['Damaged', 'Wrong count', 'Missing items', 'Opened/customs', 'Wrong label'];
const bgs = (sh, r, n = 62) => Array.from({ length: n }, (_, i) => sh.bg(r, i + 1));
const noteAt = (sh, r) => sh.note(r, 1);
const allRed = (sh, r, c = RED) => bgs(sh, r).every(x => x === c);
const anyRed = (sh, r, c = RED) => bgs(sh, r).some(x => x === c);
const holdKey = (stamp, tab) => 'HOLD_' + stamp + (tab && tab !== MAIN ? ':' + tab : '');
function holdRec(be, stamp, tab) { const v = be.props.get(holdKey(stamp, tab)); if (v == null) return null; try { return JSON.parse(v); } catch (e) { return 'bad'; } }
function doneList(be) { try { const v = JSON.parse(be.props.get('HOLDS_DONE') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
const doneKeys = be => doneList(be).flatMap(e => e.ks || []);
const holdProps = be => [...be.props.keys()].filter(k => /^HOLD_/.test(k) && k !== 'HOLD_COLOR');
const key = () => crypto.randomBytes(8).toString('hex');      // 16 lowercase hex: a valid hold key
// The request bodies (o: any field to add or replace) → the backend's answer
const holdBody = (stamp, o = {}) => Object.assign({ op: 'hold', mode: 'hold', stamp, tab: MAIN, key: key(), tap: Date.now(), why: ['Damaged'], text: '' }, o);
const relBody = (stamp, o = {}) => Object.assign({ op: 'hold', mode: 'release', stamp, tab: MAIN, key: key() }, o);
const holdCall = (be, stamp, o) => be.call(holdBody(stamp, o));
const relCall = (be, stamp, o) => be.call(relBody(stamp, o));
// Every value, background and note of every tab: a request that must write nothing leaves this exactly as it was.
const dump = be => JSON.stringify([...be.ss.sheets].map(([name, s]) => [name,
  [...s.rows].filter(([, m]) => m.size).sort((p, q) => p[0] - q[0]).map(([r, m]) => [r, [...m].sort((p, q) => p[0] - q[0]).map(([c, v]) => [c, v instanceof Date ? 'D' + v.getTime() : v])]),
  [...s.fmt].filter(([, m]) => m.size).sort((p, q) => p[0] - q[0]).map(([r, m]) => [r, [...m].sort((p, q) => p[0] - q[0])])]));
// The last request wrote nothing at all (values, backgrounds, notes)
const wroteNothing = be => !!be.lastAudit && !be.lastAudit.writes.length && !(be.lastAudit.fmtWrites || []).length;
const fmtRows = be => [...new Set(((be.lastAudit || {}).fmtWrites || []).map(f => f.row))];

// A backend with box codes on, today's separator at 99 and n boxes the main code appended at 100… (their codes from the
// append itself). office: row 101 has the office's own colors (C #fff2cc, AV #d9ead3) and a note "call first".
// cells(i): a box's A–G (default: a real UPS tracking). → { be, sh, day, boxes: [{id, row, stamp, exp}], b: the box on 101 }
function setup({ props = {}, n = 3, office = true, cells, be: given } = {}) {
  const G6 = require('./lib_g6.js'), day = G6.today();
  const be = given || G6.idsBackend({ props: Object.assign({ NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) }, props) }), sh = be.sh;
  if (!given) G6.sepRow(sh, 99, day);
  const mk = i => cells ? cells(i) : [`CUSTOMER ${i}`, '1Z00000000000001' + String(i).padStart(2, '0'), '1', String(3 + i), 'UPS', 'NO INVOICE', `THING ${i} (1 TOTAL)`];
  const r = be.call({ op: 'append', checkDupes: true, cv: 40, rows: Array.from({ length: n }, (_, i) => ({ id: 'box' + (i + 1) + 'aaaa', day, cells: mk(i) })) });
  if (!r.placed || r.placed.length !== n) throw new Error('setup: append ' + JSON.stringify(r));
  const boxes = r.placed.map(p => ({ id: p.id, row: p.row, stamp: p.stamp, exp: sh.row(p.row).slice(0, 7) }));
  if (office) { sh.paint(101, 3, 3, '#fff2cc'); sh.paint(101, 48, 48, '#d9ead3'); sh.handNote(101, 1, 'call first'); }
  return { be, sh, day, boxes, b: boxes.find(x => x.row === 101) || boxes[0] };
}
// Backgrounds of row r with C #fff2cc and AV #d9ead3 (the office's), the rest no fill
const officeBgs = (c = '#fff2cc', av = '#d9ead3') => Array.from({ length: 62 }, (_, i) => i === 2 ? c : i === 47 ? av : '#ffffff');

/* ---------- the app (lib_ids' T) ---------- */
// Nothing reading, sending, syncing, saving photos, or writing a hold.
const HOLD_IDLE = "(typeof HOLDQ === 'undefined' || (!HOLDQ.running && !HOLDQ.q.length))";
async function idle(T, ms = 60000) {
  const { G, L } = require('./lib_ids.js');
  await G.idle(T.t, ms); await L.waitFor(T.t, HOLD_IDLE, ms); await G.idle(T.t, ms);
}
async function openCard(T, id) {
  await T.t.ev(`(b => { if (b && S.day !== b.day) S.day = b.day; S.expanded.add(${JSON.stringify(id)}); render(); return 1; })(S.boxes.get(${JSON.stringify(id)}))`);
}
// MORE → Hold box → the reason sheet → quick words, typed text → Hold box. wait: idle after.
async function holdTap(T, id, { why = ['Damaged'], text = '', wait = true } = {}) {
  await openCard(T, id);
  const btn = `[data-id="${id}"] .card-more [data-act="hold"]`;
  await T.t.page.waitForSelector(btn, { timeout: 5000 }).catch(() => { throw new Error(`no Hold box button in MORE of card ${id}`); });
  await T.t.page.click(btn, { timeout: 5000 });
  await T.t.page.waitForSelector('#holdPrompt:not([hidden])', { timeout: 5000 });
  for (const w of why) await T.t.page.click(`#holdPrompt [data-why="${w}"]`);
  if (text) await T.t.page.fill('#hpText', text);
  await T.t.page.click('#hpGo', { timeout: 5000 });
  await T.t.page.waitForTimeout(300);
  if (wait) await idle(T);
}
// Release hold, then the second tap 0.7 s later.
async function releaseTap(T, id, { wait = true } = {}) {
  await openCard(T, id);
  const btn = `[data-id="${id}"] [data-act="release"]`;
  await T.t.page.waitForSelector(btn, { timeout: 5000 }).catch(() => { throw new Error(`no Release hold button on card ${id}`); });
  await T.t.page.click(btn, { timeout: 5000 });
  await T.t.page.waitForTimeout(700);
  await T.t.page.click(`[data-id="${id}"] [data-act="release"]`, { timeout: 5000 });
  await T.t.page.waitForTimeout(300);
  if (wait) await idle(T);
}
// What the app holds for a box's hold, and what its card shows.
const app = (t, id) => t.ev(`JSON.stringify((b => b ? { onHold: b.onHold || null, held: typeof isOnHold === 'function' ? isOnHold(b) : false, row: b.sheetRow || 0, rid: b.rid || '', state: b.rowState || '', view: viewStatus(b),
  card: (el => el ? { cls: el.className, badges: [...el.querySelectorAll('.card-top .st')].map(x => x.textContent.trim()), chips: [...el.querySelectorAll('.chips .chip')].map(x => x.textContent.trim()),
    panel: (el.querySelector('.hold-panel') || {}).textContent || '', strip: (el.querySelector('.hold-strip') || {}).textContent || '', release: (el.querySelector('[data-act="release"]') || {}).textContent || '',
    more: [...el.querySelectorAll('.card-more .btn')].map(x => x.textContent.trim()), text: el.textContent.replace(/\\s+/g, ' ') } : null)(document.querySelector('[data-id="' + b.id + '"]')) } : null)(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
const holdOps = (T, from = 0) => T.ctl.bodies.slice(from).filter(b => b.op === 'hold');
const notice = t => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent.replace(/Dismiss$/, "")');
module.exports = { MAIN, RED, WHY, bgs, noteAt, allRed, anyRed, holdKey, holdRec, doneList, doneKeys, holdProps, key, holdBody, relBody, holdCall, relCall, dump, wroteNothing, fmtRows,
  setup, officeBgs, HOLD_IDLE, idle, openCard, holdTap, releaseTap, app, holdOps, notice };
