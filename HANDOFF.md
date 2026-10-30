# Handoff — camping map — 30 Oct 2026

**Where things stand:** v5 is built and tested (headless Chrome, phone + Mac, light + dark, v4→v5 upgrade with Dad-style data, offline). Committed locally. Goes live on Dad's phone with a `git push` (GitHub Pages, repo `Camping-app`, must stay PUBLIC) — only with Zac's OK.

**Files**
- `index.html` — screens and buttons only
- `style.css` — the whole look; colours are tokens on `:root`, night mode swaps them (`prefers-color-scheme: dark`)
- `data.js` — HOME, the 76 built-in spots, cost + booking links, `LINK_FIXES` (dead link → new), packing-list defaults
- `app.js` — all logic, one IIFE
- `sw.js` — offline helper: app files network-first, map library + tiles cache-first (browsed tiles capped ~1500), saved offline areas in `cm-saved-v1` (never trimmed), weather/routes/search never cached

**Cache-busting:** files load as `style.css?v=5` etc. Bump `?v=` in index.html AND the PRECACHE list in sw.js, plus the `CORE` cache name, on every deploy.

**Saved data (never rename):** spots `campingMap.spots.v3`, trips `campingMap.trips.v1` (trips may carry `pack: [{t,d}]`), snapshots `campingMap.snap.v1`, offline areas `cm.offline`, map style `cm.style`.

**v5 added:** slide-up spot card (side panel on Mac), new pins + two-colour bubbles, Streets/Topo/Satellite, night mode, new weather screen (temp bars, sunrise/sunset, moon), "Where's good this weekend?", fold-away filters + non-matching pins hidden, Trips countdown card + timeline, packing lists, add-to-calendar, Away-now banner, save-map-offline, share-sheet backups, safer imports, 3 dead links fixed.

**Outside services (all keyless):** OSRM (road times), Nominatim (place search), Open-Meteo (weather), OSM / OpenTopoMap / Esri tiles, unpkg (Leaflet). All answered on 30 Oct 2026.

**Start it:** `python3 ~/scripts/serve-nocache.py ~/camping-map 5200` → localhost:5200
**Check which version a phone has:** bottom of the Search tab says "Camping Map v5".
