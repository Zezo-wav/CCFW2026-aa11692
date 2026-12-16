// =====================================================================
// PREP SKETCH: run once on your own computer.
// Reads the raw files, applies the privacy rules, measures everything
// along the L, and saves small clean JSON files for the story sketch.
//
// Put these files in a folder called "raw" next to this sketch:
//   raw/DIY_SPACES.csv
//   raw/boroughs.geojson
//   raw/neighborhoods.geojson
//   raw/l_stations.geojson
// Optional, for rents and who lived where (see census.js):
//   raw/tracts.csv + the LTDB files in raw/ltdb/
//   raw/neighborhood_stats.csv  numbers you type in yourself; they win
//                               over the census numbers where both exist
//
// Press S to save the output files once the preview looks right.
// =====================================================================

const SIZE = 1000;                // output coordinates run 0..1000
const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];
const NOW = 2026;                 // open venues count as active until now

// Study area: Lower Manhattan to Canarsie and Ridgewood (lng/lat)
const STUDY_AREA = { west: -74.02, east: -73.88, south: 40.64, north: 40.75 };

let rawVenues, rawBoroughs, rawHoods, rawStations;
let rawStats = null;              // optional: raw/neighborhood_stats.csv
let censusStats = null;           // optional: from the LTDB files (census.js)

// Numbers per neighborhood and decade that the story can show.
// Column names in raw/neighborhood_stats.csv (one row per neighborhood + decade).
const STAT_FIELDS = ['median_rent', 'median_income', 'pct_hispanic', 'pct_black', 'pct_white', 'pct_asian', 'pct_foreign_born'];
const NEAR_L = 160;               // neighborhoods whose center is this close to the L (map units, ~2 km) are kept
let projection;
let out = {};                     // everything we will save
let pinCounts = {};               // neighborhood -> decade -> named spaces open
let log = [];                     // warnings shown on screen
let report = [];                  // every DIY space and where it was placed

function preload() {
  rawVenues   = loadTable('raw/DIY_SPACES.csv', 'csv', 'header');
  rawBoroughs = loadJSON('raw/boroughs.geojson');
  rawHoods    = loadJSON('raw/neighborhoods.geojson');
  rawStations = loadJSON('raw/l_stations.geojson');
}

let status = 'Starting…';          // shown on screen while files are read
let built = false;

function setup() {
  createCanvas(SIZE, SIZE);
  init();
}

// While the files are being read, show what's happening.
function draw() {
  if (built) return;
  background(17); fill(220); noStroke(); textSize(14); textAlign(LEFT, TOP);
  text(status, 16, 20, SIZE - 32);
}

// The optional files are loaded here rather than in preload(),
// because a missing file in preload() would stop the sketch.
async function init() {
  try {
    status = 'Reading raw/neighborhood_stats.csv…';
    const statsFile = 'raw/neighborhood_stats.csv';
    if (await fetchText(statsFile)) rawStats = await new Promise(ok => loadTable(statsFile, 'csv', 'header', ok, () => ok(null)));
    censusStats = await loadCensus(log, msg => status = msg);
    status = 'Building the map data…';
    build();
    built = true;
  } catch (e) {
    // show the problem instead of hanging on "loading"
    status = `Something went wrong:\n\n${e.message}\n\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}\n\nSend this message to Claude.`;
    console.error(e);
  }
}

function build() {
  setupProjection();
  toLngLatIfNeeded(rawBoroughs);
  toLngLatIfNeeded(rawHoods);
  checkShapes(rawBoroughs, 'boroughs');
  checkShapes(rawHoods, 'neighborhoods');

  out.boroughs      = projectAreas(rawBoroughs.features, f => ({ name: f.properties.BoroName }));
  out.neighborhoods = projectAreas(rawHoods.features,    f => ({ name: f.properties.NTAName, code: f.properties.NTACode }));
  out.lline         = projectStations(rawStations.features);
  buildVenues();
  buildDecadeCenters();
  buildAreas();

  noLoop();
  drawPreview();
}

function keyPressed() {
  if (key === 's' || key === 'S') {
    saveJSON(out.boroughs,      'boroughs.json');
    saveJSON(out.neighborhoods, 'neighborhoods.json');
    saveJSON(out.lline,         'lline.json');
    saveJSON(out.venues,        'venues.json');
    saveJSON(out.hoodCounts,    'hood_counts.json');
    saveJSON(out.centers,       'centers.json');
    saveJSON(out.areas,         'areas.json');
    if (censusStats) saveStrings(censusTableLines(censusStats), 'neighborhood_stats_from_census', 'csv');
  }
}

