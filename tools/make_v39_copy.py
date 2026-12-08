"""Build the old app (v39, as live until Dec 8 2026) as its own copy that runs beside the current app: Settings → "Open
old version (v39)" opens it, so a worker can go back to v39 and keep working on the real sheet (owner, Dec 8 2026).

The copy is served from v39/ under the app (https://mikeb101026.github.io/intake/v39/), the same web origin as the
current app and the TEST app, so the build keeps everything that origin shares apart under one copy id (ID,
"intake-v39"):
  - its IndexedDB database (boxes and photos) is ID, not "intake": its box list is its own, and the old code never reads
    or changes the current app's boxes
  - localStorage keys get the prefix "ID:"; the backend address, the access code and the settings that mean the same in
    both apps (SHARED) are read from the current app's until the copy saves its own, so a phone that is set up opens
    the old version set up, with the worker's settings (auto-send, auto-print…); every write stays the copy's
  - its offline cache is "ID-copy-1" and its service worker clears only its own old caches (v39's cleared every other
    cache of the origin, the current app's and the TEST app's too) and opens offline from its own cache only; the
    current app's clears only "intake-v<n>" ones and leaves the copy's address to the copy's worker
  - a bar in its sticky header says it is the old version, with "Back to the new version" (../): never while a box is
    sent, read or its photos saved, and a first tap names the boxes that stay behind (the new version can't see them):
    a second tap within 10 s goes back, unless other boxes would stay behind
  - installing it from the browser installs the current app (its manifest link is the current app's)
  - it shares the phone's access code with the current app, so the backend sees one device: it never takes over a row
    that carries another box's code (its three ways of taking a sent box's row: syncDay's and planSend's lookups of a
    lost send, and the operator's "mark as sent" on a repeat, not offered for such a row)
The built-in backend is the current app's (the copy's is checked to be the same), or with --test the TEST backend:
--test builds the TEST app's copy (ID "intake-test-v39", the TEST app's address and code, a red TEST bar).

Usage: python tools/make_v39_copy.py OUT_DIR [--test --backend https://script.google.com/macros/s/…/exec]
Every replacement must match exactly once, or the build stops (so a changed source never builds silently wrong).
"""
import argparse, pathlib, re, subprocess, sys

SRC = pathlib.Path(__file__).resolve().parent.parent
REV = "258f790"              # app v39 as live until Dec 8 2026 (its index.html, sw.js, manifest and icons are 3f893b5's)
BACKEND_RE = re.compile(r"const DEFAULT_BACKEND = '[^']*';")
# What the web origin shares, named by a fixed text: the one IndexedDB name below is replaced, anything else stops the build.
SHARED_FIXED_RE = re.compile(r"""(?:indexedDB\.(?:open|deleteDatabase)|locks\.request|BroadcastChannel|"""
                             r"""sessionStorage\.(?:getItem|setItem|removeItem)|caches\.(?:open|delete|has))\(\s*['"`]"""
                             r"""|(?:window|self|globalThis)\.(?:localStorage|sessionStorage)""")


# Settings that mean the same in both apps (checked in both: S = {...} and Settings): read from the current app's until
# the copy saves its own.
SHARED = ['backendUrl', 'backendToken', 'autoSend', 'autoPrint', 'autoPrintN', 'autoSort', 'sharp2', 'alwaysHigh', 'noTotals']


