// Faster sends (9 DEC 2026), the repeat check by Sheets' search (SHEET_FIND on): it must flag EXACTLY the repeats the live
// v10's dupesAll_ flags (git 14eb498:backend-v39/Code.gs, Version 18). Random worlds (seeded: a failure repeats) of two
// logs longer than the 3,000-row window (main ~3,300-3,700 rows, MARC ~3,100-3,400 with its pre-filled rows below the end),
// full of the forms dupKey_ reads: FedEx 96… barcodes of a 12- and 15-digit number, USPS 420… with a 5- and 9-digit ZIP,
// UPS 1Z typed with spaces, dashes or small letters, Amazon TBA, a number stored as a number, two-line cells, freight
// "DELIVERED BY … (BOL …)" / "PICK UP BY … PRO …" with digits and with letters only (no digit: the request reads whole),
// text without a number, near misses (one digit changed), rows typed by hand without a date in H, a tracking in both logs
// (own tab wins), one tracking on two rows (the last wins), and trackings planted ON the window's first row and on the row
// just above it (in both logs) and on the last row. The same requests (repeat checks of both devices, sends with and
// without checkDupes, of an app before v38 and after, with labels, a resend, updates to a repeat and to a new number, a
// check of 35 keys: more than one pattern, dayRows) go to the live backend, the new one with the search off and with it
// on. Every answer, the whole sheet, the label queue and the marks must be the same after every request. The search must
// really be used (findAll, far fewer cells read) and a search that fails must fall back to the whole read (same answers).
'use strict';
const { G, NEW, OLD, MAIN, mk, device, sheetText, stripAns, queueText, marks, rng } = require('./lib_v39fast.js');
const NAME = 'v39_fast_repeat_same';
const WORLDS = +(process.env.WORLDS || 30);
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };

