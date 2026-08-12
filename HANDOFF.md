# Handoff — camping map — 12 Aug 2026 (evening)

**Where things stand:** The ENTIRE greenlit improvement list from the checkup is now built (items 1–18 incl. the Trips tab and the OSRM road-distance rework). Waiting on Zac's testing.
**Just done (all UNCOMMITTED, tested by Zac: no):**
- Road km + drive time via OSRM everywhere (one batched /table call, cached per spot as roadKm/roadMin; straight-line only as labelled fallback; form auto-fills drive boxes from the route, hand-typed times win via driveManual flag)
- Add form: Location moved to top, Nominatim place search (AU), "My location" button, paste "lat, lng" into latitude box auto-splits, long-press map opens the form pre-pinned
- Search tab: Free/Paid chips; drive filters now exclude spots with no known drive time
- Trips tab (3rd tab): trip = spot + arrive/leave + notes; countdown chips, per-day weather strip once ≤7 days out, past-trip history, "Last trip" labels on cards + popups
- Share button in popups (navigator.share, clipboard fallback)
- Marker clustering (leaflet.markercluster, theme-styled green bubbles)
- Drive-time rings toggle (⏱️ FAB) — 1/2/3 hr bands calibrated from the spots' own road data
- Auto daily snapshots (max 8) + Restore picker in Backup; snapshot before import/restore; ~4-weekly export-nudge banner
- Import now offers Merge or Replace (sheet, not confirm()); export/backup format now {app, spots, trips} (old bare-array imports still work)
- Weather sheet: wind column + "best day" highlight
- Fraser/Bribie combined pin split into K'gari + Bribie Island (seed + saved-data migration + import migration)
- sw.js cache bumped to v4 with markercluster assets
**Next up:** Zac tests at localhost:5200 → fixes → then commit (his OK) → deploy is a `git push` (live GitHub Pages site dad uses — check diff first, never push without Zac's OK).
**Start it:** `python3 ~/scripts/serve-nocache.py ~/camping-map 5200` → localhost:5200
**Files that matter:** index.html (~1900 lines now), sw.js
**Watch out:** localStorage key still `campingMap.spots.v3` — all new fields (roadKm/roadMin/roadLat/roadLng/driveManual) are optional. Trips live in `campingMap.trips.v1`, snapshots in `campingMap.snap.v1`. OSRM demo server + Nominatim are keyless free services — if they're ever down the app falls back to straight-line/labels gracefully.
