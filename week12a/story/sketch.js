// =====================================================================
// STORY SKETCH – the map and everything drawn on it
//
// Three layers, back to front:
//   1. #map      a real street map (MapLibre + free OpenFreeMap tiles)
//   2. #overlay  this p5 sketch: the L, the venues, the glows, the trail
//   3. #story    the scrolling text (story.js + chapters.json)
//
// Each frame, p5 asks the street map where a longitude/latitude is on
// screen (toScreen) and draws there, so the marks stay on the streets.
//
// Data files (from the prep sketch) go in /data:
//   lline.json, venues.json, hood_counts.json, centers.json, areas.json
//
// Other files: story.js (scrolling), areas.js (neighborhood shading and
// stats), media.js (photos, video, Street View), chapters.json (the story),
// venue_media.json (photos and videos for the venues you choose).
// =====================================================================


// ---------------------------------------------------------------------
// SETTINGS – everything you might want to change is here
// ---------------------------------------------------------------------
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// How much of the street map to show:
//   1 = very simple: water, parks, main avenues, neighborhood names
//   2 = in between: + all ordinary streets, no buildings or street names
//   3 = full street map (only shop icons and house numbers hidden)
const DETAIL = 2;

// Dark look: the street map is inverted and toned down (a CSS filter),
// and the p5 marks use light, bright colors so they stand out.
const MAP_FILTER = 'invert(1) hue-rotate(180deg) saturate(0.35) brightness(0.85) contrast(0.95)';
const C = {
  pin: '#ff4f86', landmark: '#9a9aa2', line: '#d9dade', lineEdge: '#141418', station: '#141418',
  glow: [255, 150, 60], trail: '#a98bff', label: '#ecebe7', halo: 'rgba(20,20,24,0.9)',
  tooltip: [24, 24, 28, 240]
};


// Each decade gets its own atmosphere: the street map is tinted and
// warmed or cooled, and the accent color of the text changes. The data
// colors (dots, glows, L) stay the same so they always mean the same thing.
// Between decades the look blends smoothly.
//   sepia: 0..1 aged-photo warmth   hue: degrees to shift the map's colors
//   tint: [r, g, b, strength] a color wash over the map   accent: titles and highlights
const DECADE_LOOKS = {
  1970: { sepia: 0.45, hue: -10, tint: [255, 170, 80, 0.10], accent: '#ffb36b' },
  1980: { sepia: 0.15, hue: 0,   tint: [255, 60, 150, 0.08], accent: '#ff6fa8' },
  1990: { sepia: 0.10, hue: 20,  tint: [80, 220, 170, 0.07], accent: '#5fe0b8' },
  2000: { sepia: 0,    hue: 0,   tint: [90, 150, 255, 0.07], accent: '#7fb0ff' },
  2010: { sepia: 0,    hue: 0,   tint: [170, 130, 255, 0.07], accent: '#b49bff' },
  2020: { sepia: 0,    hue: 0,   tint: [0, 0, 0, 0],          accent: '#ff4f86' }
};
const USE_DECADE_LOOKS = true;


// ---------------------------------------------------------------------
// STATE – what the overlay shows right now. story.js changes it;
// draw() only reads it.
// ---------------------------------------------------------------------
const state = {
  year: 1970, targetYear: 1970,     // year eases toward targetYear
  highlight: [],                    // venue ids to ring and label
  layers: { glows: false, trail: false, shade: false },
  fade:   { glows: 0, trail: 0, shade: 0 },   // 0..1, so layers fade in and out
  shade: null,                      // what neighborhoods are shaded by (see METRICS in areas.js)
  stats: null,                      // neighborhood name whose stats panel is open
  explore: false                    // true = the person can move the map
};

let data = {};
let map;
let mapReady = false;
let playing = false;
let hovered = null;
const el = {};


// ---------------------------------------------------------------------
// p5
// ---------------------------------------------------------------------
function preload() {
  for (const name of ['lline', 'venues', 'hood_counts', 'centers']) {
    data[name] = loadJSON(`data/${name}.json`);
  }
}