// ---------------------------------------------------------------------
// 1. Projection: lng/lat -> x,y on a 1000 x 1000 canvas
// ---------------------------------------------------------------------
function setupProjection() {
  const a = STUDY_AREA;
  // two corner points are enough to fit the map to the canvas
  const corners = { type: 'MultiPoint', coordinates: [[a.west, a.south], [a.east, a.north]] };
  projection = d3.geoMercator().fitExtent([[0, 0], [SIZE, SIZE]], corners);
}

function project(lng, lat) {
  const [x, y] = projection([lng, lat]);
  return [round1(x), round1(y)];
}

function round1(n) { return Math.round(n * 10) / 10; }

// x,y on the 1000 x 1000 map -> [lng, lat], for drawing on a real street map
function unproject(x, y) {
  const [lng, lat] = projection.invert([x, y]);
  return [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
}

// NYC Planning's own coordinate system (feet). Files exported without
// "-proj wgs84" use it; this turns them into longitude/latitude.
const NYC_FEET = '+proj=lcc +lat_1=41.03333333333333 +lat_2=40.66666666666666 +lat_0=40.16666666666666 +lon_0=-74 +x_0=300000.0000000001 +y_0=0 +ellps=GRS80 +datum=NAD83 +to_meter=0.3048006096012192 +no_defs';

function toLngLatIfNeeded(fc) {
  const first = fc.features.find(f => f.geometry);
  if (!first) return fc;
  let pt = first.geometry.coordinates;
  while (Array.isArray(pt[0])) pt = pt[0];
  if (Math.abs(pt[0]) <= 180 && Math.abs(pt[1]) <= 90) return fc;      // already longitude/latitude
  const convert = ring => ring.map(([x, y]) => proj4(NYC_FEET, 'WGS84', [x, y]));
  for (const f of fc.features) {
    if (!f.geometry) continue;
    const g = f.geometry;
    if (g.type === 'Polygon') g.coordinates = g.coordinates.map(convert);
    if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(p => p.map(convert));
  }
  return fc;
}

// ---------------------------------------------------------------------
// 2. Map areas (boroughs, neighborhoods) -> lists of projected rings
// ---------------------------------------------------------------------
function checkShapes(fc, label) {
  const empty = fc.features.filter(f => !f.geometry).length;
  if (empty > 0) log.push(`WARNING: ${empty} of ${fc.features.length} ${label} have no shape. Re-export from mapshaper with .shp/.shx/.dbf/.prj loaded together.`);
}

function projectAreas(features, getProps) {
  const result = [];
  for (const f of features) {
    if (!f.geometry) continue;
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const rings = [];
    for (const poly of polygons) {
      for (const ring of poly) rings.push(ring.map(([lng, lat]) => project(lng, lat)));
    }
    result.push({ ...getProps(f), center: ringsCenter(rings), rings });
  }
  return result;
}

// ---------------------------------------------------------------------
// 3. The L line: stations in order, with their stop number
// ---------------------------------------------------------------------
function projectStations(features) {
  return features.map((f, i) => {
    const [lng, lat] = f.geometry.coordinates;
    const [x, y] = project(lng, lat);
    return { stop: i, name: f.properties.name, x, y, lng, lat };
  });
}

// Position along the L, in stops (e.g. 5.4 = between stop 5 and 6).
// Finds the closest point on the line through the stations.
function stopsAlongL(x, y) {
  const st = out.lline;
  let best = { dist: Infinity, stop: 0 };
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = constrain(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    const px = a.x + t * dx, py = a.y + t * dy;
    const d = dist(x, y, px, py);
    if (d < best.dist) best = { dist: d, stop: i + t };
  }
  return round1(best.stop);
}

// ---------------------------------------------------------------------
// 4. Venues: apply the privacy rules
//    pin / landmark -> exact point, name kept
//    hood           -> only counted per neighborhood (no name, no point)
//    context / hidden / text -> not exported at all
// ---------------------------------------------------------------------
function buildVenues() {
  out.venues = [];
  const counts = {};                       // neighborhood -> decade -> count
  out.diyPositions = [];                   // used for decade centers (not saved)

  for (const row of rawVenues.rows) {
    const v = {
      id: row.get('id'), name: row.get('Name'), map: row.get('map'),
      type: row.get('Type'), start: int(row.get('start')) || null, end: int(row.get('end')) || null,
      lat: float(row.get('lat')), lng: float(row.get('lng')), nta: row.get('nta')
    };
    const hasPoint = !isNaN(v.lat) && !isNaN(v.lng);
    if (hasPoint) {
      const found = neighborhoodAt(v.lng, v.lat);
      if (!found && (v.map === 'pin' || v.map === 'hood')) log.push(`${v.name}: its point is outside every neighborhood (check lat/lng)`);
      v.nta = found || v.nta;
    }
    if ((v.map === 'pin' || v.map === 'hood') && !v.start) log.push(`${v.name}: no opening year, so it never lights up`);
    if (v.map === 'pin' || v.map === 'hood') report.push(`${v.map.padEnd(4)} ${String(v.start || '?')}-${v.end || 'now'}  ${v.nta}  · ${v.name}`);

    if (v.map === 'pin' || v.map === 'landmark') {
      const [x, y] = project(v.lng, v.lat);
      out.venues.push({ id: v.id, name: v.name, kind: v.map, type: v.type,
                        start: v.start, end: v.end, x, y, lng: v.lng, lat: v.lat,
                        stop: stopsAlongL(x, y), nta: v.nta });
      if (v.map === 'pin') {
        out.diyPositions.push({ start: v.start, end: v.end, x, y });
        for (const d of DECADES) if (activeIn(v, d)) {
          pinCounts[v.nta] = pinCounts[v.nta] || {};
          pinCounts[v.nta][d] = (pinCounts[v.nta][d] || 0) + 1;
        }
      }
    }
    else if (v.map === 'hood') {
      const hood = out.neighborhoods.find(n => n.name === v.nta);
      if (!hood) { log.push(`No neighborhood called "${v.nta}" for ${v.name}: not counted`); continue; }
      for (const d of DECADES) {
        if (activeIn(v, d)) {
          counts[v.nta] = counts[v.nta] || {};
          counts[v.nta][d] = (counts[v.nta][d] || 0) + 1;
        }
      }
      out.diyPositions.push({ start: v.start, end: v.end, x: hood.center[0], y: hood.center[1] });
    }
  }

  out.hoodCounts = Object.entries(counts).map(([name, byDecade]) => {
    const hood = out.neighborhoods.find(n => n.name === name);
    return { name, center: hood.center, lngLat: unproject(...hood.center), stop: stopsAlongL(...hood.center), byDecade };
  });

}

function neighborhoodAt(lng, lat) {
  const [x, y] = project(lng, lat);
  const hit = out.neighborhoods.find(n => insideRings(x, y, n.rings));
  return hit ? hit.name : null;
}

// Flat-map geometry on the projected x,y points. Unlike the globe-based
// d3 functions, these don't care which direction a shape was drawn in.
function insideRings(x, y, rings) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

// center of the biggest piece of a shape (where its glow and label go)
function ringsCenter(rings) {
  const r = rings.reduce((best, cur) => abs(ringArea(cur)) > abs(ringArea(best)) ? cur : best);
  const a = ringArea(r);
  let cx = 0, cy = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f;
  }
  return [round1(cx / (6 * a)), round1(cy / (6 * a))];
}

