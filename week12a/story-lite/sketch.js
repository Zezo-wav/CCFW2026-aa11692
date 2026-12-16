// =====================================================================
// DIY SPACES ALONG THE L – simple version
//
// A dark street map, the L train, and a dot for every DIY space while it
// was open. Scrolling through the chapters moves the map and the year.
//
// Files:  chapters.json            the story (text, year, where to look)
//         data/lline.json          the L stations   (from the prep sketch)
//         data/venues.json         the venues       (from the prep sketch)
// =====================================================================

let stations, venues, chapters;
let map;
let year = 1970;            // the year on screen…
let targetYear = 1970;      // …glides toward this one
let highlight = [];         // venues to name in the current chapter
let progress = [];          // how far you've scrolled through each chapter (0 to 1)

// How much of the street map to show:
//   'full'   everything (shops, buildings, every street name)
//   'medium' streets and neighborhood names, no shops/buildings/street names
//   'low'    just water, parks, the big avenues and neighborhood names
const MAP_DETAIL = 'medium';


// ---------------------------------------------------------------------
// p5
// ---------------------------------------------------------------------
// Files are loaded with fetch (not preload) so a missing or broken file
// shows a message on screen instead of leaving the page stuck.
async function setup() {
  createCanvas(windowWidth, windowHeight).parent('overlay');
  noLoop();                                  // don't draw until the data is in

  try {
    stations = await loadFile('data/lline.json');
    venues   = await loadFile('data/venues.json');
    chapters = await loadFile('chapters.json');
  } catch (err) { return say(err.message, true); }

  // the street map, under the p5 canvas
  map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.openfreemap.org/styles/liberty',
    center: [-73.955, 40.705], zoom: 11.6,
    interactive: false                       // only the story moves the map
  });
  map.on('load', simplifyMap);

  checkVenues();
  makeCards();
  loop();
}

async function loadFile(path) {
  const res = await fetch(path).catch(() => null);
  if (!res || !res.ok) throw new Error(`Can't find ${path}. It should be in the story-lite folder` +
                                       (path.startsWith('data/') ? ', inside a folder called data.' : '.'));
  try { return await res.json(); }
  catch { throw new Error(`${path} is there but isn't valid JSON. Copy it again from the prep sketch.`); }
}

// Says how many dots there are to draw, and why if there are none.
function checkVenues() {
  for (const v of venues) { v.lat = Number(v.lat); v.lng = Number(v.lng); }
  const pins = venues.filter(v => v.kind === 'pin');
  const ok = pins.filter(v => v.start && !isNaN(v.lat) && !isNaN(v.lng) && v.lat !== 0);
  console.log(`venues.json: ${venues.length} venues, ${pins.length} pins, ${ok.length} drawable`);
  if (ok.length > 0) return say(`${ok.length} DIY spaces loaded`);
  if (pins.length === 0)
    say(`venues.json has ${venues.length} venues but no pins (kind "pin"). It's probably an old copy: ` +
        `run the prep sketch again, press S, and copy the newest venues.json. Watch for "venues (1).json" in Downloads.`, true);
  else
    say(`venues.json has ${pins.length} pins but none have both lat/lng and an opening year. ` +
        `Fill those in the spreadsheet, run the prep sketch again and copy the new venues.json.`, true);
}

// A small message bottom-left. Problems stay; good news fades.
function say(msg, problem = false) {
  const el = select('#status');
  if (!el) return console.log(msg);           // old index.html without the message box
  el.html(msg).style('color', problem ? '#ff8a8a' : '#9a9aa2').style('opacity', 1);
  if (!problem) setTimeout(() => el.style('opacity', 0), 4000);
}

function draw() {
  clear();
  if (!map) return;
  year = lerp(year, targetYear, 0.07);       // glide toward the chapter's year
  select('#year').html(floor(year));
  drawL();
  drawVenues();
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); }


// ---------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------