function plan(seed) {
  const R = rng(seed), int = n => Math.floor(R() * n), pick = a => a[int(a.length)];
  const digits = n => Array.from({ length: n }, () => int(10)).join('');
  const spaced = (s, g = 4) => s.replace(new RegExp('(.{' + g + '})', 'g'), '$1 ').trim();
  // an identity: its forms (all with the same dupKey_), and a near miss (another key)
  const kinds = [
    () => { const d = digits(12); return [d, spaced(d), '96' + digits(20) + d, d.replace(/(\d{4})/g, '$1-').replace(/-$/, '')]; },
    () => { const d = digits(15); return [d, '96' + digits(5) + d, spaced(d, 5)]; },
    () => { const d = digits(22); return [d, '420' + digits(5) + d, '420' + digits(9) + d, spaced(d)]; },
    () => { const t = '1Z' + digits(3) + pick(['AA', 'XY', 'Ab']) + digits(11); return [t, t.toLowerCase(), spaced(t), ' ' + t.replace(/(.{6})/, '$1-') + ' ']; },
    () => { const t = 'TBA' + digits(12); return [t, t.toLowerCase(), spaced(t, 3)]; },
    () => { const b = digits(4) + '-' + digits(2); return ['DELIVERED BY ACME (BOL ' + b + ')', 'PICK UP BY ZED BOL ' + b, 'delivered by acme 2026 (PRO ' + b + ' REF 7)'.replace('REF 7', '')]; },
    () => { const l = pick(['ABCDEF', 'QRSTUV', 'WXYZAB']); return ['DELIVERED BY 2026 ACME BOL ' + l, 'DELIVERED BY ACME 4455 (BOL ' + l + ')']; },
    () => { const d = digits(12).replace(/^0/, '7'); return [+d, d, spaced(d, 3)]; },
    () => { const d = digits(12); return ['BOX ONE\n' + d, 'BOX ONE ' + d, 'box-one ' + d]; },
  ];
  const ident = () => { const forms = pick(kinds)(); return { forms, miss: String(forms[forms.length > 1 ? 1 : 0]).replace(/[0-9](?=[^0-9]*$)/, c => String((+c + 1) % 10)) }; };
  const days = [G.daysAgo(5), G.daysAgo(4), G.daysAgo(3), G.daysAgo(2), G.daysAgo(1), G.today()];
  const ops = [], ids = [];                                     // ops: [tab, row, col, value]; ids: planted {tab, row, id}
  const filler = ['DELIVERED BY VENDOR', 'PICK UP BY 700 ISLANDS', 'NOT IN FRAME — RESHOOT', '', 'SEE EMAIL'];
  const logs = {};
  for (const [tab, n0] of [[MAIN, 3300 + int(400)], ['MARC', 3100 + int(300)]]) {
    let r = 2, d = 0;
    const per = Math.ceil(n0 / days.length), rows = [];
    for (const day of days) {
      ops.push([tab, r, 2, G.dateOf(day)], [tab, r, 8, G.dateOf(day)]); r++;
      for (let i = 0; i < per && r < n0; i++, r++) {
        let id = null, v;
        if (R() < 0.55) { id = ident(); v = pick(id.forms); } else v = pick(filler);
        const cells = ['CUSTOMER ' + tab.slice(0, 2) + r, v, 1, 1 + int(9), pick(['UPS', 'FEDEX', 'USPS']), 'NO INVOICE', 'THING ' + r];
        cells.forEach((x, c) => { if (x !== '') ops.push([tab, r, c + 1, x]); });
        // main: each row's own date in H (some typed by hand without one); MARC: H pre-filled with one date
        if (tab === MAIN) { if (R() > 0.05) ops.push([tab, r, 8, G.dateOf(day)]); } else ops.push([tab, r, 8, G.dateOf(days[0])]);
        if (id) { ids.push({ tab, row: r, id }); rows.push(r); }
      }
      d++;
    }
    const L = r - 1;
    if (tab === 'MARC') for (let k = r; k < r + 250; k++) ops.push([tab, k, 3, 1], [tab, k, 6, 'NO INVOICE'], [tab, k, 8, G.dateOf(days[0])]);   // prepared rows
    logs[tab] = { L, lastSepDay: days[days.length - 1] };
  }
  // the window's edges: a tracking on its first row (L - 3000) and one on the row above it, one on the last row (L)
  const edges = {};
  for (const tab of [MAIN, 'MARC']) {
    const L = logs[tab].L, lo = L - 3000;
    edges[tab] = { lo, above: lo - 1, last: L };
    for (const [row, nm] of [[lo, 'lo'], [lo - 1, 'above'], [L, 'last']]) {
      const id = ident(); ops.push([tab, row, 1, 'EDGE ' + nm], [tab, row, 2, id.forms[0]]);
      ids.push({ tab, row, id, edge: nm });
    }
  }
  // one tracking in both logs (own tab wins), one on two rows of the main log (the last row wins)
  const both = ident(), twice = ident();
  ops.push([MAIN, logs[MAIN].L - 40, 2, both.forms[0]], ['MARC', logs.MARC.L - 60, 2, pick(both.forms)]);
  ops.push([MAIN, logs[MAIN].L - 900, 2, twice.forms[0]], [MAIN, logs[MAIN].L - 300, 2, pick(twice.forms)]);
  ids.push({ tab: MAIN, row: logs[MAIN].L - 40, id: both }, { tab: MAIN, row: logs[MAIN].L - 300, id: twice });
  return { ops, ids, logs, edges, days, both, twice, R: rng(seed * 31 + 7) };
}
function build(src, p, find) {
  const be = mk(src, Object.assign({ NEXT_ROW: String(p.logs[MAIN].L + 1), LAST_SEP: JSON.stringify({ row: 2, day: p.logs[MAIN].lastSepDay }) },
    find == null ? {} : { SHEET_FIND: find ? 'on' : 'off' }, p.seed % 3 ? { 'NEXT_ROW:MARC': String(p.logs.MARC.L + 1) } : {}));
  for (const [tab, r, c, v] of p.ops) be.ss.getSheetByName(tab).set(r, c, v);
  be.marc = device(be, 'f6e5d4c3b2a1', 'MARC', 'Marc phone');
  be.other = device(be, 'a1b2c3d4e5f6', '', 'Other phone');
  return be;
}
function requests(p) {
  const { R, ids, edges, days, both, twice } = p, int = n => Math.floor(R() * n), pick = a => a[int(a.length)];
  const form = x => String(pick(x.id.forms));
  const of = tab => ids.filter(x => x.tab === tab);
  const edge = (tab, nm) => ids.find(x => x.tab === tab && x.edge === nm);
  const today = G.today();
  let n = 0;
  const fresh = (pr) => Object.assign({ id: 'nw' + (++n) + 'x' + int(1e6), day: pick([today, today, days[4]]), cells: ['NEW ' + n, '1ZNEW' + String(int(1e9)).padStart(13, '0'), '1', '2', 'UPS', 'NO INVOICE', 'STUFF'] }, pr ? { print: [{ piece: '1 / 1', copies: 1 + int(2) }] } : {});
  const q = [];
  q.push(() => ({ op: 'dupes', trackings: [form(edge(MAIN, 'lo')), form(edge(MAIN, 'above')), form(edge(MAIN, 'last')), form(edge('MARC', 'lo')), form(edge('MARC', 'above')), form(edge('MARC', 'last'))] }));
  q.push(() => ({ op: 'dupes', token: 'MARC', trackings: [form(edge(MAIN, 'lo')), form(edge('MARC', 'lo')), form(edge('MARC', 'above')), String(pick(both.forms))] }));
  q.push(() => ({ op: 'dupes', trackings: [String(pick(both.forms)), String(pick(twice.forms)), pick(of(MAIN)).id.miss, '1ZNOTLOGGED' + int(1e8)] }));
  for (let i = 0; i < 4; i++) q.push(() => ({ op: 'dupes', token: pick(['', 'MARC', 'OTHER']), trackings: Array.from({ length: 1 + int(5) }, () => form(pick(ids))).concat(R() < 0.5 ? [pick(ids).id.miss] : []) }));
  q.push(() => ({ op: 'dupes', trackings: [pick(ids).id.miss, '1ZNOTLOGGED' + int(1e8), 'DELIVERED BY VENDOR'] }));       // nothing logged
  q.push(() => ({ op: 'dupes', trackings: Array.from({ length: 35 }, () => form(pick(ids))) }));                       // more than one pattern
  q.push(() => ({ op: 'append', checkDupes: true, cv: 38, rows: [fresh(true), Object.assign(fresh(true), { cells: ['REPEAT', form(pick(of('MARC'))), '1', '2', 'UPS', 'NO INVOICE', 'X'] })] }));
  q.push(() => ({ op: 'append', checkDupes: true, rows: [Object.assign(fresh(true), { cells: ['REPEAT', form(pick(of('MARC'))), '1', '2', 'UPS', 'NO INVOICE', 'X'] })] }));   // app v39: another person's row is an error
  q.push(() => ({ op: 'append', rows: [Object.assign(fresh(true), { cells: ['REPEAT', form(pick(of(MAIN))), '1', '2', 'UPS', 'NO INVOICE', 'X'] })] }));                   // "Send all anyway": an error
  q.push(() => ({ op: 'append', checkDupes: true, rows: Array.from({ length: 1 + int(4) }, () => fresh(R() < 0.8)) }));
  q.push(() => ({ op: 'append', token: 'MARC', checkDupes: true, cv: 39, rows: [fresh(true), fresh(false)] }));
  q.push(() => ({ op: 'append', checkDupes: true, rows: [Object.assign(fresh(true), { cells: ['FREIGHT', 'DELIVERED BY ACME BOL ' + pick(['KLMNOP', 'ABCDEF', 'QRSTUV']), '1', '2', 'ACME', 'NO INVOICE', 'X'] })] }));   // a key without a digit
  q.push(() => ({ op: 'append', checkDupes: true, rows: [Object.assign(fresh(true), { id: 'nw1x' }), fresh(true)] }));
  q.push(() => ({ op: 'append', checkDupes: true, rows: [Object.assign(fresh(true), { id: 'nw1x' })] }));                 // a resend of the same box
  q.push(() => ({ op: 'dupes', token: 'MARC', trackings: [form(pick(of(MAIN))), form(pick(of('MARC'))), 'DELIVERED BY X 2026 BOL ' + pick(['ABCDEF', 'QRSTUV'])] }));
  q.push(be => { const x = pick(of(MAIN).filter(y => !y.edge)), sh = be.sh; return { op: 'update', row: x.row, expectTracking: sh.disp(x.row, 2), cells: [sh.disp(x.row, 1), form(pick(ids)), '1', '2', 'UPS', 'NO INVOICE', 'Y'] }; });
  q.push(be => { const x = pick(of(MAIN).filter(y => !y.edge)), sh = be.sh; return { op: 'update', row: x.row, expectTracking: sh.disp(x.row, 2), cells: [sh.disp(x.row, 1), '1ZUPD' + String(int(1e9)).padStart(13, '0'), '1', '2', 'UPS', 'NO INVOICE', 'Y'] }; });
  q.push(() => ({ op: 'dayRows', day: today }));
  q.push(() => ({ op: 'dayRows', token: 'MARC', day: today }));
  return q;
}
const tok = (be, t) => t === 'MARC' ? be.marc.token : t === 'OTHER' ? be.other.token : undefined;
const send = (be, body) => { const b = Object.assign({}, body); if (b.token !== undefined) { const t = tok(be, b.token); if (t) b.token = t; else delete b.token; } return be.call(b); };