def shim(own, parent):
    return """'use strict';
/* OLD VERSION COPY (tools/make_v39_copy.py): this copy shares its web address with the current app, so every saved
   setting is kept under its own prefix; the backend address, access code and settings are the current app's until it
   saves its own. */
const localStorage = (() => {
  const P = '""" + own + """:', PARENT = '""" + parent + """', SHARED = [""" + ", ".join(f"'{k}'" for k in SHARED) + """];
  const S = () => window.localStorage;
  const keys = () => { const out = []; const s = S(); for (let j = 0; j < s.length; j++) { const k = s.key(j); if (k && k.startsWith(P)) out.push(k.slice(P.length)); } return out; };
  return {
    getItem: k => { const v = S().getItem(P + k); return v == null && SHARED.includes(k) ? S().getItem(PARENT + k) : v; },
    setItem: (k, v) => S().setItem(P + k, v), removeItem: k => S().removeItem(P + k),
    key: i => keys()[i] ?? null, get length() { return keys().length; },
  };
})();
/* Back to the new version (owner, Dec 8 2026): never while a box is sent, read or its photos saved (it would be cut off).
   Boxes not (all) in the sheet stay here, and the new version can't see them: the first tap names them, and a second
   tap goes back only while that message shows (10 s) and names the same boxes; else they are named again. */
let oldBackT = 0, oldSaves = 0;                             // photos being saved into this phone (phone camera, gallery, app camera)
const oldSaving = f => async (...a) => { oldSaves++; try { return await f(...a); } finally { oldSaves--; } };
document.getElementById('oldBack').addEventListener('click', () => {
  const m = document.getElementById('oldBackMsg'), say = t => { m.textContent = t; m.hidden = !t; clearTimeout(oldBackT); if (t) oldBackT = setTimeout(() => { say(''); delete m.dataset.sure; }, 10000); };
  try {
    if (oldSaves) return say('Still saving photos: go back when that is done.');
    if (S.busy || S.sending.size || S.printing.size || LINK.running || S.linking || S.active.size || S.readQ.length || S.sortP.size || sorting)
      return say('Still sending, reading or saving photos: go back when that is done.');
    const ids = allBoxes().filter(b => (b.photos.length && (!b.sheetRow || !b.photosLinked)) || isDirty(b)).map(b => b.id).concat(pendingPhotos().length ? ['(photos in no box)'] : []), n = ids.length, key = ids.sort().join(' ');
    if (n && m.dataset.sure !== key) {
      m.dataset.sure = key;
      return say(`${n} box${n === 1 ? ' in the old version isn’t' : 'es in the old version aren’t'} in the sheet yet. ${n === 1 ? 'It stays' : 'They stay'} here; the new version can’t see ${n === 1 ? 'it' : 'them'}. Tap again to go back anyway.`);
    }
  } catch (e) { /* the old app didn't start: nothing of it runs, so nothing is cut off */ }
  location.replace('../');                                   // no step back into the old version: Back doesn't bounce
});"""


def bar(colour, text):
    # the first row of v39's sticky header (it stays on screen), compact
    return ('<header class="top">\n    <div id="oldVersionBar" style="order:-1;flex:0 0 100%;min-width:0;padding:3px 3px 3px 10px;border-radius:6px;'
            'background:' + colour + ';color:#fff;font:600 13px/1.3 var(--f-body);display:flex;flex-wrap:wrap;gap:3px 8px;align-items:center">'
            '<span style="flex:1;min-width:0">' + text + '</span>'
            '<button type="button" id="oldBack" style="min-height:32px;border:1px solid rgba(255,255,255,.75);border-radius:5px;background:none;'
            'color:#fff;font:700 13px/1.2 var(--f-body);padding:4px 8px">← Back to the new version</button>'
            '<span id="oldBackMsg" aria-live="polite" style="flex:0 0 calc(100% - 7px);margin-bottom:3px;padding:6px 8px;border-radius:5px;'
            'background:var(--bad-bg);color:var(--bad-ink)" hidden></span></div>')


def sub_once(text, old, new, what):
    n = text.count(old)
    if n != 1:
        sys.exit(f"make_v39_copy: expected exactly one {what!r}, found {n}; the source changed, update this script")
    return text.replace(old, new)


