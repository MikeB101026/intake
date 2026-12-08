"""Turn the phone app into a TEST build that can never touch the live app or the live log.

The test app is served from https://mikeb101026.github.io/intake-test/, the same web origin as the live app, so the
build must keep everything that origin shares apart. Every name comes from one app id, TEST_ID ("intake-test"):
  - the app's APP_ID (index.html) is "intake-test", and the names the app gives what the origin shares come from it:
    the IndexedDB database "intake-test" (boxes and photos), the one-copy Web Lock "intake-test-app", its
    BroadcastChannel "intake-test-one-copy" and its stop mark (so the test app never waits behind the live one, or
    stops it); the build stops if the app names one of those by a fixed text instead
  - localStorage keys get the prefix "intake-test:" (access code, backend address, settings, work meter)
  - the offline cache is "intake-test-v…"; each service worker clears only its own old caches (sw.js)
  - the built-in backend address is the TEST backend (or empty, so the app asks for one; never the live one)
It also marks the app TEST everywhere a person looks: a red bar on top, the tab title, the home-screen name.
With --backend it also builds the TEST app's copy of the old version in v39/ (tools/make_v39_copy.py --test).

Usage: python tools/make_test_build.py OUT_DIR [--backend https://script.google.com/macros/s/…/exec]
Every replacement must match exactly once, or the build stops (so a changed app never builds silently wrong).
"""
import argparse, pathlib, re, shutil, subprocess, sys

SRC = pathlib.Path(__file__).resolve().parent.parent
LIVE_BACKEND_RE = re.compile(r"const DEFAULT_BACKEND = '[^']*';")
TEST_ID = "intake-test"
# A name given by a fixed text to what the origin shares (not from APP_ID), or localStorage reached past the shim below:
# the test build would share it with the live app.
SHARED_FIXED_RE = re.compile(r"""(?:indexedDB\.(?:open|deleteDatabase)|locks\.request|BroadcastChannel|"""
                             r"""sessionStorage\.(?:getItem|setItem|removeItem)|caches\.(?:open|delete|has))\(\s*['"`]"""
                             r"""|(?:window|self|globalThis)\.(?:localStorage|sessionStorage)""")

SHIM = """'use strict';
/* TEST BUILD: this app shares its web address with the live app, so every saved setting is kept under its own prefix. */
const localStorage = (() => {
  const P = '""" + TEST_ID + """:';
  const S = () => window.localStorage;
  const keys = () => { const out = []; const s = S(); for (let j = 0; j < s.length; j++) { const k = s.key(j); if (k && k.startsWith(P)) out.push(k.slice(P.length)); } return out; };
  return {
    getItem: k => S().getItem(P + k), setItem: (k, v) => S().setItem(P + k, v), removeItem: k => S().removeItem(P + k),
    key: i => keys()[i] ?? null, get length() { return keys().length; },
  };
})();"""

BANNER = ('<div class="wrap">\n  <div style="margin:8px 0 0;padding:8px 12px;border-radius:8px;background:#8A1C17;color:#fff;'
          'font:700 15px/1.3 var(--f-body);letter-spacing:.02em">TEST APP · boxes go to the TEST LOG, not the live log</div>')


def sub_once(text, old, new, what):
    n = text.count(old)
    if n != 1:
        sys.exit(f"make_test_build: expected exactly one {what!r}, found {n}; the app changed, update this script")
    return text.replace(old, new)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--backend", default="", help="TEST backend /exec address")
    a = ap.parse_args()
    if a.backend and not re.fullmatch(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", a.backend):
        sys.exit("make_test_build: --backend must be a script.google.com …/exec address")
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    html = (SRC / "index.html").read_text(encoding="utf-8")
    live = LIVE_BACKEND_RE.search(html)
    if not live or a.backend and a.backend in live.group(0):
        sys.exit("make_test_build: could not find DEFAULT_BACKEND, or the TEST address equals the live one")
    fixed = SHARED_FIXED_RE.findall(html)
    if fixed:
        sys.exit(f"make_test_build: index.html names what the web origin shares by a fixed text ({fixed}), not from APP_ID; "
                 "the test build would share it with the live app")
    html = sub_once(html, "(function () {\n'use strict';", "(function () {\n" + SHIM, "script start")
    html = sub_once(html, "const APP_ID = 'intake';", f"const APP_ID = '{TEST_ID}';", "app id")
    html = sub_once(html, "<title>700 Islands Intake", "<title>TEST · 700 Islands Intake", "title")
    html = sub_once(html, 'name="theme-color" content="#15191B"', 'name="theme-color" content="#8A1C17"', "theme colour")
    html = sub_once(html, '<div class="wrap">', BANNER, "page wrapper")
    html = html.replace(live.group(0), f"const DEFAULT_BACKEND = '{a.backend}';   // TEST backend only")
    (out / "index.html").write_text(html, encoding="utf-8", newline="\n")

    sw = (SRC / "sw.js").read_text(encoding="utf-8")
    m = re.search(r"const CACHE = 'intake-(v\d+)';", sw)
    if not m:
        sys.exit("make_test_build: CACHE name not found in sw.js")
    sw = sw.replace(m.group(0), f"const CACHE = '{TEST_ID}-{m.group(1)}';")
    # never delete the live app's cache: sw.js clears only caches of its own name (CACHE with another version number);
    # checked only, the text stays as it is
    sub_once(sw, "k.replace(/\\d+$/, '') === CACHE.replace(/\\d+$/, '')", "", "cache clean-up of its own caches only")
    (out / "sw.js").write_text(sw, encoding="utf-8", newline="\n")

    man = (SRC / "manifest.webmanifest").read_text(encoding="utf-8")
    man = sub_once(man, '"name": "700 Islands Intake"', '"name": "TEST 700 Islands Intake"', "manifest name")
    man = sub_once(man, '"short_name": "Intake"', '"short_name": "Intake TEST"', "manifest short name")
    man = man.replace('"#15191B"', '"#8A1C17"')
    (out / "manifest.webmanifest").write_text(man, encoding="utf-8", newline="\n")

    for icon in ("icon-192.png", "icon-512.png"):
        shutil.copyfile(SRC / icon, out / icon)
    print(f"test build of {m.group(1)} written to {out} (backend: {a.backend or 'none, set it in Settings'})")
    # Settings → "Open old version (v39)" opens v39/: the TEST app's own copy of v39, on the TEST backend
    if a.backend:
        subprocess.run([sys.executable, str(SRC / "tools" / "make_v39_copy.py"), str(out / "v39"), "--test", "--backend", a.backend], check=True)
    else:
        print("no old version copy in v39/ (it needs the TEST backend: --backend)")


if __name__ == "__main__":
    main()
