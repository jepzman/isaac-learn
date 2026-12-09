// Offline support. Network first: when online he always gets the newest
// version (no stale or half-updated app); when offline, or the network is
// slow, the cached copy is used. Words, photos and voices live in IndexedDB.
const VERSION = 'v4';
const CACHE = `isaac-learn-${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;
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
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((url) =>
        // One missing file must not stop the whole install.
        fetch(url, { cache: 'no-cache' }).then((res) => res.ok && !res.redirected && c.put(url, res)).catch(() => {})
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then(
    (hit) => hit || (req.mode === 'navigate' ? caches.match('./') : undefined)
  );
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  e.respondWith(new Promise((resolve) => {
    let settled = false;
    const finish = (res) => { if (!settled && res) { settled = true; resolve(res); } };

    const network = fetch(req).then((res) => {
      if (res.ok && res.type === 'basic' && !res.redirected) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    });

    // Slow network: fall back to the cached copy after a few seconds.
    const timer = setTimeout(() => fromCache(req).then(finish), NETWORK_TIMEOUT_MS);
    network
      .then((res) => { clearTimeout(timer); finish(res); })
      .catch(() => {
        clearTimeout(timer);
        fromCache(req).then((hit) => finish(hit || Response.error()));
      });
  }));
});