def git_show(path):
    r = subprocess.run(["git", "-C", str(SRC), "show", f"{REV}:{path}"], capture_output=True)
    if r.returncode:
        sys.exit(f"make_v39_copy: git show {REV}:{path} failed: {r.stderr.decode(errors='replace').strip()}")
    return r.stdout


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--test", action="store_true", help="the TEST app's copy (needs --backend)")
    ap.add_argument("--backend", default="", help="TEST backend /exec address (only with --test)")
    a = ap.parse_args()
    if a.test != bool(a.backend):
        sys.exit("make_v39_copy: --test and --backend go together (the live copy keeps the current app's backend)")
    if a.backend and not re.fullmatch(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", a.backend):
        sys.exit("make_v39_copy: --backend must be a script.google.com …/exec address")
    own, parent = ("intake-test-v39", "intake-test:") if a.test else ("intake-v39", "")
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    html = git_show("index.html").decode("utf-8").replace("\r\n", "\n")
    fixed = SHARED_FIXED_RE.findall(html)
    if fixed != ["indexedDB.open('"]:
        sys.exit(f"make_v39_copy: the old app names what the web origin shares by a fixed text ({fixed}); only its "
                 "IndexedDB name is renamed, the copy would share the rest with the current app")
    old = BACKEND_RE.search(html)
    cur = BACKEND_RE.search((SRC / "index.html").read_text(encoding="utf-8"))
    if not old or not cur:
        sys.exit("make_v39_copy: could not find DEFAULT_BACKEND in the old app or the current one")
    if a.test and (a.backend in old.group(0) or a.backend in cur.group(0)):
        sys.exit("make_v39_copy: the TEST address equals the live one (the old app's or the current app's)")
    if not a.test and old.group(0) != cur.group(0):
        sys.exit("make_v39_copy: the old app's built-in backend is not the current app's; check which one the copy should use")
    html = sub_once(html, "(function () {\n'use strict';", "(function () {\n" + shim(own, parent), "script start")
    html = sub_once(html, "indexedDB.open('intake', 1)", f"indexedDB.open('{own}', 1)", "IndexedDB name")
    html = sub_once(html, '<link rel="manifest" href="manifest.webmanifest">', '<link rel="manifest" href="../manifest.webmanifest">',
                    "manifest link (installing it installs the current app)")
    # One access code with the current app: the backend can't tell their rows apart, so a row's box code decides (backend
    # v11's dayRows gives every app each row's code, bid "<box id>.<device>", '' for none; no bid without box codes).
    html = sub_once(html, "const own = t && allBoxes().find(b => !b.sheetRow && b.day === day && b.sendTry && trkId(b.row.tracking) === t);",
                    "const own = t && allBoxes().find(b => !b.sheetRow && b.day === day && b.sendTry && trkId(b.row.tracking) === t && (!r.bid || String(r.bid).split('.')[0] === b.id));   // (copy: a row with another box's code is that box's)",
                    "syncDay's own row of a lost send")
    html = sub_once(html, "try { dayRowSet.set(day, new Set(((await api('dayRows', { day })).rows || []).map(r => +r.row))); } catch (e) { dayRowSet.set(day, new Set()); }",
                    "try { dayRowSet.set(day, new Map(((await api('dayRows', { day })).rows || []).map(r => [+r.row, String(r.bid || '').split('.')[0]]))); } catch (e) { dayRowSet.set(day, new Map()); }   // (copy: row -> its code's box, '' none)",
                    "planSend's rows of the day")
    html = sub_once(html, "const own = dupes.filter(d => isOwnLostRow(d.b, d.row) && dayRowSet.get(d.b.day).has(+d.row));",
                    "const own = dupes.filter(d => isOwnLostRow(d.b, d.row) && dayRowSet.get(d.b.day).has(+d.row) && ['', d.b.id].includes(dayRowSet.get(d.b.day).get(+d.row)));",
                    "planSend's own row of a lost send")
    # The operator's "mark as sent" on a repeat (renderPlan → adoptRows → its photos saved over the row's): not for a row
    # with another box's code (v11's append answer names it in dupeInfo, on any day; else the day's rows above).
    html = sub_once(html, "    let hits;\n", "    let hits, dupeInfo = {};\n", "planSend's repeats")
    html = sub_once(html, "      hits = r.dupes;\n", "      hits = r.dupes; dupeInfo = r.dupeInfo || {};\n", "planSend's repeats from the append answer")
    html = sub_once(html, "    if (own.length) {\n      await adoptRows(own);",
                    "    for (const d of dupes) { const c = String((dupeInfo[d.b.row.tracking] || {}).bid || '').split('.')[0] || dayRowSet.get(d.b.day).get(+d.row); if (c && c !== d.b.id) d.foreign = true; }   // (copy: another box's row)\n"
                    "    if (own.length) {\n      await adoptRows(own);", "planSend's repeats with another box's code")
    html = sub_once(html, "    `<div class=\"muted\" style=\"margin-top:6px\">Sent before and the app just didn’t hear back? Tap “Mark as sent” — nothing is written again.</div>` +\n",
                    "    (dupes.some(d => !d.foreign) ? `<div class=\"muted\" style=\"margin-top:6px\">Sent before and the app just didn’t hear back? Tap “Mark as sent” — nothing is written again.</div>` : '') +\n"
                    "    dupes.filter(d => d.foreign).map(d => `<div style=\"margin-top:6px\">Row ${d.row} carries another box’s code (sent from the new version?): #${d.b.seq} can’t be marked as sent.</div>`).join('') +\n",
                    "the repeat's note")
    html = sub_once(html, "dupes.map((d, i) => `<button type=\"button\" class=\"btn small primary\" data-adopt=\"${i}\">",
                    "dupes.map((d, i) => d.foreign ? '' : `<button type=\"button\" class=\"btn small primary\" data-adopt=\"${i}\">", "the mark as sent buttons")
    html = sub_once(html, "const d = dupes[+btn.dataset.adopt]; if (!d) return;", "const d = dupes[+btn.dataset.adopt]; if (!d || d.foreign) return;", "mark as sent")
    # Photos on their way into this phone (none of v39's busy flags shows them): Back waits for them (oldSaves, above).
    html = sub_once(html, "$('#nativeCam').addEventListener('change', async e => {", "$('#nativeCam').addEventListener('change', oldSaving(async e => {", "phone camera photos")
    html = sub_once(html, "  render();\n});\n\n/* ================= native Android app bridge", "  render();\n}));\n\n/* ================= native Android app bridge", "phone camera photos' end")
    html = sub_once(html, "$('#pickAll').addEventListener('change', async e => {", "$('#pickAll').addEventListener('change', oldSaving(async e => {", "gallery photos")
    html = sub_once(html, "  render();\n});\n\n/* ================= sorting into boxes", "  render();\n}));\n\n/* ================= sorting into boxes", "gallery photos' end")
    html = sub_once(html, "  nativeQ = nativeQ.then(async () => {\n    try {\n      const r = await fetch(url, { cache: 'no-store' });",
                    "  oldSaves++;\n  nativeQ = nativeQ.then(async () => {\n    try {\n      const r = await fetch(url, { cache: 'no-store' });", "app camera photos")
    html = sub_once(html, "    } catch (e) { notice('A photo from the camera couldn’t be saved. Take it again.', true); }\n  });",
                    "    } catch (e) { notice('A photo from the camera couldn’t be saved. Take it again.', true); } finally { oldSaves--; }\n  });", "app camera photos' end")
    if a.test:
        html = sub_once(html, "<title>700 Islands Intake", "<title>TEST · OLD v39 · 700 Islands Intake", "title")
        html = sub_once(html, 'name="theme-color" content="#15191B"', 'name="theme-color" content="#8A1C17"', "theme colour")
        html = sub_once(html, '<header class="top">', bar("#8A1C17", "TEST APP · OLD VERSION (v39) · boxes go to the TEST LOG"), "sticky header")
        html = sub_once(html, old.group(0), f"const DEFAULT_BACKEND = '{a.backend}';   // TEST backend only", "built-in backend")
    else:
        html = sub_once(html, "<title>700 Islands Intake", "<title>OLD v39 · 700 Islands Intake", "title")
        html = sub_once(html, 'name="theme-color" content="#15191B"', 'name="theme-color" content="#6B4A12"', "theme colour")
        html = sub_once(html, '<header class="top">', bar("#6B4A12", "OLD VERSION (v39) · its own box list on this phone"), "sticky header")
    (out / "index.html").write_text(html, encoding="utf-8", newline="\n")

    sw = git_show("sw.js").decode("utf-8").replace("\r\n", "\n")
    sw = sub_once(sw, "const CACHE = 'intake-v39';", f"const CACHE = '{own}-copy-1';", "cache name")
    sw = sub_once(sw, "keys.filter(k => k !== CACHE)",
                  "keys.filter(k => k !== CACHE && k.replace(/\\d+$/, '') === CACHE.replace(/\\d+$/, ''))",
                  "cache clean-up (its own old caches only)")
    sw = sub_once(sw, ".catch(() => caches.match(req).then(r => r || caches.match('./index.html')))",
                  ".catch(() => caches.open(CACHE).then(c => c.match(req).then(r => r || c.match('./index.html'))))",
                  "offline copy (from its own cache only)")
    (out / "sw.js").write_text(sw, encoding="utf-8", newline="\n")

    man = git_show("manifest.webmanifest").decode("utf-8").replace("\r\n", "\n")
    if a.test:
        man = sub_once(man, '"name": "700 Islands Intake"', '"name": "TEST 700 Islands Intake (old v39)"', "manifest name")
        man = sub_once(man, '"short_name": "Intake"', '"short_name": "Intake v39 TEST"', "manifest short name")
        man = man.replace('"#15191B"', '"#8A1C17"')
    else:
        man = sub_once(man, '"name": "700 Islands Intake"', '"name": "700 Islands Intake (old v39)"', "manifest name")
        man = sub_once(man, '"short_name": "Intake"', '"short_name": "Intake v39"', "manifest short name")
        man = man.replace('"#15191B"', '"#6B4A12"')
    (out / "manifest.webmanifest").write_text(man, encoding="utf-8", newline="\n")

    for icon in ("icon-192.png", "icon-512.png"):
        (out / icon).write_bytes(git_show(icon))
    print(f"old version copy ({own}) of {REV} written to {out} (backend: {'TEST ' + a.backend if a.test else 'the current app'})")


if __name__ == "__main__":
    main()
