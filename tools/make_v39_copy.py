"""Build the old app (v39, as live until Dec 8 2026) as its own copy that runs beside the current app: Settings → "Open
old version (v39)" opens it, so a worker can go back to v39 and keep working on the real sheet (owner, Dec 8 2026).

The copy is served from v39/ under the app (https://mikeb101026.github.io/intake/v39/), the same web origin as the
current app and the TEST app, so the build keeps everything that origin shares apart under one copy id (ID,
"intake-v39"):
  - its IndexedDB database (boxes and photos) is ID, not "intake": its box list is its own, and the old code never reads
    or changes the current app's boxes
  - localStorage keys get the prefix "ID:"; only the backend address and the access code are read from the current
    app's when the copy has none of its own, so a phone that is set up opens the old version set up
  - its offline cache is "ID-copy-1" and its service worker clears only its own old caches (v39's cleared every other
    cache of the origin, the current app's and the TEST app's too); the current app's clears only "intake-v<n>" ones
  - a bar on top says it is the old version, with a link back to the current app (../)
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


def shim(own, parent):
    return """'use strict';
/* OLD VERSION COPY (tools/make_v39_copy.py): this copy shares its web address with the current app, so every saved
   setting is kept under its own prefix; the backend address and access code are the current app's until it has its own. */
const localStorage = (() => {
  const P = '""" + own + """:', PARENT = '""" + parent + """', SHARED = ['backendUrl', 'backendToken'];
  const S = () => window.localStorage;
  const keys = () => { const out = []; const s = S(); for (let j = 0; j < s.length; j++) { const k = s.key(j); if (k && k.startsWith(P)) out.push(k.slice(P.length)); } return out; };
  return {
    getItem: k => { const v = S().getItem(P + k); return v == null && SHARED.includes(k) ? S().getItem(PARENT + k) : v; },
    setItem: (k, v) => S().setItem(P + k, v), removeItem: k => S().removeItem(P + k),
    key: i => keys()[i] ?? null, get length() { return keys().length; },
  };
})();"""


def bar(colour, text):
    return ('<div class="wrap">\n  <div id="oldVersionBar" style="margin:8px 0 0;padding:8px 12px;border-radius:8px;background:'
            + colour + ';color:#fff;font:600 15px/1.35 var(--f-body);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center">'
            '<span>' + text + '</span><a href="../" style="color:#fff;font-weight:700;padding:4px 0">← Back to the new version</a></div>')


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
    if a.test and a.backend in old.group(0):
        sys.exit("make_v39_copy: the TEST address equals the live one")
    if not a.test and old.group(0) != cur.group(0):
        sys.exit("make_v39_copy: the old app's built-in backend is not the current app's; check which one the copy should use")
    html = sub_once(html, "(function () {\n'use strict';", "(function () {\n" + shim(own, parent), "script start")
    html = sub_once(html, "indexedDB.open('intake', 1)", f"indexedDB.open('{own}', 1)", "IndexedDB name")
    if a.test:
        html = sub_once(html, "<title>700 Islands Intake", "<title>TEST · OLD v39 · 700 Islands Intake", "title")
        html = sub_once(html, 'name="theme-color" content="#15191B"', 'name="theme-color" content="#8A1C17"', "theme colour")
        html = sub_once(html, '<div class="wrap">', bar("#8A1C17", "TEST APP · OLD VERSION (v39) · boxes go to the TEST LOG"), "page wrapper")
        html = sub_once(html, old.group(0), f"const DEFAULT_BACKEND = '{a.backend}';   // TEST backend only", "built-in backend")
    else:
        html = sub_once(html, "<title>700 Islands Intake", "<title>OLD v39 · 700 Islands Intake", "title")
        html = sub_once(html, 'name="theme-color" content="#15191B"', 'name="theme-color" content="#6B4A12"', "theme colour")
        html = sub_once(html, '<div class="wrap">', bar("#6B4A12", "OLD VERSION (v39) · its own box list on this phone"), "page wrapper")
    (out / "index.html").write_text(html, encoding="utf-8", newline="\n")

    sw = git_show("sw.js").decode("utf-8").replace("\r\n", "\n")
    sw = sub_once(sw, "const CACHE = 'intake-v39';", f"const CACHE = '{own}-copy-1';", "cache name")
    sw = sub_once(sw, "keys.filter(k => k !== CACHE)",
                  "keys.filter(k => k !== CACHE && k.replace(/\\d+$/, '') === CACHE.replace(/\\d+$/, ''))",
                  "cache clean-up (its own old caches only)")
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