try {
  const seen = {}, cells = { old: 0, on: 0 }, finds = { on: 0 };
  for (let s = 1; s <= WORLDS && ok; s++) {
    const p = plan(s); p.seed = s;
    const A = build(OLD, p), B = build(NEW, p, false), C = build(NEW, p, true);
    if (sheetText(A) !== sheetText(C)) throw new Error('setup: worlds differ');
    const qa = requests(Object.assign({}, p, { R: rng(s * 31 + 7) })), qb = requests(Object.assign({}, p, { R: rng(s * 31 + 7) })), qc = requests(Object.assign({}, p, { R: rng(s * 31 + 7) }));
    for (let i = 0; i < qa.length; i++) {
      const ra = qa[i](A), rb = qb[i](B), rc = qc[i](C);
      if (JSON.stringify(ra) !== JSON.stringify(rc) || JSON.stringify(ra) !== JSON.stringify(rb)) throw new Error('setup: requests differ (seed ' + s + ' #' + i + ')');
      const oa = send(A, ra); const ca = A.lastCost;
      const ob = send(B, rb);
      const oc = send(C, rc); const cc = C.lastCost;
      const st = JSON.parse(C.cache.get('STEPS') || '[]').slice(-1)[0] || {};
      if (ra.op === 'dupes' && st.x && st.x.find === 'on') { cells.old += ca.cells; cells.on += cc.cells; finds.on += cc.findAll || 0; }   // (searched: compared with the live whole read)
      const key = ra.op + (ra.cv ? ':cv' + ra.cv : '') + (ra.checkDupes ? ':check' : '');
      const hits = oa.hits || oa.dupes || {}, info = oa.info || oa.dupeInfo || {};
      const kind = oa.error ? (Object.keys(hits).length ? 'repeat-error' : 'error') : Object.keys(hits).length ? 'repeat' : oa.placed ? 'placed' : 'ok';
      seen[key + ' ' + kind] = (seen[key + ' ' + kind] || 0) + 1;
      for (const t of Object.keys(info)) {
        const tab = info[t].tab, e = p.edges[tab];
        if (info[t].row === e.lo) seen['hit on the window\'s first row ' + tab] = 1;
        if (info[t].row === e.above) fail(`seed ${s} #${i}: the row above the window was flagged (${tab})`);
        if (info[t].row === e.last) seen['hit on the last row ' + tab] = 1;
        if (tab !== (ra.token === 'MARC' ? 'MARC' : MAIN)) seen['hit in the other log'] = 1;
      }
      if (ra.op === 'dupes' && ra.trackings.some(t => p.ids.some(x => x.edge === 'above' && x.id.forms.map(String).includes(t)))) seen['asked for the row above the window'] = 1;
      if (ra.op === 'dupes' && ra.trackings.some(t => p.both.forms.map(String).includes(t)) && Object.values(info).some(v => v.tab === (ra.token === 'MARC' ? 'MARC' : MAIN) && p.both.forms.length)) seen['own tab wins'] = 1;
      const steps = JSON.parse(C.cache.get('STEPS') || '[]'), last = steps[steps.length - 1] || {};
      if (last.x && last.x.find === 'whole') seen['whole read (a key without a digit)'] = 1;
      if (last.x && last.x.find === 'on') seen['searched'] = 1;
      const ja = JSON.stringify(stripAns(oa));
      if (ja !== JSON.stringify(stripAns(oc))) { fail(`seed ${s} #${i} ${key}: answers differ (search on): live ${ja.slice(0, 500)} | new ${JSON.stringify(stripAns(oc)).slice(0, 500)}`); break; }
      if (ja !== JSON.stringify(stripAns(ob))) { fail(`seed ${s} #${i} ${key}: answers differ (search off): live ${ja.slice(0, 500)} | new ${JSON.stringify(stripAns(ob)).slice(0, 500)}`); break; }
      if (sheetText(A) !== sheetText(C) || sheetText(A) !== sheetText(B)) { fail(`seed ${s} #${i} ${key}: the sheets differ after it`); break; }
      if (queueText(A) !== queueText(C) || queueText(A) !== queueText(B)) { fail(`seed ${s} #${i} ${key}: the label queues differ`); break; }
      if (marks(A) !== marks(C) || marks(A) !== marks(B)) { fail(`seed ${s} #${i} ${key}: the lbl:/sent: marks differ`); break; }
      for (const k of ['NEXT_ROW', 'NEXT_ROW:MARC', 'LAST_SEP', 'LAST_SEP:MARC']) if (A.props.get(k) !== C.props.get(k)) { fail(`seed ${s} #${i}: ${k} differs`); break; }
    }
  }
  const need = ['dupes repeat', 'dupes ok', 'append:cv38:check repeat', 'append:check repeat-error', 'append repeat-error', 'append:check placed', 'append:cv39:check placed', 'update repeat-error', 'update ok', 'dayRows ok',
    "hit on the window's first row MAIN LOG (MBS)", "hit on the window's first row MARC", 'hit on the last row MAIN LOG (MBS)', 'hit on the last row MARC', 'hit in the other log', 'asked for the row above the window', 'own tab wins', 'whole read (a key without a digit)', 'searched'];
  const missing = need.filter(k => !seen[k]);
  if (missing.length) fail('cases not reached: ' + missing.join(', ') + ' (seen ' + JSON.stringify(seen) + ')');
  if (!(finds.on > 0)) fail('the search was never used');
  if (!(cells.on * 3 < cells.old)) fail(`cells read by repeat checks: live ${cells.old}, search on ${cells.on} (expected far fewer)`);
  { // one repeat check of 3 trackings, both logs with their hints: the live backend reads 2 × 3,001 cells of column B
    const p = plan(7); p.seed = 7;
    const A = build(OLD, p), C = build(NEW, p, true);
    const q = { op: 'dupes', trackings: [p.ids[0].id.miss, '1ZNOTLOGGED00000001', String(p.ids[5].id.forms[0])] };
    A.call(q); C.call(q);
    if (process.env.VERBOSE) console.log('one check: live', JSON.stringify(A.lastCost), 'search', JSON.stringify(C.lastCost));
    if (!(A.lastCost.cells > 6000 && C.lastCost.cells < 1000)) fail('one check: live ' + JSON.stringify(A.lastCost) + ', search ' + JSON.stringify(C.lastCost));
  }
  if (process.env.VERBOSE) console.log(JSON.stringify({ seen, cells, finds }, null, 1));

  // A search that fails (Google busy): that log is read whole, as before — the same answers; the step notes say 'fell'.
  const p = plan(99); p.seed = 99;
  const A = build(OLD, p), C = build(NEW, p, true);
  const RangeProto = Object.getPrototypeOf(C.sh.getRange(1, 1));
  const real = RangeProto.createTextFinder;
  let thrown = 0;
  RangeProto.createTextFinder = function (t) { thrown++; throw new Error('Service Spreadsheets timed out (test)'); };
  try {
    const qa = requests(Object.assign({}, p, { R: rng(5) })), qc = requests(Object.assign({}, p, { R: rng(5) }));
    for (let i = 0; i < qa.length; i++) {
      const oa = send(A, qa[i](A)), oc = send(C, qc[i](C));
      if (JSON.stringify(stripAns(oa)) !== JSON.stringify(stripAns(oc))) { fail('a failing search: answers differ at #' + i); break; }
    }
    if (sheetText(A) !== sheetText(C)) fail('a failing search: the sheets differ');
  } finally { RangeProto.createTextFinder = real; }
  if (!thrown) fail('the failing search was never tried');
  if (!JSON.parse(C.cache.get('STEPS') || '[]').some(x => x.x && x.x.find === 'fell')) fail('a failing search is not noted (find: fell)');

  // A search that finds nothing at all (a broken search) must NOT pass for the real one: checkFinder() refuses to turn it on.
  const D = build(NEW, p, null);
  RangeProto.createTextFinder = function () { const f = { useRegularExpression: () => f, matchCase: () => f, findAll: () => [] }; return f; };
  try { if (D.checkFinder() !== false || D.props.get('SHEET_FIND') !== 'off') fail('checkFinder turned on a search that finds nothing'); }
  finally { RangeProto.createTextFinder = real; }
  const E = build(NEW, p, null);
  if (E.checkFinder() !== true || E.props.get('SHEET_FIND') !== 'on') fail('checkFinder on a working search: ' + E.logged.join(' | '));
  if (E.logged.some(l => /CUSTOMER|1Z|TBA|\d{6}/.test(l))) fail('checkFinder logged a name or number: ' + E.logged.join(' | '));
  if (E.ss.made && E.ss.made.some(x => !E.drive.files.get(x.id).trashed)) fail('checkFinder left its scratch spreadsheet out of the trash');
  // a search that skips hidden rows (as Sheets might): checkFinder must see it and stay off
  const F = build(NEW, p, null);
  F.ss.finderSkipsHidden = true;
  if (F.checkFinder() !== false || F.props.get('SHEET_FIND') !== 'off') fail('checkFinder turned on a search that skips hidden rows');
  // review (9 DEC 2026): checkFinder writes off FIRST (a run stopped partway never leaves an earlier on) …
  const K = build(NEW, p, true);
  const create = K.ctx.SpreadsheetApp.create;
  let during = null;
  K.ctx.SpreadsheetApp.create = name => { during = K.props.get('SHEET_FIND'); throw new Error('Exceeded maximum execution time (test)'); };
  K.checkFinder();
  K.ctx.SpreadsheetApp.create = create;
  if (during !== 'off') fail('checkFinder did not write off before its checks (it was ' + during + ' during them)');
  if (K.props.get('SHEET_FIND') !== 'off') fail('checkFinder whose scratch check failed left SHEET_FIND ' + K.props.get('SHEET_FIND'));
  // … stays off when a search of many keys at once misses rows (a pattern of FIND_ALT_ = 30 keys) …
  for (const [what, wrap] of [
    ['many keys at once', t => (String(t).split('|').length >= 10 ? '^NEVER$' : t)],
    ['a line break between digit groups', t => String(t).split('[^0-9]').join('[^0-9\\n]')],   // (a search whose "non-digit" isn't a line break)
  ]) {
    const M = build(NEW, p, true);
    RangeProto.createTextFinder = function (t) { return real.call(this, wrap(t)); };
    let r;
    try { r = M.checkFinder(); } finally { RangeProto.createTextFinder = real; }
    if (r !== false || M.props.get('SHEET_FIND') !== 'off') fail('checkFinder turned on a search that fails ' + what);
    if (!M.logged.some(l => /NOT turned on/.test(l))) fail('checkFinder did not log why (' + what + ')');
    if (M.logged.some(l => /CUSTOMER|1Z|TBA|\d{7}/.test(l))) fail('checkFinder logged a name or number: ' + M.logged.join(' | '));
  }
  // SHEET_FIND unset: off (the default of this build)
  const H = build(NEW, p, null);
  H.call({ op: 'dupes', trackings: [String(p.ids[0].id.forms[0])] });
  if (H.lastCost.findAll) fail('SHEET_FIND unset searched (the default must be off)');
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
