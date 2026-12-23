/**
 * PANTAS v3.4.1 — Service Worker Multi-Page PWA (15 Modul Lengkap)
 * Naikkan CACHE_NAME setiap rilis versi baru.
 */
const CACHE_NAME = 'pantas-multipage-v3.4.1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './kop.html',
  './users.html',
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
  './styles.css',
  './config.js',
  './api.js',
  './ui.js',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.url.includes('script.google.com') || event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
