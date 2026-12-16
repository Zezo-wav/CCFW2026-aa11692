// =====================================================================
// story.js – turns chapters.json into scroll steps and moves the map.
// Each chapter can set (all optional except title/text):
//   year, yearEnd   the year, or a range swept while scrolling through it
//   focus           venues/stations to frame: { "venues": [...], "stations": [...] }
//   camera          an exact view instead: { "center": [lng, lat], "zoom": 17, "pitch": 55, "bearing": 30 }
//   highlight       venue ids to ring and label
//   layers          { "glows": true, "trail": false }
//   shade           color neighborhoods by: median_rent, median_income, pct_hispanic,
//                   pct_black, pct_white, pct_asian, pct_foreign_born, diy
//   stats           a neighborhood name: opens its rent / DIY / who-lived-here panel
//   mapLayers       { "buildings3d": true } for street-level dives
//   media           photos, before/after, video, Street View (see media.js)
//   mediaFrom       a venue id: show that venue's media from venue_media.json
//
// Explore mode is only switched on with its button, so scrolling can
// never take over the mouse wheel by accident.
// =====================================================================

// How much of each card to show:
//   'full'   = title and text
//   'titles' = titles only
//   'none'   = no cards (the map still moves as you scroll; the Explore button stays)
// A single chapter can also be hidden with "hideText": true in chapters.json.
const SHOW_TEXT = 'full';

let chapters = [];
let current = -1;

window.onMapReady = async function () {
  chapters = await (await fetch('chapters.json')).json();
  await loadVenueMedia();
  buildSteps();
  scrollama().setup({ step: '.step', offset: 0.6, progress: true })
    .onStepEnter(({ index, element }) => {
      document.querySelectorAll('.step').forEach(s => s.classList.remove('is-active'));
      element.classList.add('is-active');
      loadMedia(element);
      enterChapter(index);
    })
    .onStepExit(({ element }) => unloadMedia(element))
    .onStepProgress(({ index, progress }) => {
      const ch = chapters[index];
      if (ch.yearEnd && !state.explore) state.targetYear = lerp(ch.year, ch.yearEnd, constrain(progress * 1.4, 0, 1));
    });
  enterChapter(0);
  document.getElementById('back').addEventListener('click', leaveExplore);
};

function buildSteps() {
  const story = document.getElementById('story');
  chapters.forEach((ch, i) => {
    const step = document.createElement('section');
    step.className = 'step';
    const mode = ch.hideText ? 'none' : SHOW_TEXT;
    const title = mode !== 'none' ? `<h2>${ch.title}</h2>` : '';
    const text = mode === 'full' ? `<p>${fillTokens(ch.text)}</p>` : '';
    const button = ch.explore ? `<button data-explore>Explore the map →</button>` : '';
    // the step itself always exists, so scrolling still moves the map
    const media = mode !== 'none' ? mediaHTML(ch) : '';
    step.innerHTML = (title || text || button || media)
      ? `<div class="card${media ? ' has-media' : ''}">${title}${text}${media}${button}</div>` : '';
    story.appendChild(step);
  });
  document.querySelectorAll('[data-explore]').forEach(b => b.addEventListener('click', enterExplore));
}

function enterChapter(i) {
  if (i === current && !state.explore) return;
  current = i;
  const ch = chapters[i];
  if (ch.camera) flyToCamera(ch.camera); else flyTo(ch.focus);
  state.targetYear = ch.year;
  state.highlight = ch.highlight || [];
  state.shade = ch.shade || null;
  state.stats = ch.stats || null;
  state.layers = { glows: true, trail: false, ...ch.layers, shade: !!ch.shade };
  setMapLayers(ch.mapLayers);
}

// An exact viewpoint: for dives down to one street.
function flyToCamera(cam) {
  map.flyTo({ center: cam.center, zoom: cam.zoom || 16, pitch: cam.pitch || 0, bearing: cam.bearing || 0,
              offset: [window.innerWidth > 760 ? 180 : 0, 0], duration: 3000, essential: true });
}

// Frame a chapter's focus: named venues and/or stations.
function flyTo(focus = {}) {
  const pts = [];
  for (const id of focus.venues || []) {
    const v = data.venues.find(v => v.id === id);
    if (v) pts.push([v.lng, v.lat]);
  }
  for (const name of focus.stations || []) {
    const s = data.lline.find(s => s.name === name);
    if (s) pts.push([s.lng, s.lat]);
  }
  if (pts.length === 0) return;
  const lngs = pts.map(p => p[0]), lats = pts.map(p => p[1]);
  const wide = window.innerWidth > 760;
  map.fitBounds([[min(lngs), min(lats)], [max(lngs), max(lats)]], {
    padding: { left: wide ? 360 : 40, right: 80, top: 90, bottom: wide ? 90 : 260 },
    maxZoom: focus.maxZoom || 15,
    pitch: 0, bearing: 0,                       // level again after a dive
    duration: 2400, essential: true
  });
}

function enterExplore() {
  state.explore = true;
  document.body.classList.add('exploring');
  el.controls.classList.remove('hidden');
  el.year.value = state.year;
  el.shadeSelect.value = state.shade || '';
  setMapInteractive(true);
}

function leaveExplore() {
  state.explore = false;
  playing = false; updateControls();
  document.body.classList.remove('exploring');
  el.controls.classList.add('hidden');
  setMapInteractive(false);
  current = -1;                         // re-enter the last chapter as it was
  enterChapter(chapters.length - 1);
}

// Replace {station:1970} with the station nearest that decade's average,
// so the text always matches the data.
function fillTokens(text) {
  return text.replace(/\{station:(\d{4})\}/g, (_, decade) => {
    const c = data.centers.find(c => c.decade === int(decade));
    if (!c) return '(no data)';
    return data.lline[constrain(round(c.stop), 0, data.lline.length - 1)].name;
  });
}