function activeIn(v, decade) {
  if (!v.start) return false;                   // unknown opening year: skip
  const end = v.end || NOW;
  return v.start <= decade + 9 && end >= decade;
}

// ---------------------------------------------------------------------
// 5. Decade centers: the average position of active DIY spaces
// ---------------------------------------------------------------------
function buildDecadeCenters() {
  out.centers = [];
  for (const d of DECADES) {
    const active = out.diyPositions.filter(p => activeIn(p, d));
    if (active.length === 0) continue;
    const x = round1(active.reduce((s, p) => s + p.x, 0) / active.length);
    const y = round1(active.reduce((s, p) => s + p.y, 0) / active.length);
    out.centers.push({ decade: d, count: active.length, x, y, lngLat: unproject(x, y), stop: stopsAlongL(x, y) });
  }
  delete out.diyPositions;   // positions of hidden spaces never leave this sketch
}

// ---------------------------------------------------------------------
// 6. Areas: neighborhood shapes in longitude/latitude, with the number of
//    DIY spaces and (if you have them) rents and demographics per decade.
//    The story colors the map with these.
// ---------------------------------------------------------------------
function buildAreas() {
  // census numbers first, then anything typed into neighborhood_stats.csv on top
  const stats = JSON.parse(JSON.stringify(censusStats || {}));   // name -> { field_decade: value }
  if (rawStats) {
    for (const row of rawStats.rows) {
      const name = row.get('neighborhood'), d = int(row.get('decade'));
      if (!name || !d) continue;
      stats[name] = stats[name] || {};
      for (const f of STAT_FIELDS) {
        const v = float(row.get(f));
        if (!isNaN(v)) stats[name][`${f}_${d}`] = v;
      }
    }
  }
  const features = [];
  for (const n of out.neighborhoods) {
    const hood = out.hoodCounts.find(h => h.name === n.name);
    const pins = pinCounts[n.name];
    if (!hood && !pins && distToL(...n.center) > NEAR_L) continue;   // too far from the story
    const props = { name: n.name, stop: stopsAlongL(...n.center), center: unproject(...n.center) };
    for (const d of DECADES) props[`diy_${d}`] = ((hood && hood.byDecade[d]) || 0) + ((pins && pins[d]) || 0);
    Object.assign(props, stats[n.name] || {});
    const rings = n.rings.map(r => r.map(([x, y]) => unproject(x, y)));
    features.push({ type: 'Feature', id: features.length, properties: props,
                    geometry: { type: 'MultiPolygon', coordinates: rings.map(r => [r]) } });
  }
  out.areas = { type: 'FeatureCollection', features };
  const withStats = features.filter(f => DECADES.some(d => f.properties[`median_rent_${d}`] !== undefined)).length;
  log.push(`${features.length} neighborhoods saved for the story, ${withStats} with rent numbers.`);
}