// Hide parts of the street map, depending on MAP_DETAIL (top of this file).
function simplifyMap() {
  if (MAP_DETAIL === 'full') return;
  for (const layer of map.getStyle().layers) {
    const group = layer['source-layer'] || '';            // what the layer draws
    const id = layer.id;
    let hide =
      /poi|housenumber|building|aerialway|aeroway|aerodrome/.test(group) ||      // shops, numbers, buildings
      group === 'transportation_name' ||                               // street names
      (group === 'transportation' && /rail|transit|path|pedestrian|service|track|ferry|arrow|area_pattern/.test(id));
    if (MAP_DETAIL === 'low') hide = hide ||
      group === 'landuse' ||                                           // blocks of colour
      (group === 'transportation' && /minor|street|secondary|tertiary|link|tunnel/.test(id));     // small streets
    try {
      if (hide) map.setLayoutProperty(id, 'visibility', 'none');
      else if (group === 'transportation' && layer.type === 'line')
        map.setPaintProperty(id, 'line-opacity', MAP_DETAIL === 'low' ? 0.35 : 0.55);      // fainter streets
    } catch (e) { /* a layer that can't be changed: leave it */ }
  }
}

// [longitude, latitude] -> [x, y] on screen, wherever the map is right now
function toScreen(lng, lat) {
  const p = map.project([lng, lat]);
  return [p.x, p.y];
}

// The L: a line through its stations.
function drawL() {
  stroke(220); strokeWeight(3); noFill();
  beginShape();
  for (const s of stations) vertex(...toScreen(s.lng, s.lat));
  endShape();
  fill(20); strokeWeight(1.5);
  for (const s of stations) circle(...toScreen(s.lng, s.lat), 7);
}

// A pink dot for each DIY space, only in the years it was open.
function drawVenues() {
  const labels = [];                                     // where names are already written
  for (const v of venues) {
    if (v.kind !== 'pin' || !v.start) continue;          // DIY spaces with a known opening year
    const open = year >= v.start && year <= (v.end || 2026) + 0.99;
    if (!open) continue;

    const [x, y] = toScreen(v.lng, v.lat);
    const named = highlight.includes(v.id);
    noStroke();
    fill(255, 79, 134, named || highlight.length === 0 ? 255 : 110);   // others fade during a highlight
    circle(x, y, named ? 14 : 10);

    if (named) {
      let ly = y;                                        // two spaces at one address: stack the names
      while (labels.some(l => abs(l.x - x) < 80 && abs(l.y - ly) < 16)) ly += 16;
      labels.push({ x, y: ly });
      fill(236); textSize(13); textAlign(LEFT, CENTER);
      text(v.name, x + 12, ly);
    }
  }
}


// ---------------------------------------------------------------------
// Scrolling: one card per chapter; Scrollama says which one is in view
// ---------------------------------------------------------------------
function makeCards() {
  for (const ch of chapters) {
    const step = createDiv(`<div class="card"><h2>${ch.title}</h2><p>${ch.text}</p></div>`);
    step.addClass('step');
    step.parent('story');
  }

  scrollama()
    .setup({ step: '.step', offset: 0.6, progress: true })
    .onStepEnter(({ index, element }) => {
      selectAll('.step').forEach(s => s.removeClass('active'));
      element.classList.add('active');
      goToChapter(chapters[index], progress[index] || 0);
    })
    .onStepProgress(({ index, progress: p }) => {
      progress[index] = p;
      const ch = chapters[index];
      if (ch.yearEnd) targetYear = yearAt(ch, p);
    });

  goToChapter(chapters[0]);
}

// Chapters with a yearEnd move through the years as you scroll through them.
function yearAt(ch, p) {
  return ch.yearEnd ? lerp(ch.year, ch.yearEnd, constrain(p * 1.4, 0, 1)) : ch.year;
}

function goToChapter(ch, p = 0) {
  targetYear = yearAt(ch, p);
  highlight = ch.highlight || [];

  // fly the map to frame the chapter's venues and stations
  const places = [
    ...(ch.focus.venues || []).map(id => venues.find(v => v.id === id)),
    ...(ch.focus.stations || []).map(name => stations.find(s => s.name === name))
  ].filter(p => p);
  if (places.length === 0) return;
  const lngs = places.map(p => p.lng), lats = places.map(p => p.lat);
  map.fitBounds([[min(lngs), min(lats)], [max(lngs), max(lats)]],
                { padding: { left: 380, right: 80, top: 80, bottom: 80 }, maxZoom: 15, duration: 2400 });
}
