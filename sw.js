/* Focus Nook - keeps the app working offline. The network is tried first and
   the cache is the fallback, so an update is picked up as soon as it is online. */
const PREFIX = 'focus-nook-';
const VERSION = 'focus-nook-v2';
const FILES = [
  './', './manifest.json',
  './css/style.css',
  './js/raster.js', './js/buddy.js', './js/items.js', './js/scene.js', './js/core.js',
  './js/store.js', './js/audio.js', './js/pip.js', './js/selftest.js', './js/app.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/config.local.js')) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const copy = await cache.match(req, { ignoreSearch: true });
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok && !fresh.redirected) cache.put(req, fresh.clone());
      return fresh;
    } catch (err) {
      if (copy) return copy;
      if (req.mode === 'navigate') {
        const home = await cache.match('./');
        if (home) return home;
      }
      return Response.error();
    }
  })());
});

// Tapping the "session finished" alert brings the app forward.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      return self.clients.openWindow('./');
    }),
  );
});
