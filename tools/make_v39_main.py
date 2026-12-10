"""Build app v39 itself (git 258f790, live again after the rollback of Dec 9 2026) with the piece count added back, "same
as v40" (owner, Dec 9 2026): exactly the piece count of the old version's copy (tools/make_v39_copy.py's add_pieces and
PIECES_*, imported from there, not copied) and nothing else of the copy.

  - "How many pieces?" as QUICK CAM, PHONE CAMERA or PHOTOS starts a new box; the camera's NEXT BOX finishes the box at
    once, then asks the next box's count (Cancel: 1); the card's Pieces − N + and typed (Update sheet row writes column
    C, as v39 already does from the box); labels 1 / N … N / N ("Labels per box" of each, up to 5; over 99 pieces none
    print by themselves); Settings → "Ask for the piece count on each new box" (the setting "askPieces", on unless
    turned off: the same key and meaning as app v40's on this web address)
  - v39's own everything else: IndexedDB "intake", localStorage keys unprefixed, its title, theme colour, manifest link and
    built-in backend; no OLD VERSION bar, no Back, no foreign-row guards (the copy's), no cache change
  - the piece count never asks while a photo is on its way into a box (startsBox): those photos are counted here as in
    the copy (count_saves), under this app's own name (photoSaves); nothing else of the copy's Back
  - sw.js, manifest.webmanifest and the icons are written exactly as 258f790's (sw.js reads the page network first, so
    the new page arrives on the next open with the same cache name)
  - fast labels (owner, 9 DEC 2026: "IT NEEDS TO BE ALMOST INSTANT AFTER BEING SENT"; FAST below): printing
    automatically is on for every phone unless its Settings switch turns it off (a new key, autoPrint2: an old autoPrint
    off doesn't carry over); a box's labels ride along in its Send (each row's print: the jobs pcPrint would queue), the
    backend (backend-v39/Code.gs) queues them once the repeat check has passed and answers labeled; a box it labeled never
    prints again, nor one it answers full (too many labels waiting: none of its set queued; the page says so instead of
    sending it label by label, which would queue part of it), any other (an older backend: none labeled) prints after
    the answer as before
  - read while shooting (owner, 9 DEC 2026; READ below): v39 already sorts each photo the moment it is saved and reads the
    label and each contents photo ahead, so Finish mostly merges. Added from v40 (R1, git aa40eeb): a label whose medium
    read ahead comes back unsure is read again at high effort AT ONCE, while the box is still shot, instead of after
    Finish and the merge. The same request Finish would make (same photos, effort, note); Finish takes it, or asks it
    as before when the label photos or the note changed since (that early read is then never used), or when it or its
    tracking check failed. It waits until the label has been quiet for 3 s (no newer label read) and no photo of the box
    is being sorted, so a second label photo shot right after doesn't cost a wasted read. Never with "Always read at
    high", for a box read carefully before, or once the box is finished. The tracking check is kept per effort.
  - keep warm (owner, 9 DEC 2026; WARM below): while the page is open and on screen, a plain GET of the backend address
    (its doGet: no access code, no lock, no sheet) whenever nothing else went to the backend for 4 minutes, and at once
    when the page comes back on screen after 4 minutes; never while hidden, never awaited, never a message

Usage: python tools/make_v39_main.py OUT_DIR
Every replacement must match exactly once, or the build stops (so a changed source never builds silently wrong).
"""
import argparse, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.dont_write_bytecode = True                                    # (no __pycache__ left in tools/)
from make_v39_copy import REV, SHARED_FIXED_RE, add_pieces, count_saves, git_show, saving_js, sub_once   # noqa: E402

SAVES = ("\n/* (piece count) photos on their way into this phone (phone camera, gallery, app camera): while one is saved, a tap"
         "\n   never asks a new box's piece count (startsBox: that photo starts or joins the box) */"
         "\nlet photoSaves = 0;\n" + saving_js("photoSaving", "photoSaves"))
# Nothing of the old version's copy but its piece count: a text of the copy's other patches stops the build.
COPY_ONLY = ["intake-v39", "OLD VERSION", "oldVersionBar", "oldBack", "oldSaves", "oldSaving", "(copy", "PARENT",
             "d.foreign", "dupeInfo = r.dupeInfo", "r.bid", "location.replace('../')", "../manifest.webmanifest"]