// shortest distance from a point to the L, in map units
function distToL(x, y) {
  let best = Infinity;
  const st = out.lline;
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1], dx = b.x - a.x, dy = b.y - a.y;
    const t = constrain(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    best = min(best, dist(x, y, a.x + t * dx, a.y + t * dy));
  }
  return best;
}

// ---------------------------------------------------------------------
// 7. Preview, so you can check the result before saving
// ---------------------------------------------------------------------
function drawPreview() {
  background(17);
  stroke(70); fill(32);
  for (const b of out.boroughs) for (const r of b.rings) drawRing(r);

  noFill(); stroke(55);
  for (const n of out.neighborhoods) for (const r of n.rings) drawRing(r);

  // neighborhood counts (all decades together)
  noStroke(); fill(255, 140, 60, 90);
  for (const h of out.hoodCounts) {
    const total = Object.values(h.byDecade).reduce((a, b) => a + b, 0);
    circle(h.center[0], h.center[1], 12 + total * 8);
  }

  // the L
  stroke(160); strokeWeight(3); noFill();
  beginShape(); for (const s of out.lline) vertex(s.x, s.y); endShape();
  noStroke(); fill(220);
  for (const s of out.lline) circle(s.x, s.y, 6);
  strokeWeight(1);

  // pins
  for (const v of out.venues) {
    fill(v.kind === 'landmark' ? 120 : color(255, 220, 80));
    circle(v.x, v.y, 8);
  }

  // decade centers, linked in order
  stroke(255, 80, 120); noFill(); beginShape();
  for (const c of out.centers) vertex(c.x, c.y);
  endShape();
  noStroke(); fill(255, 80, 120); textSize(12);
  for (const c of out.centers) { circle(c.x, c.y, 10); text(`${c.decade}s · stop ${c.stop}`, c.x + 8, c.y - 8); }

  // report
  fill(220); textSize(13);
  const lines = [
    `${out.boroughs.length} boroughs, ${out.neighborhoods.length} neighborhoods, ${out.lline.length} L stations`,
    `${out.venues.length} pinned venues, ${out.hoodCounts.length} neighborhoods with counted spaces`,
    ...out.centers.map(c => `${c.decade}s: ${c.count} active DIY spaces, average position stop ${c.stop} (${out.lline[Math.round(c.stop)].name})`),
    ...log,
    'Press S to save the JSON files.'
  ];
  lines.forEach((l, i) => { fill(l.startsWith('WARNING') || log.includes(l) ? color(255, 110, 110) : 220); text(l, 16, 24 + i * 18); });

  // right column: every DIY space, its years and the neighborhood it was placed in
  textSize(11); fill(190);
  report.forEach((l, i) => text(l, SIZE - 330, 24 + i * 15));
}

function drawRing(ring) {
  beginShape(); for (const [x, y] of ring) vertex(x, y); endShape(CLOSE);
}
