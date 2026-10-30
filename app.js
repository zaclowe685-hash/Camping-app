/* Camping Map v5 — app logic. Built-in data (HOME, SEED_SPOTS, SPOT_INFO,
   LINK_FIXES, PACK_*) comes from data.js, loaded just before this file. */
(function(){
  'use strict';

  const KEY = 'campingMap.spots.v3';          // saved spots — never renamed (Dad's data lives here)
  const TRIPS_KEY = 'campingMap.trips.v1';
  const SNAP_KEY = 'campingMap.snap.v1';
  const OFF_KEY = 'cm.offline';               // list of map areas saved for offline use
  const SAVED_CACHE = 'cm-saved-v1';          // tiles for those areas (sw.js never trims this one)

  const $ = id => document.getElementById(id);

  /* =======================================================================
     STORAGE
     ======================================================================= */
  let _c = 0;
  function uid(){ return 's' + Date.now().toString(36) + (_c++).toString(36); }
  const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;

  // Fill in cost + link (matched by name) on spots that don't have them yet.
  // Never overwrites a value the user has already set. Returns true if anything changed.
  function applyInfo(arr){
    let changed = false;
    arr.forEach(s => {
      const info = SPOT_INFO[s.name];
      if(s.cost === undefined){ s.cost = info ? info.cost : 'unsure'; changed = true; }
      if(s.link === undefined){ s.link = info ? info.link : ''; changed = true; }
    });
    return changed;
  }
  // Swap links that went dead — only exact old built-in links, never one typed in by hand.
  function fixLinks(arr){
    let changed = false;
    arr.forEach(s => { if(s && LINK_FIXES[s.link]){ s.link = LINK_FIXES[s.link]; changed = true; } });
    return changed;
  }
  // One-time fix: the old combined QLD pin becomes two real spots.
  function migrateSplit(arr){
    const i = arr.findIndex(s => s && s.name === "Fraser Island / Bribie Island (QLD)");
    if(i < 0) return false;
    const old = arr[i];
    const mk = extra => Object.assign({ id: uid(), status: old.status||'Want to go', rating: old.rating||0 }, extra);
    arr.splice(i, 1,
      mk(SEED_SPOTS.find(s => s.name === "K'gari (Fraser Island) (QLD)")),
      mk(SEED_SPOTS.find(s => s.name === "Bribie Island (QLD)"))
    );
    return true;
  }

  function load(){
    try{
      const raw = localStorage.getItem(KEY);
      if(raw){
        const arr = JSON.parse(raw);
        if(Array.isArray(arr)){
          const m1 = migrateSplit(arr), m2 = applyInfo(arr), m3 = fixLinks(arr);
          if(m1 || m2 || m3){ try{ localStorage.setItem(KEY, JSON.stringify(arr)); }catch(e){} }
          return arr;
        }
      }
    }catch(e){}
    const seed = SEED_SPOTS.map(s => Object.assign({ id: uid(), status:'Want to go', rating:0 }, s));
    applyInfo(seed);
    try{ localStorage.setItem(KEY, JSON.stringify(seed)); }catch(e){}
    return seed;
  }
  function save(){ try{ localStorage.setItem(KEY, JSON.stringify(spots)); }catch(e){ toast('Could not save — storage may be full.'); } }
  let spots = load();

  function loadTrips(){
    try{
      const a = JSON.parse(localStorage.getItem(TRIPS_KEY)||'[]');
      return Array.isArray(a) ? a.filter(t => t && t.spotId && t.start && t.end) : [];
    }catch(e){ return []; }
  }
  function saveTrips(){ try{ localStorage.setItem(TRIPS_KEY, JSON.stringify(trips)); }catch(e){ toast('Could not save — storage may be full.'); } }
  let trips = loadTrips();

  function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
  function lsSet(k, v){ try{ localStorage.setItem(k, v); }catch(e){} }

  /* =======================================================================
     HELPERS
     ======================================================================= */
  function haversine(aLat,aLng,bLat,bLng){
    const R = 6371;
    const dLat = (bLat-aLat)*Math.PI/180, dLng = (bLng-aLng)*Math.PI/180;
    const la1 = aLat*Math.PI/180, la2 = bLat*Math.PI/180;
    const h = Math.sin(dLat/2)**2 + Math.cos(la1)*Math.cos(la2)*Math.sin(dLng/2)**2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function distOf(s){ return haversine(HOME.lat, HOME.lng, s.lat, s.lng); }
  function fmtKm(km){ return km < 10 ? km.toFixed(1)+' km' : Math.round(km)+' km'; }
  function fmtDrive(mins){
    mins = Math.max(0, Math.round(mins||0));
    if(mins < 60) return mins + ' min';
    const h = Math.floor(mins/60), m = mins%60;
    return m===0 ? h+' hr' : h+' hr '+m+' min';
  }
  function starStr(n){ let o=''; for(let i=1;i<=5;i++) o += (i<=n?'★':'☆'); return o; }
  function byId(id){ return spots.find(s => s.id===id); }
  function esc(t){ return String(t==null?'':t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function normLink(t){ t = String(t||'').trim(); return t && !/^https?:\/\//i.test(t) ? 'https://'+t : t; }

  function isoToday(){ return new Date().toLocaleDateString('en-CA'); }
  function addDays(iso, n){ const d = new Date(iso+'T12:00'); d.setDate(d.getDate()+n); return d.toLocaleDateString('en-CA'); }
  function daysBetween(a, b){ return Math.round((new Date(b+'T12:00') - new Date(a+'T12:00')) / 86400000); }
  function fmtDateRange(a, b){
    const da = new Date(a+'T12:00'), db = new Date(b+'T12:00');
    const am = da.toLocaleDateString('en-AU',{month:'short'}), bm = db.toLocaleDateString('en-AU',{month:'short'});
    const yr = db.getFullYear() !== new Date().getFullYear() ? ' '+db.getFullYear() : '';
    if(a === b) return da.getDate()+' '+am+yr;
    if(am === bm && da.getFullYear() === db.getFullYear()) return da.getDate()+'–'+db.getDate()+' '+bm+yr;
    const ay = da.getFullYear() !== db.getFullYear() ? ' '+da.getFullYear() : '';
    return da.getDate()+' '+am+ay+' – '+db.getDate()+' '+bm+yr;
  }
  function dayName(iso, today){
    if(iso === today) return 'Today';
    if(iso === addDays(today, 1)) return 'Tomorrow';
    return new Date(iso+'T12:00').toLocaleDateString('en-AU', { weekday:'short' });
  }
  function shortDate(iso){ return new Date(iso+'T12:00').toLocaleDateString('en-AU', { day:'numeric', month:'short' }); }

  /* The user's own typed drive time wins, then the routed (road) time,
     then the old hand-estimated minutes. null = unknown. */
  function driveMinOf(s){
    if(s.driveManual && s.drive > 0) return s.drive;
    if(isFinite(s.roadMin) && s.roadMin > 0) return s.roadMin;
    return s.drive > 0 ? s.drive : null;
  }
  function roadKmOf(s){ return (isFinite(s.roadKm) && s.roadKm > 0) ? s.roadKm : null; }
  function effKm(s){ const rd = roadKmOf(s); return rd!=null ? rd : distOf(s); }

  function lastVisitedLabel(spotId){
    const today = isoToday(); let best = null;
    trips.forEach(t => {
      if(t.spotId !== spotId || t.start > today) return;
      const d = t.end > today ? today : t.end;
      if(!best || d > best) best = d;
    });
    if(!best) return '';
    return new Date(best+'T12:00').toLocaleDateString('en-AU', { month:'short', year:'numeric' });
  }
  const isQLD = s => s.lat > -28.17;           // north of the NSW/QLD border
  const yesNo = v => v==='yes' ? 'Yes' : v==='no' ? 'No' : '?';
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const isApple = isIOS || /Macintosh/.test(navigator.userAgent);
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const wide = () => window.matchMedia('(min-width: 900px)').matches;

  /* =======================================================================
     MAP + MAP STYLES
     ======================================================================= */
  const map = L.map('map', { zoomControl:false, minZoom:4, maxZoom:18 }).setView([-33.85, 151.0], 7);
  map.attributionControl.setPrefix(false);
  if(canHover) L.control.zoom({ position:'topright' }).addTo(map);

  // Each style = one or more tile layers. `sub` + `max` are kept so the offline
  // saver can build the exact same tile addresses Leaflet asks for.
  const STYLES = {
    streets: { label:'Streets', tiles:[
      { url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max:19, attribution:'© OpenStreetMap' } ] },
    topo: { label:'Topo', tiles:[
      { url:'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', sub:'abc', max:17, attribution:'© OpenStreetMap · © OpenTopoMap (CC-BY-SA)' } ] },
    sat: { label:'Satellite', tiles:[
      { url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', max:19, attribution:'Imagery © Esri' },
      { url:'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', max:19, attribution:'' } ] }
  };
  let curStyle = STYLES[lsGet('cm.style')] ? lsGet('cm.style') : 'streets';
  let styleLayers = [];
  function setStyle(name){
    styleLayers.forEach(l => map.removeLayer(l));
    styleLayers = STYLES[name].tiles.map(t => L.tileLayer(t.url, {
      maxZoom:18, maxNativeZoom:t.max, subdomains:t.sub || 'abc', crossOrigin:true, attribution:t.attribution
    }).addTo(map));
    styleLayers.slice().reverse().forEach(l => l.bringToBack());   // keep labels above the photo
    curStyle = name;
    const el = $('map');
    el.classList.remove('style-streets','style-topo','style-sat');
    el.classList.add('style-'+name);
    document.querySelectorAll('#styleMenu button').forEach(b => b.classList.toggle('active', b.dataset.style===name));
    lsSet('cm.style', name);
  }
  setStyle(curStyle);
  $('styleBtn').addEventListener('click', e => { e.stopPropagation(); $('styleMenu').classList.toggle('hidden'); });
  $('styleMenu').addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    setStyle(b.dataset.style);
    $('styleMenu').classList.add('hidden');
    toast(STYLES[b.dataset.style].label + ' map');
  });
  document.addEventListener('click', e => {
    if(!$('styleMenu').classList.contains('hidden') && !e.target.closest('#styleMenu,#styleBtn')) $('styleMenu').classList.add('hidden');
  });

  /* ---------- icons ---------- */
  const TENT = '<svg viewBox="0 0 24 24" fill="#fff"><path fill-rule="evenodd" d="M12 5 21 19 3 19 Z M12 11 15 19 9 19 Z"/></svg>';
  const HOUSE = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 3 3 11h2v8h5v-5h4v5h5v-8h2L12 3z"/></svg>';
  function campIcon(status, extra){
    return L.divIcon({
      className: 'camp-marker ' + (status==='Been there' ? 'm-been' : 'm-want') + (extra ? ' '+extra : ''),
      html: '<div class="pin">'+TENT+'</div>',
      iconSize:[42,42], iconAnchor:[21,40]
    });
  }
  L.marker([HOME.lat, HOME.lng], {
    icon: L.divIcon({ className:'home-marker', html:'<div class="pin">'+HOUSE+'</div>', iconSize:[48,48], iconAnchor:[24,46], popupAnchor:[0,-42] }),
    zIndexOffset:1000
  }).addTo(map)
    .bindPopup("<div class='pp-name'>🏠 Home</div><div class='pp-row'>All distances and drive times are measured from here.</div>");

  /* ---------- camp markers + two-colour clusters ---------- */
  const markerById = {};
  const campLayer = (L.markerClusterGroup
    ? L.markerClusterGroup({
        maxClusterRadius: 46, showCoverageOnHover: false, disableClusteringAtZoom: 11,
        iconCreateFunction: c => {
          const kids = c.getAllChildMarkers();
          const been = kids.filter(m => m.options.spotStatus === 'Been there').length;
          const p = Math.round(been / kids.length * 100);
          return L.divIcon({
            className: 'camp-cluster',
            html: '<div class="cluster-bubble" style="background:conic-gradient(var(--been) 0 '+p+'%, var(--want) '+p+'% 100%)"><span>'+kids.length+'</span></div>',
            iconSize: [46,46], iconAnchor: [23,23]
          });
        }
      })
    : L.layerGroup()).addTo(map);

  function styleMarker(id){
    const m = markerById[id]; if(!m) return;
    const el = m.getElement(); if(el) el.classList.toggle('sel', id === openId);
  }
  function renderMarkers(){
    for(const k in markerById) delete markerById[k];
    spots.forEach(s => {
      const m = L.marker([s.lat, s.lng], { icon:campIcon(s.status), spotStatus:s.status, riseOnHover:true });
      if(canHover){
        const dm = driveMinOf(s);
        m.bindTooltip('<b>'+esc(s.name)+'</b><small>'+(dm!=null ? '🚗 '+fmtDrive(dm) : fmtKm(effKm(s)))+'</small>',
          { direction:'top', offset:[0,-36], className:'pin-tip' });
      }
      m.on('click', () => openSpot(s.id, { pan:false }));
      m.on('add', () => styleMarker(s.id));          // clusters hand back a fresh element each time
      markerById[s.id] = m;
    });
    applyFilters();
    updateChrome();
    if(openId){ if(byId(openId)) renderSpotSheet(); else closeSpot(); }
  }
  setTimeout(() => document.body.classList.remove('intro'), 2600);

  /* =======================================================================
     SPOT CARD — slides up from the bottom (phone) / side panel (Mac)
     ======================================================================= */
  let openId = null;
  const sheetEl = $('spotSheet');
  const ALERTS = {
    nsw: { fire:'https://www.rfs.nsw.gov.au/fire-information/fdr-and-tobans', parks:'https://www.nationalparks.nsw.gov.au/alerts/alerts-list' },
    qld: { fire:'https://www.qfes.qld.gov.au/', parks:'https://parks.qld.gov.au/park-alerts' }
  };

  function tileHTML(emoji, label, val, cls){
    return '<div class="tile"><div class="e">'+emoji+'</div><div class="l">'+label+'</div><div class="v '+cls+'">'+val+'</div></div>';
  }
  function spotHTML(s){
    const rd = roadKmOf(s), dm = driveMinOf(s), lv = lastVisitedLabel(s.id);
    const been = s.status === 'Been there';
    const costTxt = s.cost==='free' ? 'Free' : s.cost==='paid' ? 'Paid' : '?';
    const costCls = s.cost==='free' ? 'yes' : s.cost==='paid' ? 'no' : 'unsure';
    const cls = v => v==='yes' ? 'yes' : v==='no' ? 'no' : 'unsure';
    const wdCls = s.fourwd==='yes' ? 'no' : s.fourwd==='no' ? 'yes' : 'unsure';   // needing 4WD is the 'hard' answer
    const off = offlineFor(s.id), saving = offSaving[s.id];
    const today = isoToday();
    const next = trips.filter(t => t.spotId===s.id && t.end >= today).sort((a,b) => a.start<b.start?-1:1)[0];
    const qld = isQLD(s) ? 'qld' : 'nsw';
    return ''+
      '<div class="ss-hero'+(been ? ' been' : '')+'" id="ssHero">'+
        '<div class="ss-grab"></div>'+
        '<button class="ss-close" data-act="close" aria-label="Close">✕</button>'+
        '<div class="ss-name">'+esc(s.name)+'</div>'+
        '<div class="ss-badges">'+
          '<span>'+(been ? '✓ Been there' : '★ Want to go')+'</span>'+
          (s.rating>0 ? '<span>'+starStr(s.rating)+'</span>' : '')+
          (lv ? '<span>🕓 Last trip '+lv+'</span>' : '')+
          (off ? '<span>📴 Saved offline</span>' : '')+
        '</div>'+
      '</div>'+
      '<div class="ss-scroll"><div class="ss-body">'+
        '<div class="ss-dist">'+
          '<div class="km">'+fmtKm(rd!=null ? rd : distOf(s))+'<small>'+(rd!=null ? 'by road from home' : 'from home (straight line)')+'</small></div>'+
          '<div class="drive">'+(dm!=null ? '🚗 '+fmtDrive(dm) : '🚗 ?')+'<small>drive from home</small></div>'+
        '</div>'+
        '<div class="tiles">'+
          tileHTML('🐾','Dogs', yesNo(s.dogs), cls(s.dogs))+
          tileHTML('🚻','Toilets', yesNo(s.toilets), cls(s.toilets))+
          tileHTML('🚙','4WD', s.fourwd==='yes' ? 'Needed' : s.fourwd==='no' ? 'No' : '?', wdCls)+
          tileHTML('💲','Cost', costTxt, costCls)+
        '</div>'+
        (next ? '<div class="ss-line">⛺ <b>Trip planned:</b> '+fmtDateRange(next.start, next.end)+'</div>' : '')+
        (s.notes ? '<div class="ss-notes">'+esc(s.notes)+'</div>' : '')+
        '<div class="ss-main">'+
          '<button class="b-dir" data-act="dir">🧭 Directions</button>'+
          '<button class="b-wx" data-act="wx">🌤️ Weather</button>'+
        '</div>'+
        '<div class="ss-grid">'+
          (s.link ? '<button class="wide" data-act="link"><span class="e">🔗</span>Website &amp; bookings</button>' : '')+
          '<button data-act="trip"><span class="e">⛺</span>Plan a trip</button>'+
          '<button data-act="share"><span class="e">📤</span>Share</button>'+
          '<button data-act="offline" id="ssOffBtn" class="'+(off ? 'done' : '')+'">'+offBtnInner(off, saving)+'</button>'+
        '</div>'+
        '<div class="ss-sec">Before you go</div>'+
        '<div class="ss-grid">'+
          '<button data-act="fire" data-url="'+ALERTS[qld].fire+'"><span class="e">🔥</span>Fire danger</button>'+
          '<button data-act="alerts" data-url="'+ALERTS[qld].parks+'"><span class="e">⚠️</span>Park alerts</button>'+
          '<button data-act="edit"><span class="e">✏️</span>Edit</button>'+
        '</div>'+
        '<div class="ss-grid" style="margin-top:8px">'+
          '<button class="wide del" data-act="del">🗑️ Delete spot</button>'+
        '</div>'+
      '</div></div>';
  }
  function offBtnInner(off, saving){
    if(saving) return '<span class="e">⏳</span>Saving '+saving+'%';
    return off ? '<span class="e">✅</span>Map saved' : '<span class="e">📴</span>Save map offline';
  }
  function renderSpotSheet(){
    const s = byId(openId); if(!s) return;
    sheetEl.innerHTML = spotHTML(s);
    sheetEl.querySelector('.ss-scroll').scrollTop = 0;
  }
  function openSpot(id, opts){
    opts = opts || {};
    const s = byId(id); if(!s) return;
    const prev = openId;
    openId = id;
    if(prev && prev !== id) styleMarker(prev);
    styleMarker(id);
    renderSpotSheet();
    sheetEl.classList.add('open');
    document.body.classList.add('sheet-open');
    if(opts.pan !== false || opts.zoom) panToSpot(s, opts.zoom);
    else if(!wide()) panIfHidden(s);
  }
  function closeSpot(){
    if(!openId) return;
    const id = openId; openId = null;
    styleMarker(id);
    sheetEl.classList.remove('open');
    sheetEl.style.transform = '';
    document.body.classList.remove('sheet-open');
  }
  // centre the spot in the part of the map the card doesn't cover
  function coverOffset(){
    const size = map.getSize();
    if(wide()) return L.point((sheetEl.offsetWidth + 12) / 2, 0);
    const tab = document.querySelector('.tabbar').offsetHeight;
    return L.point(0, Math.max(0, Math.min(sheetEl.offsetHeight, size.y*0.78) - tab) / 2);
  }
  function panToSpot(s, zoom){
    const z = zoom != null ? zoom : map.getZoom();
    const pt = map.project([s.lat, s.lng], z).add(coverOffset());
    map.setView(map.unproject(pt, z), z, { animate:true });
  }
  function panIfHidden(s){
    const p = map.latLngToContainerPoint([s.lat, s.lng]);
    const visibleBottom = map.getSize().y - coverOffset().y*2;
    if(p.y > visibleBottom - 30 || p.y < 90) panToSpot(s);
  }
  function focusSpot(id, minZoom){ openSpot(id, { zoom: Math.max(map.getZoom(), minZoom) }); }

  sheetEl.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if(!b) return;
    const s = byId(openId); if(!s) return;
    const act = b.dataset.act;
    if(act === 'close') closeSpot();
    else if(act === 'dir') CM.dir(s.id);
    else if(act === 'wx') openWeather(s);
    else if(act === 'link') window.open(s.link, '_blank');
    else if(act === 'share') CM.share(s.id);
    else if(act === 'trip') openTripForm(null, s.id);
    else if(act === 'offline') saveOffline(s);
    else if(act === 'fire' || act === 'alerts') window.open(b.dataset.url, '_blank');
    else if(act === 'edit'){ closeSpot(); openForm(s); }
    else if(act === 'del'){ closeSpot(); deleteSpot(s.id); }
  });
  // drag the coloured top of the card down to close it
  (function(){
    let y0 = 0, dy = 0, on = false;
    sheetEl.addEventListener('pointerdown', e => {
      if(wide() || !e.target.closest('#ssHero') || e.target.closest('button')) return;
      on = true; y0 = e.clientY; dy = 0; sheetEl.classList.add('dragging');
      try{ sheetEl.setPointerCapture(e.pointerId); }catch(err){}
    });
    sheetEl.addEventListener('pointermove', e => {
      if(!on) return;
      dy = Math.max(0, e.clientY - y0);
      sheetEl.style.transform = 'translateY('+dy+'px)';
    });
    const up = () => {
      if(!on) return; on = false;
      sheetEl.classList.remove('dragging');
      sheetEl.style.transform = '';
      if(dy > 90) closeSpot();
    };
    sheetEl.addEventListener('pointerup', up);
    sheetEl.addEventListener('pointercancel', up);
  })();
  map.on('click', () => { if(!pickMode) closeSpot(); });

  /* =======================================================================
     TABS + header counts
     ======================================================================= */
  function switchTab(name){
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab===name));
    ['map','search','trips'].forEach(v => $('view-'+v).classList.toggle('active', name===v));
    if(name !== 'map') closeSpot();
    if(name==='map'){ setTimeout(() => map.invalidateSize(), 50); }
    if(name==='trips'){ renderTrips(); }
  }
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  function updateChrome(){
    const been = spots.filter(s => s.status==='Been there').length;
    $('brandSub').innerHTML = spots.length+' spots · <b>'+been+' been</b> · <i>'+(spots.length-been)+' to go</i>';
    $('searchSub').textContent = spots.length+' camping spots · '+been+' been, '+(spots.length-been)+' on the wish list';
  }

  /* =======================================================================
     FILTERS — matching pins stay on the map, the rest are hidden
     ======================================================================= */
  const filters = { q:'', drive:Infinity, dogs:'any', status:'any', rating:0, toilets:'any', fourwd:'any', cost:'any' };
  function activeFilterCount(){
    return (filters.drive!==Infinity) + (filters.dogs!=='any') + (filters.status!=='any') + (filters.rating>0) +
           (filters.toilets!=='any') + (filters.fourwd!=='any') + (filters.cost!=='any');
  }
  function filtersActive(){ return filters.q!=='' || activeFilterCount() > 0; }
  function matchSpot(s){
    if(filters.q && !((s.name+' '+(s.notes||'')).toLowerCase().includes(filters.q))) return false;
    if(filters.drive!==Infinity){
      const dm = driveMinOf(s);                    // no known drive time can't promise 'within X hrs'
      if(dm==null || dm > filters.drive) return false;
    }
    if(filters.cost!=='any' && s.cost!==filters.cost) return false;
    if(filters.dogs==='yes' && s.dogs!=='yes') return false;
    if(filters.dogs==='no'  && s.dogs!=='no')  return false;
    if(filters.toilets==='no' && s.toilets!=='no') return false;
    if(filters.fourwd==='yes' && s.fourwd!=='yes') return false;
    if(filters.status!=='any' && s.status!==filters.status) return false;
    if((s.rating||0) < filters.rating) return false;
    return true;
  }

  function wireChips(groupId, onPick){
    const g = $(groupId);
    g.addEventListener('click', e => {
      const b = e.target.closest('button'); if(!b) return;
      g.querySelectorAll('button').forEach(x => x.classList.toggle('active', x===b));
      onPick(b);
      applyFilters();
    });
  }
  const nameInput = $('filName'), nameClear = $('filNameClear');
  function setQuery(v){
    filters.q = v.trim().toLowerCase();
    nameClear.classList.toggle('hidden', filters.q==='');
    applyFilters();
  }
  nameInput.addEventListener('input', () => setQuery(nameInput.value));
  nameClear.addEventListener('click', () => { nameInput.value=''; setQuery(''); nameInput.focus(); });

  wireChips('filDrive',   b => filters.drive   = (b.dataset.min==='Infinity'?Infinity:parseInt(b.dataset.min,10)));
  wireChips('filDogs',    b => filters.dogs    = b.dataset.val);
  wireChips('filToilets', b => filters.toilets = b.dataset.val);
  wireChips('filFourwd',  b => filters.fourwd  = b.dataset.val);
  wireChips('filStatus',  b => filters.status  = b.dataset.val);
  wireChips('filCost',    b => filters.cost    = b.dataset.val);

  function buildStars(container, get, set, onChange){
    const el = $(container);
    const clearLabel = container==='fRating' ? 'Clear' : 'No min';
    function draw(){
      let h='';
      for(let i=1;i<=5;i++) h += '<span class="s'+(i<=get()?' on':'')+'" data-v="'+i+'">★</span>';
      h += '<span class="clear" data-v="0">'+clearLabel+'</span>';
      el.innerHTML = h;
    }
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-v]'); if(!t) return;
      set(parseInt(t.dataset.v,10)); draw();
      if(onChange) onChange();
    });
    draw();
    return draw;
  }
  const drawFilStars = buildStars('filRating', () => filters.rating, v => filters.rating = v, () => applyFilters());

  $('filterToggle').addEventListener('click', () => {
    const open = $('filterPanel').classList.toggle('hidden') === false;
    $('filterToggle').classList.toggle('open', open);
  });

  let sortBy = 'dist';
  const SORTERS = {
    dist:   (a,b) => effKm(a)-effKm(b),
    drive:  (a,b) => (driveMinOf(a)||Infinity)-(driveMinOf(b)||Infinity) || effKm(a)-effKm(b),
    rating: (a,b) => (b.rating||0)-(a.rating||0) || effKm(a)-effKm(b),
    name:   (a,b) => a.name.localeCompare(b.name)
  };
  const SORT_LABEL = { dist:'nearest first', drive:'shortest drive first', rating:'best rated first', name:'A to Z' };
  $('sortRow').addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    sortBy = b.dataset.sort;
    document.querySelectorAll('#sortRow button').forEach(x => x.classList.toggle('active', x===b));
    applyFilters();
  });

  function applyFilters(){
    const active = filtersActive();
    const list = spots.filter(matchSpot);
    // 1) the map shows only the matching pins (and the bubbles count only those)
    campLayer.clearLayers();
    const ms = list.map(s => markerById[s.id]).filter(Boolean);
    if(campLayer.addLayers) campLayer.addLayers(ms); else ms.forEach(m => campLayer.addLayer(m));
    // 2) the 'filters on' chip on the map + the count on the Filters button
    const chip = $('filterChip');
    chip.classList.toggle('hidden', !active);
    if(active) chip.innerHTML = '🔍 Showing '+list.length+' of '+spots.length+' <span>✕</span>';
    const n = activeFilterCount();
    $('filterCount').textContent = n + ' on';
    $('filterCount').classList.toggle('hidden', n===0);
    $('clearFilters').classList.toggle('hidden', !active);
    // 3) results list, in the chosen sort order
    renderResults(list.slice().sort(SORTERS[sortBy]), active);
  }

  function renderResults(list, active){
    $('resultsCount').textContent = active
      ? (list.length + (list.length===1?' spot matches':' spots match') + ' · ' + SORT_LABEL[sortBy])
      : (spots.length + ' spots · ' + SORT_LABEL[sortBy]);
    const box = $('results');
    if(!list.length){ box.innerHTML = '<div class="empty">No spots match these filters.<br>Try widening them.</div>'; return; }
    box.innerHTML = list.map(s => {
      const rd = roadKmOf(s), dm = driveMinOf(s), lv = lastVisitedLabel(s.id);
      const been = s.status==='Been there';
      const chip = (txt, cls) => '<span'+(cls ? ' class="'+cls+'"' : '')+'>'+txt+'</span>';
      return '<div class="rcard'+(been ? ' been' : '')+'" data-id="'+esc(s.id)+'">'+
          '<div class="rinfo">'+
            '<div class="rname">'+esc(s.name)+'</div>'+
            '<div class="rchips">'+
              chip(been ? 'Been there' : 'Want to go', been ? 'been' : 'want')+
              (s.cost==='free' ? chip('Free','yes') : s.cost==='paid' ? chip('Paid') : '')+
              chip(s.dogs==='yes' ? '🐾 dogs OK' : s.dogs==='no' ? '🚫 no dogs' : '🐾 ?', s.dogs==='yes' ? 'yes' : s.dogs==='no' ? 'no' : '')+
              chip(s.toilets==='yes' ? '🚻 toilets' : s.toilets==='no' ? '🚻 none' : '🚻 ?', s.toilets==='no' ? 'no' : '')+
              (s.fourwd==='yes' ? chip('🚙 4WD','no') : '')+
              (s.rating>0 ? chip('<span class="stars">'+starStr(s.rating)+'</span>') : '')+
            '</div>'+
            (lv ? '<div class="rlast">🕓 Last trip '+lv+'</div>' : '')+
          '</div>'+
          '<div class="rdist"><b>'+fmtKm(rd!=null ? rd : distOf(s))+'</b><span>'+(rd!=null ? 'by road' : 'straight line')+'</span>'+
            '<span class="rt">🚗 '+(dm!=null ? fmtDrive(dm) : '?')+'</span></div>'+
        '</div>';
    }).join('');
  }

  $('results').addEventListener('click', e => {
    const card = e.target.closest('.rcard'); if(!card) return;
    const id = card.dataset.id; if(!byId(id)) return;
    switchTab('map');
    setTimeout(() => { map.invalidateSize(); focusSpot(id, 12); }, 80);
  });

  function clearFilters(){
    filters.q=''; nameInput.value=''; nameClear.classList.add('hidden');
    filters.drive=Infinity; filters.dogs='any'; filters.status='any'; filters.rating=0;
    filters.toilets='any'; filters.fourwd='any'; filters.cost='any';
    document.querySelectorAll('#filDrive button').forEach(b => b.classList.toggle('active', b.dataset.min==='Infinity'));
    ['filDogs','filToilets','filFourwd','filStatus','filCost'].forEach(id =>
      document.querySelectorAll('#'+id+' button').forEach(b => b.classList.toggle('active', b.dataset.val==='any')));
    drawFilStars();
    applyFilters();
  }
  $('clearFilters').addEventListener('click', clearFilters);
  $('filterChip').addEventListener('click', () => { clearFilters(); toast('Filters cleared — showing every spot'); });

  /* =======================================================================
     WEATHER HELPERS (shared by the weather sheet, weekend picks, trips)
     ======================================================================= */
  function wmoEmoji(c){
    if(c===0) return '☀️';
    if(c<=2) return '🌤️';
    if(c===3) return '☁️';
    if(c===45||c===48) return '🌫️';
    if(c>=51&&c<=57) return '🌦️';
    if(c>=61&&c<=67) return '🌧️';
    if(c>=71&&c<=77) return '❄️';
    if(c>=80&&c<=82) return '🌧️';
    if(c===85||c===86) return '❄️';
    if(c>=95) return '⛈️';
    return '🌡️';
  }
  const WX_DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max';
  // lower = better camping day: dry, calm, mild
  function dayScore(d, i){
    const rain = d.precipitation_probability_max[i];
    const wind = d.wind_speed_10m_max[i] || 0;
    const mid = (d.temperature_2m_max[i] + d.temperature_2m_min[i]) / 2;
    return (rain==null ? 50 : rain) + Math.max(0, wind-25)*2 + Math.abs(mid-21)*3;
  }

  /* =======================================================================
     WEEKEND PICKS — one forecast request for every spot, ranked for Sat–Sun
     ======================================================================= */
  let wkMax = 180, wkData = null, wkDay = null;
  function weekendDays(){
    const t = isoToday(), dow = new Date(t+'T12:00').getDay();
    if(dow === 6) return [t, addDays(t,1)];
    if(dow === 0) return [t];
    const sat = addDays(t, 6-dow);
    return [sat, addDays(sat,1)];
  }
  function openWeekend(){
    const days = weekendDays();
    $('wkSub').textContent = (days.length===1 ? 'Today, ' : '') + days.map(shortDate).join(' – ') + ' · forecast for each spot';
    $('wkOverlay').classList.remove('hidden');
    if(wkData && wkDay === isoToday()){ drawWeekend(); return; }
    $('wkBody').innerHTML = '<div class="wk-loading"><div class="spinner"></div>Checking the forecast for '+spots.length+' spots…</div>';
    const lats = spots.map(s => s.lat.toFixed(3)).join(','), lngs = spots.map(s => s.lng.toFixed(3)).join(',');
    fetch('https://api.open-meteo.com/v1/forecast?latitude='+lats+'&longitude='+lngs+'&daily='+WX_DAILY+'&timezone=Australia%2FSydney&forecast_days=8')
      .then(r => { if(!r.ok) throw new Error('bad'); return r.json(); })
      .then(j => {
        const arr = Array.isArray(j) ? j : [j];
        wkData = {}; wkDay = isoToday();
        spots.forEach((s, i) => { if(arr[i] && arr[i].daily) wkData[s.id] = arr[i].daily; });
        drawWeekend();
      })
      .catch(() => { $('wkBody').innerHTML = '<div class="empty">Couldn’t load the forecast.<br>Check your internet connection and try again.</div>'; });
  }
  function drawWeekend(){
    const days = weekendDays();
    const ranked = spots.filter(s => {
        const dm = driveMinOf(s);
        return wkData[s.id] && (wkMax === Infinity || (dm != null && dm <= wkMax));
      }).map(s => {
        const d = wkData[s.id];
        const idx = days.map(day => d.time.indexOf(day)).filter(i => i >= 0);
        if(!idx.length) return null;
        const score = idx.reduce((a, i) => a + dayScore(d, i), 0) / idx.length;
        return { s, d, idx, score };
      }).filter(Boolean).sort((a,b) => a.score - b.score).slice(0, 12);
    if(!ranked.length){ $('wkBody').innerHTML = '<div class="empty">No spots with a known drive time that close.<br>Try a longer drive.</div>'; return; }
    $('wkBody').innerHTML = '<div class="wk-list">' + ranked.map((r, n) => {
      const dm = driveMinOf(r.s);
      return '<button class="wk-card" data-id="'+esc(r.s.id)+'"><span class="rank">'+(n+1)+'</span>'+
        '<span class="info"><span class="nm">'+esc(r.s.name)+'</span><br><span class="meta">🚗 '+(dm!=null ? fmtDrive(dm) : '?')+(r.s.status==='Been there' ? ' · ✓ been' : '')+'</span></span>'+
        '<span class="wk-days">'+r.idx.map(i =>
          '<div><span class="e">'+wmoEmoji(r.d.weather_code[i])+'</span>'+
          new Date(r.d.time[i]+'T12:00').toLocaleDateString('en-AU',{weekday:'short'})+' '+Math.round(r.d.temperature_2m_max[i])+'°'+
          '<br><span class="r">💧'+(r.d.precipitation_probability_max[i]==null ? '?' : r.d.precipitation_probability_max[i])+'%</span></div>').join('')+
        '</span></button>';
    }).join('') + '</div>';
  }
  $('weekendBtn').addEventListener('click', openWeekend);
  $('wkDrive').addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    $('wkDrive').querySelectorAll('button').forEach(x => x.classList.toggle('active', x===b));
    wkMax = b.dataset.min==='Infinity' ? Infinity : +b.dataset.min;
    if(wkData) drawWeekend();
  });
  $('wkBody').addEventListener('click', e => {
    const c = e.target.closest('.wk-card'); if(!c) return;
    $('wkOverlay').classList.add('hidden');
    switchTab('map');
    setTimeout(() => { map.invalidateSize(); focusSpot(c.dataset.id, 10); }, 80);
  });
  $('wkClose').addEventListener('click', () => $('wkOverlay').classList.add('hidden'));

  /* =======================================================================
     ADD / EDIT FORM
     ======================================================================= */
  const form = { status:'Want to go', dogs:'unsure', rating:0, toilets:'unsure', fourwd:'unsure', cost:'unsure' };
  let editingId = null, pickMode = false, draftMarker = null;
  const drawFormStars = buildStars('fRating', () => form.rating, v => form.rating = v);

  function wireSeg(groupId, field){
    const g = $(groupId);
    g.addEventListener('click', e => {
      const b = e.target.closest('button'); if(!b) return;
      form[field] = b.dataset.val;
      g.querySelectorAll('button').forEach(x => x.classList.toggle('active', x===b));
    });
  }
  wireSeg('fStatus','status'); wireSeg('fDogs','dogs'); wireSeg('fToilets','toilets');
  wireSeg('fFourwd','fourwd'); wireSeg('fCost','cost');
  function setSeg(groupId, val){
    $(groupId).querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.val===val));
  }

  function updateFormDist(){
    const lat = parseFloat($('fLat').value), lng = parseFloat($('fLng').value);
    const el = $('fDist');
    if(!(isFinite(lat) && isFinite(lng))){ el.textContent = ''; return; }
    const straight = fmtKm(haversine(HOME.lat,HOME.lng,lat,lng));
    if(form.routeKm && form.routeLat === lat && form.routeLng === lng){
      el.innerHTML = '🚗 ' + fmtKm(form.routeKm) + ' by road · about ' + fmtDrive(form.routeMin) + ' drive' +
                     '<small>📏 ' + straight + ' straight line</small>';
    }else{
      el.innerHTML = '📏 ' + straight + ' from home (straight line)';
    }
  }

  /* road route for the coords currently in the form (free OSRM demo server) */
  const OSRM = 'https://router.project-osrm.org';
  let routeSeq = 0, routeT = null;
  function fetchFormRoute(){
    const lat = parseFloat($('fLat').value), lng = parseFloat($('fLng').value);
    if(!(isFinite(lat) && isFinite(lng))) return;
    const seq = ++routeSeq;
    fetch(OSRM+'/route/v1/driving/'+HOME.lng+','+HOME.lat+';'+lng+','+lat+'?overview=false')
      .then(r => r.json())
      .then(j => {
        if(seq !== routeSeq) return;                 // coords changed since — stale
        if(j.code !== 'Ok' || !j.routes || !j.routes[0]) return;
        form.routeKm  = Math.round(j.routes[0].distance/100)/10;
        form.routeMin = Math.max(1, Math.round(j.routes[0].duration/60));
        form.routeLat = lat; form.routeLng = lng;
        if(!form.driveTouched){ setDriveBoxes(form.routeMin); }   // a hand-typed time wins
        updateFormDist();
      })
      .catch(() => {});                              // offline — straight line still shows
  }
  function queueFormRoute(){ clearTimeout(routeT); routeT = setTimeout(fetchFormRoute, 700); }
  function setFormCoords(lat, lng){
    $('fLat').value = (+lat).toFixed(5);
    $('fLng').value = (+lng).toFixed(5);
    updateFormDist();
    fetchFormRoute();
  }
  function trySplitLatLng(){
    const m = String($('fLat').value).match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if(m){ $('fLat').value = m[1]; $('fLng').value = m[2]; }
  }
  function setDriveBoxes(totalMins){
    totalMins = Math.max(0, Math.round(totalMins||0));
    $('fDriveH').value = Math.floor(totalMins/60) || '';
    $('fDriveM').value = (totalMins%60) || '';
  }
  function readDriveBoxes(){
    const h = parseInt($('fDriveH').value,10), m = parseInt($('fDriveM').value,10);
    return (isFinite(h)&&h>=0?h:0)*60 + (isFinite(m)&&m>=0?m:0);
  }
  $('fLat').addEventListener('input', () => { trySplitLatLng(); updateFormDist(); queueFormRoute(); });
  $('fLng').addEventListener('input', () => { updateFormDist(); queueFormRoute(); });
  $('fDriveH').addEventListener('input', () => form.driveTouched = true);
  $('fDriveM').addEventListener('input', () => form.driveTouched = true);

  function openForm(spot){
    closeSpot();
    editingId = spot ? spot.id : null;
    $('formTitle').textContent = spot ? "Edit spot" : "Add a spot";
    $('delBtn').classList.toggle('hidden', !spot);
    form.status  = spot ? spot.status : 'Want to go';
    form.dogs    = spot ? spot.dogs   : 'unsure';
    form.rating  = spot ? (spot.rating||0) : 0;
    form.toilets = spot ? (spot.toilets||'unsure') : 'unsure';
    form.fourwd  = spot ? (spot.fourwd||'unsure') : 'unsure';
    form.cost    = spot ? (spot.cost||'unsure') : 'unsure';
    $('fName').value  = spot ? spot.name  : '';
    setDriveBoxes(spot ? (driveMinOf(spot)||0) : 0);   // the time the app actually shows, not the old estimate
    $('fNotes').value = spot ? (spot.notes||'') : '';
    $('fLink').value  = spot ? (spot.link||'') : '';
    $('fLat').value   = spot ? spot.lat : '';
    $('fLng').value   = spot ? spot.lng : '';
    setSeg('fStatus', form.status); setSeg('fDogs', form.dogs); setSeg('fToilets', form.toilets);
    setSeg('fFourwd', form.fourwd); setSeg('fCost', form.cost);
    drawFormStars();
    routeSeq++;
    form.routeKm = null; form.routeMin = null; form.routeLat = null; form.routeLng = null;
    form.driveTouched = spot ? !!spot.driveManual : false;
    $('fGeoQ').value = '';
    $('fGeoRes').classList.add('hidden'); $('fGeoRes').innerHTML = '';
    if(spot && spot.roadLat === spot.lat && spot.roadLng === spot.lng && isFinite(spot.roadKm)){
      form.routeKm = spot.roadKm; form.routeMin = spot.roadMin;
      form.routeLat = spot.lat; form.routeLng = spot.lng;
    }else if(spot){
      fetchFormRoute();
    }
    updateFormDist();
    $('formOverlay').classList.remove('hidden');
    const fs = $('formSheet');
    fs.classList.remove('dragging'); fs.style.transform = ''; fs.scrollTop = 0;
  }
  function closeForm(){
    $('formOverlay').classList.add('hidden');
    routeSeq++;
    editingId = null; pickMode = false;
    $('pickBanner').classList.add('hidden');
    document.body.classList.remove('picking');
    if(draftMarker){ map.removeLayer(draftMarker); draftMarker = null; }
  }
  function placeDraft(lat, lng){
    if(draftMarker) map.removeLayer(draftMarker);
    draftMarker = L.marker([lat,lng], { icon:campIcon(form.status, 'draft-marker'), interactive:false }).addTo(map);
  }

  /* drag the form sheet down to dismiss */
  (function(){
    const grip = $('sheetGrip'), sheet = $('formSheet');
    let startY = 0, curY = 0, dragging = false;
    function down(e){
      dragging = true; startY = (e.touches ? e.touches[0].clientY : e.clientY); curY = 0;
      sheet.classList.add('dragging'); e.preventDefault();
    }
    function move(e){
      if(!dragging) return;
      curY = Math.max(0, (e.touches ? e.touches[0].clientY : e.clientY) - startY);
      sheet.style.transform = 'translateY(' + curY + 'px)';
    }
    function up(){
      if(!dragging) return;
      dragging = false;
      sheet.classList.remove('dragging'); sheet.style.transform = '';
      if(curY > 120) closeForm();
    }
    grip.addEventListener('touchstart', down, {passive:false});
    grip.addEventListener('touchmove', move, {passive:false});
    grip.addEventListener('touchend', up);
    grip.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  })();

  $('addBtn').addEventListener('click', () => openForm(null));
  $('cancelBtn').addEventListener('click', closeForm);
  $('formOverlay').addEventListener('click', e => { if(e.target===$('formOverlay')) closeForm(); });

  $('pickBtn').addEventListener('click', () => {
    $('formOverlay').classList.add('hidden');      // fields keep their values while hidden
    $('pickBanner').classList.remove('hidden');
    document.body.classList.add('picking');
    pickMode = true;
    switchTab('map');
  });
  $('pickCancel').addEventListener('click', () => {
    pickMode = false;
    $('pickBanner').classList.add('hidden');
    document.body.classList.remove('picking');
    $('formOverlay').classList.remove('hidden');
  });
  map.on('click', e => {
    if(!pickMode) return;
    pickMode = false;
    $('pickBanner').classList.add('hidden');
    document.body.classList.remove('picking');
    placeDraft(e.latlng.lat, e.latlng.lng);
    setFormCoords(e.latlng.lat, e.latlng.lng);
    $('formOverlay').classList.remove('hidden');
  });
  // long-press (or right-click) on the map → add a spot right there
  map.on('contextmenu', e => {
    if(pickMode || !$('formOverlay').classList.contains('hidden')) return;
    openForm(null);
    placeDraft(e.latlng.lat, e.latlng.lng);
    setFormCoords(e.latlng.lat, e.latlng.lng);
    toast('Adding a spot here — fill in the details.');
  });

  $('hereBtn').addEventListener('click', () => {
    if(!('geolocation' in navigator)){ toast('Location is not supported on this device.'); return; }
    const b = $('hereBtn');
    b.disabled = true; b.textContent = '📍 Finding…';
    navigator.geolocation.getCurrentPosition(pos => {
      b.disabled = false; b.textContent = '📍 My location';
      setFormCoords(pos.coords.latitude, pos.coords.longitude);
    }, err => {
      b.disabled = false; b.textContent = '📍 My location';
      toast(err.code===1 ? 'Location permission was denied — allow it in your browser settings.' : 'Could not get your location right now.');
    }, { enableHighAccuracy:true, timeout:10000, maximumAge:30000 });
  });

  /* place-name search (free OpenStreetMap geocoder, AU results) */
  function shortPlace(dn){
    const parts = String(dn).split(', ').filter(p => p && p !== 'Australia');
    if(parts.length <= 3) return parts.join(', ');
    return parts[0]+', '+parts[1]+', '+parts[parts.length-1];
  }
  function geoSearch(){
    const q = $('fGeoQ').value.trim(); if(!q) return;
    const res = $('fGeoRes');
    res.classList.remove('hidden');
    res.innerHTML = '<div class="geo-hint">Searching…</div>';
    fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=au&q='+encodeURIComponent(q))
      .then(r => r.json())
      .then(list => {
        if(!Array.isArray(list) || !list.length){
          res.innerHTML = '<div class="geo-hint">Nothing found — try adding the state, e.g. “Wingello NSW”.</div>';
          return;
        }
        res.innerHTML = list.map((p,i) => '<button type="button" data-i="'+i+'">📍 '+esc(shortPlace(p.display_name))+'</button>').join('');
        res.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
          const p = list[+b.dataset.i];
          setFormCoords(+p.lat, +p.lon);
          if(!$('fName').value.trim()) $('fName').value = String(p.display_name).split(',')[0];
          res.classList.add('hidden'); res.innerHTML = '';
          toast('Pin set from search — check it looks right.');
        }));
      })
      .catch(() => { res.innerHTML = '<div class="geo-hint">Search needs an internet connection.</div>'; });
  }
  $('fGeoGo').addEventListener('click', geoSearch);
  $('fGeoQ').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); geoSearch(); } });

  $('saveBtn').addEventListener('click', () => {
    const name = $('fName').value.trim();
    const lat = parseFloat($('fLat').value), lng = parseFloat($('fLng').value);
    const drive = readDriveBoxes();
    if(!name){ toast('Please give the spot a name.'); return; }
    if(!isFinite(lat) || !isFinite(lng) || lat<-90 || lat>90 || lng<-180 || lng>180){
      toast('Please set a location (tap the map or type coordinates).'); return;
    }
    const data = {
      id: editingId || uid(),
      name, status: form.status, dogs: form.dogs, rating: form.rating,
      toilets: form.toilets, fourwd: form.fourwd, cost: form.cost,
      drive, lat, lng, notes: $('fNotes').value.trim(),
      link: normLink($('fLink').value)
    };
    // keep the routed road figures if we already have them for these exact coords
    if(form.routeKm && form.routeLat === lat && form.routeLng === lng){
      data.roadKm = form.routeKm; data.roadMin = form.routeMin;
      data.roadLat = lat; data.roadLng = lng;
    }else if(editingId){
      const old = byId(editingId);
      if(old && old.roadLat === lat && old.roadLng === lng){
        data.roadKm = old.roadKm; data.roadMin = old.roadMin;
        data.roadLat = old.roadLat; data.roadLng = old.roadLng;
      }
    }
    // only a hand-typed drive time that differs from the routed one counts as manual
    data.driveManual = !!form.driveTouched && drive > 0 && drive !== form.routeMin;
    const wasEditing = editingId !== null;
    if(wasEditing){
      const i = spots.findIndex(s => s.id===editingId);
      if(i>=0) spots[i] = data;
    }else{
      spots.push(data);
    }
    save();
    closeForm();
    renderMarkers();
    refreshRoadData();
    toast(wasEditing ? 'Saved' : 'Spot saved');
    focusSpot(data.id, 11);
  });

  /* delete (with undo) */
  let undoData = null;
  function deleteSpot(id){
    const i = spots.findIndex(s => s.id===id);
    if(i < 0) return;
    undoData = { spot: spots[i], index: i };
    spots.splice(i, 1);
    save(); renderMarkers(); renderTrips();
    toastUndo("Deleted "+undoData.spot.name);
  }
  function undoDelete(){
    if(!undoData) return;
    spots.splice(Math.min(undoData.index, spots.length), 0, undoData.spot);
    undoData = null;
    save(); renderMarkers(); renderTrips();
    toast('Spot restored');
  }
  $('delBtn').addEventListener('click', () => {
    if(!editingId) return;
    const id = editingId;
    closeForm();
    deleteSpot(id);
  });

  const CM = {
    dir(id){
      const s = byId(id); if(!s) return;
      const url = isApple
        ? 'https://maps.apple.com/?daddr='+s.lat+','+s.lng
        : 'https://www.google.com/maps/dir/?api=1&destination='+s.lat+','+s.lng;
      window.open(url, '_blank');
    },
    share(id){
      const s = byId(id); if(!s) return;
      let text = s.name+'\n📍 https://maps.google.com/?q='+s.lat+','+s.lng;
      if(s.link) text += '\n🔗 '+s.link;
      if(navigator.share){
        navigator.share({ title:s.name, text }).catch(() => {});
      }else if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(() => toast('Copied — paste it anywhere.'), () => toast('Could not copy.'));
      }else{
        toast('Sharing is not supported here.');
      }
    }
  };

  /* =======================================================================
     MY LOCATION — 📍 drops a blue 'you are here' dot
     ======================================================================= */
  const meIcon = L.divIcon({ className:'me-marker', html:'<div class="me-dot"></div>', iconSize:[24,24], iconAnchor:[12,12] });
  let meMarker = null, meCircle = null;
  function nearestSpotText(lat, lng){
    let best = null, bestD = Infinity;
    spots.forEach(s => { const d = haversine(lat, lng, s.lat, s.lng); if(d < bestD){ bestD = d; best = s; } });
    return best ? 'Nearest spot: <b>'+esc(best.name)+'</b> ('+fmtKm(bestD)+' away)' : '';
  }
  $('locateBtn').addEventListener('click', () => {
    if(!('geolocation' in navigator)){ toast('Location is not supported on this device.'); return; }
    const btn = $('locateBtn');
    btn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(pos => {
      btn.classList.remove('busy');
      const lat = pos.coords.latitude, lng = pos.coords.longitude, acc = pos.coords.accuracy || 0;
      if(meMarker) map.removeLayer(meMarker);
      if(meCircle) map.removeLayer(meCircle);
      meCircle = L.circle([lat,lng], { radius:Math.min(acc,2000), color:'#1565c0', weight:1, fillColor:'#1565c0', fillOpacity:.12 }).addTo(map);
      meMarker = L.marker([lat,lng], { icon:meIcon, zIndexOffset:900 }).addTo(map)
        .bindPopup('<div class="pp-name">You are here</div>'+
          '<div class="pp-row">🏠 '+fmtKm(haversine(lat,lng,HOME.lat,HOME.lng))+' from home</div>'+
          '<div class="pp-row">⛺ '+nearestSpotText(lat,lng)+'</div>');
      switchTab('map');
      map.setView([lat,lng], Math.max(map.getZoom(), 11));
      meMarker.openPopup();
    }, err => {
      btn.classList.remove('busy');
      toast(err.code===1 ? 'Location permission was denied — allow it in your browser settings.' : 'Could not get your location. Try again outside or near a window.');
    }, { enableHighAccuracy:true, timeout:10000, maximumAge:30000 });
  });

  /* =======================================================================
     WEATHER — 7-day forecast + sunrise/sunset + moon (Open-Meteo, no key)
     ======================================================================= */
  // Moon phase worked out from a known new moon (6 Jan 2000) — no internet needed.
  // Emoji are the southern-hemisphere view (lit side flipped vs the northern emoji).
  const MOON = [
    ['🌑','New moon','dark skies — great stargazing'], ['🌘','Waxing crescent','dark after moonset'],
    ['🌗','First quarter','half moon in the evening'], ['🌖','Waxing gibbous','bright evenings'],
    ['🌕','Full moon','bright night — easy walking, fewer stars'], ['🌔','Waning gibbous','moon rises late'],
    ['🌓','Last quarter','dark evenings, moon after midnight'], ['🌒','Waning crescent','dark evenings — good stargazing']
  ];
  function moonOn(iso){
    const syn = 29.530588853, ref = Date.UTC(2000,0,6,18,14);
    const t = new Date(iso+'T21:00').getTime();               // ~9pm that night
    const age = (((t - ref) / 86400000) % syn + syn) % syn;
    const frac = age / syn;
    return { m: MOON[Math.round(frac*8) % 8], lit: Math.round((1 - Math.cos(2*Math.PI*frac)) / 2 * 100) };
  }
  function fmtTime(isoDT){
    const d = new Date(isoDT);
    return d.toLocaleTimeString('en-AU', { hour:'numeric', minute:'2-digit' }).replace(/\s?([ap])\.?m\.?/i, (x, p) => p.toLowerCase()+'m');
  }
  function wxUrl(s, extra){
    return 'https://api.open-meteo.com/v1/forecast?latitude='+s.lat+'&longitude='+s.lng+
      '&daily='+WX_DAILY+(extra||'')+'&timezone=auto&forecast_days=7';
  }
  function openWeather(s){
    $('wxTitle').textContent = s.name;
    $('wxSub').textContent = '7-day forecast · 💧 rain chance · 💨 wind km/h';
    const today = isoToday(), mo = moonOn(today);
    $('wxSun').innerHTML = '';
    $('wxBody').innerHTML = '<div class="wk-loading"><div class="spinner"></div>Loading forecast…</div>';
    $('wxOverlay').classList.remove('hidden');
    fetch(wxUrl(s, ',sunrise,sunset'))
      .then(r => { if(!r.ok) throw new Error('bad response'); return r.json(); })
      .then(j => {
        const d = j.daily;
        $('wxSun').innerHTML =
          '<div><span class="e">🌅</span><b>'+fmtTime(d.sunrise[0])+'</b><small>sunrise</small></div>'+
          '<div><span class="e">🌇</span><b>'+fmtTime(d.sunset[0])+'</b><small>sunset</small></div>'+
          '<div><span class="e">'+mo.m[0]+'</span><b>'+mo.lit+'% lit</b><small>'+mo.m[1]+'</small></div>';
        let best = -1, bestScore = Infinity;
        d.time.forEach((t, i) => { const sc = dayScore(d, i); if(sc < bestScore){ bestScore = sc; best = i; } });
        const lo = Math.min.apply(null, d.temperature_2m_min), hi = Math.max.apply(null, d.temperature_2m_max);
        const span = Math.max(1, hi - lo);
        $('wxBody').innerHTML = d.time.map((t, i) => {
          const rain = d.precipitation_probability_max[i], wind = d.wind_speed_10m_max[i];
          const tmin = d.temperature_2m_min[i], tmax = d.temperature_2m_max[i];
          return '<div class="wx-row'+(i===best ? ' best' : '')+'">'+
            '<div class="wx-day">'+dayName(t, today)+'<small>'+shortDate(t)+'</small>'+(i===best ? '<span class="wx-best">BEST DAY</span>' : '')+'</div>'+
            '<div class="wx-ico">'+wmoEmoji(d.weather_code[i])+'<span class="moon">'+moonOn(t).m[0]+'</span></div>'+
            '<div class="tbar"><span class="lo">'+Math.round(tmin)+'°</span><span class="track"><span class="fill" style="left:'+
              ((tmin-lo)/span*100).toFixed(1)+'%;width:'+Math.max(4,(tmax-tmin)/span*100).toFixed(1)+'%"></span></span><span class="hi">'+Math.round(tmax)+'°</span></div>'+
            '<div class="wx-rain">'+(rain!=null ? '💧'+rain+'%<span class="rb" style="width:'+Math.max(2, rain*0.44)+'px"></span>' : '')+'</div>'+
            '<div class="wx-wind">'+(wind!=null ? '💨'+Math.round(wind) : '')+'</div>'+
          '</div>';
        }).join('') + '<p class="hint" style="margin-top:10px">🌙 Tonight: '+mo.m[1].toLowerCase()+' — '+mo.m[2]+'.</p>';
      })
      .catch(() => {
        $('wxSun').innerHTML = '';
        $('wxBody').innerHTML = '<div class="empty">Couldn’t load the forecast.<br>Check your internet connection and try again.</div>';
      });
  }
  $('wxClose').addEventListener('click', () => $('wxOverlay').classList.add('hidden'));

  /* =======================================================================
     BACKUP — save / load all spots + trips as a file
     ======================================================================= */
  function markExported(){
    lsSet('cm.lastExport', String(Date.now()));
    $('nudge').classList.add('hidden');
  }
  $('exportBtn').addEventListener('click', () => {
    const d = new Date();
    const payload = { app:'camping-map', exported:d.toISOString(), spots, trips };
    const json = JSON.stringify(payload, null, 2);
    const name = 'camping-spots-'+d.toLocaleDateString('en-CA')+'.json';
    const download = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type:'application/json' }));
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      markExported();
      toast('Backup saved ('+spots.length+' spots)');
    };
    // phones: the share sheet (send it to yourself, Notes, iCloud Drive…) beats a download
    let file = null;
    try{ file = new File([json], name, { type:'application/json' }); }catch(e){}
    if(!canHover && file && navigator.canShare && navigator.canShare({ files:[file] })){
      navigator.share({ files:[file], title:'Camping Map backup' })
        .then(() => { markExported(); toast('Backup shared ('+spots.length+' spots)'); })
        .catch(err => { if(err && err.name !== 'AbortError') download(); });
    }else{
      download();
    }
  });

  let pendingImport = null;
  $('importBtn').addEventListener('click', () => $('importFile').click());
  function cleanPack(p){
    if(!Array.isArray(p)) return undefined;
    return p.filter(x => x && typeof x.t === 'string' && x.t.trim())
            .slice(0, 150).map(x => ({ t: x.t.trim().slice(0, 120), d: x.d === true }));
  }
  $('importFile').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if(!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try{ parsed = JSON.parse(reader.result); }catch(err){ toast('That file is not a valid backup.'); return; }
      const rawSpots = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.spots)) ? parsed.spots : null;
      const rawTrips = (!Array.isArray(parsed) && parsed && Array.isArray(parsed.trips)) ? parsed.trips : null;
      if(!rawSpots){ toast('That file is not a valid backup.'); return; }
      const idSwap = {};                          // odd ids get a fresh one; trips follow
      const clean = rawSpots
        .filter(s => s && typeof s.name==='string' && s.name.trim() && isFinite(+s.lat) && isFinite(+s.lng))
        .map(s => {
          let id = (typeof s.id==='string' && SAFE_ID.test(s.id)) ? s.id : uid();
          if(id !== s.id && typeof s.id === 'string') idSwap[s.id] = id;
          const o = {
            id, name: s.name.trim().slice(0, 120),
            status: s.status==='Been there' ? 'Been there' : 'Want to go',
            dogs:    ['yes','no','unsure'].indexOf(s.dogs)    >= 0 ? s.dogs    : 'unsure',
            toilets: ['yes','no','unsure'].indexOf(s.toilets) >= 0 ? s.toilets : 'unsure',
            fourwd:  ['yes','no','unsure'].indexOf(s.fourwd)  >= 0 ? s.fourwd  : 'unsure',
            cost:    ['free','paid','unsure'].indexOf(s.cost) >= 0 ? s.cost    : 'unsure',
            link: typeof s.link==='string' && /^(https?:\/\/)?[^\s<>"]+$/i.test(s.link.trim()) ? normLink(s.link) : '',
            rating: Math.min(5, Math.max(0, parseInt(s.rating,10)||0)),
            drive: Math.max(0, Math.round(+s.drive)||0),
            lat: Math.max(-90, Math.min(90, +s.lat)), lng: Math.max(-180, Math.min(180, +s.lng)),
            notes: typeof s.notes==='string' ? s.notes.slice(0, 5000) : ''
          };
          if(isFinite(+s.roadMin) && isFinite(+s.roadKm)){
            o.roadMin = +s.roadMin; o.roadKm = +s.roadKm; o.roadLat = +s.roadLat; o.roadLng = +s.roadLng;
          }
          if(s.driveManual === true) o.driveManual = true;
          return o;
        });
      migrateSplit(clean);
      fixLinks(clean);
      if(!clean.length){ toast('No camping spots found in that file.'); return; }
      const cleanTrips = rawTrips ? rawTrips
        .filter(t => t && typeof t.spotId==='string' && /^\d{4}-\d{2}-\d{2}$/.test(t.start||'') && /^\d{4}-\d{2}-\d{2}$/.test(t.end||''))
        .map(t => {
          const o = {
            id: (typeof t.id==='string' && SAFE_ID.test(t.id)) ? t.id : uid(),
            spotId: idSwap[t.spotId] || t.spotId, start: t.start, end: t.end < t.start ? t.start : t.end,
            notes: typeof t.notes==='string' ? t.notes.slice(0, 2000) : ''
          };
          const p = cleanPack(t.pack); if(p) o.pack = p;
          return o;
        })
        .filter(t => SAFE_ID.test(t.spotId)) : null;
      pendingImport = { spots: clean, trips: cleanTrips };
      $('impSummary').textContent = 'The file has '+clean.length+' spots'+
        (cleanTrips ? ' and '+cleanTrips.length+' trip'+(cleanTrips.length===1?'':'s') : '')+'; you currently have '+spots.length+' spots. '+
        'Merge keeps yours and adds/updates from the file. Replace throws yours away first. '+
        'Either way a snapshot of right now is kept, just in case.';
      $('importOverlay').classList.remove('hidden');
    };
    reader.onerror = () => toast('Could not read that file.');
    reader.readAsText(file);
  });

  // merge: match by id first, then by name — the file's version wins
  function mergeImport(cleanSpots, cleanTrips){
    const idMap = {}, nameMap = {};
    spots.forEach(s => { idMap[s.id] = s; nameMap[s.name.trim().toLowerCase()] = s; });
    let added = 0, updated = 0;
    const idSwap = {};   // file id → our id, for spots matched by name (each device seeds its own ids)
    cleanSpots.forEach(n => {
      const ex = idMap[n.id] || nameMap[n.name.trim().toLowerCase()];
      if(ex){ if(n.id !== ex.id) idSwap[n.id] = ex.id; n.id = ex.id; spots[spots.indexOf(ex)] = n; updated++; }
      else{ spots.push(n); added++; }
    });
    if(cleanTrips){
      const tMap = {}; trips.forEach(t => tMap[t.id] = t);
      cleanTrips.forEach(nt => {
        if(idSwap[nt.spotId]) nt.spotId = idSwap[nt.spotId];
        const ex = tMap[nt.id];
        if(ex){ trips[trips.indexOf(ex)] = nt; } else { trips.push(nt); }
      });
    }
    return { added, updated };
  }
  function finishImport(msg){
    applyInfo(spots);
    save(); saveTrips();
    renderMarkers(); renderTrips();
    $('importOverlay').classList.add('hidden');
    pendingImport = null;
    toast(msg);
    refreshRoadData();
  }
  $('impMerge').addEventListener('click', () => {
    if(!pendingImport) return;
    takeSnapshot('before import');
    const r = mergeImport(pendingImport.spots, pendingImport.trips);
    finishImport('Merged — '+r.added+' added, '+r.updated+' updated');
  });
  $('impReplace').addEventListener('click', () => {
    if(!pendingImport) return;
    takeSnapshot('before import');
    spots = pendingImport.spots;
    if(pendingImport.trips) trips = pendingImport.trips;
    finishImport('Imported '+spots.length+' spots');
  });
  $('impCancel').addEventListener('click', () => { pendingImport = null; $('importOverlay').classList.add('hidden'); });

  /* ---------- toast ---------- */
  let toastT;
  function toast(msg){
    const t = $('toast'); t.textContent = msg;
    t.classList.remove('has-undo'); t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400);
  }
  function toastUndo(msg){
    const t = $('toast');
    t.innerHTML = esc(msg) + '<button class="undo-btn">Undo</button>';
    t.querySelector('.undo-btn').addEventListener('click', undoDelete);
    t.classList.add('show','has-undo');
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.classList.remove('show','has-undo'); undoData = null; }, 6000);
  }

  /* =======================================================================
     ROAD FIGURES FOR EVERY SPOT — one batched OSRM request for new/moved spots,
     cached on the spot itself.
     ======================================================================= */
  function needsRoad(s){ return s.roadLat !== s.lat || s.roadLng !== s.lng; }
  let roadBusy = false;
  function refreshRoadData(){
    if(roadBusy || navigator.onLine === false) return;
    const need = spots.filter(needsRoad);
    if(!need.length) return;
    roadBusy = true;
    const chunks = [];
    for(let i = 0; i < need.length; i += 80) chunks.push(need.slice(i, i+80));
    Promise.all(chunks.map(chunk => {
      const coords = [[HOME.lng,HOME.lat]].concat(chunk.map(s => [s.lng, s.lat]))
        .map(p => p[0].toFixed(5)+','+p[1].toFixed(5)).join(';');
      return fetch(OSRM+'/table/v1/driving/'+coords+'?sources=0&annotations=duration,distance')
        .then(r => { if(!r.ok) throw new Error('osrm '+r.status); return r.json(); })
        .then(j => {
          if(j.code !== 'Ok' || !j.durations) throw new Error('osrm bad');
          chunk.forEach((s, idx) => {
            s.roadLat = s.lat; s.roadLng = s.lng;   // mark as done, even if unroutable
            const dur = j.durations[0][idx+1];
            const dist = j.distances ? j.distances[0][idx+1] : null;
            if(dur != null && dur > 0) s.roadMin = Math.max(1, Math.round(dur/60)); else delete s.roadMin;
            if(dist != null && dist > 0) s.roadKm = Math.round(dist/100)/10; else delete s.roadKm;
          });
        });
    })).then(() => {
      save();
      renderMarkers();
      if(ringsLayer) setRings(true);
    }).catch(() => {})
      .finally(() => { roadBusy = false; });
  }

  /* =======================================================================
     DRIVE-TIME RINGS — rough 1/2/3-hour bands around home, calibrated from
     the spots' own road times.
     ======================================================================= */
  let ringsLayer = null;
  function kmPerMin(){
    const samples = spots.filter(s => isFinite(s.roadMin) && s.roadMin >= 30).map(s => distOf(s) / s.roadMin).sort((a,b) => a-b);
    return samples.length ? samples[Math.floor(samples.length/2)] : 0.9;
  }
  function buildRings(){
    const layer = L.layerGroup(), rate = kmPerMin();
    [[180,'3 hr'],[120,'2 hr'],[60,'1 hr']].forEach(pair => {
      const rKm = rate * pair[0];
      L.circle([HOME.lat, HOME.lng], {
        radius: rKm*1000, color:'#2e7d32', weight:2, dashArray:'8 8',
        fillColor:'#2e7d32', fillOpacity:.06, interactive:false
      }).addTo(layer);
      L.marker([HOME.lat + rKm/110.574, HOME.lng], {
        icon: L.divIcon({ className:'ring-label', html:'<span>~'+pair[1]+' drive</span>', iconSize:[80,20], iconAnchor:[40,10] }),
        interactive:false
      }).addTo(layer);
    });
    return layer;
  }
  function setRings(on){
    $('ringsBtn').classList.toggle('on', on);
    if(ringsLayer){ map.removeLayer(ringsLayer); ringsLayer = null; }
    if(on) ringsLayer = buildRings().addTo(map);
    lsSet('cm.rings', on ? '1' : '0');
  }
  $('ringsBtn').addEventListener('click', () => {
    const on = !$('ringsBtn').classList.contains('on');
    setRings(on);
    if(on) map.setView([HOME.lat, HOME.lng], 7);
  });

  /* =======================================================================
     TRIPS — plan a trip, big countdown, packing list, calendar, history
     ======================================================================= */
  let editingTripId = null;
  const tripWxCache = {};

  function openTripForm(trip, presetSpotId){
    editingTripId = trip ? trip.id : null;
    $('tripTitle').textContent = trip ? 'Edit trip' : 'Plan a trip';
    $('tDelete').classList.toggle('hidden', !trip);
    const sorted = spots.slice().sort((a,b) => a.name.localeCompare(b.name));
    const sel = trip ? trip.spotId : (presetSpotId || '');
    $('tSpot').innerHTML = (sel ? '' : '<option value="" disabled selected>Pick a spot…</option>') +
      sorted.map(s => '<option value="'+esc(s.id)+'"'+(s.id===sel?' selected':'')+'>'+esc(s.name)+'</option>').join('');
    $('tStart').value = trip ? trip.start : isoToday();
    $('tEnd').value = trip ? trip.end : '';
    $('tNotes').value = trip ? (trip.notes||'') : '';
    $('tripOverlay').classList.remove('hidden');
  }
  function closeTripForm(){ $('tripOverlay').classList.add('hidden'); editingTripId = null; }

  $('tripAddBtn').addEventListener('click', () => {
    if(!spots.length){ toast('Add a camping spot first.'); return; }
    openTripForm(null);
  });
  $('tCancel').addEventListener('click', closeTripForm);
  $('tSave').addEventListener('click', () => {
    const spotId = $('tSpot').value, start = $('tStart').value;
    let end = $('tEnd').value;
    if(!spotId || !byId(spotId)){ toast('Pick a spot for the trip.'); return; }
    if(!start){ toast('Pick an arrival date.'); return; }
    if(!end || end < start) end = start;
    const old = editingTripId ? trips.find(x => x.id === editingTripId) : null;
    const t = { id: editingTripId || uid(), spotId, start, end, notes: $('tNotes').value.trim() };
    if(old && old.pack) t.pack = old.pack;
    const i = trips.findIndex(x => x.id === t.id);
    if(i >= 0) trips[i] = t; else trips.push(t);
    const isNew = i < 0;
    saveTrips(); closeTripForm(); renderTrips();
    renderMarkers();
    toast(isNew && !$('view-trips').classList.contains('active') ? 'Trip saved — it’s on the Trips tab' : 'Trip saved');
  });
  $('tDelete').addEventListener('click', () => {
    if(!editingTripId) return;
    trips = trips.filter(t => t.id !== editingTripId);
    saveTrips(); closeTripForm(); renderTrips(); renderMarkers();
    toast('Trip deleted');
  });

  /* ---- packing list ---- */
  function defaultPack(s){
    const items = PACK_BASE.slice();
    if(s) PACK_EXTRA.forEach(x => { if(x.when(s)) x.items.forEach(it => { if(items.indexOf(it) < 0) items.push(it); }); });
    return items.map(t => ({ t, d:false }));
  }
  function packOf(t){ return t.pack || defaultPack(byId(t.spotId)); }
  function packStats(t){ const p = packOf(t); return { done: p.filter(x => x.d).length, total: p.length }; }
  let packTripId = null;
  function openPack(tripId){
    const t = trips.find(x => x.id === tripId); if(!t) return;
    if(!t.pack){ t.pack = defaultPack(byId(t.spotId)); saveTrips(); }
    packTripId = tripId;
    const s = byId(t.spotId);
    $('packTitle').textContent = '🎒 Packing — ' + (s ? s.name : 'trip');
    drawPack();
    $('packOverlay').classList.remove('hidden');
  }
  function drawPack(){
    const t = trips.find(x => x.id === packTripId); if(!t) return;
    const st = packStats(t);
    $('packProg').innerHTML = '<span>'+st.done+' / '+st.total+'</span><span class="bar"><i style="width:'+(st.total ? st.done/st.total*100 : 0)+'%"></i></span>'+
      (st.total && st.done===st.total ? '<span>All packed! 🎉</span>' : '');
    $('packList').innerHTML = t.pack.map((x, i) =>
      '<div class="pack-item'+(x.d ? ' done' : '')+'" data-i="'+i+'"><span class="box">'+(x.d ? '✓' : '')+'</span>'+
      '<span class="txt">'+esc(x.t)+'</span><button class="x" aria-label="Remove">✕</button></div>').join('');
  }
  $('packList').addEventListener('click', e => {
    const row = e.target.closest('.pack-item'); if(!row) return;
    const t = trips.find(x => x.id === packTripId); if(!t) return;
    const i = +row.dataset.i;
    if(e.target.closest('.x')) t.pack.splice(i, 1);
    else t.pack[i].d = !t.pack[i].d;
    saveTrips(); drawPack();
  });
  function addPackItem(){
    const v = $('packInput').value.trim(); if(!v) return;
    const t = trips.find(x => x.id === packTripId); if(!t) return;
    t.pack.push({ t: v.slice(0,120), d:false });
    $('packInput').value = '';
    saveTrips(); drawPack();
  }
  $('packAdd').addEventListener('click', addPackItem);
  $('packInput').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); addPackItem(); } });
  $('packReset').addEventListener('click', () => {
    const t = trips.find(x => x.id === packTripId); if(!t) return;
    t.pack.forEach(x => x.d = false); saveTrips(); drawPack();
  });
  $('packClose').addEventListener('click', () => { $('packOverlay').classList.add('hidden'); renderTrips(); });

  /* ---- add to calendar ---- */
  function addToCalendar(t){
    const s = byId(t.spotId); if(!s) return;
    const d8 = iso => iso.replace(/-/g, '');
    const title = '⛺ Camping — ' + s.name;
    const details = (t.notes ? t.notes + '\n\n' : '') + 'Map: https://maps.google.com/?q=' + s.lat + ',' + s.lng + (s.link ? '\nBooking: ' + s.link : '');
    if(!isApple){
      window.open('https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) +
        '&dates=' + d8(t.start) + '/' + d8(addDays(t.end, 1)) + '&details=' + encodeURIComponent(details) +
        '&location=' + encodeURIComponent(s.lat + ',' + s.lng), '_blank');
      return;
    }
    const icsText = v => String(v).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n');
    const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/, '');
    const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Camping Map//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',
      'UID:' + t.id + '@camping-map', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + d8(t.start), 'DTEND;VALUE=DATE:' + d8(addDays(t.end, 1)),
      'SUMMARY:' + icsText(title), 'LOCATION:' + icsText(s.name), 'GEO:' + s.lat + ';' + s.lng,
      'DESCRIPTION:' + icsText(details), 'END:VEVENT','END:VCALENDAR'].join('\r\n');
    if(isIOS){
      // iPhone/iPad Safari opens this straight into an 'Add to Calendar' screen
      window.location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
    }else{
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type:'text/calendar' }));
      a.download = 'camping-trip-' + t.start + '.ics';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Calendar file saved — open it to add the trip');
    }
  }

  /* ---- the Trips tab ---- */
  function tripCountdown(t, today){
    if(t.start <= today && t.end >= today) return { label:'⛺ Away now!' };
    const days = daysBetween(today, t.start);
    if(days === 1) return { label:'Tomorrow!' };
    return { label:'In '+days+' days' };
  }
  function nightsLabel(t){
    const n = daysBetween(t.start, t.end);
    return n <= 0 ? 'day trip' : n + (n === 1 ? ' night' : ' nights');
  }
  function renderTrips(){
    const body = $('tripsBody');
    const today = isoToday();
    const upcoming = trips.filter(t => t.end >= today).sort((a,b) => a.start < b.start ? -1 : 1);
    const past = trips.filter(t => t.end < today).sort((a,b) => a.start > b.start ? -1 : 1);
    $('tripsSub').textContent = trips.length ? upcoming.length+' coming up · '+past.length+' past trip'+(past.length===1?'':'s') : 'Plan your next one';
    updateTripChrome(upcoming, today);
    if(!trips.length){
      body.innerHTML = '<div class="empty" style="padding-top:50px"><div style="font-size:56px">🏕️</div><b style="color:var(--text);font-size:18px">No trips yet</b><br>'+
        'Tap <b>＋ Plan a trip</b> to put the next one on a countdown.<br>You get a packing list, the weather once it’s close, and a calendar reminder.</div>';
      return;
    }
    let h = '';
    const wxIds = [];
    if(upcoming.length){
      const t = upcoming[0], s = byId(t.spotId), away = t.start <= today;
      const st = packStats(t);
      let n, unit;
      if(away){ n = daysBetween(today, t.end); unit = n === 0 ? 'last day — enjoy it!' : (n === 1 ? 'night left' : 'nights left'); }
      else{ n = daysBetween(today, t.start); unit = n === 1 ? 'day to go' : 'days to go'; }
      const showWx = s && daysBetween(today, t.start) <= 6;
      if(showWx) wxIds.push(t.id);
      h += '<div class="trip-hero" data-id="'+esc(t.id)+'">'+
        '<div class="lbl">'+(away ? '⛺ Away now' : 'Next trip')+'</div>'+
        '<div class="big"><b>'+n+'</b><span>'+unit+'</span></div>'+
        '<div class="nm">'+esc(s ? s.name : '(deleted spot)')+'</div>'+
        '<div class="when">'+fmtDateRange(t.start, t.end)+' · '+nightsLabel(t)+(t.notes ? ' · '+esc(t.notes) : '')+'</div>'+
        (showWx ? '<div class="twx" id="twx-'+esc(t.id)+'"></div>' : '')+
        '<div class="pack-bar"><i style="width:'+(st.total ? st.done/st.total*100 : 0)+'%"></i></div>'+
        '<div class="acts">'+
          '<button class="main" data-act="pack">🎒 Packing '+st.done+'/'+st.total+'</button>'+
          (s ? '<button data-act="cal">📅 Calendar</button><button data-act="dir">🧭 Directions</button><button data-act="map">📍 Map</button>' : '')+
        '</div></div>';
    }
    if(upcoming.length > 1){
      h += '<div class="trip-sec">Also coming up</div><div class="trips-list">';
      h += upcoming.slice(1).map(t => {
        const s = byId(t.spotId), st = packStats(t);
        const showWx = s && daysBetween(today, t.start) <= 6;
        if(showWx) wxIds.push(t.id);
        return '<div class="tcard" data-id="'+esc(t.id)+'">'+
          '<div class="tname">'+esc(s ? s.name : '(deleted spot)')+'</div>'+
          '<div class="twhen">'+fmtDateRange(t.start, t.end)+' · '+nightsLabel(t)+'</div>'+
          (t.notes ? '<div class="tnotes">'+esc(t.notes)+'</div>' : '')+
          '<span class="tcount">'+tripCountdown(t, today).label+'</span> '+
          '<span class="tcount" data-act="pack" style="cursor:pointer">🎒 '+st.done+'/'+st.total+' packed</span> '+
          (s ? '<span class="tcount" data-act="cal" style="cursor:pointer">📅 Calendar</span>' : '')+
          (showWx ? '<div class="twx" id="twx-'+esc(t.id)+'"></div>' : '')+
        '</div>';
      }).join('');
      h += '</div>';
    }
    if(past.length){
      h += '<div class="trip-sec">Past trips</div><div class="timeline">';
      h += past.map(t => {
        const s = byId(t.spotId);
        return '<div class="tl-item" data-id="'+esc(t.id)+'">'+
          '<div class="tname">'+esc(s ? s.name : '(deleted spot)')+'</div>'+
          '<div class="twhen">'+fmtDateRange(t.start, t.end)+' · '+nightsLabel(t)+'</div>'+
          (t.notes ? '<div class="tnotes">'+esc(t.notes)+'</div>' : '')+
        '</div>';
      }).join('');
      h += '</div>';
    }
    h += '<div style="height:24px"></div>';
    body.innerHTML = h;
    wxIds.forEach(id => {
      const t = trips.find(x => x.id === id), el = $('twx-'+id), s = t && byId(t.spotId);
      if(el && s) fillTripWeather(el, t, s);
    });
  }
  function fillTripWeather(el, t, s){
    const key = s.lat.toFixed(3)+','+s.lng.toFixed(3);
    const done = d => {
      if(!d || !d.time) return;
      const days = d.time.map((day,i) => ({day, i})).filter(x => x.day >= t.start && x.day <= t.end);
      if(!days.length) return;
      el.innerHTML = days.map(x => {
        const rain = d.precipitation_probability_max[x.i];
        return '<span class="twx-day"><span class="e">'+wmoEmoji(d.weather_code[x.i])+'</span>'+
          new Date(x.day+'T12:00').toLocaleDateString('en-AU',{weekday:'short'})+' '+Math.round(d.temperature_2m_max[x.i])+'°'+
          (rain >= 30 ? '<br>💧'+rain+'%' : '')+'</span>';
      }).join('');
    };
    if(tripWxCache[key]){ done(tripWxCache[key]); return; }
    fetch(wxUrl(s)).then(r => { if(!r.ok) throw new Error('bad'); return r.json(); })
      .then(j => { tripWxCache[key] = j.daily; done(j.daily); }).catch(() => {});
  }
  $('tripsBody').addEventListener('click', e => {
    const card = e.target.closest('[data-id]'); if(!card) return;
    const t = trips.find(x => x.id === card.dataset.id); if(!t) return;
    const act = e.target.closest('[data-act]');
    if(!act){ openTripForm(t); return; }
    const a = act.dataset.act;
    if(a === 'pack') openPack(t.id);
    else if(a === 'cal') addToCalendar(t);
    else if(a === 'dir') CM.dir(t.spotId);
    else if(a === 'map'){ switchTab('map'); setTimeout(() => { map.invalidateSize(); focusSpot(t.spotId, 11); }, 80); }
  });

  /* 'Away now' banner on the map + the badge on the Trips tab */
  function updateTripChrome(upcoming, today){
    const t = upcoming[0], banner = $('awayBanner'), dot = $('tripsDot');
    banner.classList.add('hidden'); dot.classList.add('hidden');
    if(!t) return;
    const s = byId(t.spotId), name = s ? s.name : 'your trip';
    const toStart = daysBetween(today, t.start);
    if(t.start <= today){
      const left = daysBetween(today, t.end);
      banner.className = 'away-banner';
      banner.innerHTML = '<span class="em">⛺</span><span>At '+esc(name)+'<small>'+
        (left === 0 ? 'Last day — tap for the trip' : left+' night'+(left===1?'':'s')+' left · tap for the trip')+'</small></span>';
      dot.textContent = '⛺'; dot.classList.remove('hidden');
    }else if(toStart <= 2){
      banner.className = 'away-banner soon';
      banner.innerHTML = '<span class="em">🎒</span><span>'+esc(name)+' '+(toStart === 1 ? 'tomorrow!' : 'in 2 days')+
        '<small>'+packStats(t).done+'/'+packStats(t).total+' packed · tap for the list</small></span>';
      dot.textContent = toStart; dot.classList.remove('hidden');
    }else if(toStart <= 30){
      dot.textContent = toStart; dot.classList.remove('hidden');
    }
  }
  $('awayBanner').addEventListener('click', () => switchTab('trips'));

  /* =======================================================================
     AUTO-SNAPSHOTS — a quiet daily copy (max 8) so a bad import or an
     accidental delete is never fatal.
     ======================================================================= */
  function loadSnaps(){
    try{ const a = JSON.parse(localStorage.getItem(SNAP_KEY)||'[]'); return Array.isArray(a) ? a : []; }
    catch(e){ return []; }
  }
  function takeSnapshot(reason){
    let snaps = loadSnaps();
    const today = isoToday();
    if(reason === 'daily' && snaps[0] && snaps[0].date === today) return;
    snaps.unshift({ date: today, reason, spots: JSON.parse(JSON.stringify(spots)), trips: JSON.parse(JSON.stringify(trips)) });
    snaps = snaps.slice(0, 8);
    try{ localStorage.setItem(SNAP_KEY, JSON.stringify(snaps)); }
    catch(e){ try{ localStorage.setItem(SNAP_KEY, JSON.stringify(snaps.slice(0, 3))); }catch(e2){} }
  }
  function openSnapPicker(){
    const snaps = loadSnaps(), list = $('snapList');
    list.innerHTML = snaps.length
      ? snaps.map((sn, i) =>
          '<button type="button" data-i="'+i+'"><span>'+
          new Date(sn.date+'T12:00').toLocaleDateString('en-AU',{weekday:'short', day:'numeric', month:'short'})+
          (sn.reason !== 'daily' ? ' · '+esc(sn.reason) : '')+
          '</span><b>'+sn.spots.length+' spots'+(sn.trips && sn.trips.length ? ' · '+sn.trips.length+' trips' : '')+'</b></button>'
        ).join('')
      : '<div class="empty">No snapshots yet — one is saved automatically each day you open the app.</div>';
    list.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const sn = loadSnaps()[+b.dataset.i]; if(!sn) return;
      if(!confirm('Go back to the snapshot from '+shortDate(sn.date)+' ('+sn.spots.length+' spots)? Your current data is snapshotted first, so you can change your mind.')) return;
      takeSnapshot('before restore');
      spots = sn.spots; trips = sn.trips || [];
      applyInfo(spots);
      save(); saveTrips();
      renderMarkers(); renderTrips();
      $('snapOverlay').classList.add('hidden');
      toast('Snapshot restored ('+spots.length+' spots)');
    }));
    $('snapOverlay').classList.remove('hidden');
  }
  $('restoreBtn').addEventListener('click', openSnapPicker);
  $('snapClose').addEventListener('click', () => $('snapOverlay').classList.add('hidden'));

  /* gentle 'save a backup' reminder every ~4 weeks */
  (function(){
    const now = Date.now(), FOUR_WEEKS = 28*24*60*60*1000;
    let first = +lsGet('cm.firstRun') || 0;
    if(!first){ first = now; lsSet('cm.firstRun', String(now)); }
    const lastExport = +lsGet('cm.lastExport') || first;
    const snooze = +lsGet('cm.nudgeSnooze') || 0;
    if(now - lastExport > FOUR_WEEKS && now - snooze > FOUR_WEEKS) $('nudge').classList.remove('hidden');
    $('nudgeGo').addEventListener('click', () => $('exportBtn').click());
    $('nudgeX').addEventListener('click', () => { lsSet('cm.nudgeSnooze', String(Date.now())); $('nudge').classList.add('hidden'); });
  })();

  /* =======================================================================
     OFFLINE MAP AREAS — download the map around a spot so it still draws
     with no reception. Tiles go in their own cache that sw.js never trims.
     ======================================================================= */
  function loadOff(){ try{ const a = JSON.parse(lsGet(OFF_KEY)||'[]'); return Array.isArray(a) ? a : []; }catch(e){ return []; } }
  let offAreas = loadOff();
  const offSaving = {};
  function offlineFor(id){ return offAreas.find(a => a.id === id); }
  // every tile address Leaflet would ask for around a point, zoom 8 → 15
  function tileURLs(lat, lng, style){
    const out = [], rad = lat*Math.PI/180;
    const x = (lo, z) => Math.floor((lo+180)/360 * Math.pow(2,z));
    const y = (la, z) => { const r = la*Math.PI/180; return Math.floor((1 - Math.log(Math.tan(r) + 1/Math.cos(r))/Math.PI)/2 * Math.pow(2,z)); };
    [[8,11,20],[12,13,8],[14,15,3]].forEach(([z0, z1, km]) => {
      const dLat = km/110.574, dLng = km/(111.32*Math.cos(rad));
      for(let z = z0; z <= z1; z++){
        for(let tx = x(lng-dLng, z); tx <= x(lng+dLng, z); tx++){
          for(let ty = y(lat+dLat, z); ty <= y(lat-dLat, z); ty++){
            STYLES[style].tiles.forEach(t => {
              if(z > t.max) return;
              out.push(t.url.replace('{z}', z).replace('{x}', tx).replace('{y}', ty)
                .replace('{s}', t.sub ? t.sub[Math.abs(tx+ty) % t.sub.length] : ''));
            });
          }
        }
      }
    });
    return out;
  }
  function refreshOffBtn(id){
    if(openId !== id) return;
    const b = $('ssOffBtn'); if(!b) return;
    b.innerHTML = offBtnInner(offlineFor(id), offSaving[id]);
    b.classList.toggle('done', !!offlineFor(id));
  }
  async function saveOffline(s){
    if(offlineFor(s.id)){ toast('Already saved — manage it under Search › Offline maps'); return; }
    if(offSaving[s.id] != null) return;
    if(!('caches' in window) || !navigator.serviceWorker){ toast('Offline maps need the app opened from its web address.'); return; }
    if(navigator.onLine === false){ toast('Needs internet to download the map.'); return; }
    const style = curStyle, urls = tileURLs(s.lat, s.lng, style);
    offSaving[s.id] = 0; refreshOffBtn(s.id);
    toast('Saving the '+STYLES[style].label.toLowerCase()+' map around '+s.name+'…');
    let ok = 0, done = 0, next = 0;
    try{
      const cache = await caches.open(SAVED_CACHE);
      const worker = async () => {
        while(next < urls.length){
          const u = urls[next++];
          try{ const r = await fetch(u, { mode:'cors' }); if(r.ok){ await cache.put(u, r); ok++; } }catch(e){}
          done++;
          const pct = Math.round(done/urls.length*100);
          if(pct !== offSaving[s.id]){ offSaving[s.id] = pct; refreshOffBtn(s.id); }
        }
      };
      await Promise.all([0,1,2,3,4,5].map(worker));
    }catch(e){}
    delete offSaving[s.id];
    if(ok > 0){
      offAreas = offAreas.filter(a => a.id !== s.id);
      offAreas.push({ id:s.id, name:s.name, style, lat:s.lat, lng:s.lng, n:ok, at:isoToday() });
      lsSet(OFF_KEY, JSON.stringify(offAreas));
      toast(ok < urls.length*0.9 ? 'Saved '+ok+' of '+urls.length+' map pieces — try again with better signal for the rest'
                                 : '📴 Map around '+s.name+' saved — it works with no reception');
    }else{
      toast('Could not download the map — check your internet.');
    }
    renderOffList();
    if(openId === s.id) renderSpotSheet();
  }
  async function removeOffline(id){
    const a = offlineFor(id); if(!a) return;
    try{
      const cache = await caches.open(SAVED_CACHE);
      await Promise.all(tileURLs(a.lat, a.lng, a.style).map(u => cache.delete(u)));
    }catch(e){}
    offAreas = offAreas.filter(x => x.id !== id);
    lsSet(OFF_KEY, JSON.stringify(offAreas));
    renderOffList();
    if(openId === id) renderSpotSheet();
    toast('Offline map removed');
  }
  function renderOffList(){
    $('offList').innerHTML = offAreas.length
      ? offAreas.map(a => '<div class="off-row"><span>'+esc(a.name)+'<small>'+STYLES[a.style].label+' map · '+a.n+' pieces · saved '+shortDate(a.at)+'</small></span>'+
          '<button data-id="'+esc(a.id)+'">Remove</button></div>').join('')
      : '<div class="hint" style="margin:0">None yet — open a spot and tap <b>📴 Save map offline</b> before a trip.</div>';
  }
  $('offList').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if(b) removeOffline(b.dataset.id); });

  /* =======================================================================
     SHEETS: tap outside or press Esc to close
     ======================================================================= */
  document.querySelectorAll('.overlay').forEach(o => o.addEventListener('click', e => {
    if(e.target !== o || o.id === 'formOverlay') return;
    if(o.id === 'importOverlay') pendingImport = null;
    if(o.id === 'tripOverlay') editingTripId = null;
    o.classList.add('hidden');
    if(o.id === 'packOverlay') renderTrips();
  }));
  document.addEventListener('keydown', e => {
    if(e.key !== 'Escape') return;
    const open = [...document.querySelectorAll('.overlay')].filter(o => !o.classList.contains('hidden')).pop();
    if(open){ if(open.id === 'formOverlay') closeForm(); else open.click(); return; }
    if(!$('styleMenu').classList.contains('hidden')){ $('styleMenu').classList.add('hidden'); return; }
    closeSpot();
  });

  /* =======================================================================
     PWA: manifest + icons generated in-page, service worker in sw.js
     ======================================================================= */
  function buildIcons(){
    const icons = []; let apple = '';
    [192,512].forEach(sz => {
      const c = document.createElement('canvas'); c.width = c.height = sz;
      const x = c.getContext('2d'), u = sz/24;
      const g = x.createLinearGradient(0, 0, sz, sz); g.addColorStop(0, '#4caf50'); g.addColorStop(1, '#1b5e20');
      x.fillStyle = g; x.fillRect(0,0,sz,sz);
      x.fillStyle = '#ffffff';
      x.beginPath();
      x.moveTo(12*u,5*u); x.lineTo(21*u,19*u); x.lineTo(3*u,19*u); x.closePath();
      x.moveTo(12*u,11*u); x.lineTo(15*u,19*u); x.lineTo(9*u,19*u); x.closePath();
      x.fill('evenodd');
      const url = c.toDataURL('image/png');
      icons.push({ src:url, sizes:sz+'x'+sz, type:'image/png', purpose:'any maskable' });
      if(sz===192) apple = url;
    });
    return { icons, apple };
  }
  try{
    const { icons, apple } = buildIcons();
    const base = location.href.split('#')[0].split('?')[0];
    const dir = base.substring(0, base.lastIndexOf('/')+1);
    const manifest = { name:'Camping Map', short_name:'Camping Map', description:'Track camping spots on a map.',
      start_url:base, scope:dir, display:'standalone', background_color:'#eef3ee', theme_color:'#2e7d32', icons };
    const ml = document.createElement('link'); ml.rel='manifest';
    ml.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], {type:'application/manifest+json'}));
    document.head.appendChild(ml);
    const al = document.createElement('link'); al.rel='apple-touch-icon'; al.href=apple; document.head.appendChild(al);
  }catch(e){}
  if('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    try{ navigator.serviceWorker.register('sw.js').catch(() => {}); }catch(e){}
  }
  (function(){
    const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if(!canHover && !installed && lsGet('cm.hint') !== '1'){
      const h = $('installHint'); h.classList.add('show');
      $('hintClose').addEventListener('click', () => { h.classList.remove('show'); lsSet('cm.hint','1'); });
    }
  })();

  /* =======================================================================
     GO
     ======================================================================= */
  renderMarkers();
  renderTrips();
  renderOffList();
  takeSnapshot('daily');
  refreshRoadData();
  if(lsGet('cm.rings') === '1') setRings(true);
  setTimeout(() => map.invalidateSize(), 200);
  window.CampingMap = { version: 5 };      // handy for checking which version a phone has loaded
})();
