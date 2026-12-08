// Offline shell: the app opens even with weak signal. Network first for the page, so an update (or a rollback) arrives
// on this open; when the download hangs for 3 s (weak signal) or fails (offline), the saved copy opens instead and the
// download, if it still comes, is kept for the next open.
const CACHE = 'intake-v40';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const PAGE_WAIT = 3000;
// The old version's copy (v39/, tools/make_v39_copy.py) has its own worker and cache: this one never answers for it (on a
// first open with weak signal it gave the copy's address the NEW app) and never keeps its files.
const OLD_COPY = new URL('./v39/', location).pathname;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
// Only this app's own older copies go (its name with another version number): the TEST app (cache intake-test-v…,
// tools/make_test_build.py) is served from this same web origin, whose caches every page on it shares.
const MINE = k => k !== CACHE && k.replace(/\d+$/, '') === CACHE.replace(/\d+$/, '');
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(MINE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                         // backend calls are POSTs: never cached
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;               // fonts etc. go straight to the network
  if (url.pathname.startsWith(OLD_COPY)) return;            // the old version's copy: its own worker, or the network
  const refresh = fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then(async res => {   // always ask GitHub: its 10-minute cache hid updates
    if (res.ok) await caches.open(CACHE).then(c => c.put(req, res.clone()));
    return res;
  });
  e.waitUntil(refresh.then(() => {}).catch(() => {}));
  if (req.mode === 'navigate') {
    const saved = () => caches.match(req).then(hit => hit || caches.match('./index.html'));
    e.respondWith(new Promise(resolve => {
      let done = false;
      const use = r => { if (!done && r) { done = true; resolve(r); } };
      const t = setTimeout(() => saved().then(use), PAGE_WAIT);           // nothing saved yet (first open): keep waiting
      refresh.then(res => { clearTimeout(t); if (res.ok) return use(res); return saved().then(hit => use(hit || res)); },
        () => { clearTimeout(t); saved().then(hit => use(hit || Response.error())); });
    }));
  } else {
    e.respondWith(refresh.catch(() => caches.match(req)));
  }
});
