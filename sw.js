/**
 * PANTAS v4.44.0 — Service Worker Multi-Page PWA
 * - HTML navigation: Network-First (agar pembaruan versi langsung tampil)
 * - Aset statis (CSS/JS/PNG/JSON): Stale-While-Revalidate
 * - Precache tangguh (Promise.allSettled) agar satu aset gagal tidak membatalkan SW
 */
const CACHE_NAME = 'pantas-multipage-v4.44.0';
const STATIC_ASSETS = [
  './',
  './index.html',
  './kop.html',
  './users.html',
  './impor.html',
  './cek.html',
  './tv.html',
  './antrian.html',
  './psychokey.html',
  './suhu.html',
  './ranap.html',
  './klaim.html',
  './medbag.html',
  './unit.html',
  './supervisi.html',
  './lplpo.html',
  './vaksin.html',
  './formularium.html',
  './sop.html',
  './notulen.html',
  './lms.html',
  './styles.css?v=4.44.0',
  './config.js?v=4.44.0',
  './api.js?v=4.44.0',
  './ui.js?v=4.44.0',
  './manifest.json?v=4.44.0',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        STATIC_ASSETS.map((url) =>
          fetch(url, { cache: 'reload' }).then((res) => {
            if (res && res.ok) return cache.put(url, res);
          })
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.url.includes('script.google.com') || req.url.includes('script.googleusercontent.com')) {
    return;
  }

  const isHtmlNav = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');

  if (isHtmlNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: false }).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
