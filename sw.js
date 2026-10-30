/* Camping Map service worker — makes the app open with no reception.
   - The app's own files: network first (new versions always arrive), cache as fallback.
   - Map library (unpkg) + map tiles: cache first, filled as you browse.
     Browsed tiles are capped (~1500) so they can't slowly fill the phone.
   - Areas saved on purpose with "Save map offline" live in their own cache
     (cm-saved-v1, written by the page) that is never trimmed.
   - Live data (weather, road routes, place search) is never cached here —
     v4 cached it, which froze each spot's forecast at the first lookup. */
const CORE = 'cm-core-v5';
const TILES = 'cm-tiles-v1';
const SAVED = 'cm-saved-v1';
const KEEP = [CORE, TILES, SAVED];
const TILE_CAP = 1500;
const PRECACHE = [
  './', 'index.html', 'style.css?v=5', 'data.js?v=5', 'app.js?v=5',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css',
  'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE).catch(() => {})));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => KEEP.indexOf(k) < 0).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isTile = h => /(^|\.)tile\.openstreetmap\.org$/.test(h) || /(^|\.)tile\.opentopomap\.org$/.test(h) || h === 'server.arcgisonline.com';

let puts = 0;
function trimTiles() {
  return caches.open(TILES).then(c => c.keys().then(keys => {
    if (keys.length <= TILE_CAP) return;
    return Promise.all(keys.slice(0, keys.length - Math.round(TILE_CAP * 0.8)).map(k => c.delete(k)));   // oldest first
  }));
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  const own = u.origin === self.location.origin;

  if (own || e.request.mode === 'navigate') {
    // app files: try the network so updates arrive, fall back to the cache offline
    e.respondWith(
      fetch(e.request).then(resp => {
        if (resp.ok) { const cp = resp.clone(); caches.open(CORE).then(c => c.put(e.request, cp)); }
        return resp;
      }).catch(() =>
        caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' })
          .then(r => r || caches.match('index.html'))
      )
    );
    return;
  }

  if (u.hostname === 'unpkg.com' || isTile(u.hostname)) {
    // map library + tiles: cache first (any cache, incl. saved offline areas)
    e.respondWith(
      caches.match(e.request, { ignoreVary: true }).then(r => r || fetch(e.request).then(resp => {
        if (resp.ok) {
          const cp = resp.clone(), tile = isTile(u.hostname);
          caches.open(tile ? TILES : CORE).then(c => c.put(e.request, cp)).then(() => {
            if (tile && ++puts % 50 === 0) return trimTiles();
          });
        }
        return resp;
      }))
    );
  }
  // everything else (weather, routes, place search): straight to the network
});
