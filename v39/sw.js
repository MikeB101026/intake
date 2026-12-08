// Offline shell: the app opens instantly even with weak signal. Network first for the page so
// updates arrive on the next open; cached copy when offline.
const CACHE = 'intake-v39-copy-1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k.replace(/\d+$/, '') === CACHE.replace(/\d+$/, '')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                         // backend calls are POSTs: never cached
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;               // fonts etc. go straight to the network
  e.respondWith(
    fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then(res => {   // always ask GitHub: its 10-minute cache hid updates
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(req).then(r => r || c.match('./index.html'))))
  );
});
