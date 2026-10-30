/* Camping Map service worker — makes the app open with no reception.
   Strategy: the page itself is network-first (so new deploys always show up),
   everything else (Leaflet, map tiles) is cache-first with runtime fill,
   so any area you've looked at while online still draws offline.
   Live data (weather, road routes, place search) is never cached here —
   v4 cached it, which froze each spot's forecast at the first lookup. */
const CACHE = 'camping-map-v5';
const CORE = [
  './',
  'index.html',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css',
  'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE).catch(() => {})));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Only these get cache-first: the app's own files, the map library, map tiles.
function cacheable(url) {
  const u = new URL(url);
  return u.origin === self.location.origin ||
         u.hostname === 'unpkg.com' ||
         /(^|\.)tile\.openstreetmap\.org$/.test(u.hostname);
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (e.request.mode !== 'navigate' && !cacheable(e.request.url)) return;  // live data → straight to the network
  if (e.request.mode === 'navigate') {
    // Page: try the network first so updates arrive, fall back to cache offline.
    e.respondWith(
      fetch(e.request).then(resp => {
        const cp = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, cp));
        return resp;
      }).catch(() =>
        caches.match(e.request).then(r => r || caches.match('index.html'))
      )
    );
  } else {
    // Assets/tiles: cache-first, fill the cache as we go.
    e.respondWith(
      caches.match(e.request).then(r => r || fetch(e.request).then(resp => {
        if (resp.ok) {
          const cp = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, cp));
        }
        return resp;
      }))
    );
  }
});
