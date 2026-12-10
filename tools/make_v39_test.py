"""The TEST build of the live app v39 (tools/make_v39_main.py), for https://mikeb101026.github.io/intake-test/ (owner,
10 DEC 2026: "Review then push to test server"). The TEST app shares its web origin with the live app, so this build
keeps apart everything that origin shares, the same way tools/make_v39_copy.py --test does for the old version's copy:
  - localStorage keys get the prefix "intake-test-v39main:"; the backend address, access code and settings are the TEST
    app's ("intake-test:") until this build saves its own, never the live app's (unprefixed)
  - its own IndexedDB "intake-test-v39main" (boxes and photos): never the live app's "intake" nor the TEST app's
  - its own offline cache "intake-test-v39main-1"; its service worker clears only its own old caches and the TEST app's
    ("intake-test-v…"), never the live app's, and answers offline from its own cache only
  - the built-in backend address is the TEST backend (--backend; the build stops on the live one)
  - marked TEST: a red bar in the sticky header, the tab title, the theme colour, the home-screen name

Usage: python tools/make_v39_test.py OUT_DIR --backend https://script.google.com/macros/s/…/exec
"""
import argparse, pathlib, re, subprocess, sys, tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from make_v39_copy import BACKEND_RE, SHARED, SHARED_FIXED_RE, bar, sub_once   # noqa: E402

OWN, PARENT = "intake-test-v39main", "intake-test:"
SHIM = """'use strict';
/* TEST BUILD (tools/make_v39_test.py): this app shares its web address with the live app, so every saved setting is kept
   under its own prefix; the backend address, access code and settings are the TEST app's until it saves its own. */
const localStorage = (() => {
  const P = '""" + OWN + """:', PARENT = '""" + PARENT + """', SHARED = [""" + ", ".join(f"'{k}'" for k in SHARED + ["autoPrint2", "askPieces"]) + """];
  const S = () => window.localStorage;
  const keys = () => { const out = []; const s = S(); for (let j = 0; j < s.length; j++) { const k = s.key(j); if (k && k.startsWith(P)) out.push(k.slice(P.length)); } return out; };
  return {
    getItem: k => { const v = S().getItem(P + k); return v == null && SHARED.includes(k) ? S().getItem(PARENT + k) : v; },
    setItem: (k, v) => S().setItem(P + k, v), removeItem: k => S().removeItem(P + k),
    key: i => keys()[i] ?? null, get length() { return keys().length; },
  };
})();"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--backend", required=True, help="TEST backend /exec address")
    a = ap.parse_args()
    if not re.fullmatch(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", a.backend):
        sys.exit("make_v39_test: --backend must be a script.google.com …/exec address")
    with tempfile.TemporaryDirectory() as tmp:
        r = subprocess.run([sys.executable, str(pathlib.Path(__file__).with_name("make_v39_main.py")), tmp], capture_output=True, text=True)
        if r.returncode:
            sys.exit("make_v39_test: make_v39_main.py failed: " + (r.stderr or r.stdout))
        t = pathlib.Path(tmp)
        html, sw, man = ((t / f).read_text(encoding="utf-8") for f in ("index.html", "sw.js", "manifest.webmanifest"))
        icons = {f: (t / f).read_bytes() for f in ("icon-192.png", "icon-512.png")}
    live = BACKEND_RE.search(html)
    if not live or a.backend in live.group(0):
        sys.exit("make_v39_test: no built-in backend found, or the TEST address is the live one")
    if SHARED_FIXED_RE.findall(html) != ["indexedDB.open('"]:
        sys.exit("make_v39_test: the app names what the web origin shares by a fixed text beyond its IndexedDB name")
    html = sub_once(html, "(function () {\n'use strict';", "(function () {\n" + SHIM, "script start")
    html = sub_once(html, "indexedDB.open('intake', 1)", f"indexedDB.open('{OWN}', 1)", "IndexedDB name")
    html = sub_once(html, "<title>700 Islands Intake", "<title>TEST · v39 · 700 Islands Intake", "title")
    html = sub_once(html, 'name="theme-color" content="#15191B"', 'name="theme-color" content="#8A1C17"', "theme colour")
    html = sub_once(html, '<header class="top">', bar("#8A1C17", "TEST APP (v39) · boxes go to the TEST LOG, not the live log").replace(
        '<button type="button" id="oldBack"', '<button type="button" id="oldBack" hidden').replace('id="oldVersionBar"', 'id="testBar"'), "sticky header")
    html = sub_once(html, live.group(0), f"const DEFAULT_BACKEND = '{a.backend}';   // TEST backend only", "built-in backend")
    if "AKfycbzc4O3X7" in html or "'intake'" in html:
        sys.exit("make_v39_test: the live backend or the live database name is still in the page")
    sw = sub_once(sw, "const CACHE = 'intake-v39';", f"const CACHE = '{OWN}-1';", "cache name")
    sw = sub_once(sw, "keys.filter(k => k !== CACHE)", "keys.filter(k => k !== CACHE && (k.startsWith('" + OWN + "-') || /^intake-test-v\\d/.test(k)))",
                  "cache clean-up (its own and the TEST app's old caches only)")
    sw = sub_once(sw, ".catch(() => caches.match(req).then(r => r || caches.match('./index.html')))",
                  ".catch(() => caches.open(CACHE).then(c => c.match(req).then(r => r || c.match('./index.html'))))", "offline copy (its own cache only)")
    man = sub_once(man, '"name": "700 Islands Intake"', '"name": "TEST 700 Islands Intake"', "manifest name")
    man = sub_once(man, '"short_name": "Intake"', '"short_name": "Intake TEST"', "manifest short name")
    man = man.replace('"#15191B"', '"#8A1C17"')
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(html, encoding="utf-8", newline="\n")
    (out / "sw.js").write_text(sw, encoding="utf-8", newline="\n")
    (out / "manifest.webmanifest").write_text(man, encoding="utf-8", newline="\n")
    for f, b in icons.items():
        (out / f).write_bytes(b)
    print(f"TEST build of v39 (make_v39_main.py) written to {out}")


if __name__ == "__main__":
    main()