function setup() {
  createCanvas(windowWidth, windowHeight).parent('overlay');
  for (const k in data) data[k] = Object.values(data[k]);   // p5 loads arrays as objects
  textFont('system-ui');

  map = new maplibregl.Map({
    container: 'map', style: MAP_STYLE,
    center: [-73.955, 40.705], zoom: 11.6,
    attributionControl: { compact: true }
  });
  setMapInteractive(false);
  map.on('error', () => console.warn('Street map could not load: check the internet connection.'));
  // clicking a venue that has photos or video opens them
  map.on('click', () => { if (hovered && hasMedia(hovered.id)) openVenuePanel(hovered); });
  map.on('mousemove', () => { map.getCanvas().style.cursor = hovered && hasMedia(hovered.id) ? 'pointer' : ''; });
  document.querySelector('.venue-close').addEventListener('click', closeVenuePanel);
  document.getElementById('venue-panel').addEventListener('click', e => { if (e.target.id === 'venue-panel') closeVenuePanel(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeVenuePanel(); });
  map.on('load', () => {
    quietMap();
    map.getCanvas().style.filter = MAP_FILTER;
    setupAreas().then(() => {                         // areas.js: shading + stats
      mapReady = true;
      if (window.onMapReady) window.onMapReady();    // story.js starts here
    });
  });

  for (const id of ['year-big', 'year-sub', 'controls', 'year', 'play', 'back', 'tint']) el[id] = document.getElementById(id);
  el.shadeSelect = document.getElementById('shade-select');
  el.shadeSelect.addEventListener('change', () => {
    state.shade = el.shadeSelect.value || null;
    state.layers.shade = !!state.shade;
  });
  el.year.addEventListener('input', () => { state.year = state.targetYear = float(el.year.value); playing = false; updateControls(); });
  el.play.addEventListener('click', () => {
    playing = !playing;
    if (playing && state.year > 2025.5) state.year = state.targetYear = 1965;   // at the end: start over
    updateControls();
  });
}

function draw() {
  clear();
  if (!mapReady) return;
  ease();
  if (USE_DECADE_LOOKS) applyDecadeLook();
  updateAreas();
  if (state.fade.glows > 0.01) drawGlows();
  drawLLine();
  if (state.fade.trail > 0.01) drawTrail();
  drawVenues();
  drawTooltip();
  updateYearBox();
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); }


// ---------------------------------------------------------------------
// The street map
// ---------------------------------------------------------------------

// Hide parts of the street map according to DETAIL.
let buildingLayers = [];            // 3D buildings: hidden, but a chapter can show them

function quietMap() {
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'fill-extrusion') buildingLayers.push(layer.id);
    const id = layer.id;
    const src = layer['source-layer'] || '';            // the kind of map data a layer draws
    let hide = /poi|housenumber|aerialway|aeroway/.test(id + ' ' + src);
    if (DETAIL <= 2) {
      if (/building|landuse|mountain_peak/.test(src)) hide = true;
      if (src === 'transportation_name') hide = true;    // street names
      if (src === 'transportation' && /service|path|track|pedestrian|rail|transit|ferry|tunnel|cable/.test(id)) hide = true;
    }
    if (DETAIL <= 1) {
      if (src === 'transportation' && !/motorway|trunk|primary/.test(id)) hide = true;
      if (src === 'place' && /village|hamlet|isolated|quarter/.test(id)) hide = true;
    }
    if (hide) map.setLayoutProperty(id, 'visibility', 'none');
    else if (DETAIL <= 2 && src === 'transportation' && layer.type === 'line') map.setPaintProperty(id, 'line-opacity', 0.55);
  }
}

// Map features a chapter can switch on, e.g. "mapLayers": { "buildings3d": true }
function setMapLayers(opts = {}) {
  for (const id of buildingLayers) map.setLayoutProperty(id, 'visibility', opts.buildings3d ? 'visible' : 'none');
}

