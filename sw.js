// Offline support: the app shell is cached on install. Words, photos and
// voices live in IndexedDB, so the whole app works with no connection.
// Bump VERSION whenever any file below changes.
const VERSION = 'v3';
const CACHE = `isaac-learn-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/marbles.js',
  './js/round.js',
  './js/modules/marble-math.js',
  './js/modules/marble-run.js',
  './js/modules/reading-runner.js',
  './js/parent.js',
  './js/seed.js',
  './js/speech.js',
  './js/ui.js',
  './js/whiteboard.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache first, falling back to the network (and to the app shell for navigations).
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(e.request).catch(() =>
          e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()
        )
    )
  );
});