# Fast labels (9 DEC 2026): what the page changes for them, each matched exactly once.
FAST = [
    ("autoPrint: ls.get('autoPrint') === '1',", "autoPrint: ls.get('autoPrint2') !== '0',", "the automatic printing setting"),
    ("$('#setAutoPrint').addEventListener('change', e => { S.autoPrint = e.target.checked; ls.set('autoPrint', S.autoPrint ? '1' : '0'); });",
     "$('#setAutoPrint').addEventListener('change', e => { S.autoPrint = e.target.checked; ls.set('autoPrint2', S.autoPrint ? '1' : '0'); });   // (9 DEC 2026: its own key, on unless turned off here)",
     "the automatic printing switch"),
    ("const rowsOf = list => list.map(b => ({ id: b.id, day: b.day, cells: cells(b).slice(0, 7) }));",
     r"""const rowsOf = list => list.map(b => Object.assign({ id: b.id, day: b.day, cells: cells(b).slice(0, 7) }, sendPrint(b)));
/* 9 DEC 2026 (fast labels): printing automatically, a box's labels ride along in its Send (the jobs pcPrint would queue);
   the backend queues them once its repeat check has passed, before the row is written, and answers which boxes it
   labeled. finishSend prints the others after the answer, as before (an older backend labels none). */
function sendPrint(b) {
  const n = pcsOf(b);
  if (!S.autoPrint || !caps(b.row.customer) || n > PRINT_MAX) return {};
  return { print: n > 1 ? printJobs(b, n, true, 1, n, Math.min(5, S.autoPrintN)) : printJobs(b, Math.min(PRINT_MAX, S.autoPrintN), false) };
}
/* (fast labels) the placed boxes' labels as the Send carried them */
const labelSets = (placed, rows) => placed.map(p => ({ b: S.boxes.get(p.id), jobs: ((rows || []).find(r => r.id === p.id) || {}).print || [] })).filter(x => x.b && x.jobs.length);
/* (fast labels) printLabel's notice for labels that went with the Send while the laptop's print helper isn't running */
function labelsWaiting(placed, rows) {
  const sets = labelSets(placed, rows);
  if (!sets.length) return;
  const n = sets.reduce((s, x) => s + x.jobs.reduce((t, j) => t + j.copies, 0), 0), one = sets.length === 1 ? sets[0] : null;
  const k = one && (one.jobs.some(j => j.piece !== pieceOf(one.b)) ? one.jobs.length : n), name = one && caps(one.b.row.customer);
  const what = !one ? `Labels for ${sets.map(x => caps(x.b.row.customer)).join(', ')}` : k === 1 ? `Label for ${name}` : `${k} labels for ${name}`;
  notice(`${what} ${n === 1 ? 'is' : 'are'} waiting — the label printer on the laptop isn’t running. ${n === 1 ? 'It prints' : 'They print'} as soon as it starts.`, true);
}
/* (fast labels) boxes the backend answered full: too many labels wait, so none of the set went in (never part of it) */
function labelsFull(placed, rows) {
  const sets = labelSets(placed, rows);
  if (!sets.length) return;
  const n = sets.reduce((s, x) => s + x.jobs.reduce((t, j) => t + j.copies, 0), 0);
  notice(`${n === 1 ? 'Label' : 'Labels'} for ${sets.map(x => caps(x.b.row.customer)).join(', ')} didn’t go to the printer: too many labels are waiting for the label printer on the laptop. Start it, then print ${n === 1 ? 'it' : 'them'} with Print label on the card.`, true);
}""", "the rows a Send writes"),
    ("if (!r.dupes) return await finishSend(list, r.placed, r.nextRow, rows);", "if (!r.dupes) return await finishSend(list, r.placed, r.nextRow, rows, r);", "a Send's answer"),
    ("await finishSend(list, r.placed, r.nextRow, rows); }", "await finishSend(list, r.placed, r.nextRow, rows, r); }", "a Send's answer (repeats decided)"),
    ("async function finishSend(list, placed, nextRow, rows) {", "async function finishSend(list, placed, nextRow, rows, ans) {   // (ans: the append's answer: labeled, printerOnline)", "finishSend"),
    ("  if (S.autoPrint) for (const p of placed) { const b = S.boxes.get(p.id); if (b) pcPrint(b); }   // setting: label(s) print as each box goes in\n",
     "  const labeled = (ans && ans.labeled) || [], full = (ans && ans.full) || [];   // (fast labels: the boxes whose labels went with the Send never print again; full: none went, too many wait)\n"
     "  if (S.autoPrint) for (const p of placed) { const b = S.boxes.get(p.id); if (b && !labeled.includes(p.id) && !full.includes(p.id)) pcPrint(b); }   // setting: label(s) print as each box goes in\n"
     "  if (ans && ans.printerOnline === false) labelsWaiting(placed.filter(p => labeled.includes(p.id)), rows);\n"
     "  labelsFull(placed.filter(p => full.includes(p.id)), rows);\n", "automatic printing"),
]
# Read while shooting (9 DEC 2026): v40's R1, the early high re-read of an unsure label (see the docstring).
READ = [
    ("function preOf(boxId) { let x = S.pre.get(boxId); if (!x) { x = { labelKey: '', labelP: null, checkKey: '', checkP: null, items: new Map() }; S.pre.set(boxId, x); } return x; }",
     "function preOf(boxId) { let x = S.pre.get(boxId); if (!x) { x = { labelKey: '', labelP: null, high: { key: '', p: null }, check: {}, items: new Map() }; S.pre.set(boxId, x); } return x; }   // (high: the early high re-read; check: the tracking check per effort)",
     "the read-ahead record"),
    ("""  // The tracking check never sees the note, so a new note reuses it (a failed check is tried again next time).
  const ck = lb.map(p => p.id + ':' + (p.lbox || '')).join(',') + '|' + effort;
  if (pre.checkKey !== ck || !pre.checkP) {
    pre.checkKey = ck;
    const cp = pre.checkP = (async () => claude({ prompt: VERIFY_PROMPT, images: [{ blob: await labelCrop(lp), max: SIZE.label }], effort }))()
      .catch(() => { if (pre.checkP === cp) pre.checkKey = ''; return null; });
  }
  return Promise.all([mainP, pre.checkP]).then(([res, v]) => ({ res, v }));""",
     """  // The tracking check never sees the note, so a new note reuses it (a failed check is tried again next time). One per
  // effort (9 DEC 2026): the early high re-read's check never replaces the medium one's.
  const ck = lb.map(p => p.id + ':' + (p.lbox || '')).join(','), c = pre.check[effort] || (pre.check[effort] = { key: '', p: null });
  if (c.key !== ck || !c.p) {
    c.key = ck;
    const cp = c.p = (async () => claude({ prompt: VERIFY_PROMPT, images: [{ blob: await labelCrop(lp), max: SIZE.label }], effort }))()
      .catch(() => { if (c.p === cp) c.key = ''; return null; });
  }
  return Promise.all([mainP, c.p]).then(([res, v]) => ({ res, v }));""", "the label read's tracking check"),
    ("""function startLabelRead(pre, labels, effort, note) {
  pre.labelKey = labelKeyOf(labels, effort, note);
  pre.labelP = labelRead(pre, labels, effort, note); pre.labelP.catch(() => {});
  return pre.labelP;
}""",
     """function startLabelRead(pre, labels, effort, note) {
  // 9 DEC 2026 (read while shooting): a high re-read is kept apart (pre.high) and taken again for the same label photos and
  // note instead of being asked twice; one that failed, or whose tracking check failed (a tracking but no check), is let
  // go: the next ask is a new one, as before.
  const key = labelKeyOf(labels, effort, note), hi = effort === 'high';
  if (hi && pre.high.key === key && pre.high.p) return pre.high.p;
  const p = labelRead(pre, labels, effort, note);
  if (hi) {
    pre.high = { key, p };
    const drop = () => { if (pre.high.p === p) pre.high = { key: '', p: null }; };
    p.then(lab => { if (!labelUsable(lab)) drop(); }, drop);
    return p;
  }
  pre.labelKey = key; pre.labelP = p; p.catch(() => {});
  // A medium read that looks unsure (as readBox judges a label: unsure, the note as a second reading) starts its high
  // re-read while the box is still shot: Finish takes it instead of asking it after the merge. Only while this is still the
  // box's current label read (its photos and note), once its label has been quiet for EARLY_QUIET_MS (no newer label read
  // started: a second label photo coming makes it a new read) and no photo of the box is still being sorted (at most 10 s
  // more); never with "Always read at high", for a box read carefully before (Read again), or once the box is finished
  // (its read asks the high re-read itself, as before).
  const box = S.boxes.get(labels[0] && labels[0].box), t0 = Date.now();
  if (box) p.then(lab => {
    if (!lab || !lab.res || typeof lab.res !== 'object') return;
    const r0 = { res: lab.res, verify: verifyOf(lab.res, lab.v), flags: (Array.isArray(lab.res.flags) ? lab.res.flags : []).map(caps).filter(Boolean), hasLabel: true };
    if (!unsure(byNoteOf(r0, note))) return;
    let tries = 0;
    const go = () => {
      const bx = S.boxes.get(box.id);
      if (pre.labelP !== p || S.pre.get(box.id) !== pre || !bx || S.alwaysHigh || (bx.read && bx.read.careful) || S.active.has(bx.id) || S.readQ.some(j => j.id === bx.id)) return;
      const sorting = bx.photos.some(id => S.sortP.has(id));
      const wait = Math.max(t0 + EARLY_QUIET_MS - Date.now(), sorting && tries < 40 ? 250 : 0);
      if (wait > 0) { tries++; setTimeout(go, wait); return; }
      startLabelRead(pre, labels, 'high', note).catch(() => {});
    };
    go();
  }, () => {});
  return p;
}
const EARLY_QUIET_MS = 3000;
/* A label read Finish can take: its answer, and its tracking check when it read a tracking (a check that failed: asked again). */
const labelUsable = lab => !!(lab && lab.res && typeof lab.res === 'object' && !(lab.res.tracking && !lab.v));""", "startLabelRead"),
    ("""    const byNote = x => {
      if (!x || !x.verify || x.verify.match) return x;
      if (x.verify.sure && x.verify.second && !/\\?/.test(x.verify.second)) return x;   // a clear close-up reading that disagrees is never overruled by the note
      const rt = alnum(normTrack(x.res && x.res.tracking));
      return rt.length >= 8 && alnum(noteUsed).includes(rt) ? Object.assign({}, x, { verify: Object.assign({}, x.verify, { match: true, by: 'note' }) }) : x;
    };""", "    const byNote = x => byNoteOf(x, noteUsed);", "readBox's note check"),
    ("""      // Only the LABEL is re-read at high when it looks unsure; the contents stay as read.
      if (unsure(r) && labels.length && performance.now() - T0 < READ_BUDGET_MS / 2) {
        const lab = await startLabelRead(preOf(b0.id), labels, 'high', b0.note).catch(() => null);""",
     """      // Only the LABEL is re-read at high when it looks unsure; the contents stay as read. One started while the box was
      // shot (9 DEC 2026, startLabelRead) for these label photos and this note is taken (or waited for) whatever the time;
      // if it failed or its tracking check failed, it is asked again as before (within the time budget), and never used
      // (so the box is never worse off than with the re-read asked at Finish).
      const pre = preOf(b0.id), early = pre.high.key === labelKeyOf(labels, 'high', b0.note) && !!pre.high.p;
      if (unsure(r) && labels.length && (early || performance.now() - T0 < READ_BUDGET_MS / 2)) {
        let lab = await startLabelRead(pre, labels, 'high', b0.note).catch(() => null);
        if (early && !labelUsable(lab)) {
          if (pre.high.key === labelKeyOf(labels, 'high', b0.note)) pre.high = { key: '', p: null };
          lab = performance.now() - T0 < READ_BUDGET_MS / 2 ? await startLabelRead(pre, labels, 'high', b0.note).catch(() => null) : null;
        }""", "readBox's high re-read"),
    ("""/* Worth a second, high-effort read? Only for the things that cost the most when wrong. */
function unsure(r) {""",
     """/* The operator typed the tracking number in the note: that counts as the second reading (no high re-read for it). */
function byNoteOf(x, note) {
  if (!x || !x.verify || x.verify.match) return x;
  if (x.verify.sure && x.verify.second && !/\\?/.test(x.verify.second)) return x;   // a clear close-up reading that disagrees is never overruled by the note
  const rt = alnum(normTrack(x.res && x.res.tracking));
  return rt.length >= 8 && alnum(note).includes(rt) ? Object.assign({}, x, { verify: Object.assign({}, x.verify, { match: true, by: 'note' }) }) : x;
}
/* Worth a second, high-effort read? Only for the things that cost the most when wrong. */
function unsure(r) {""", "byNoteOf"),
]
# Keep warm (9 DEC 2026): see the docstring.
WARM = [
    ("async function post(url, body) {\n  let r;\n",
     "let lastCall = Date.now();                             // (keep warm) when the backend was last asked anything\n"
     "async function post(url, body) {\n  lastCall = Date.now();\n  let r;\n", "post"),
    ("setInterval(syncDay, 30000);\n",
     """setInterval(syncDay, 30000);
/* Keep warm (9 DEC 2026): while the app is open and on screen, the backend is asked something at least every 4 minutes,
   so Apps Script doesn't go cold between boxes: a plain GET of its address (its doGet: no access code, no lock, no sheet),
   only when nothing else went to it for 4 minutes (the day's list refresh every 30 s usually does it already). Never
   while hidden, never awaited by anything, no message whatever happens. */
let KEEP_WARM_MS = 240000, KEEP_WARM_TICK = 15000;
function warmPing() {
  try {
    if (!document.hidden && S.cfg.url && Date.now() - lastCall >= KEEP_WARM_MS) {
      lastCall = Date.now();
      fetch(S.cfg.url, { method: 'GET', mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(() => {});
    }
  } catch (e) {}
}
function keepWarm() { warmPing(); setTimeout(keepWarm, KEEP_WARM_TICK); }
setTimeout(keepWarm, KEEP_WARM_TICK);
document.addEventListener('visibilitychange', () => { if (!document.hidden) warmPing(); });   // back on screen: at once (if 4 minutes)
""", "the list refresh timer"),
]
# Contents and Photo proof in step (owner, 10 DEC 2026: "Changing the contents should also change the text in photo proof";
# chose "Contents leads", and liked editing a photo proof line in place; Contents was hard to read, its lines close together).
# (field-sizing: a browser without it sizes a proof line by its rows, about 30 characters a row, and scrolls past 4)
PROOF = [
    ("function cardHtml(b) {",
     r"""/* 10 DEC 2026: Contents leads. A Contents edit rebuilds Photo proof, so the lines beside the photos are always what goes
   in the sheet: a typed line takes the photos of the proof line with the same item (count aside); the lines left over
   are paired in order when as many were added as removed (a renamed line keeps its photos), otherwise a new line has
   none and a removed line's photos drop to the loose photos under the lines. With "No (TOTAL)" a line typed without a
   count keeps its old one (the counts are kept, hidden). */
const hasTotal = l => /\(\d+\s*TOTAL\)\s*$/i.test(l);
const keepQty = (x, l, old) => x.noTotals && old && !hasTotal(l) ? contentsLine({ item: l, qty: lineQty(old.line) }) : l;
function reProof(x, contents) {
  const old = x.proof || [], used = new Set(), name = l => noTotal(l).trim();
  const lines = String(contents || '').split(' ///\n').map(caps).filter(Boolean);
  const at = lines.map(l => { const j = old.findIndex((c, k) => !used.has(k) && name(c.line) === name(l)); if (j >= 0) used.add(j); return j; });
  const freeOld = old.map((c, k) => k).filter(k => !used.has(k)), freeNew = at.map((j, i) => i).filter(i => at[i] < 0);
  if (freeOld.length === freeNew.length) freeNew.forEach((i, n) => { at[i] = freeOld[n]; });
  return lines.map((l, i) => ({ ...(old[at[i]] || { photos: [] }), line: keepQty(x, l, old[at[i]]) }));
}
/* 10 DEC 2026: a Photo proof line edited in place (tap it): Contents follows. Emptied: the line goes, its photos drop to
   the loose row. The line is the one that showed the text the box had (was), never another that took its place. */
function editLine(id, i, v, was) {
  const t = caps(String(v).replace(/\s*\/\/\/\s*/g, ' ')), x = S.boxes.get(id);
  const shown = c => x && x.noTotals ? noTotal(c.line) : c.line;
  setProof(id, p => {
    const k = p[i] && shown(p[i]) === was ? i : p.findIndex(c => shown(c) === was);
    if (k >= 0) { if (t) p[k] = { ...p[k], line: keepQty(x, t, p[k]) }; else p.splice(k, 1); }
    return p;
  });
}
/* 10 DEC 2026: a card whose Contents or Photo proof changed is drawn again at once, even with the cursor in it (its lines
   and their buttons moved); the cursor goes back to the same box (Contents, or the proof line with the same text), with
   anything typed there already. */
const redraw = new Set();
function refocus(card, old) {
  const m = old.id ? card.querySelector('#' + CSS.escape(old.id))
    : old.dataset.field === 'proofline' ? [...card.querySelectorAll('textarea.pl')].find(x => x.dataset.was === old.dataset.was) : null;
  if (!m) return;
  if (old.value !== old.defaultValue) m.value = old.value;
  m.focus({ preventScroll: true });
  try { m.setSelectionRange(old.selectionStart, old.selectionEnd); } catch (e) {}
}
/* 10 DEC 2026: the line a + / − / "Same as above" button sits on, found by the text its line showed (a tap right after a
   Contents edit comes before the card is drawn again: its place may belong to another line by then); -1: gone */
function lineAt(id, a) {
  const x = S.boxes.get(id), i = +a.dataset.i, l = a.closest('.line'), el = l && l.querySelector('textarea.pl'), was = el && el.dataset.was;
  if (!x || was == null) return i;
  const shown = c => x.noTotals ? noTotal(c.line) : c.line, p = x.proof || [];
  return p[i] && shown(p[i]) === was ? i : p.findIndex(c => shown(c) === was);
}
function cardHtml(b) {""", "Photo proof sync functions"),
    ("    case 'lineqty': lineStep(id, +a.dataset.i, +a.dataset.d); break;\n    case 'linesame': lineSame(id, +a.dataset.i); break;",
     "    case 'lineqty': lineStep(id, lineAt(id, a), +a.dataset.d); break;   // (10 DEC 2026: the line by its text)\n"
     "    case 'linesame': lineSame(id, lineAt(id, a)); break;", "+ / − / Same as above by the line's text"),
    ("""    if (!el || (sig.get(b.id) !== html && !(focus && el.contains(focus) && focus.matches('input,textarea')))) {
      const t = document.createElement('template'); t.innerHTML = html.trim();
      const fresh = t.content.firstElementChild;
      if (el) el.replaceWith(fresh); else box.append(fresh);
      el = fresh; sig.set(b.id, html);
    }""",
     """    const typing = !!(el && focus && el.contains(focus) && focus.matches('input,textarea'));
    if (!el || (sig.get(b.id) !== html && (!typing || redraw.has(b.id)))) {
      const t = document.createElement('template'); t.innerHTML = html.trim();
      const fresh = t.content.firstElementChild;
      if (el) el.replaceWith(fresh); else box.append(fresh);
      if (typing) refocus(fresh, focus);                       // (10 DEC 2026: drawn again with the cursor in it)
      el = fresh; sig.set(b.id, html);
    }
    redraw.delete(b.id);""", "a card drawn again with the cursor in it"),
    ("""<textarea id="co-${b.id}" data-field="contents" spellcheck="false">""",
     """<textarea id="co-${b.id}" data-field="contents" spellcheck="false" rows="${Math.min(14, String(row.contents || '').split('\\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 32)), 0))}">""",
     "Contents rows (a browser without field-sizing: about 32 characters a row)"),
    ("each contents line next to its photos. ${b.noTotals",
     "each contents line next to its photos. Tap a line to change it. ${b.noTotals", "the Photo proof hint"),
    ("""<div class="line"><span>${esc(b.noTotals ? noTotal(c.line) : c.line)}<span class="line-tools">""",
     """<div class="line"><span><textarea class="pl" data-field="proofline" data-i="${i}" data-was="${esc(b.noTotals ? noTotal(c.line) : c.line)}" rows="${Math.min(4, Math.ceil(String(c.line).length / 30) || 1)}" spellcheck="false" enterkeyhint="done" aria-label="Contents line ${i + 1}">${esc(b.noTotals ? noTotal(c.line) : c.line)}</textarea><span class="line-tools">""",
     "a Photo proof line you can edit"),
    ("  if (field === 'tracking') v = normTrack(v);",
     "  if (field === 'proofline') { redraw.add(card.dataset.id); editLine(card.dataset.id, +f.dataset.i, v, f.dataset.was); return; }   // (10 DEC 2026: Contents follows)\n"
     "  if (field === 'tracking') v = normTrack(v);", "the proof line edit"),
    ("  patchBox(card.dataset.id, x => { x.row[field] = v; x.edited[field] = true; });",
     "  if (field === 'contents') redraw.add(card.dataset.id);   // (10 DEC 2026: Photo proof follows, drawn at once)\n"
     "  patchBox(card.dataset.id, x => {\n    x.row[field] = v; x.edited[field] = true;\n"
     "    if (field === 'contents' && (x.proof || []).length) { x.proof = reProof(x, v); x.row.contents = joinProof(x, x.proof); }   // (10 DEC 2026: Photo proof follows)\n"
     "  });", "Contents edit"),
    ("document.addEventListener('change', e => {",
     "document.addEventListener('keydown', e => {   // (10 DEC 2026) Enter on a Photo proof line: done, not a new line\n"
     "  if (e.key === 'Enter' && e.target.matches && e.target.matches('textarea.pl')) { e.preventDefault(); e.target.blur(); }\n"
     "});\ndocument.addEventListener('change', e => {", "Enter on a proof line"),
    (".f textarea{min-height:92px;resize:vertical;font-size:15px;line-height:1.45}",
     ".f textarea{min-height:92px;resize:vertical;font-size:15px;line-height:1.45;field-sizing:content;max-height:70vh}\n"
     ".line textarea.pl{display:block;width:100%;min-height:0;resize:none;field-sizing:content;border:1px solid var(--line);border-radius:6px;"
     "background:var(--bg);padding:6px 8px;font:inherit;font-size:14px;line-height:1.35;text-transform:uppercase;overflow:auto}\n"
     ".line textarea.pl:focus{border-color:var(--ink);outline:none}", "Contents and proof line styles"),
]
# Contents as bullets (owner, 10 DEC 2026: "I prefer things to be lined up in a way that is easy to read"; chose "Bullet per
# line"): the sheet's Contents cell and the card's Contents box show one item a line, "• " in front, no " ///". The app
# keeps its own format inside (" ///\n" between items, as before), so everything else is unchanged; rows already in the
# sheet with " ///" read as before, and a row sent before this counts as unchanged (same items, other marks).
BULLETS = [
    ("function cells(b, oneLine) {",
     r"""/* (bullets, 10 DEC 2026) a Contents text's items: split on " ///" or a new line, a leading • · * dropped */
const itemsOf = v => String(v ?? '').split(/\s*\/\/\/\s*|\n+|\s+•\s+/).map(s => s.replace(/^\s*[•·*]\s*/, '').trim()).filter(Boolean);
const bulleted = v => itemsOf(v).map(s => '• ' + s).join('\n');
const sameCell = (i, a, c) => i === 6 ? itemsOf(a).map(caps).join('\n') === itemsOf(c).map(caps).join('\n') : caps(a) === caps(c);
function cells(b, oneLine) {""", "Contents item helpers"),
    ("""  const contents = oneLine ? String(r.contents || '').replace(/\\s*\\n\\s*/g, ' ').replace(/\\s*\\/\\/\\/\\s*/g, ' /// ').trim()
    : String(r.contents || '').replace(/\\s*\\/\\/\\/\\s*\\n?\\s*/g, ' ///\\n').replace(/\\s*\\/\\/\\/\\s*$/, '');""",
     """  const contents = oneLine ? itemsOf(r.contents).map(s => '• ' + s).join(' ') : bulleted(r.contents);   // (bullets: one item a line, • in front)""",
     "the Contents cell"),
    ("  const lines = String(c[6] || '').split(/\\s*\\/\\/\\/\\s*|\\n+/).map(s => s.trim()).filter(Boolean);",
     "  const lines = itemsOf(c[6]);                     // (bullets: • lines and older /// rows alike)", "a sheet row's Contents"),
    ("  return cells(b).slice(0, 7).some((v, i) => caps(v) !== caps(b.sentCells[i]));",
     "  return cells(b).slice(0, 7).some((v, i) => !sameCell(i, v, b.sentCells[i]));   // (bullets: a row sent with /// is the same items)",
     "isDirty"),
    ("        const changed = !mine.sentCells || sc.slice(0, 7).some((v, i) => norm(v) !== norm(mine.sentCells[i]));",
     "        const changed = !mine.sentCells || sc.slice(0, 7).some((v, i) => i === 6 ? !sameCell(6, v, mine.sentCells[6]) : norm(v) !== norm(mine.sentCells[i]));",
     "syncDay's changed row"),
    ("          if (caps(v) === caps(b.sentCells[i] ?? '')) return now;",
     "          if (sameCell(i, v, b.sentCells[i] ?? '')) return now;", "Update sheet row's unchanged cells"),
    ("${esc(row.contents)}</textarea>", "${esc(bulleted(row.contents))}</textarea>", "the Contents box"),
    ("else if (field === 'contents') v = v.split('\\n').map(caps).filter(Boolean).map(l => l.replace(/\\s*\\/\\/\\/$/, '')).join(' ///\\n');",
     "else if (field === 'contents') v = itemsOf(v).map(caps).filter(Boolean).join(' ///\\n');   // (bullets: • lines, /// or plain lines)",
     "a Contents edit"),
]