// The decade's look, blended between this decade and the next.
let lastLook = '';
function applyDecadeLook() {
  const y = constrain(state.year, 1970, 2020);
  const d0 = floor(y / 10) * 10, d1 = min(d0 + 10, 2020);
  const t = constrain((y - d0) / 10, 0, 1);
  const a = DECADE_LOOKS[d0], b = DECADE_LOOKS[d1];
  const sepia = lerp(a.sepia, b.sepia, t).toFixed(2), hue = lerp(a.hue, b.hue, t).toFixed(0);
  const tint = a.tint.map((v, i) => lerp(v, b.tint[i], t));
  const accent = lerpColor(color(a.accent), color(b.accent), t).toString('#rrggbb');
  const key = `${sepia}|${hue}|${tint.map(v => v.toFixed(2)).join(',')}|${accent}`;
  if (key === lastLook) return;                 // nothing changed: don't touch the page
  lastLook = key;
  map.getCanvas().style.filter = `${MAP_FILTER} sepia(${sepia}) hue-rotate(${hue}deg)`;
  el.tint.style.background = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${tint[3]})`;
  document.documentElement.style.setProperty('--accent', accent);
}

// During the story the map only moves when a chapter tells it to.
function setMapInteractive(on) {
  for (const h of ['scrollZoom', 'dragPan', 'boxZoom', 'doubleClickZoom', 'touchZoomRotate', 'keyboard']) {
    on ? map[h].enable() : map[h].disable();
  }
  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
}

// [lng, lat] -> [x, y] on screen
function toScreen(lng, lat) {
  const p = map.project([lng, lat]);
  return [p.x, p.y];
}

// marks grow a little as you zoom in, but less than the map does
function sizeScale() { return constrain(pow(2, (map.getZoom() - 12) * 0.45), 0.7, 2.2); }


// ---------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------
function ease() {
  if (playing) {
    state.year = state.targetYear = min(2026, state.year + deltaTime / 1000 * 2.5);
    if (state.year >= 2026) playing = false;
    el.year.value = state.year; updateControls();
  } else {
    state.year = lerp(state.year, state.targetYear, 0.07);
  }
  for (const k in state.fade) state.fade[k] = lerp(state.fade[k], state.layers[k] ? 1 : 0, 0.07);
}

// 0..1: fades in during the opening year, out during the year after closing
function presence(start, end) {
  if (!start) return 0;
  const close = end || 2027;
  return min(constrain(state.year - start + 1, 0, 1), constrain(close + 1 - state.year, 0, 1));
}


// ---------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------
function drawGlows() {
  noStroke();
  const k = sizeScale();
  const decade = floor(state.year / 10) * 10;
  const t = (state.year - decade) / 10;
  for (const h of data.hood_counts) {
    const now = h.byDecade[decade] || 0;
    const n = lerp(now, h.byDecade[decade + 10] || now, t);   // grow smoothly toward the next decade
    if (n <= 0.01) continue;
    const [x, y] = toScreen(...h.lngLat);
    const strength = min(1, n) * state.fade.glows;
    for (let i = 3; i > 0; i--) {
      fill(...C.glow, (30 + 14 * min(n, 4)) * strength);
      circle(x, y, (14 + n * 6) * i * k);
    }
  }
}

function drawLLine() {
  const pts = data.lline.map(s => toScreen(s.lng, s.lat));
  noFill(); strokeJoin(ROUND);
  stroke(C.lineEdge); strokeWeight(6); polyline(pts);      // casing, like a transit map
  stroke(C.line); strokeWeight(3); polyline(pts);
  strokeWeight(1.5); fill(C.station);
  for (const [x, y] of pts) circle(x, y, 7);
  if (map.getZoom() > 13.2) {                              // station names when zoomed in
    textSize(11); textAlign(LEFT, CENTER);
    data.lline.forEach((s, i) => haloText(s.name, pts[i][0] + 8, pts[i][1] - 8, C.label));
  }
}

// The decade averages, each shown at the middle of its decade,
// with the newest point sliding toward the next one.
function drawTrail() {
  const c = data.centers;
  const pts = [];
  for (let i = 0; i < c.length; i++) {
    if (state.year >= c[i].decade + 5) pts.push({ ll: c[i].lngLat, label: `${c[i].decade}s` });
    else if (i > 0 && state.year >= c[i - 1].decade + 5) {
      const t = (state.year - (c[i - 1].decade + 5)) / 10;
      pts.push({ ll: [lerp(c[i - 1].lngLat[0], c[i].lngLat[0], t), lerp(c[i - 1].lngLat[1], c[i].lngLat[1], t)] });
    }
  }
  if (pts.length === 0) return;
  const xy = pts.map(p => toScreen(...p.ll));
  const col = color(C.trail); col.setAlpha(255 * state.fade.trail);
  stroke(col); strokeWeight(3); noFill(); polyline(xy);
  textSize(11); textAlign(LEFT, BOTTOM);
  pts.forEach((p, i) => {
    const [x, y] = xy[i];
    stroke(255, 255 * state.fade.trail); strokeWeight(1.5); fill(col);
    circle(x, y, p.label ? 9 : 14);
    if (p.label) haloText(p.label, x + 7, y - 4, col);
  });
}

function drawVenues() {
  hovered = null;
  const k = sizeScale();
  const anyHighlight = state.highlight.length > 0;
  const labels = [];
  for (const v of data.venues) {
    const a = presence(v.start, v.end);
    if (a <= 0) continue;
    const [x, y] = toScreen(v.lng, v.lat);
    const lit = state.highlight.includes(v.id);
    const alpha = 255 * a * (anyHighlight && !lit ? 0.4 : 1);   // others dim during a highlight
    const d = (v.kind === 'landmark' ? 7 : 9) * k;
    const col = color(v.kind === 'landmark' ? C.landmark : C.pin); col.setAlpha(alpha);
    stroke(255, alpha); strokeWeight(1.5); fill(col);
    circle(x, y, d);
    if (hasMedia(v.id)) {                                       // ring = has photos or video
      const ring = color(C.label); ring.setAlpha(alpha);
      noFill(); stroke(ring); strokeWeight(1.5);
      circle(x, y, d + 8);
    }
    if (lit) {
      let ly = y;                                                  // stack names at the same address
      while (labels.some(l => abs(l.x - x) < 80 && abs(l.y - ly) < 15)) ly += 15;
      labels.push({ x, y: ly });
      textSize(12); textAlign(LEFT, CENTER);
      const c = color(C.label); c.setAlpha(255 * a);
      haloText(v.name, x + d / 2 + 5, ly, c);
    }
    if (dist(mouseX, mouseY, x, y) < max(8, d)) hovered = v;
  }
}

function drawTooltip() {
  if (!hovered || !state.explore) return;
  const v = hovered;
  const line2 = `${v.start || '?'}–${v.end || 'today'} · ${v.nta}` + (hasMedia(v.id) ? ' · click for photos' : '');
  textSize(12); textAlign(LEFT, TOP); noStroke();
  const w = max(textWidth(v.name), textWidth(line2)) + 20;
  fill(...C.tooltip); rect(mouseX + 14, mouseY + 14, w, 42, 6);
  fill(C.label); text(`${v.name}\n${line2}`, mouseX + 24, mouseY + 21);
}


// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------
function polyline(pts) {
  beginShape(); for (const [x, y] of pts) vertex(x, y); endShape();
}

// text with a soft outline so it reads on any part of the map
function haloText(str, x, y, col) {
  stroke(C.halo); strokeWeight(3); fill(col);
  text(str, x, y);
  noStroke();
}

function updateYearBox() {
  el['year-big'].textContent = floor(state.year);
  const open = data.venues.filter(v => v.kind === 'pin' && presence(v.start, v.end) > 0.5).length;
  el['year-sub'].textContent = `${open} named DIY space${open === 1 ? '' : 's'} open`;
}

function updateControls() { el.play.textContent = playing ? 'Pause' : 'Play'; }
