/* Krikbuzz Live service worker (bonus PWA).
   App shell: cache-first. Match API: network-first, fall back to the
   last cached scorecard response so the scorecard opens offline. */
const SHELL = 'krikbuzz-shell-v1';
const DATA = 'krikbuzz-data-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/index.html', '/manifest.webmanifest', '/icon.svg'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/matches')) {
    e.respondWith(fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(DATA).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.open(DATA).then((c) => c.match(e.request))));
    return;
  }
  if (url.origin === location.origin && !url.pathname.startsWith('/api') && !url.pathname.startsWith('/ws')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(SHELL).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('/index.html'))));
  }
});