# Native Android background send signal. Sendable boxes and active sends together are the work that must finish;
# the callback is deliberately a no-op unless this is the Capacitor app.
ANDROID = [
    ("function render() { $('#todayChip').textContent = capsDate(TODAY()); renderLink(); renderCurrent(); renderPending(); renderList(); renderBar(); }",
     """function render() { $('#todayChip').textContent = capsDate(TODAY()); renderLink(); renderCurrent(); renderPending(); renderList(); renderBar(); syncAndroidPending(); }
/* Android only: ready boxes plus active sends keep its foreground service alive in the background. */
let androidPendingLast = -1;
function syncAndroidPending() {
  try {
    if (!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) return;
    const pending = sendable().filter(b => !S.sending.has(b.id)).length + S.sending.size;
    if (pending === androidPendingLast) return;
    androidPendingLast = pending;
    const plugin = window.Capacitor.Plugins && window.Capacitor.Plugins.SendKeeper;
    if (plugin && plugin.set) Promise.resolve(plugin.set({ pending })).catch(() => {});
  } catch (e) {} // Capacitor is absent or unavailable in a browser: no effect.
}""", "Android pending-send hook"),
]


def main():
    ap = argparse.ArgumentParser(description="v39 (git " + REV + ") with the piece count")
    ap.add_argument("out")
    out = pathlib.Path(ap.parse_args().out)
    out.mkdir(parents=True, exist_ok=True)

    src = git_show("index.html").decode("utf-8").replace("\r\n", "\n")
    html = sub_once(src, "(function () {\n'use strict';", "(function () {\n'use strict';" + SAVES, "script start")
    html = count_saves(html, "photoSaving", "photoSaves")
    html = add_pieces(html, "photoSaves", copy=False)
    for old, new, what in FAST + READ + WARM + PROOF + BULLETS + ANDROID:
        html = sub_once(html, old, new, what)
    left = [s for s in COPY_ONLY if s in html and s not in src]
    if left:
        sys.exit(f"make_v39_main: the page would carry the old version's copy's {left}; only its piece count belongs here")
    if SHARED_FIXED_RE.findall(html) != SHARED_FIXED_RE.findall(src):
        sys.exit("make_v39_main: the piece count names what the web origin shares; v39's storage must stay as it was")
    (out / "index.html").write_text(html, encoding="utf-8", newline="\n")
    for f in ("sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"):   # exactly 258f790's
        (out / f).write_bytes(git_show(f))
    print(f"v39 ({REV}) with the piece count, fast labels, read while shooting, keep warm, Photo proof in step and Android send hook written to {out}")


if __name__ == "__main__":
    main()
