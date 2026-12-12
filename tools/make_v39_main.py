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

  - POLISH runs last. It provides the fixed thumb controls, mirrored camera, box cards, sheets and accessibility
    updates. The hand preference is local to this device. No change to how rows, reads or photos are stored.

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


# Thumb layout is last so it can style the complete v39 UI, including the piece controls and proof editor.
POLISH = [
    (r"""<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@600;700&family=IBM+Plex+Mono:wght@500;600&display=swap">
<style>
:root{
  --bg:#E2E5E1; --card:#FBFBF8; --ink:#15191B; --muted:#596266; --line:#C9CECB; --line2:#DEE2DF;
  --tape:#F2B705; --tape-ink:#1C1600; --kraft:#C3925F; --kraft-ink:#2A1907;
  --flag-bg:#FBE6CF; --flag-ink:#87400A; --ok-bg:#D9EFE0; --ok-ink:#1D5B35;
  --bad-bg:#F8DCDA; --bad-ink:#8A1C17; --info-bg:#DFE7F1; --info-ink:#21405E;
  --f-display:"Barlow Condensed","Arial Narrow",system-ui,sans-serif;
  --f-body:"Barlow",system-ui,-apple-system,"Segoe UI",sans-serif;
  --f-mono:"IBM Plex Mono",ui-monospace,Consolas,monospace;
  color-scheme:light;
}
@media (prefers-color-scheme: dark){:root{
  --bg:#101315; --card:#1A1E21; --ink:#ECEFEC; --muted:#9AA3A8; --line:#30373B; --line2:#252B2F;
  --tape:#F4BF28; --tape-ink:#1C1600; --kraft:#A77A4C; --kraft-ink:#1C1105;
  --flag-bg:#3A2410; --flag-ink:#F5B878; --ok-bg:#16301F; --ok-ink:#8DD6A6;
  --bad-bg:#3A1513; --bad-ink:#F1A29C; --info-bg:#1A2737; --info-ink:#A8C5E6; color-scheme:dark}}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.4 var(--f-body)}
.wrap{max-width:760px;margin:0 auto;padding:env(safe-area-inset-top,0px) 16px 130px}
button,input,textarea,select{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:3px solid var(--tape);outline-offset:2px}
[hidden]{display:none!important}
.top{position:sticky;top:0;z-index:5;background:var(--bg);display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding-block:10px;border-bottom:1px solid var(--line)}
.brand{font:700 22px/1 var(--f-display);letter-spacing:.02em;text-transform:uppercase;flex:1;min-width:0}
.brand span{color:var(--muted);font-weight:600}
.today{font:600 15px/1 var(--f-display);letter-spacing:.06em;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:7px 10px}
.gear{border:1px solid var(--line);background:var(--card);border-radius:6px;padding:6px 10px;font-weight:600}
/* work meter: the strip under the header (entries today · an hour · a minute), tap for the details */
.pace{flex:0 0 100%;min-width:0;display:block;position:relative;text-align:left;border:1px solid var(--line);background:var(--card);border-radius:8px;padding:5px 30px 5px 10px}
.pace::after{content:"›";position:absolute;right:10px;top:50%;transform:translateY(-50%);font:700 24px/1 var(--f-display);color:var(--muted)}
.pace-1{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;font:600 13px/1 var(--f-display);letter-spacing:.07em;color:var(--muted)}
.pace-1 span{white-space:nowrap}
.pace-1 b{font:700 23px/1 var(--f-display);letter-spacing:.01em;color:var(--ink);margin-right:1px}
.pace-2{display:block;margin-top:2px;font-size:12px;line-height:1.2;color:var(--muted)}
.notice{margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--info-bg);color:var(--info-ink);font-size:15px}
.notice.bad{background:var(--bad-bg);color:var(--bad-ink)}
.notice button{margin-left:8px;border:0;background:none;text-decoration:underline;color:inherit;padding:0}
.link-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding:12px;border-radius:8px;background:var(--bad-bg);color:var(--bad-ink);font-size:16px;font-weight:600}
.link-bar[hidden]{display:none}
.start{margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
.start .wide{grid-column:1 / -1}
.nextphone{min-height:90px}
.nextphone .big{font-size:28px}
.shot{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:120px;border-radius:12px;border:2px solid var(--ink);background:var(--card);text-align:center;padding:10px;cursor:pointer}
.shot.lab{background:var(--tape);color:var(--tape-ink);border-color:var(--tape)}
.shot .big{font:700 34px/1 var(--f-display);letter-spacing:.05em}
.shot .small{font-size:13px;opacity:.85}
.pending{margin-top:12px;padding:12px;border:2px dashed var(--tape);border-radius:10px;display:flex;flex-direction:column;gap:10px}
.pending-head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:17px}
/* "Tell Claude about this box": a note for the box in progress, typed (or spoken with the keyboard's mic) before Finish */
.tell{display:flex}
.tell textarea{flex:1;min-width:0;min-height:52px;resize:none;overflow:hidden;border:2px solid var(--line);border-radius:8px;background:var(--card);padding:12px;font:500 17px/1.35 var(--f-body)}
.tell textarea::placeholder{color:var(--muted);opacity:1}
.tell textarea:focus{border-color:var(--ink);outline:none}
.tell.has textarea{border-color:var(--tape);background:var(--card)}
.prog{margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--info-bg);color:var(--info-ink);font-size:15px}
.thumbs{display:flex;flex-wrap:wrap;gap:6px}
.thumb{position:relative;width:60px;height:60px;border-radius:6px;overflow:hidden;border:1px solid var(--line);background:var(--line2);padding:0}
.thumb img{width:100%;height:100%;object-fit:cover;display:block}
.thumb .tag{position:absolute;left:0;bottom:0;font:700 11px/1 var(--f-display);letter-spacing:.05em;padding:3px 5px;background:var(--ink);color:var(--card)}
.thumb .tag.lab{background:var(--tape);color:var(--tape-ink)}
.thumb .tag.cut{background:var(--kraft);color:var(--kraft-ink)}
.btn{border:1px solid var(--line);background:var(--card);border-radius:8px;padding:10px 14px;font-weight:600}
.btn.primary{background:var(--ink);color:var(--card);border-color:var(--ink)}
.btn.tape{background:var(--tape);color:var(--tape-ink);border-color:var(--tape)}
.btn.small{padding:6px 10px;font-size:14px}
.btn.danger{color:var(--bad-ink);border-color:var(--bad-ink);background:transparent}
.btn[disabled]{opacity:.5;cursor:default}
.row-actions{display:flex;gap:8px;flex-wrap:wrap}
.list-head{display:flex;align-items:center;gap:10px;margin-top:22px;flex-wrap:wrap}
.list-head h2{font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.05em;margin:0;flex:1}
.list-head select{border:1px solid var(--line);border-radius:6px;background:var(--card);padding:6px 8px}
.stats{font-size:14px;color:var(--muted);width:100%}
.empty{margin-top:12px;padding:18px;border:1px dashed var(--line);border-radius:10px;color:var(--muted);text-align:center}
.boxes{display:flex;flex-direction:column;gap:10px;margin-top:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.card-top{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;padding:10px 12px;width:100%;text-align:left;border:0;background:none}
.no{font:700 22px/1 var(--f-display);background:var(--kraft);color:var(--kraft-ink);border-radius:6px;padding:5px 8px;min-width:44px;text-align:center}
.who{min-width:0}
.who b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who span{display:block;font-size:14px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--f-mono)}
.st{font:700 13px/1 var(--f-display);letter-spacing:.06em;text-transform:uppercase;padding:6px 8px;border-radius:5px;white-space:nowrap}
.st.ready{background:var(--ok-bg);color:var(--ok-ink)}
.st.sent{background:var(--ink);color:var(--card)}
.st.check,.st.dirty{background:var(--flag-bg);color:var(--flag-ink)}
.st.error,.st.wrong{background:var(--bad-bg);color:var(--bad-ink)}
.st.reading,.st.queued,.st.unread,.st.sending{background:var(--info-bg);color:var(--info-ink)}
.btn.done{background:var(--ok-bg);color:var(--ok-ink);border-color:var(--ok-bg);opacity:1}
.chips{display:flex;flex-wrap:wrap;gap:5px;padding:0 12px 10px}
.chip{font-size:12px;font-weight:600;padding:3px 7px;border-radius:5px;background:var(--line2);color:var(--muted)}
.chip.flag{background:var(--flag-bg);color:var(--flag-ink)}
.chip.bad{background:var(--bad-bg);color:var(--bad-ink)}
.chip.note{background:var(--info-bg);color:var(--info-ink);max-width:100%;overflow-wrap:anywhere}
.detail{border-top:1px solid var(--line2);padding:12px;display:flex;flex-direction:column;gap:12px}
.proof{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
@media (min-width:620px){.proof{grid-template-columns:200px minmax(0,1fr)}}
.proof .thumb{width:92px;height:92px}
.fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px 10px}
.f{display:flex;flex-direction:column;gap:3px;min-width:0}
.f.wide{grid-column:1/-1}
.f label{font:700 12px/1 var(--f-display);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.f input,.f textarea{width:100%;border:1px solid var(--line);border-radius:6px;background:var(--bg);padding:8px 10px;text-transform:uppercase}
.f input.trk{font-family:var(--f-mono)}
.f textarea{min-height:92px;resize:vertical;font-size:15px;line-height:1.45;field-sizing:content;max-height:70vh}
.line textarea.pl{display:block;width:100%;min-height:0;resize:none;field-sizing:content;border:1px solid var(--line);border-radius:6px;background:var(--bg);padding:6px 8px;font:inherit;font-size:14px;line-height:1.35;text-transform:uppercase;overflow:auto}
.line textarea.pl:focus{border-color:var(--ink);outline:none}
.inv{border:0;border-radius:6px;padding:9px 10px;font-weight:700}
.inv.no{background:var(--bad-bg);color:var(--bad-ink)}
.inv.yes{background:var(--ok-bg);color:var(--ok-ink)}
.lines{display:flex;flex-direction:column;gap:6px}
.line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;font-size:14px;border-top:1px dashed var(--line2);padding-top:6px}
.line .thumb{width:44px;height:44px}
.line-tools{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.line-tools .btn{min-width:40px}
.reasons{background:var(--flag-bg);color:var(--flag-ink);border-radius:8px;padding:8px 10px;font-size:14px}
.reasons ul{margin:4px 0 0;padding-left:18px}
.err{background:var(--bad-bg);color:var(--bad-ink);border-radius:8px;padding:8px 10px;font-size:14px}
.confirm{background:var(--bad-bg);color:var(--bad-ink);border-radius:8px;padding:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.muted{color:var(--muted);font-size:14px}
.bar{position:fixed;left:0;right:0;bottom:0;z-index:6;background:var(--card);border-top:1px solid var(--line);padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px))}
.bar-in{max-width:760px;margin:0 auto;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.bar .btn.primary{flex:1;min-width:180px;padding:13px 14px;font-size:17px}
.plan{max-width:760px;margin:0 auto 8px;background:var(--flag-bg);color:var(--flag-ink);border-radius:8px;padding:10px;font-size:14px}
.barmsg{font-size:14px;color:var(--muted)}
.textcopy{width:100%;min-height:80px;font-family:var(--f-mono);font-size:12px;margin-top:8px}
/* settings */
.sheet{position:fixed;inset:0;z-index:30;background:var(--bg);overflow:auto}
.sheet-in{max-width:620px;margin:0 auto;padding:calc(16px + env(safe-area-inset-top,0px)) 16px 40px;display:flex;flex-direction:column;gap:14px}
.sheet h1{font:700 26px/1.1 var(--f-display);text-transform:uppercase;margin:0}
.sheet-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;background:var(--bg);margin:calc(-16px - env(safe-area-inset-top,0px)) 0 0;padding:calc(10px + env(safe-area-inset-top,0px)) 0 10px;border-bottom:1px solid var(--line)}
.link-ok{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.sheet label{display:flex;flex-direction:column;gap:4px;font-weight:600}
.sheet input[type=text],.sheet input[type=password],.sheet input[type=url]{border:1px solid var(--line);border-radius:8px;padding:10px 12px;background:var(--card)}
.sheet .check{flex-direction:row;align-items:center;gap:8px;font-weight:500}
.pp-set{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pp-set b{font:700 20px/1 var(--f-mono);min-width:2ch;text-align:center}
.pp-step-s{width:40px;font-size:20px}
.pp{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center}
.pp[hidden]{display:none}
.pp-in{background:var(--card);width:100%;max-width:480px;border-radius:14px 14px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:14px}
.pp-in > b{font:700 22px/1.1 var(--f-display);text-transform:uppercase}
.pp-count{display:flex;align-items:center;justify-content:center;gap:22px}
.pp-step{width:68px;height:68px;font-size:34px;line-height:1;padding:0}
#ppN{font:700 48px/1 var(--f-mono);width:2.8ch;text-align:center;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);padding:4px 0;-moz-appearance:textfield;appearance:textfield}
.pp input::-webkit-inner-spin-button,.pp input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.pp-range{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:500}
.pp-range[hidden]{display:none}
.pp-range input{font:700 22px/1 var(--f-mono);width:3ch;text-align:center;border:1px solid var(--line);border-radius:8px;padding:6px 2px;background:var(--bg);color:var(--ink);-moz-appearance:textfield;appearance:textfield}
.pp .check{display:flex;flex-direction:row;align-items:center;gap:8px;font-weight:500}
.pp .row-actions .btn{flex:1}
.pace-in{max-height:85vh}
.pw{display:flex;flex-direction:column;gap:8px;font-size:16px;line-height:1.35;overflow:auto;min-height:0}
.pw-n{font:700 22px/1 var(--f-display);letter-spacing:.03em;text-transform:uppercase}
.pw-n b{font-size:44px;margin-right:2px}
.pw-rate{font-weight:600;font-size:18px}
.pw-h{font:700 13px/1 var(--f-display);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-top:1px solid var(--line2);padding-top:10px;margin-top:4px}
.pw-hours{display:flex;flex-wrap:wrap;gap:6px}
.pw-hours span{font:500 14px/1 var(--f-mono);background:var(--line2);border-radius:5px;padding:6px 8px}
.link-box{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:12px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.pair-code{font:700 56px/1 var(--f-mono);letter-spacing:.1em;padding:6px 0}
.sheet input.pair-in{font:700 22px/1 var(--f-mono);letter-spacing:.15em;width:8.5em;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--bg)}
.brand .tab-on{color:var(--ink,inherit);font-weight:700}
.dev-row select,.tab-pick select{font:inherit;font-size:14px;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:inherit;max-width:100%}
.tab-pick{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:14px}
.dev-row{display:flex;gap:8px;align-items:center;justify-content:space-between;width:100%;border-top:1px dashed var(--line2);padding-top:6px;font-size:14px}
""",
     r"""<style>
:root{
  --bg:#f3f7f7;--panel:#fff;--ink:#112f37;--muted:#52696f;--line:#d5e1e2;--soft:#e9f0f1;
  --accent:#006c62;--on-accent:white;--tint:#d9f4eb;--focus:#007794;
  --flag-bg:#fff0cc;--flag-ink:#794400;--bad-bg:#ffe6e2;--bad-ink:#982c27;
  --info-bg:#e1effc;--info-ink:#28527a;--ok-bg:var(--tint);--ok-ink:var(--accent);
  --night:#0b3039;--mint:#70ecc5;--radius:16px;--dock:156px;
  --gutter:clamp(12px,4vw,24px);--safe:env(safe-area-inset-bottom,0px);
  --mono:ui-monospace,"SFMono-Regular",Consolas,monospace;
  --small:.875rem;--label:.8125rem;--large:1.125rem;--title:1.375rem;
  color-scheme:light;
}
@media(prefers-color-scheme:dark){:root{
  --bg:#091619;--panel:#13262b;--ink:#eef9f7;--muted:#acc2c5;--line:#344a50;--soft:#22393e;
  --accent:var(--mint);--on-accent:#082e2a;--tint:#144139;--focus:#84dcff;
  --flag-bg:#432e16;--flag-ink:#ffd18b;--bad-bg:#4b2324;--bad-ink:#ffb7b2;
  --info-bg:#22394e;--info-ink:#bfdfff;color-scheme:dark;
}}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{scroll-padding:12px 0 calc(var(--dock) + 16px);background:var(--bg);color:var(--ink);font:100%/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
body,h1,h2,p{margin:0}
body{overflow-wrap:anywhere}
button,input,select,textarea{font:inherit;color:inherit;margin:0;min-width:48px;min-height:48px;max-width:100%}
input,select,textarea{padding:10px 12px;background:var(--bg);border:1px solid var(--line);border-radius:10px;font-size:max(1rem,16px)}
button,[role=button],.check,.day{border:0;background:none;cursor:pointer;touch-action:manipulation;transition:background-color .14s,filter .12s,box-shadow .12s}
button,[role=button]{padding:0;font-weight:650;line-height:1.25}
button:disabled{cursor:default;opacity:.6}
:focus-visible,.day:focus-within{outline:3px solid var(--focus);outline-offset:2px}
input:focus,textarea:focus,select:focus{border-color:var(--accent)}
@media(hover:hover){:is(button:enabled,[role=button],.day,.check):hover{filter:brightness(.94)}}
:is(button:enabled,[role=button],.check,.day):active{filter:brightness(.82);box-shadow:inset 0 0 0 3px currentColor;transition:none}
.icon{width:24px;height:24px;flex:none;fill:none;stroke:currentColor;stroke-width:1.85;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.btn,.shot,.inv{padding:10px 14px;background:var(--panel);border:1px solid var(--line);border-radius:12px;display:inline-flex;gap:8px;align-items:center;justify-content:center;text-align:center}
.btn.primary,.btn.tape,.shot.primary{background:var(--accent);color:var(--on-accent);border-color:transparent;min-height:72px}
.btn.small{font-size:var(--small);padding:8px 12px}
.btn.danger,.warn{background:var(--bad-bg);color:var(--bad-ink);border-color:transparent}
.row-actions,.confirm,.pending-head,.link-bar,.link-ok,.pp-set,.pp-range,.tab-pick,.dev-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.row-actions>.btn,.confirm>.btn,.link-bar>.btn{flex:1 1 120px}
.muted,.stats{font-size:var(--small);color:var(--muted)}
.wrap,.bar-in,.sheet-in,.pp-in{width:min(100%,760px);margin-inline:auto;padding-inline:max(var(--gutter),env(safe-area-inset-left)) max(var(--gutter),env(safe-area-inset-right))}
.wrap{display:flex;flex-direction:column;gap:16px;min-height:100vh;min-height:100dvh;padding-top:calc(16px + env(safe-area-inset-top));padding-bottom:calc(var(--dock) + 20px)}
/* The meter follows the real day even while reviewing an older list. */
.top{display:grid;gap:16px}
.brand{display:flex;align-items:center;gap:12px;font-size:var(--large);letter-spacing:-.035em;line-height:1.2}
.mark{width:42px;height:42px;flex:none}
#brandTab{display:block;margin-top:3px;font-size:var(--label);letter-spacing:.02em;font-weight:550;color:var(--muted)}
.pace{position:relative;isolation:isolate;overflow:hidden;text-align:left;display:flex;flex-direction:column;gap:10px;padding:18px 16px;border-radius:20px;background:var(--night);color:#fff}
.coast{position:absolute;right:0;bottom:0;width:auto;height:100%;max-width:56%;z-index:-1;pointer-events:none}
.pace-caption{display:flex;gap:8px;align-items:center;font-size:var(--small);color:#cff0ec}
.pace-caption .icon{width:18px;height:18px}
.pace-1{display:flex;gap:4px 14px;align-items:baseline;flex-wrap:wrap;font-size:var(--label);font-weight:550;font-variant-numeric:tabular-nums;text-transform:lowercase}
.pace-1 span{display:grid;align-items:end;gap:2px}
.pace-1 b{font-size:var(--title);font-weight:650;letter-spacing:-.04em;line-height:1}
.pace-1 span:first-child b{font-size:2rem}
.pace-2{display:block;font-weight:500;font-size:var(--label);color:#c7dfe1}
.pace-1,.pace-2,.pace-caption{position:relative;max-width:68%;text-shadow:0 1px 4px #00252a}
.pace-2{text-wrap:balance}
@media(max-width:380px){.pace-1{gap:4px 10px}.pace-1 span:first-child b{font-size:1.75rem}}
.list-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px}
.list-head h2,.empty strong,.sheet h1,.pp-in>b{font-size:var(--title);letter-spacing:-.035em;font-weight:700;line-height:1.25}
.stats:not(:empty){margin-top:4px;text-wrap:balance}
#copyBtn{flex:none;color:var(--accent)}
#copyBtn .icon{width:18px;height:18px}
.empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:8px;padding-bottom:clamp(16px,6vh,80px)}
.empty svg{width:168px;max-height:20vh;margin-bottom:12px}
.empty p{max-width:30ch;color:var(--muted);text-wrap:balance}
.textcopy{width:100%;min-height:96px;font-family:var(--mono)}
.notice,.prog,.link-bar,.confirm,.reasons,.err,.plan{border-radius:12px;padding:12px;background:var(--info-bg);color:var(--info-ink);font-size:var(--small)}
.notice button{display:block;text-decoration:underline}
.notice.bad,.err,.link-bar,.confirm{background:var(--bad-bg);color:var(--bad-ink)}
.reasons,.plan{background:var(--flag-bg);color:var(--flag-ink)}
.reasons ul{margin:4px 0 0;padding-left:20px}
.plan .muted{color:inherit}
.confirm span,.link-bar span,.err .btn{width:100%}
.err .btn{margin-top:8px}
.pending,.card,.link-box{display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:var(--radius);background:var(--panel);border:1px solid var(--line)}
.pending-head{justify-content:space-between}
#current{border:2px solid var(--accent)}
.tell textarea{display:block;width:100%;resize:none}
.tell.has textarea{border-color:var(--accent)}
.thumbs,.line-tools,.chips{display:flex;flex-wrap:wrap;gap:8px}
.thumb{position:relative;width:68px;height:68px;overflow:hidden;border-radius:10px;border:1px solid var(--line);background:var(--soft)}
.thumb img{display:block;width:100%;height:100%;object-fit:cover}
.thumb .tag{position:absolute;left:0;bottom:0;color:white;background:var(--night);padding:3px 6px;border-top-right-radius:8px;font-size:var(--label)}
.thumb .tag.lab,.thumb .tag.cut{background:var(--mint);color:var(--night)}
/* Box cards */
.boxes{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.boxes:empty{display:none}
.card{gap:0;padding:0;box-shadow:0 2px 4px #0b303905}
.card-top{display:grid;grid-template-columns:auto minmax(0,1fr) auto 18px;align-items:center;gap:10px;min-height:80px;text-align:left;border-radius:var(--radius);padding:14px 12px}
.card-top .no{display:grid;place-items:center;min-width:42px;min-height:44px;padding:4px 6px;border-radius:12px;background:var(--soft);font-variant-numeric:tabular-nums}
.card-top .icon{height:18px;width:18px;color:var(--muted);transition:transform .15s}
.card-top[aria-expanded=true] .icon{transform:rotate(180deg)}
.who b,.who span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who span{margin-top:4px;color:var(--muted);font-size:var(--small);font-weight:500}
.chips{padding:0 12px 14px}
.st,.chip{padding:5px 8px;border-radius:8px;background:var(--soft);color:var(--muted);font-size:var(--label);font-weight:650}
.st{max-width:10ch}
.st.ready,.inv.yes,.btn.done{background:var(--ok-bg);color:var(--ok-ink)}
.st.check,.st.dirty,.chip.flag{background:var(--flag-bg);color:var(--flag-ink)}
.st.error,.st.wrong,.chip.bad,.inv.no{background:var(--bad-bg);color:var(--bad-ink)}
.st.reading,.st.queued,.st.sending,.chip.note{background:var(--info-bg);color:var(--info-ink)}
.detail,.lines,.proof,.fields,.f{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.detail{padding:16px;border-top:1px solid var(--line)}
.detail-head{display:flex;gap:12px;align-items:center;justify-content:space-between}
.proof .thumb{width:84px;height:84px}
.proof .thumbs{align-content:start}
@media(min-width:660px){.proof{grid-template-columns:180px minmax(0,1fr)}}
.fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.f{gap:4px;align-content:start}
.wide{grid-column:1/-1}
.f label{font-size:var(--small);font-weight:600;color:var(--muted)}
.f input,.f textarea,.line textarea{width:100%;text-transform:uppercase}
.trk{font-family:var(--mono)}
.f textarea,.line textarea{field-sizing:content;max-height:60vh;line-height:1.55;resize:vertical}
.f textarea{min-height:112px}
.inv{font-size:var(--small);padding:4px}
.pcs,.pp-count{display:flex;justify-content:center;gap:12px}
.pcs .btn,.pp-step-s{font-size:var(--title);width:56px}
.pcs input{text-align:center;flex:1;font-weight:650}
.pcs input,.pp input[type=number]{appearance:textfield}
.pcs input::-webkit-inner-spin-button,.pp input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.line{display:flex;gap:12px;border-top:1px solid var(--line);padding-top:16px;align-items:start}
.line>span:first-child{flex:1;min-width:0}
.line .thumbs{width:56px}
.line .thumbs:empty{display:none}
.line .thumb{height:56px;width:56px}
.line-tools{margin-top:8px}
.line-tools [data-act=lineqty]{font-size:var(--large)}
.card-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.card-actions .btn{min-height:56px}
.card-actions :is(.primary,.tape,[data-act=cam]){grid-column:1/-1;min-height:72px;font-size:1rem}
/* Primary buttons stay put while the list and the status text change. */
.bar{position:fixed;z-index:6;inset:auto 0 0;background:var(--panel);border-top:1px solid var(--line);box-shadow:0 -6px 24px #0b30390a;border-radius:20px 20px 0 0}
.bar-in{padding-block:12px calc(8px + var(--safe))}
.start{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:8px}
.start :is(#sendBtn,#curFinish,.shot){margin-bottom:8px}
#curBar{display:contents}
.shot{min-height:76px;font-size:1rem;padding:8px;gap:8px;background:var(--tint);color:var(--accent);border:0}
.shot span{display:grid;gap:2px;text-align:left}
.shot small{font-size:var(--label);font-weight:500}
#sendBtn{grid-column:1/-1;grid-row:1;background:var(--ink);color:var(--panel);padding:8px}
#sendBtn:disabled{opacity:1;background:var(--soft);color:var(--muted)}
#sendBtn.done{background:var(--tint);color:var(--accent)}
#curFinish{grid-row:1;grid-column:2}
.start.active #sendBtn{grid-column:1}
.start.active>.phone{display:none}
.phone{grid-column:1;grid-row:2}
#camBtn{grid-column:2;grid-row:2}
.left-handed :is(#camBtn,#curFinish){grid-column:1}
.left-handed .phone,.left-handed .start.active #sendBtn{grid-column:2}
.nav{grid-row:3;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;grid-column:1/-1}
.nav>*{display:flex;align-items:center;justify-content:center;gap:6px;min-height:52px;font-size:var(--small);font-weight:600;color:var(--muted);border-radius:12px}
.nav .icon{width:20px;height:20px}
.day{position:relative}
.day select{position:absolute;inset:0;height:100%;width:100%;opacity:0;cursor:pointer}
.barmsg:empty,#syncInfo:empty{display:none}
.barmsg{font-size:var(--small);color:var(--muted)}
.plan{max-height:40dvh;overflow:auto;overscroll-behavior:contain;margin:0 auto 8px;max-width:760px}
@media(max-width:380px){
  .nav>*{font-size:var(--label);gap:4px}
  .shot{font-size:.9375rem;gap:6px;padding-inline:4px}
  .detail{padding:12px}
}
@media(max-width:340px){
  .shot{flex-direction:column;gap:4px}
  .shot span{text-align:center}
  .nav>*{flex-direction:column;gap:2px}
}
@media(orientation:landscape) and (max-height:540px){
  .bar{left:auto;width:45%;max-width:380px;border-radius:16px 0 0 16px}
  .wrap{width:55%;margin:0;padding-bottom:20px}
  html{scroll-padding-bottom:12px}
}
/* Modal sheets share the same scroll and safe-area rules. */
.sheet,.pp,.lb{position:fixed;inset:0;z-index:30;background:#03191ec2;display:flex;align-items:end;justify-content:center;overscroll-behavior:contain}
.pp{z-index:40}
#removePrompt{z-index:60}
.sheet-in,.pp-in{display:flex;flex-direction:column;gap:16px;max-height:92vh;max-height:min(92dvh,calc(100dvh - env(safe-area-inset-top)));overflow:auto;overscroll-behavior:contain;padding-block:20px calc(20px + var(--safe));border-radius:24px 24px 0 0;background:var(--panel);animation:rise .16s ease-out}
@keyframes rise{from{transform:translateY(12px);opacity:.7}}
.sheet-in>*,.pp-in>*{flex:none}
.sheet-in{width:min(100%,620px);padding-top:0;scroll-padding:76px 0 90px}
.sheet-top,.sheet-foot{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--panel);padding-block:10px;border-bottom:1px solid var(--line)}
.sheet-foot{top:auto;bottom:calc(-20px - var(--safe));margin-bottom:calc(-20px - var(--safe));padding-bottom:calc(12px + var(--safe));border:0;border-top:1px solid var(--line)}
.sheet-foot button{width:100%}
.sheet label{display:flex;flex-direction:column;gap:8px;font-weight:600}
.sheet .check,.pp .check{display:flex;flex-direction:row;align-items:center;gap:12px;min-height:52px;border-radius:12px;font-weight:500}
.check input{appearance:none;position:relative;flex:0 0 48px;min-width:48px;height:48px;cursor:pointer;padding:0;border:0;background:none}
.check input::before,.check input::after{content:"";position:absolute;border-radius:99px}
.check input::before{inset:10px 0;background:var(--muted)}
.check input::after{inset:14px auto auto 4px;width:20px;height:20px;background:var(--panel);transition:transform .14s}
.check input:checked::before{background:var(--accent)}
.check input:checked::after{transform:translateX(20px)}
.check input:disabled{opacity:.5}
.link-box{background:var(--bg)}
.link-box input,.link-box select{background:var(--panel)}
.sheet h2,.pw-h{font-size:var(--small);font-weight:700;color:var(--muted);border-top:1px solid var(--line);padding-top:16px}
.sheet .row-actions input{flex:1 1 140px;min-width:0}
.pair-code{font:700 2rem var(--mono);letter-spacing:.05em}
#pairShow,#devList,.pw{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
#pairShow{margin-top:4px}
.dev-row{border-top:1px solid var(--line);padding-top:12px}
.dev-row span,.pp-set span{flex-basis:100%}
.pp-set b{text-align:center;min-width:36px;font-size:var(--large)}
.pp-in{max-width:500px}
.pp-step{flex:0 1 80px;font-size:2rem;min-height:72px}
.pp-count input{width:112px;min-width:56px;text-align:center;font-size:2rem;font-weight:700;padding:4px}
.pp-range input{width:64px}
.pp .row-actions .btn{flex:1 1 0;min-height:72px}
.pp .row-actions .primary{order:1}
.left-handed .pp .row-actions .primary{order:0}
.pw-n b{font-size:2rem}
.pw-rate{font-size:var(--large);font-weight:600}
.pw-hours{display:flex;flex-wrap:wrap;gap:8px}
.pw-hours span{background:var(--soft);border-radius:8px;padding:6px 8px;font-size:var(--small)}
""",
     "system type, themes, home, cards, fixed actions and bottom sheets"),
    (r"""
.lb{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.9);display:flex;flex-direction:column}
.lb-bar{display:flex;justify-content:space-between;align-items:center;padding:calc(10px + env(safe-area-inset-top,0px)) 16px 10px;color:#fff;font-size:14px}
.lb-bar button,.lb-tools button{background:#fff;color:#111;border:0;border-radius:6px;padding:8px 12px;font-weight:700}
.lb-scroll{flex:1;overflow:auto;display:flex;align-items:flex-start;justify-content:center}
.lb-scroll img{max-width:100%}
.lb-scroll.zoom img{max-width:none;width:240%}
.lb-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));color:#fff;font-size:14px}
.lb-tools select{border-radius:6px;padding:8px;background:#fff;color:#111;border:0;max-width:100%}
.lb-tools button.warn{background:#F8DCDA;color:#8A1C17}
@media (prefers-reduced-motion:reduce){.flash{transition:none}}
/* piece count: the card's Pieces − N + and the pop-up's number */
.pcs{display:flex;align-items:center;gap:6px}
.pcs .btn{flex:none;width:44px;height:44px;padding:0;font-size:20px}
.f .pcs input{flex:1;min-width:0;height:44px;padding:0 2px;text-align:center;font:600 17px var(--f-mono);-moz-appearance:textfield;appearance:textfield}
.pcs input::-webkit-inner-spin-button,.pcs input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
#pcN{font:700 48px/1 var(--f-mono);width:3.4ch;text-align:center;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);padding:4px 0;-moz-appearance:textfield;appearance:textfield}
</style>
""",
     r"""
.lb{z-index:50;flex-direction:column;align-items:stretch;gap:8px;background:#08191e;color:white;padding:calc(8px + env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) calc(12px + var(--safe)) max(12px,env(safe-area-inset-left))}
.lb-bar,.lb-tools{display:flex;gap:8px;align-items:center;font-size:var(--small);justify-content:space-between}
.lb button,.lb select{background:#21373c;color:white;border:1px solid #506368;border-radius:12px;padding:8px 12px}
.lb button.warn{background:#4b2324;color:#ffb7b2;border-color:transparent}
.lb-scroll{flex:1;min-height:0;overflow:auto;display:flex}
.lb-scroll img{margin:auto;object-fit:contain;max-width:100%;max-height:100%;cursor:zoom-in}
.lb-scroll.zoom img{flex:none;width:240%;max-width:none;max-height:none;cursor:zoom-out}
.lb-tools{display:grid;grid-template-columns:minmax(0,1fr) auto}
#lbKind{grid-column:1/-1}
#lbClose{min-height:72px;background:var(--mint);color:var(--night);border-color:transparent}
@media(orientation:landscape) and (max-height:540px){
  .lb{display:grid;grid-template-columns:minmax(0,1fr) 40%;grid-template-rows:auto 1fr auto;align-items:stretch}
  .lb-bar{grid-column:1/-1}
  .lb-scroll{grid-row:2/4}
  .lb-tools{align-content:end}
}
.lb :focus-visible{outline-color:var(--mint)}
@media(prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
}
</style>
""",
     "photo viewer and reduced motion"),
    (r"""<body>
<div class="wrap">
  <header class="top">
    <div class="brand">700 Islands <span id="brandTab">Intake</span></div>
    <div class="today" id="todayChip">—</div>
    <button class="gear" id="gearBtn" type="button" aria-label="Settings">Settings</button>
    <button class="pace" id="paceBtn" type="button" aria-haspopup="dialog" aria-label="My work today"><span class="pace-1" id="paceL1"><span><b>—</b> ENTRIES</span></span><span class="pace-2" id="paceL2">today · this device</span></button>
  </header>
  <div id="notice" class="notice" hidden></div>
  <div class="link-bar" id="linkBar" hidden><span id="linkBarMsg"></span><button class="btn primary" id="linkBarBtn" type="button">Link this device</button></div>

  <section class="start">
    <label class="shot lab wide" for="nativeCam"><span class="big">PHONE CAMERA</span><span class="small">your phone's own camera — best quality · one photo per tap</span></label>
    <button class="shot" id="camBtn" type="button"><span class="big">QUICK CAM</span><span class="small">in-app, fast bursts</span></button>
    <label class="shot" for="pickAll"><span class="big">PHOTOS</span><span class="small">from the gallery</span></label>
  </section>
  <div id="curBar" class="pending" hidden>
    <div class="pending-head"><b id="curText">Box #1</b><button class="btn primary" id="curFinish" type="button">Finish this box →</button></div>
    <div class="tell" id="curTell"><textarea id="curNote" rows="1" placeholder="Tell Claude about this box…" aria-label="Tell Claude about this box (optional). Type it, or use the microphone on your keyboard." autocomplete="off" spellcheck="false"></textarea></div>
    <label class="shot lab nextphone" for="nativeCam"><span class="big">+ NEXT PHOTO</span><span class="small">phone camera · label or contents, this same box</span></label>
    <div class="thumbs" id="curThumbs"></div>
  </div>
  <div id="pending" class="pending" hidden>
    <div class="pending-head"><b id="pendCount">0 photos waiting</b><button class="btn small" id="pendClear" type="button">Clear</button></div>
    <div class="thumbs" id="pendThumbs"></div>
    <button class="btn primary" id="pendSort" type="button">SORT INTO BOXES &amp; READ</button>
    <div class="confirm" id="pendConfirm" hidden><span>Delete these photos?</span><button class="btn small danger" id="pendClearYes" type="button">Delete</button><button class="btn small" id="pendClearNo" type="button">Keep</button></div>
  </div>
  <div id="prog" class="prog" hidden></div>

  <div class="list-head">
    <h2 id="listTitle">Today</h2>
    <select id="daySel" aria-label="Day"></select>
    <div class="stats" id="dayStats"></div>
  </div>
  <div class="boxes" id="boxes"></div>
  <div class="empty" id="emptyList">No boxes yet. Tap <b>PHONE CAMERA</b> and shoot the box's shipping label and what's inside it, one photo per tap (<b>+ NEXT PHOTO</b> for each one), then <b>Finish this box</b>.</div>
</div>

<div class="bar">
  <div class="plan" id="plan" hidden></div>
  <div class="bar-in">
    <button class="btn primary" id="sendBtn" type="button" disabled>Send to sheet</button>
    <button class="btn" id="copyBtn" type="button">Copy rows</button>
    <span class="barmsg" id="barMsg"></span>
  </div>
  <textarea class="textcopy" id="copyFallback" hidden readonly></textarea>
</div>

""",
     r"""<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <symbol id="i-camera" viewBox="0 0 24 24"><path d="M4 6.5h3L9 4h6l2 2.5h3a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="m4 12 5 5L20 6"/></symbol>
  <symbol id="i-close" viewBox="0 0 24 24"><path d="M6 6l12 12M6 18 18 6"/></symbol>
  <symbol id="i-flash" viewBox="0 0 24 24"><path d="M14 2 4 14h7l-1 8 10-12h-7Z"/></symbol>
  <symbol id="i-next" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></symbol>
  <symbol id="i-photos" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-5 5 5"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5c0-1-1-2-2-2H6a3 3 0 0 0-3 3v7c0 1 1 2 2 2"/></symbol>
  <symbol id="i-day" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h3"/></symbol>
  <symbol id="i-settings" viewBox="0 0 24 24"><path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/></symbol>
  <symbol id="i-phone" viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M11 18h2"/><circle cx="12" cy="10" r="3"/></symbol>
  <symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
</svg>
<main class="wrap">
  <header class="top">
    <h1 class="brand">
      <svg class="mark" viewBox="0 0 44 44" aria-hidden="true">
        <rect width="44" height="44" rx="13" fill="#0b3039"/>
        <circle cx="27" cy="15" r="7" fill="#ffcc75"/>
        <path d="M6 22q7-5 16 0t16-1m-32 8q7-5 16 0t16-1" stroke="#72efd2" stroke-width="3" stroke-linecap="round" fill="none"/>
      </svg>
      <span>700 Islands<span id="brandTab">Intake</span></span>
    </h1>
    <button class="pace" id="paceBtn" type="button" aria-haspopup="dialog" aria-label="My work today">
      <svg class="coast" viewBox="0 0 180 132" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
        <defs>
          <linearGradient id="sky" x2="1" y2="1"><stop stop-color="#0b3039"/><stop offset="1" stop-color="#237b7e"/></linearGradient>
          <linearGradient id="fade"><stop stop-color="#0b3039"/><stop offset="1" stop-color="#0b3039" stop-opacity="0"/></linearGradient>
        </defs>
        <path fill="url(#sky)" d="M0 0h180v132H0z"/>
        <circle cx="111" cy="58" r="39" fill="#ffda89" opacity=".09"/><circle cx="111" cy="58" r="28" fill="#ffcc75"/>
        <path d="M38 43q6-2 10 3 1-6 8-7m11-15q4-2 8 2 1-4 6-5" fill="none" stroke="#c4f7e8" stroke-width="2" stroke-linecap="round"/>
        <path fill="#164952" d="M0 87q55-13 101-9l16-3 23-9 19 2 21-14v60H0z"/>
        <path fill="#e4faf5" d="m133 74 5-30h12l5 30zM137 40v-8h14v8z"/>
        <path fill="#0b3039" d="m134 32 10-8 10 8zm0 8h20v5h-20zm3 13 15-5 1 7-17 5zm-3 14 20-6 1 7-21 6z"/>
        <path fill="#ffbd5f" d="M141 32h6v8h-6z"/>
        <path fill="#092e38" d="M69 90q34-5 56-16l17-3 12-1 29-9v57H60z"/>
        <path fill="#157679" d="M0 86q37-8 82-1 39 7 98-3v53H0z"/>
        <path fill="#38b5a2" d="M0 92q40-6 82 4 53 13 98-8v44H0z"/>
        <path fill="#106267" d="M0 96q42 19 89 12t91 4v20H0z"/>
        <path fill="#0a444c" d="M0 112q50-14 92 0t88 0v20H0z"/>
        <path d="M106 91h15m-20 4h12m-25 8h9m38 17h10m9-24h12" stroke="#94e5cb" stroke-width="2" stroke-linecap="round"/>
        <path fill="url(#fade)" d="M0 0h92v132H0z"/>
      </svg>
      <span class="pace-caption"><span id="todayChip"></span> <svg class="icon" aria-hidden="true"><use href="#i-next"/></svg></span>
      <span class="pace-1" id="paceL1"><span><b>—</b> entries</span></span>
      <span class="pace-2" id="paceL2">Today on this device</span>
    </button>
  </header>
  <div id="notice" class="notice" role="status" hidden></div>
  <div class="link-bar" id="linkBar" hidden><span id="linkBarMsg"></span><button class="btn primary" id="linkBarBtn" type="button">Link this device</button></div>
  <section id="current" class="pending" hidden>
    <b id="curText"></b>
    <div class="thumbs" id="curThumbs"></div>
    <div class="tell" id="curTell"><textarea id="curNote" rows="1" placeholder="Note for Claude (optional)" aria-label="Note for Claude about this box" autocomplete="off" spellcheck="false"></textarea></div>
  </section>
  <div id="pending" class="pending" hidden>
    <div class="pending-head"><b id="pendCount">0 photos waiting</b><button class="btn small" id="pendClear" type="button">Clear</button></div>
    <div class="thumbs" id="pendThumbs"></div>
    <button class="btn primary" id="pendSort" type="button">Sort into boxes &amp; read</button>
    <div class="confirm" id="pendConfirm" hidden><span>Delete these photos?</span><button class="btn small danger" id="pendClearYes" type="button">Delete</button><button class="btn small" id="pendClearNo" type="button">Keep</button></div>
  </div>
  <div id="prog" class="prog" hidden></div>
  <div class="list-head">
    <div><h2 id="listTitle">Today’s boxes</h2><div class="stats" id="dayStats"></div></div>
    <button class="btn small" id="copyBtn" type="button" hidden><svg class="icon" aria-hidden="true"><use href="#i-copy"/></svg> Copy rows</button>
  </div>
  <textarea class="textcopy" id="copyFallback" aria-label="Rows to copy" hidden readonly></textarea>
  <span class="barmsg" id="barMsg" role="status"></span>
  <div id="syncInfo" class="notice" role="status"></div>
  <div class="boxes" id="boxes"></div>
  <div class="empty" id="emptyList">
    <svg viewBox="0 0 176 134" aria-hidden="true">
      <ellipse cx="88" cy="119" rx="64" ry="8" fill="#68a79e" opacity=".18"/>
      <circle cx="88" cy="66" r="62" fill="#53c2b1" opacity=".10"/>
      <path fill="#db9c58" d="m38 49 50-20 50 20-50 22z"/>
      <path fill="#ac703f" d="m38 49 50-20v43z"/>
      <g transform="rotate(12 92 37)">
        <rect x="75" y="11" width="45" height="54" rx="4" fill="#f8fefa" stroke="#9dd9d0" stroke-width="2"/>
        <path d="M84 22h14m-14 7h26m-26 6h20" stroke="#28887f" stroke-width="3" stroke-linecap="round"/>
        <path d="M83 43v11m4-11v11m5-11v11m3-11v11m6-11v11m5-11v11m4-11v11" stroke="#163f49" stroke-width="2"/>
      </g>
      <path fill="#f1b366" d="m38 49 50 19v55l-50-21z"/>
      <path fill="#cf8743" d="m88 68 50-19v53l-50 21z"/>
      <path fill="#ffda97" d="m38 49 50 19-18 19-50-21z"/>
      <path fill="#f6c480" d="m88 68 50-19 18 17-50 21z"/>
      <path fill="none" stroke="#89582c" stroke-width="3" stroke-linecap="round" d="m49 94 14 6m-14 0 8 3"/>
      <path fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" d="M21 39V29q0-6 6-6h10m102 0h10q6 0 6 6v10m0 55v10q0 6-6 6h-10m-102 0H27q-6 0-6-6V94"/>
    </svg>
    <strong role="status">Loading boxes…</strong>
    <p hidden>Photograph the shipping label, then add the contents or packing slip.</p>
  </div>
</main>

<div class="bar">
  <div class="bar-in">
    <div class="plan" id="plan" hidden></div>
    <section class="start" aria-label="Box actions">
      <button class="btn primary" id="sendBtn" type="button" disabled hidden>Send to sheet</button>
      <label class="shot phone" role="button" tabindex="0" for="nativeCam"><svg class="icon" aria-hidden="true"><use href="#i-phone"/></svg><span>Phone cam<small>Single shot</small></span></label>
      <div id="curBar" hidden>
        <button class="btn primary" id="curFinish" type="button">Finish box</button>
        <label class="shot phone" role="button" tabindex="0" for="nativeCam"><svg class="icon" aria-hidden="true"><use href="#i-phone"/></svg><span>Next photo<small>Phone camera</small></span></label>
      </div>
      <button class="shot primary" id="camBtn" type="button"><svg class="icon" aria-hidden="true"><use href="#i-camera"/></svg><span>Quick cam<small>Take photos</small></span></button>
      <nav class="nav" aria-label="Intake tools">
        <div class="day"><svg class="icon" aria-hidden="true"><use href="#i-day"/></svg> Day<select id="daySel" aria-label="Day"></select></div>
        <label for="pickAll" tabindex="0" role="button"><svg class="icon" aria-hidden="true"><use href="#i-photos"/></svg> Gallery</label>
        <button id="gearBtn" type="button" aria-haspopup="dialog"><svg class="icon" aria-hidden="true"><use href="#i-settings"/></svg> Settings</button>
      </nav>
    </section>
  </div>
</div>

""",
     "brand, work meter, photo intake, box list and bottom navigation"),
    (r"""<!-- settings -->
<div class="sheet" id="settings" hidden>
  <div class="sheet-in">
    <div class="sheet-top"><button class="btn" id="setBack" type="button">← Back</button><h1>Settings</h1></div>
    <div class="link-ok" id="linkedOk" hidden><b>✓ This device is connected.</b> <span class="muted">Everything here saves by itself.</span> <button class="btn small" id="linkAgain" type="button">Link again</button></div>
    <div class="link-box" id="linkNew">
      <b>Set up this laptop or phone</b>
      <span class="muted">No access code needed: this device shows a number, you type it on the phone that's already set up.</span>
      <button class="btn primary" id="pairStartBtn" type="button">Link this device</button>
      <div id="pairShow" hidden>
        <div class="muted">On the phone that's already set up: Settings → <b>Link another device</b> → type</div>
        <div class="pair-code" id="pairCode">…</div>
        <div class="muted" id="pairMsg"></div>
        <button class="btn small" id="pairCancel" type="button">Cancel</button>
      </div>
    </div>
    <p class="muted">Or paste these from the backend setup (see SETUP.md). They stay on this device.</p>
    <label>Backend address<input type="url" id="setUrl" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>
    <label>Access code<input type="password" id="setToken" placeholder="the INTAKE_TOKEN you chose" autocomplete="off"></label>
    <div class="row-actions"><button class="btn primary" id="setSave" type="button">Save and test</button><button class="btn" id="setClose" type="button">Close</button></div>
    <div id="setStatus" class="muted"></div>
    <div class="link-box" id="linkOther" hidden>
      <b>Link another device</b>
      <span class="muted">On the new laptop or phone open the app → Settings → <b>Link this device</b>, then type the 6-digit number it shows:</span>
      <label class="tab-pick" id="pairTabRow" hidden>Logs into tab <select id="pairTab" aria-label="Sheet tab the new device logs into"></select></label>
      <div class="row-actions"><input class="pair-in" type="text" inputmode="numeric" maxlength="7" id="pairInput" placeholder="000000" autocomplete="off" aria-label="Number shown on the new device"><button class="btn primary" id="pairApproveBtn" type="button">Link</button></div>
      <div class="muted" id="pairApproveMsg"></div>
      <button class="btn small" id="devListBtn" type="button">Linked devices</button>
      <div id="devList" class="muted" style="width:100%"></div>
    </div>
    <label class="check"><input type="checkbox" id="setSharp"> Full-quality photos from the real camera (recommended; turn off only if the shutter feels too slow — then photos are grainier preview frames)</label>
    <label class="check"><input type="checkbox" id="setAutoSort"> Sort and read as soon as I tap DONE in the camera</label>
    <label class="check"><input type="checkbox" id="setAutoSend"> Send clean boxes to the sheet automatically (anything with a warning still waits for you)</label>
    <label class="check"><input type="checkbox" id="setAutoPrint"> Print the label automatically when a box goes into the sheet (the “Print label” button always works too)</label>
    <div class="pp-set"><span>Labels per box when printing automatically</span><button type="button" class="btn small pp-step-s" id="apMinus" aria-label="One label fewer">−</button><b id="apN">1</b><button type="button" class="btn small pp-step-s" id="apPlus" aria-label="One label more">+</button></div>
    <label class="check"><input type="checkbox" id="setTotals"> Put “(N TOTAL)” after each contents line on new boxes (each box also has a “No (TOTAL)” button)</label>
    <label class="check"><input type="checkbox" id="setHigh"> Always read at high effort (slower; normally it reads at medium and switches to high by itself when anything looks unsure)</label>
    <label class="check"><input type="checkbox" id="setAskPieces"> Ask for the piece count on each new box</label>
    <div class="muted">In the Android app, NEXT BOX in its camera can’t ask: those boxes are 1 piece (change Pieces on the card).</div>
    <div class="muted" id="storeInfo"></div>
    <button class="btn danger" id="purgeBtn" type="button">Delete photos of boxes already in the sheet (older than 7 days)</button>
  </div>
</div>
""",
     r"""<!-- settings -->
<div class="sheet" id="settings" role="dialog" aria-modal="true" aria-labelledby="settingsTitle" hidden>
  <div class="sheet-in">
    <div class="sheet-top"><h1 id="settingsTitle">Settings</h1><button class="btn" id="setBack" type="button" aria-label="Close settings"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button></div>
    <label class="check"><input type="checkbox" id="setLeft"> Left-handed</label>
    <h2>Box preferences</h2>
    <label class="check"><input type="checkbox" id="setSharp"> Full-quality photos in Quick cam. Turn off for faster, lower-quality shots.</label>
    <label class="check"><input type="checkbox" id="setAutoSend"> Send boxes automatically unless they need review</label>
    <label class="check"><input type="checkbox" id="setAutoPrint"> Print labels automatically after sending</label>
    <div class="pp-set"><span>Labels per box when printing automatically</span><button type="button" class="btn small pp-step-s" id="apMinus" aria-label="One label fewer">−</button><b id="apN">1</b><button type="button" class="btn small pp-step-s" id="apPlus" aria-label="One label more">+</button></div>
    <label class="check"><input type="checkbox" id="setTotals"> Show totals on each contents line for new boxes</label>
    <label class="check"><input type="checkbox" id="setHigh"> Always use a slower, more thorough read</label>
    <label class="check"><input type="checkbox" id="setAskPieces"> Ask for the piece count on each new box</label>
    <div class="muted">In the Android camera, Next box starts with one piece. You can change it on the card.</div>
    <h2 id="deviceTitle">Device connection</h2>
    <div class="link-ok" id="linkedOk" hidden><b>✓ This device is connected.</b> <span class="muted">Everything here saves by itself.</span> <button class="btn small" id="linkAgain" type="button">Link again</button></div>
    <div class="link-box" id="linkNew">
      <b>Set up this laptop or phone</b>
      <span class="muted">No access code needed: this device shows a number, you type it on the phone that's already set up.</span>
      <button class="btn primary" id="pairStartBtn" type="button">Link this device</button>
      <div id="pairShow" hidden>
        <div class="muted">On the phone that's already set up: Settings → <b>Link another device</b> → type</div>
        <div class="pair-code" id="pairCode">…</div>
        <div class="muted" id="pairMsg"></div>
        <button class="btn small" id="pairCancel" type="button">Cancel</button>
      </div>
    </div>
    <p class="muted">To connect manually, enter the address and access code. They stay on this device.</p>
    <label>Backend address<input type="url" id="setUrl" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>
    <label>Access code<input type="password" id="setToken" placeholder="the INTAKE_TOKEN you chose" autocomplete="off"></label>
    <div class="row-actions"><button class="btn primary" id="setSave" type="button">Save and test</button></div>
    <div id="setStatus" role="status" class="muted"></div>
    <div class="link-box" id="linkOther" hidden>
      <b>Link another device</b>
      <span class="muted">On the new laptop or phone open the app → Settings → <b>Link this device</b>, then type the 6-digit number it shows:</span>
      <label class="tab-pick" id="pairTabRow" hidden>Logs into tab <select id="pairTab" aria-label="Sheet tab the new device logs into"></select></label>
      <div class="row-actions"><input class="pair-in" type="text" inputmode="numeric" maxlength="7" id="pairInput" placeholder="000000" autocomplete="off" aria-label="Number shown on the new device"><button class="btn primary" id="pairApproveBtn" type="button">Link</button></div>
      <div class="muted" id="pairApproveMsg" role="status"></div>
      <button class="btn small" id="devListBtn" type="button">Linked devices</button>
      <div id="devList" class="muted" style="width:100%"></div>
    </div>
    <h2>Storage</h2>
    <div class="muted" id="storeInfo" role="status"></div>
    <button class="btn danger" id="purgeBtn" type="button">Remove saved photos older than 7 days</button>
    <div class="sheet-foot"><button class="btn primary" id="setClose" type="button">Done</button></div>
  </div>
</div>
""",
     "hand preference, grouped settings and reachable Done"),
    (r"""<div class="lb" id="lb" hidden>
  <div class="lb-bar"><span id="lbCap">Tap the photo to zoom</span><button type="button" id="lbClose">Close</button></div>
  <div class="lb-scroll" id="lbScroll"><img id="lbImg" alt="Photo"></div>
  <div class="lb-tools" id="lbTools">
    <span>Move to</span><select id="lbMove" aria-label="Move this photo to box"></select><button type="button" id="lbMoveBtn">Move</button>
    <button type="button" id="lbKind">Make it inside</button>
    <button type="button" id="lbDel" class="warn">Remove photo</button>
  </div>
</div>

""",
     r"""<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="Photo" hidden>
  <div class="lb-bar"><span id="lbCap"></span><button type="button" id="lbDel" class="warn">Remove</button></div>
  <div class="lb-scroll" id="lbScroll"><img id="lbImg" alt="Photo" role="button" tabindex="0" aria-label="Zoom photo" aria-pressed="false"></div>
  <div class="lb-tools" id="lbTools">
    <select id="lbMove" aria-label="Move this photo to box"></select><button type="button" id="lbMoveBtn">Move</button>
    <button type="button" id="lbKind">Make it inside</button>
  </div>
  <button type="button" id="lbClose">Done</button>
</div>
<div class="pp" id="removePrompt" role="dialog" aria-modal="true" aria-labelledby="removeTitle" hidden>
  <div class="pp-in">
    <b id="removeTitle"></b>
    <div class="row-actions">
      <button type="button" class="btn primary" id="removeKeep">Keep</button>
      <button type="button" class="btn danger" id="removeGo">Remove</button>
    </div>
  </div>
</div>

""",
     "one-tap zoom and photo tools"),
    ('readQ: [], reading: null, watch:',
     'readQ: [], watch:',
     "remove unused reader state"),
    ("sharp: ls.get('sharp2') !== '0', autoSort: ls.get('autoSort') !== '0',",
     "sharp: ls.get('sharp2') !== '0',",
     "drop unused sort preference"),
    ("const t2 = 'today · this device · ' + (k.last < 0 ? 'no time on the app yet' : paceDur(k.T) + (paused ? ' · CLOCK PAUSED' : ' on the app'));",
     "const t2 = k.last < 0 ? 'Today on this device' : 'This device · ' + paceDur(k.T) + (paused ? ' paused' : '');",
     "plain work meter time"),
    (r"""/* camera */
.cam{position:fixed;inset:0;z-index:40;background:#000;display:flex;flex-direction:column;color:#fff;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.cam video{flex:1;min-height:0;width:100%;object-fit:cover;background:#000}
.cam-top{position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,0))}
.cam-top button{background:rgba(255,255,255,.18);color:#fff;border:0;border-radius:20px;padding:8px 14px;font-weight:700}
.cam-top button.on{background:var(--tape);color:var(--tape-ink)}
.cam-count{font:700 22px/1 var(--f-display);letter-spacing:.04em}
.cam-box{font:700 15px/1 var(--f-display);letter-spacing:.06em;background:var(--kraft);color:var(--kraft-ink);border-radius:6px;padding:5px 8px}
.cam-pace{position:absolute;left:12px;right:12px;top:calc(60px + env(safe-area-inset-top,0px));text-align:center;font:700 15px/1 var(--f-display);letter-spacing:.07em;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.9);pointer-events:none}
.cam-strip{display:flex;gap:6px;overflow-x:auto;padding:8px 12px;background:#000;min-height:66px}
.cam-strip .thumb{flex:0 0 auto;width:50px;height:50px;border-color:#333}
.cam-bottom{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px;padding:10px 16px calc(14px + env(safe-area-inset-bottom,0px));background:#000}
.cam-bottom .side{border:2px solid #fff;background:transparent;color:#fff;border-radius:10px;padding:12px 10px;font:700 17px/1 var(--f-display);letter-spacing:.05em}
.cam-bottom .side.done{background:var(--tape);color:var(--tape-ink);border-color:var(--tape)}
.shutter{width:84px;height:84px;border-radius:50%;border:6px solid #fff;background:rgba(255,255,255,.25)}
.shutter:active{background:#fff}
.flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .18s}
.flash.go{opacity:.55;transition:none}
.cam-msg{position:absolute;left:12px;right:12px;top:40%;text-align:center;font-size:17px}""",
     r"""/* Keep the full frame visible. Only the filmstrip scrolls. */
.cam{--mint:#70ecc5;--night:#0b1c20;position:fixed;inset:0;z-index:40;background:var(--night);color:#fff;display:grid;grid-template-rows:auto minmax(0,1fr) auto;grid-template-columns:minmax(0,1fr);gap:12px;touch-action:manipulation;user-select:none;-webkit-user-select:none;padding:calc(8px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) calc(12px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px))}
.cam button{display:flex;align-items:center;justify-content:center;gap:4px;background:#22363b;color:white;border:1px solid #3a5256;border-radius:16px;line-height:1.2;font-weight:700;padding:4px}
.cam button:focus-visible{outline-color:var(--mint)}
.cam-top{display:grid;grid-template-columns:48px minmax(0,1fr) 48px;gap:8px;align-items:center;text-align:center}
.cam-top button{width:48px;height:48px}
.cam-top button[aria-pressed=true],.cam .shutter{background:var(--mint);color:var(--night);border-color:transparent}
.cam-count{display:inline-flex;align-items:center;gap:6px;margin-left:12px;font-weight:600;color:var(--mint);vertical-align:middle}
.cam-count .icon{width:18px;height:18px}
.cam-box{font-size:18px;font-weight:700;vertical-align:middle}
.cam-pace{font-size:12px;line-height:1.3;color:#c0d2d5;text-wrap:balance}
.cam-view{position:relative;min-height:0;background:#000;border-radius:16px;overflow:hidden}
.cam video{display:block;width:100%;height:100%;object-fit:contain;cursor:pointer}
.cam-msg{position:absolute;inset:auto 8px 8px;background:#0b1c20eb;padding:12px;border-radius:12px;text-align:center;pointer-events:none}
.flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .14s}
.flash.go{opacity:.4;transition:none}
@media (prefers-reduced-motion:reduce){.flash.go{opacity:0}}
.cam-bottom{width:100%;max-width:760px;margin:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-areas:"strip done" "next shoot";gap:8px}
.left-handed .cam-bottom{grid-template-areas:"done strip" "shoot next"}
.cam-bottom button{flex-direction:column;min-height:72px;font-size:16px}
#newBoxBtn{grid-area:next}
#shutter{grid-area:shoot;min-height:84px}
#shutter .icon{width:28px;height:28px}
#camDone{grid-area:done}
.cam-strip{grid-area:strip;display:flex;align-items:center;gap:8px;overflow-x:auto;scrollbar-width:none}
.cam-strip:empty::before{content:"No photos yet";margin:auto;color:#c0d2d5;font-size:14px;text-align:center}
.cam-strip .thumb{flex:none;width:60px;height:60px;border-color:#3a5256;background:#22363b}
/* Adding to an existing box leaves room for a full strip. */
.cam-bottom:has(#newBoxBtn[hidden]){grid-template-areas:"strip strip" "done shoot"}
.left-handed .cam-bottom:has(#newBoxBtn[hidden]){grid-template-areas:"strip strip" "shoot done"}
.cam-bottom:has(#newBoxBtn[hidden]) .cam-strip{min-height:60px}
@media (orientation:landscape) and (max-height:540px){
  .cam{grid-template-columns:minmax(0,1fr) 42%;grid-template-rows:auto minmax(0,1fr);grid-template-areas:"tools controls" "view controls"}
  .left-handed .cam{grid-template-columns:42% minmax(0,1fr);grid-template-areas:"controls tools" "controls view"}
  .cam-top{grid-area:tools}.cam-view{grid-area:view}.cam-bottom{grid-area:controls;align-self:end;margin:0}
}""",
     "Quick camera preview, safe areas, mirrored shutter and landscape controls"),
    (r"""<!-- camera -->
<div class="cam" id="cam" hidden>
  <video id="video" playsinline muted autoplay></video>
  <div class="flash" id="flash"></div>
  <div class="cam-msg" id="camMsg" hidden></div>
  <div class="cam-top">
    <button type="button" id="camClose">Close</button>
    <span class="cam-count" id="camCount">0</span>
    <span class="cam-box" id="camBox">BOX 1</span>
    <button type="button" id="torchBtn" hidden>Light</button>
  </div>
  <div class="cam-pace" id="camPace"></div>
  <div class="cam-strip" id="camStrip"></div>
  <div class="cam-bottom">
    <button type="button" class="side" id="newBoxBtn">NEXT BOX</button>
    <button type="button" class="shutter" id="shutter" aria-label="Take photo"></button>
    <button type="button" class="side done" id="camDone">DONE</button>
  </div>
</div>""",
     r"""<!-- camera -->
<div class="cam" id="cam" hidden role="dialog" aria-modal="true" aria-label="Quick camera">
  <div class="cam-top">
    <button type="button" id="camClose" aria-label="Close camera"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button>
    <div>
      <span class="cam-box" id="camBox"></span>
      <span class="cam-count" role="status"><svg class="icon" aria-hidden="true"><use href="#i-photos"/></svg><span id="camCount"></span></span>
      <div class="cam-pace" id="camPace"></div>
    </div>
    <button type="button" id="torchBtn" hidden aria-label="Light" aria-pressed="false"><svg class="icon" aria-hidden="true"><use href="#i-flash"/></svg></button>
  </div>
  <div class="cam-view">
    <video id="video" playsinline muted autoplay></video>
    <div class="flash" id="flash"></div>
    <div class="cam-msg" id="camMsg" role="status" hidden></div>
  </div>
  <div class="cam-bottom">
    <div class="cam-strip" id="camStrip"></div>
    <button type="button" class="side done" id="camDone"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>Done</button>
    <button type="button" class="side" id="newBoxBtn"><svg class="icon" aria-hidden="true"><use href="#i-next"/></svg>Next box</button>
    <button type="button" class="shutter" id="shutter" aria-label="Take photo" disabled><svg class="icon" aria-hidden="true"><use href="#i-camera"/></svg>Take photo</button>
  </div>
</div>""",
     "Camera dialog, status, recent photos and labeled actions"),
    (r"""const CAM = { stream: null, track: null, ic: null, torch: false, split: false, n: 0, queue: Promise.resolve(), target: null, boxNo: 1 };
async function openCamera(targetBoxId) {
  CAM.target = targetBoxId || null; CAM.split = false; CAM.n = 0;
  CAM.boxNo = 1;
  $('#cam').hidden = false; $('#camStrip').innerHTML = ''; $('#camCount').textContent = '0';
  $('#camBox').textContent = targetBoxId ? `BOX #${S.boxes.get(targetBoxId)?.seq || ''}` : 'BOX 1';
  $('#newBoxBtn').hidden = !!targetBoxId;
  const msg = $('#camMsg'); msg.hidden = false; msg.textContent = 'Starting camera…';""",
     r"""const CAM = { stream: null, track: null, ic: null, torch: false, split: false, n: 0, queue: Promise.resolve(), target: null };
function cameraCount(n) {
  CAM.n = n;
  const count = $('#camCount');
  count.textContent = String(n);
  count.setAttribute('aria-label', `${n} photo${n === 1 ? '' : 's'} this session`);
}
async function openCamera(targetBoxId) {
  CAM.target = targetBoxId || null; CAM.split = false;
  $('#cam').hidden = false; $('#camStrip').replaceChildren();
  cameraCount(0); camBoxLabel();
  $('#newBoxBtn').hidden = !!targetBoxId;
  $('#shutter').disabled = true;
  const msg = $('#camMsg'); msg.hidden = false; msg.textContent = 'Starting camera…';""",
     "Share camera count and box updates, reset the shutter while starting"),
    ("    const v = $('#video'); v.srcObject = CAM.stream; await v.play();",
     r"""    const v = $('#video'); v.srcObject = CAM.stream; await v.play();
    $('#shutter').disabled = false;""",
     "Enable capture with the first preview frame"),
    ("  $('#torchBtn').classList.remove('on');",
     "  $('#torchBtn').hidden = true; $('#torchBtn').setAttribute('aria-pressed', 'false');",
     "Clear the light control on close"),
    ('  if (!CAM.stream) return;',
     r"""  if (!CAM.stream || $('#shutter').disabled) return;
  $('#camMsg').hidden = true;""",
     "Keep the preview tap and keyboard in sync with the shutter"),
    (r"""  CAM.n++; $('#camCount').textContent = String(CAM.n);
  const slot = document.createElement('span'); slot.className = 'thumb'; $('#camStrip').append(slot); slot.scrollIntoView({ inline: 'end' });""",
     r"""  cameraCount(CAM.n + 1);
  const slot = document.createElement('span'), strip = $('#camStrip');
  slot.className = 'thumb'; strip.append(slot); strip.scrollLeft = strip.scrollWidth;""",
     "Announce the updated photo count and scroll just the filmstrip"),
    ("    } catch (e) { slot.remove(); CAM.n--; $('#camCount').textContent = String(CAM.n); }",
     r"""    } catch (e) {
      slot.remove(); cameraCount(CAM.n - 1);
      const msg = $('#camMsg');
      msg.textContent = 'A photo may be missing. Check the photos on this box.';
      msg.hidden = false;
    }""",
     "Show a plain warning after a failed shot"),
    ('  openCamera(null); camBoxLabel();',
     '  openCamera(null);',
     "Avoid setting the box twice"),
    ("  try { await CAM.track.applyConstraints({ advanced: [{ torch: CAM.torch }] }); $('#torchBtn').classList.toggle('on', CAM.torch); } catch (e) { CAM.torch = false; }",
     r"""  try { await CAM.track.applyConstraints({ advanced: [{ torch: CAM.torch }] }); } catch (e) { CAM.torch = false; }
  $('#torchBtn').setAttribute('aria-pressed', String(CAM.torch));""",
     "Expose light state to assistive technology"),
    ("document.addEventListener('keydown', e => { if (!$('#cam').hidden && !PC.open && (e.key === ' ' || e.key === 'Enter' || e.key === 'AudioVolumeUp' || e.key === 'AudioVolumeDown')) { e.preventDefault(); shoot(); } });",
     r"""document.addEventListener('keydown', e => {
  if ($('#cam').hidden || PC.open) return;
  const volume = e.key === 'AudioVolumeUp' || e.key === 'AudioVolumeDown';
  // Space and Enter activate the focused camera button normally.
  if (volume || ((e.key === ' ' || e.key === 'Enter') && !e.target.closest?.('#cam button'))) {
    e.preventDefault(); shoot();
  }
});""",
     "Let keyboard users activate camera controls without taking an unintended photo"),
    ('tap + NEXT PHOTO, or “Finish this box” when it’s complete.',
     'add a photo or tap “Finish box”.',
     "phone camera next step"),
    ('Tap “Finish this box” when it’s complete.',
     'Tap “Finish box” when it’s complete.',
     "gallery next step"),
    ('/* ================= rendering ================= */',
     r"""/* ================= rendering ================= */
// Keep the original errors for retry decisions. Display only guidance we control, even for an older saved box.
function issueHint(error, fallback) {
  const msg = String(error?.message || error || '');
  if (/isn’t connected|Wrong access code|Set up the backend/.test(msg)) return 'Open Settings and link this device again.';
  if (/backend address/.test(msg)) return 'Check the address in Settings.';
  if (/No connection|Failed to fetch|NetworkError/.test(msg)) return 'Check your internet connection and try again.';
  if (/is busy/.test(msg)) return 'The service is busy. Try again in a minute.';
  if (/INTAKE_TOKEN|ANTHROPIC_API_KEY|out of credit/.test(msg)) return 'Ask the office to check the service setup.';
  if (/ALREADY LOGGED/.test(msg)) return 'This tracking number is already in the sheet. Check for a duplicate.';
  if (/no longer holds this box|didn’t read back/.test(msg)) return 'Check the sheet first. The row may have changed.';
  if (/tab is full|Not enough empty rows/.test(msg)) return 'Ask the office to add space in the sheet.';
  if (/Too many labels/.test(msg)) return 'Start the printer on the laptop and let the waiting labels finish.';
  if (/Too many link requests/.test(msg)) return 'Wait 10 minutes before requesting another number.';
  if (/locked for 15 minutes/.test(msg)) return 'Wait 15 minutes before linking another device.';
  if (/number isn’t waiting/.test(msg)) return 'Check the six digits or request a new number on the other device.';
  return fallback;
}""",
     "safe recovery hints"),
    ("showProg(''); notice(e.message, true);",
     "showProg(''); notice('Couldn’t sort the photos. ' + issueHint(e, 'Check the waiting photos and try again.'), true);",
     "sort error"),
    ('notice(e.message, true); S.autoSendFails',
     "notice('Send not confirmed. ' + issueHint(e, 'Check the sheet before sending again.'), true); S.autoSendFails",
     "send error"),
    ('notice(`Row ${b.sheetRow} is in the sheet, but its photos didn’t save (${err.message}). Tap “Save photos” at the bottom to try again.`, true);',
     "notice(`Row ${b.sheetRow} is in the sheet, but its photos didn’t save. ${issueHint(err, 'Tap “Save photos” to try again.')}`, true);",
     "photo upload error"),
    ("notice(/Unknown request/.test(e.message) ? 'The backend needs the printing update (v5) first.' : `Label didn’t go to the printer: ${e.message}`, true);",
     "notice('Print not confirmed. ' + issueHint(e, 'Check the printer before trying again.'), true);",
     "print error"),
    ("barMsg(''); notice(e.message, true); }",
     "barMsg(''); notice('Update not confirmed. ' + issueHint(e, 'Check the sheet before trying again.'), true); }",
     "sheet update error"),
    ('${esc(b.readError)}',
     "Couldn’t read this box. ${issueHint(b.readError, 'Check the photos and tap Read again.')}",
     "saved read error"),
    ('st.textContent = first + e.message;',
     "st.textContent = first + 'Connection test failed. ' + issueHint(e, 'Check the address and access code.');",
     "setup error"),
    ('msg(e.message); return;',
     "msg(issueHint(e, 'Couldn’t get a number. Tap Link this device to try again.')); return;",
     "link number error"),
    ('m.textContent = e.message;',
     "m.textContent = issueHint(e, 'Couldn’t link the device. Check the number and try again.');",
     "link approval error"),
    ("await api('setTab', { id: d.id, tab: sel.value }); showDevices(); } catch (e) { box.textContent = e.message;",
     "await api('setTab', { id: d.id, tab: sel.value }); showDevices(); } catch (e) { box.textContent = issueHint(e, 'Tab change not confirmed. Check Linked devices.');",
     "device tab error"),
    ("await api('unlink', { id: d.id }); showDevices(); } catch (e) { box.textContent = e.message;",
     "await api('unlink', { id: d.id }); showDevices(); } catch (e) { box.textContent = issueHint(e, 'Unlink not confirmed. Check Linked devices.');",
     "unlink error"),
    (r"""  } catch (e) { box.textContent = e.message; }
}""",
     r"""  } catch (e) { box.textContent = issueHint(e, 'Couldn’t load the list. Tap Linked devices to try again.'); }
}""",
     "linked devices error"),
    ('class="thumb" data-photo="${esc(id)}"',
     r'''class="thumb" aria-label="View ${p.kind === 'label' ? 'label' : 'inside'} photo" data-photo="${esc(id)}"''',
     "name photo buttons"),
    ("sorting ? 'Sorting…' : 'SORT INTO BOXES & READ'",
     "sorting ? 'Sorting…' : 'Sort into boxes & read'",
     "sorting action"),
    ('<span class="st ${vs}">${esc(st)}</span></button>',
     '<span class="st ${vs}">${esc(st)}</span><svg class="icon" aria-hidden="true"><use href="#i-down"/></svg></button>',
     "box expansion indicator"),
    (r"""  const ph = b.photos.map(id => S.photos.get(id)).filter(Boolean);
  const labels = ph.filter(p => p.kind === 'label'), items = ph.filter(p => p.kind !== 'label');
  h += `<div class="detail">`;
  if (b.readError) h += `<div class="err">Couldn’t read this box. ${issueHint(b.readError, 'Check the photos and tap Read again.')}</div>`;
  if (b.wrongRow) h += `<div class="err">Row ${b.sheetRow} in the sheet is a box from an earlier day, so this box never went into the sheet. <button type="button" class="btn small primary" data-act="resend">Send as a new row</button></div>`;
  if (rs.length && ['check', 'dirty', 'sent'].includes(vs)) h += `<div class="reasons"><b>Check before sending</b><ul>${rs.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  h += `<div class="proof"><div class="thumbs">${labels.map(p => thumbHtml(p.id)).join('') || '<span class="muted">No label photo</span>'}</div>
    <div class="fields">
      <div class="f wide"><label for="cu-${b.id}">Customer</label><input id="cu-${b.id}" data-field="customer" value="${esc(row.customer)}" autocomplete="off"></div>
      <div class="f wide"><label for="tr-${b.id}">Tracking #</label><input id="tr-${b.id}" class="trk" data-field="tracking" value="${esc(row.tracking)}" autocomplete="off"></div>
      <div class="f"><label for="wt-${b.id}">Weight (lb)</label><input id="wt-${b.id}" data-field="weight" value="${esc(row.weight)}" inputmode="decimal" autocomplete="off"></div>
      <div class="f"><label>Invoice</label><button type="button" class="inv ${row.invoice ? 'yes' : 'no'}" data-act="inv">${row.invoice ? 'INVOICE INCLUDED' : 'NO INVOICE'}</button></div>
      <div class="f"><label for="pc-${b.id}">Pieces</label><div class="pcs"><button type="button" class="btn small" data-act="pcs" data-d="-1" aria-label="One piece fewer"${pcsOf(b) <= 1 ? ' disabled' : ''}>−</button><input id="pc-${b.id}" data-field="pieces" type="number" min="1" max="${PCS_MAX}" inputmode="numeric" value="${pcsOf(b)}" autocomplete="off"><button type="button" class="btn small" data-act="pcs" data-d="1" aria-label="One piece more"${pcsOf(b) >= PCS_MAX ? ' disabled' : ''}>+</button></div></div>
      <div class="f wide"><label for="sh-${b.id}">Shipper / origin</label><input id="sh-${b.id}" data-field="shipper" value="${esc(row.shipper)}" autocomplete="off"></div>
      <div class="f wide"><label for="no-${b.id}">Note for Claude</label><input id="no-${b.id}" data-field="note" value="${esc(b.note)}" placeholder="e.g. 10 of the green, 5 of the pink" autocomplete="off" style="text-transform:none"></div>
      <div class="f wide"><label for="co-${b.id}">Contents</label><textarea id="co-${b.id}" data-field="contents" spellcheck="false" rows="${Math.min(14, String(row.contents || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 32)), 0))}">${esc(bulleted(row.contents))}</textarea></div>
    </div></div>`;
  const proof = (b.proof || []).filter(c => c.photos && c.photos.length);
  const allProof = b.proof || [];
  if (allProof.length && joinProof(b, allProof) === row.contents) h += `<div class="lines"><div class="muted">Photo proof — each contents line next to its photos. Tap a line to change it. ${b.noTotals ? '' : 'Fix a count with + / −; '}two lines that are one item: “Same as above”.</div>` +
    allProof.map((c, i) => `<div class="line"><span><textarea class="pl" data-field="proofline" data-i="${i}" data-was="${esc(b.noTotals ? noTotal(c.line) : c.line)}" rows="${Math.min(4, Math.ceil(String(c.line).length / 30) || 1)}" spellcheck="false" enterkeyhint="done" aria-label="Contents line ${i + 1}">${esc(b.noTotals ? noTotal(c.line) : c.line)}</textarea><span class="line-tools">${b.noTotals ? '' : `<button type="button" class="btn small" data-act="lineqty" data-i="${i}" data-d="-1" aria-label="One fewer" ${lineQty(c.line) <= 1 ? 'disabled' : ''}>−</button><button type="button" class="btn small" data-act="lineqty" data-i="${i}" data-d="1" aria-label="One more">+</button>`}${i ? `<button type="button" class="btn small" data-act="linesame" data-i="${i}">Same as above</button>` : ''}</span></span><span class="thumbs">${(c.photos || []).slice(0, 4).map(thumbHtml).join('')}</span></div>`).join('') + (items.some(p => !allProof.some(c => (c.photos || []).includes(p.id))) ? `<div class="thumbs">${items.filter(p => !allProof.some(c => (c.photos || []).includes(p.id))).map(p => thumbHtml(p.id)).join('')}</div>` : '') + `</div>`;
  else if (proof.length) h += `<div class="lines"><div class="muted">Photo proof — each contents line next to its photos</div>` +
    proof.map(c => `<div class="line"><span>${esc(c.line)}</span><span class="thumbs">${c.photos.slice(0, 4).map(thumbHtml).join('')}</span></div>`).join('') + `</div>`;
  else if (items.length) h += `<div class="thumbs">${items.map(p => thumbHtml(p.id)).join('')}</div>`;
  h += `<div class="row-actions">
    <button type="button" class="btn small" data-act="cam">+ Camera</button>
    <button type="button" class="btn small" data-act="reread" ${ph.length ? '' : 'disabled'}>Read again</button>
    <button type="button" class="btn small" data-act="totals">${b.noTotals ? 'Add (TOTAL)' : 'No (TOTAL)'}</button>
    <button type="button" class="btn small" data-act="print" ${row.customer && !S.printing.has(b.id) ? '' : 'disabled'}>${S.printing.has(b.id) ? 'Printing…' : 'Print label'}</button>
    <button type="button" class="btn small" data-act="printn" ${row.customer && !S.printing.has(b.id) ? '' : 'disabled'}>Print 1/N…</button>
    ${vs === 'ready' && !S.busy ? '<button type="button" class="btn small primary" data-act="send1">Send to sheet</button>' : ''}
    ${vs === 'check' ? '<button type="button" class="btn small tape" data-act="ok">Looks good</button>' : ''}
    ${vs === 'dirty' ? '<button type="button" class="btn small tape" data-act="upd">Update sheet row</button>' : ''}
    <button type="button" class="btn small danger" data-act="del">Delete</button></div>`;
  if (S.confirmDel === b.id) h += `<div class="confirm"><span>Delete box #${b.seq} and its ${ph.length} photo${ph.length === 1 ? '' : 's'}?${b.sheetRow ? ' Its row stays in the sheet.' : ''}</span>
    <button type="button" class="btn small danger" data-act="del-yes">Delete</button><button type="button" class="btn small" data-act="del-no">Keep</button></div>`;
  const m = b.read && b.read.ms;
  if (m) h += `<div class="muted">Read in ${(m.total / 1000).toFixed(1)} s after you finished the box${b.read.ahead ? ' (read ahead while shooting)' : ''} — sorting ${((m.sort || 0) / 1000).toFixed(1)} · reading + tracking check ${((m.read || 0) / 1000).toFixed(1)}` +
    ` · ${b.read.escalated ? 'medium, then high (something looked unsure)' : (b.read.effort || 'high') + ' effort'}${b.read.careful ? ' · careful model' : ''}</div>`;
  if (b.sheetRow) h += `<div class="muted">✓ In the sheet at row ${b.sheetRow} · ${b.photosLinked ? 'photos linked in AV–BJ' : (S.linking === b.id || LINK.q.includes(b.id) ? 'saving photos…' : (b.linkError ? 'photos not saved yet — tap “Save photos” below' : 'photos waiting to save'))}.</div>`;
  return h + `</div></article>`;
}
""",
     r"""  const ph = b.photos.map(id => S.photos.get(id)).filter(Boolean);
  const labels = ph.filter(p => p.kind === 'label'), items = ph.filter(p => p.kind !== 'label');
  h += `<div class="detail"><div class="detail-head"><b>Box #${b.seq}</b>
    <button type="button" class="btn small danger" data-act="del">Delete box</button></div>`;
  if (S.confirmDel === b.id) h += `<div class="confirm"><span>Delete box #${b.seq} and its ${ph.length} photo${ph.length === 1 ? '' : 's'}?${b.sheetRow ? ' Its row stays in the sheet.' : ''}</span>
    <button type="button" class="btn small danger" data-act="del-yes">Delete</button><button type="button" class="btn small" data-act="del-no">Keep</button></div>`;
  if (b.readError) h += `<div class="err">Couldn’t read this box. ${issueHint(b.readError, 'Check the photos and tap Read again.')}</div>`;
  if (b.wrongRow) h += `<div class="err">Row ${b.sheetRow} in the sheet is a box from an earlier day, so this box never went into the sheet. <button type="button" class="btn small primary" data-act="resend">Send as a new row</button></div>`;
  if (rs.length && ['check', 'dirty', 'sent'].includes(vs)) h += `<div class="reasons"><b>Check before sending</b><ul>${rs.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  if (b.imported && b.pics?.some(p => !b.picsDone?.includes(p.id))) {
    const message = picsLoading.has(b.id) ? "Loading photos…" : "Some photos are unavailable on this device.";
    h += `<div role="status" class="muted">${message}</div>`;
  }
  h += boxFields(b, labels) + photoProof(b, items) + boxActions(b, vs, ph);
  const m = b.read && b.read.ms;
  if (m) h += `<div class="muted">Read in ${(m.total / 1000).toFixed(1)} s after you finished the box${b.read.ahead ? ' (read ahead while shooting)' : ''} — sorting ${((m.sort || 0) / 1000).toFixed(1)} · reading + tracking check ${((m.read || 0) / 1000).toFixed(1)}` +
    ` · ${b.read.escalated ? 'medium, then high (something looked unsure)' : (b.read.effort || 'high') + ' effort'}${b.read.careful ? ' · careful model' : ''}</div>`;
  if (b.sheetRow) h += `<div class="muted">✓ In the sheet at row ${b.sheetRow} · ${b.photosLinked ? 'photos linked in AV–BJ' : (S.linking === b.id || LINK.q.includes(b.id) ? 'saving photos…' : (b.linkError ? 'photos not saved yet — tap “Save photos” below' : 'photos waiting to save'))}.</div>`;
  return h + `</div></article>`;
}
function boxFields(b, labels) {
  const row = b.row;
  return `<div class="proof"><div class="thumbs">${labels.map(p => thumbHtml(p.id)).join('') || '<span class="muted">No label photo</span>'}</div>
    <div class="fields">
      <div class="f wide"><label for="cu-${b.id}">Customer</label><input id="cu-${b.id}" data-field="customer" value="${esc(row.customer)}" autocomplete="off"></div>
      <div class="f wide"><label for="tr-${b.id}">Tracking #</label><input id="tr-${b.id}" class="trk" data-field="tracking" value="${esc(row.tracking)}" autocomplete="off"></div>
      <div class="f"><label for="wt-${b.id}">Weight (lb)</label><input id="wt-${b.id}" data-field="weight" value="${esc(row.weight)}" inputmode="decimal" autocomplete="off"></div>
      <div class="f"><label>Invoice</label><button type="button" class="inv ${row.invoice ? 'yes' : 'no'}" data-act="inv" aria-pressed="${!!row.invoice}">${row.invoice ? 'INVOICE INCLUDED' : 'NO INVOICE'}</button></div>
      <div class="f wide"><label for="pc-${b.id}">Pieces</label><div class="pcs"><button type="button" class="btn small" data-act="pcs" data-d="-1" aria-label="One piece fewer"${pcsOf(b) <= 1 ? ' disabled' : ''}>−</button><input id="pc-${b.id}" data-field="pieces" type="number" min="1" max="${PCS_MAX}" inputmode="numeric" value="${pcsOf(b)}" autocomplete="off"><button type="button" class="btn small" data-act="pcs" data-d="1" aria-label="One piece more"${pcsOf(b) >= PCS_MAX ? ' disabled' : ''}>+</button></div></div>
      <div class="f wide"><label for="sh-${b.id}">Shipper / origin</label><input id="sh-${b.id}" data-field="shipper" value="${esc(row.shipper)}" autocomplete="off"></div>
      <div class="f wide"><label for="no-${b.id}">Note for Claude</label><input id="no-${b.id}" data-field="note" value="${esc(b.note)}" placeholder="e.g. 10 of the green, 5 of the pink" autocomplete="off" style="text-transform:none"></div>
      <div class="f wide"><label for="co-${b.id}">Contents</label><textarea id="co-${b.id}" data-field="contents" spellcheck="false" rows="${Math.min(14, String(row.contents || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 32)), 0))}">${esc(bulleted(row.contents))}</textarea></div>
    </div></div>`;
}
function photoProof(b, items) {
  const row = b.row, allProof = b.proof || [];
  const proof = allProof.filter(c => c.photos && c.photos.length);
  const assigned = new Set(proof.flatMap(c => c.photos));
  const loose = items.filter(p => !assigned.has(p.id));
  const thumbnails = list => list.length ? `<div class="thumbs">${list.map(p => thumbHtml(p.id)).join('')}</div>` : '';
  if (allProof.length && joinProof(b, allProof) === row.contents) return `<div class="lines"><div class="muted">Photo proof — each contents line next to its photos. Tap a line to change it. ${b.noTotals ? '' : 'Fix a count with + / −; '}two lines that are one item: “Same as above”.</div>` +
    allProof.map((c, i) => `<div class="line"><span><textarea class="pl" data-field="proofline" data-i="${i}" data-was="${esc(b.noTotals ? noTotal(c.line) : c.line)}" rows="${Math.min(4, Math.ceil(String(c.line).length / 30) || 1)}" spellcheck="false" enterkeyhint="done" aria-label="Contents line ${i + 1}">${esc(b.noTotals ? noTotal(c.line) : c.line)}</textarea><span class="line-tools">${b.noTotals ? '' : `<button type="button" class="btn small" data-act="lineqty" data-i="${i}" data-d="-1" aria-label="One fewer" ${lineQty(c.line) <= 1 ? 'disabled' : ''}>−</button><button type="button" class="btn small" data-act="lineqty" data-i="${i}" data-d="1" aria-label="One more">+</button>`}${i ? `<button type="button" class="btn small" data-act="linesame" data-i="${i}">Same as above</button>` : ''}</span></span><span class="thumbs">${(c.photos || []).slice(0, 4).map(thumbHtml).join('')}</span></div>`).join('') + thumbnails(loose) + `</div>`;
  if (proof.length) return `<div class="lines"><div class="muted">Photo proof — each contents line next to its photos</div>` +
    proof.map(c => `<div class="line"><span>${esc(c.line)}</span><span class="thumbs">${c.photos.slice(0, 4).map(thumbHtml).join('')}</span></div>`).join('') + `</div>`;
  return thumbnails(items);
}
function boxActions(b, vs, ph) {
  const canPrint = b.row.customer && !S.printing.has(b.id);
  return `<div class="card-actions">
    <button type="button" class="btn small" data-act="cam">+ Camera</button>
    <button type="button" class="btn small" data-act="reread" ${ph.length ? '' : 'disabled'}>Read again</button>
    <button type="button" class="btn small" data-act="totals">${b.noTotals ? 'Add (TOTAL)' : 'No (TOTAL)'}</button>
    <button type="button" class="btn small" data-act="print" ${canPrint ? '' : 'disabled'}>${S.printing.has(b.id) ? 'Printing…' : 'Print label'}</button>
    <button type="button" class="btn small" data-act="printn" ${canPrint ? '' : 'disabled'}>Print 1/N…</button>
    ${vs === 'ready' && !S.busy ? '<button type="button" class="btn small primary" data-act="send1">Send to sheet</button>' : ''}
    ${vs === 'check' ? '<button type="button" class="btn small tape" data-act="ok">Looks good</button>' : ''}
    ${vs === 'dirty' ? '<button type="button" class="btn small tape" data-act="upd">Update sheet row</button>' : ''}
  </div>`;
}
""",
     "card sections, proof lookup, invoice, piece controls and separate confirmed deletion"),
    ("$('#listTitle').textContent = S.day === TODAY() ? 'Today' : capsDate(S.day);",
     "$('#listTitle').textContent = S.day === TODAY() ? 'Today’s boxes' : capsDate(S.day);",
     "selected list date"),
    ("  $('#emptyList').hidden = list.length > 0;",
     r"""  $('#emptyList').hidden = list.length > 0;
  $('#copyBtn').hidden = !list.length;
  $('#sendBtn').hidden = !list.length && $('#curBar').hidden;
  $('#emptyList strong').textContent = loadingBoxes ? 'Loading boxes…' : S.day === TODAY() ? 'Ready for a new box' : 'No boxes on this day';
  $('#emptyList p').hidden = loadingBoxes || S.day !== TODAY();""",
     "hide unavailable actions on empty days"),
    ('const sentToday = allBoxes().some(b => b.day === S.day && b.sheetRow);',
     r"""const shown = allBoxes().filter(b => b.day === S.day);
  const sentToday = shown.length && shown.every(b => b.sheetRow && !b.wrongRow);""",
     "accurate all-sent state"),
    ("  $('#curBar').hidden = !b || !b.photos.length || !!b.sheetRow;   // a box already in the sheet is no longer in progress",
     r"""  const active = !!(b && b.photos.length && !b.sheetRow);
  $('#curBar').hidden = $('#current').hidden = !active;
  $('.start').classList.toggle('active', active);""",
     "in-progress actions follow the current box"),
    ('S.day = e.target.value; render(); syncDay();',
     "S.day = e.target.value; $('#syncInfo').textContent = ''; $('#copyFallback').hidden = true; barMsg(''); render(); syncDay();",
     "clear stale copied rows on day change"),
    ("$('#lbTools').hidden = !b;",
     r"""$('#lbTools').hidden = $('#lbDel').hidden = !b;
  $('#lbImg').setAttribute('aria-pressed', 'false');""",
     "reset zoom and hide unavailable photo actions"),
    ("$('#lbImg').addEventListener('click', () => $('#lbScroll').classList.toggle('zoom'));",
     r"""$('#lbImg').addEventListener('click', e => {
  const zoom = $('#lbScroll').classList.toggle('zoom');
  e.currentTarget.setAttribute('aria-pressed', String(zoom));
});""",
     "expose zoom state"),
    (r"""$('#lbDel').addEventListener('click', async () => {
  if (!S.lb || !S.lb.box) return;""",
     r"""$('#lbDel').addEventListener('click', async () => {
  if (!S.lb || !S.lb.box || !await confirmRemoval('Remove this photo from the box?')) return;""",
     "confirm photo removal"),
    ("$('#setSharp').checked = S.sharp; $('#setAutoSort').checked = S.autoSort;",
     "$('#setSharp').checked = S.sharp;",
     "remove ineffective sort switch"),
    ("$('#settings').hidden = false; storageInfo();",
     r"""$('#settings').hidden = false; storageInfo();
  $('.sheet-in').scrollTop = 0;
  if (!S.cfg.token) $('#deviceTitle').scrollIntoView({ block: 'start' });""",
     "open setup at connection when unlinked"),
    (r"""$('#setAutoSort').addEventListener('change', e => { S.autoSort = e.target.checked; ls.set('autoSort', S.autoSort ? '1' : '0'); });
$('#setAutoSend').addEventListener('change', e => { S.autoSend = e.target.checked; ls.set('autoSend', S.autoSend ? '1' : '0'); if (S.autoSend) autoSend(); });
""",
     r"""$('#setAutoSend').addEventListener('change', e => { S.autoSend = e.target.checked; ls.set('autoSend', S.autoSend ? '1' : '0'); if (S.autoSend) autoSend(); });
""",
     "remove dead sort listener"),
    ("$('#purgeBtn').addEventListener('click', async () => {",
     r"""$('#purgeBtn').addEventListener('click', async () => {
  if (!await confirmRemoval('Remove photos older than 7 days from this device? Only photos saved to Drive will be removed.')) return;""",
     "confirm device cleanup"),
    ('/* ================= boot ================= */',
     r"""/* Keep the last field clear of the dock, including the safe area and long duplicate warnings. */
const dock = $('.bar');
function sizeDock() {
  document.documentElement.style.setProperty('--dock', dock.offsetHeight + 'px');
}
if (window.ResizeObserver) new ResizeObserver(sizeDock).observe(dock);
else window.addEventListener('resize', sizeDock);
sizeDock();

const leftHand = $('#setLeft');
function applyHand(left) {
  leftHand.checked = left;
  document.body.classList.toggle('left-handed', left);
}
applyHand(ls.get('leftHanded') === '1');
leftHand.addEventListener('change', () => {
  applyHand(leftHand.checked);
  ls.set('leftHanded', leftHand.checked ? '1' : '0');
});

// Keep file selection inside the key gesture, just as for a tap.
document.addEventListener('keydown', e => {
  if ((e.key === ' ' || e.key === 'Enter') && e.target.matches?.('label[role=button],#lbImg')) {
    e.preventDefault();
    if (!e.repeat) e.target.click();
  }
});

// Keep the confirmation above the viewer or Settings and default to keeping the photos.
function confirmRemoval(question) {
  const prompt = $('#removePrompt');
  $('#removeTitle').textContent = question;
  prompt.hidden = false;
  return new Promise(resolve => {
    function answer(confirmed) {
      prompt.hidden = true;
      resolve(confirmed);
    }
    $('#removeKeep').onclick = () => answer(false);
    $('#removeGo').onclick = () => answer(true);
  });
}

// A piece prompt can also sit above Quick cam. Leave its preview running under the sheet.
const dialogs = [...document.querySelectorAll('[role=dialog]')];
const layers = [$('.wrap'), dock, ...dialogs];
const returnTo = new Map();
let topDialog;
function syncDialogs() {
  const next = dialogs.filter(d => !d.hidden).pop();
  if (topDialog === next) return;
  const previous = topDialog;
  topDialog = next;
  for (const el of layers) el.inert = !!next && el !== next;
  document.body.style.overflow = next ? 'hidden' : '';
  const back = returnTo.get(previous);
  if (previous?.hidden) returnTo.delete(previous);
  if (next && !returnTo.has(next)) {
    returnTo.set(next, previous?.hidden ? back : lastControl);
    if (!next.contains(document.activeElement)) {
      next.tabIndex = -1;
      next.focus({ preventScroll: true });
    }
  } else if (back?.isConnected) back.focus({ preventScroll: true });
}
let lastControl;
document.addEventListener('focusin', e => {
  if (e.target.closest('[role=dialog]') === (topDialog || null)) lastControl = e.target;
});
const dialogChanges = new MutationObserver(syncDialogs);
for (const d of dialogs) dialogChanges.observe(d, { attributes: true, attributeFilter: ['hidden'] });
document.addEventListener('keydown', e => {
  if (!topDialog || e.defaultPrevented) return;
  if (e.key === 'Escape') {
    const close = { settings: '#setBack', cam: '#camClose', lb: '#lbClose', removePrompt: '#removeKeep' }[topDialog.id];
    if (close) $(close).click();
  }
  if (e.key !== 'Tab') return;
  const stops = [...topDialog.querySelectorAll('input,select,button,[tabindex="0"]')]
    .filter(el => !el.disabled && el.getClientRects().length);
  const first = stops[0], last = stops[stops.length - 1];
  if (e.shiftKey ? document.activeElement === first || document.activeElement === topDialog : document.activeElement === last) {
    e.preventDefault();
    (e.shiftKey ? last : first)?.focus();
  }
});

/* ================= boot ================= */""",
     "dock height, handedness, keyboard activation and modal focus"),
    ('function renderList() {',
     r"""let loadingBoxes = true;
function renderList() {""",
     "announce local loading"),
    (r"""  render();
  paceBoot();""",
     r"""  loadingBoxes = false;
  render();
  paceBoot();""",
     "show the empty-day hint after storage opens"),
    (r"""  } catch (e) { /* no connection or an older backend: the device's own boxes still work */ }
  finally { syncBusy = false; }""",
     r"""    if (day === S.day) $('#syncInfo').textContent = '';
  } catch (e) {
    if (day === S.day) $('#syncInfo').textContent = 'Showing boxes on this device. Couldn’t refresh from the sheet.';
  } finally { syncBusy = false; }""",
     "show stale sheet status"),
    ('  finally { picsLoading.delete(b.id); }',
     r"""  finally {
    picsLoading.delete(b.id);
    if (S.expanded.has(b.id) && S.day === b.day) renderList();
  }""",
     "refresh imported photo status"),
    ('      el = fresh; sig.set(b.id, html);',
     r"""      else if (el && focus === el.querySelector('.card-top')) fresh.querySelector('.card-top').focus({ preventScroll: true });
      el = fresh; sig.set(b.id, html);""",
     "retain keyboard focus on box expansion"),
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
    for old, new, what in FAST + READ + WARM + PROOF + BULLETS + ANDROID + POLISH:
        html = sub_once(html, old, new, what)
    left = [s for s in COPY_ONLY if s in html and s not in src]
    if left:
        sys.exit(f"make_v39_main: the page would carry the old version's copy's {left}; only its piece count belongs here")
    if SHARED_FIXED_RE.findall(html) != SHARED_FIXED_RE.findall(src):
        sys.exit("make_v39_main: the piece count names what the web origin shares; v39's storage must stay as it was")
    (out / "index.html").write_text(html, encoding="utf-8", newline="\n")
    for f in ("sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"):   # exactly 258f790's
        (out / f).write_bytes(git_show(f))
    print(f"v39 ({REV}) with the piece count, fast labels, read while shooting, keep warm, Photo proof in step, Android send hook and thumb layout written to {out}")


if __name__ == "__main__":
    main()
