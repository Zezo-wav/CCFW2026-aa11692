// =====================================================================
// areas.js – neighborhoods: shading the map by a number (rent, who
// lived there) and the stats panel for one neighborhood.
//
// Reads data/areas.json from the prep sketch. Rents and demographics come
// from prep/raw/neighborhood_stats.csv. If that file is still empty, DEMO
// numbers are made up here so the design can be judged, and every place
// they appear says so. They are never saved anywhere.
// =====================================================================

const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];

// What the map can be shaded by. `format` turns a number into text.
const METRICS = {
  median_rent:      { label: 'Median rent (per month)', format: v => '$' + Math.round(v).toLocaleString() },
  median_income:    { label: 'Median household income', format: v => '$' + Math.round(v / 1000) + 'k' },
  pct_hispanic:     { label: 'Hispanic or Latino residents', format: v => Math.round(v) + '%' },
  pct_black:        { label: 'Black residents', format: v => Math.round(v) + '%' },
  pct_white:        { label: 'White residents', format: v => Math.round(v) + '%' },
  pct_asian:        { label: 'Asian residents', format: v => Math.round(v) + '%' },
  pct_foreign_born: { label: 'Residents born abroad', format: v => Math.round(v) + '%' },
  diy:              { label: 'DIY spaces open', format: v => Math.round(v) }
};

// Who-lived-here groups, in this order, with colors that stay apart for
// color-blind readers on a dark background. "Other" fills the rest to 100%.
const GROUPS = [
  { key: 'pct_hispanic', label: 'Hispanic', color: '#338ced' },
  { key: 'pct_black',    label: 'Black',    color: '#e76624' },
  { key: 'pct_white',    label: 'White',    color: '#00a888' },
  { key: 'pct_asian',    label: 'Asian',    color: '#d28e05' },
  { key: 'other',        label: 'Other',    color: '#6b6b73' }
];

// Sequential ramp for the shading: dark (low) to light (high).
const SHADE_RAMP = ['#0f4a96', '#1b64be', '#338ced', '#84b9f3', '#cce3fd'];
const SHADE_OPACITY = 0.5;

let areas = null;           // the GeoJSON from the prep sketch
let statsAreDemo = false;
let shadeRange = {};        // metric -> [min, max] over every neighborhood and decade
let lastShade = { metric: null, year: null };
let lastPanel = { name: null, decade: null };

// Called once the street map has loaded.
async function setupAreas() {
  try { areas = await (await fetch('data/areas.json')).json(); }
  catch (e) { console.warn('No data/areas.json yet: run the new prep sketch. Shading and stats are off.'); return; }

  const hasStats = areas.features.some(f => DECADES.some(d => f.properties[`median_rent_${d}`] !== undefined));
  if (!hasStats) { addDemoStats(); statsAreDemo = true; }

  for (const m in METRICS) {
    const vals = areas.features.flatMap(f => DECADES.map(d => f.properties[`${m}_${d}`])).filter(v => v !== undefined);
    shadeRange[m] = vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 1];
  }

  map.addSource('areas', { type: 'geojson', data: areas });
  // under the street names and place labels, so they stay readable
  const firstLabel = map.getStyle().layers.find(l => l.type === 'symbol');
  map.addLayer({
    id: 'shade', type: 'fill', source: 'areas',
    paint: {
      'fill-color': ['interpolate', ['linear'], ['coalesce', ['feature-state', 'v'], 0],
        0, SHADE_RAMP[0], 0.25, SHADE_RAMP[1], 0.5, SHADE_RAMP[2], 0.75, SHADE_RAMP[3], 1, SHADE_RAMP[4]],
      'fill-opacity': ['case', ['==', ['feature-state', 'v'], null], 0, 0]   // set every frame
    }
  }, firstLabel && firstLabel.id);
  map.addLayer({ id: 'shade-edge', type: 'line', source: 'areas',
    paint: { 'line-color': '#cce3fd', 'line-width': 0.6, 'line-opacity': 0 } }, firstLabel && firstLabel.id);

  // In Explore mode, clicking a neighborhood opens its stats.
  map.on('click', 'shade', e => { if (state.explore && e.features[0]) state.stats = e.features[0].properties.name; });
}

// A value for one neighborhood in any year, blending between census decades.
function valueAt(props, metric, year) {
  const d0 = constrain(floor(year / 10) * 10, 1970, 2020), d1 = min(d0 + 10, 2020);
  const a = props[`${metric}_${d0}`], b = props[`${metric}_${d1}`];
  if (a === undefined) return b;
  if (b === undefined) return a;
  return lerp(a, b, constrain((year - d0) / 10, 0, 1));
}

// Every frame: shade the map and keep the panel current.
function updateAreas() {
  if (!areas) return;
  const on = state.fade.shade;
  map.setPaintProperty('shade', 'fill-opacity', ['case', ['==', ['feature-state', 'v'], null], 0, SHADE_OPACITY * on]);
  map.setPaintProperty('shade-edge', 'line-opacity', 0.35 * on);

  const metric = state.shade;
  const yearStep = Math.round(state.year * 4) / 4;          // update 4 times per year of story time
  if (metric && (metric !== lastShade.metric || yearStep !== lastShade.year)) {
    const [lo, hi] = shadeRange[metric];
    for (const f of areas.features) {
      const v = valueAt(f.properties, metric, state.year);
      map.setFeatureState({ source: 'areas', id: f.id }, { v: v === undefined ? null : (v - lo) / (hi - lo || 1) });
    }
    lastShade = { metric, year: yearStep };
    drawShadeLegend(metric);
  }
  document.getElementById('shade-legend').classList.toggle('hidden', !metric || on < 0.05);

  const decade = constrain(floor(state.year / 10) * 10, 1970, 2020);
  if (state.stats !== lastPanel.name || decade !== lastPanel.decade) {
    drawStatsPanel(state.stats, decade);
    lastPanel = { name: state.stats, decade };
  }
}

function drawShadeLegend(metric) {
  const m = METRICS[metric], [lo, hi] = shadeRange[metric];
  document.getElementById('shade-legend').innerHTML =
    `<div class="shade-title">${m.label}${statsAreDemo && metric !== 'diy' ? ' <span class="demo">demo numbers</span>' : ''}</div>
     <div class="shade-bar" style="background: linear-gradient(to right, ${SHADE_RAMP.join(',')})"></div>
     <div class="shade-ends"><span>${m.format(lo)}</span><span>${m.format(hi)}</span></div>`;
}

// ---------------------------------------------------------------------
// The stats panel: three small charts for one neighborhood, sharing the
// same decades along the bottom. Rent and DIY spaces get separate charts
// (never one chart with two scales).
// ---------------------------------------------------------------------
function drawStatsPanel(name, decade) {
  const panel = document.getElementById('stats-panel');
  const f = name && areas && areas.features.find(f => f.properties.name === name);
  if (!f) { panel.classList.add('hidden'); return; }
  const p = f.properties;
  panel.classList.remove('hidden');
  document.getElementById('legend').open = false;      // make room: the legend folds up while stats are open
  panel.innerHTML =
    `<div class="stats-head"><h3>${name}</h3>${statsAreDemo ? '<span class="demo">Demo numbers, not real data</span>' : ''}</div>
     ${lineChart('Median rent', DECADES.map(d => p[`median_rent_${d}`]), METRICS.median_rent.format, decade)}
     ${barChart('DIY spaces open', DECADES.map(d => p[`diy_${d}`] || 0), decade)}
     ${stackChart('Who lived here', p, decade)}`;
}

const W = 248, PAD = 26;                       // chart width and left/right padding
const xAt = i => PAD + i * ((W - PAD * 2) / (DECADES.length - 1));
const decadeAxis = (y, current) => DECADES.map((d, i) =>
  `<text x="${xAt(i)}" y="${y}" class="${d === current ? 'axis now' : 'axis'}" text-anchor="middle">${String(d).slice(2)}s</text>`).join('');

function lineChart(title, vals, format, current) {
  const known = vals.map((v, i) => [i, v]).filter(([, v]) => v !== undefined);
  if (known.length === 0) return `<div class="chart"><div class="chart-title">${title}</div><p class="none">No numbers yet</p></div>`;
  const hi = Math.max(...known.map(([, v]) => v)) || 1, H = 64, top = 10;
  const yAt = v => top + H - (v / hi) * H;
  const path = known.map(([i, v], k) => `${k ? 'L' : 'M'}${xAt(i)},${yAt(v)}`).join(' ');
  const ci = DECADES.indexOf(current), cv = vals[ci];
  const dots = known.map(([i, v]) =>
    `<circle cx="${xAt(i)}" cy="${yAt(v)}" r="${DECADES[i] === current ? 4.5 : 3}" class="${DECADES[i] === current ? 'dot now' : 'dot'}"><title>${DECADES[i]}s: ${format(v)}</title></circle>`).join('');
  return `<div class="chart"><div class="chart-title">${title}${cv !== undefined ? ` <b>${format(cv)}</b> in the ${current}s` : ''}</div>
    <svg viewBox="0 0 ${W} ${H + top + 18}"><line x1="${PAD}" x2="${W - PAD}" y1="${top + H}" y2="${top + H}" class="base"/>
    <path d="${path}" class="line"/>${dots}${decadeAxis(top + H + 14, current)}</svg></div>`;
}

function barChart(title, vals, current) {
  const hi = Math.max(1, ...vals), H = 44, top = 6, bw = 14;
  const bars = vals.map((v, i) => {
    const h = (v / hi) * H, x = xAt(i) - bw / 2, y = top + H - h;
    return v > 0
      ? `<path d="M${x},${top + H} V${y + 3} Q${x},${y} ${x + 3},${y} H${x + bw - 3} Q${x + bw},${y} ${x + bw},${y + 3} V${top + H} Z" class="${DECADES[i] === current ? 'bar now' : 'bar'}"><title>${DECADES[i]}s: ${v}</title></path>`
      : '';
  }).join('');
  const cv = vals[DECADES.indexOf(current)];
  return `<div class="chart"><div class="chart-title">${title} <b>${cv}</b> in the ${current}s</div>
    <svg viewBox="0 0 ${W} ${H + top + 18}"><line x1="${PAD}" x2="${W - PAD}" y1="${top + H}" y2="${top + H}" class="base"/>
    ${bars}${decadeAxis(top + H + 14, current)}</svg></div>`;
}

function stackChart(title, p, current) {
  const H = 70, top = 4, bw = 18, gap = 2;
  let any = false;
  const cols = DECADES.map((d, i) => {
    const shares = GROUPS.slice(0, 4).map(g => p[`${g.key}_${d}`]);
    if (shares.every(v => v === undefined)) return '';
    any = true;
    const known = shares.map(v => v || 0);
    const parts = [...known, Math.max(0, 100 - known.reduce((a, b) => a + b, 0))];
    let y = top + H, out = '';
    parts.forEach((v, k) => {
      const h = (v / 100) * H;
      if (h <= gap) return;
      y -= h;
      out += `<rect x="${xAt(i) - bw / 2}" y="${y + gap / 2}" width="${bw}" height="${h - gap}" rx="2" fill="${GROUPS[k].color}" opacity="${d === current ? 1 : 0.55}"><title>${d}s · ${GROUPS[k].label}: ${Math.round(v)}%</title></rect>`;
    });
    return out;
  }).join('');
  if (!any) return `<div class="chart"><div class="chart-title">${title}</div><p class="none">No numbers yet</p></div>`;
  const key = GROUPS.map(g => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join('');
  return `<div class="chart"><div class="chart-title">${title}</div>
    <svg viewBox="0 0 ${W} ${H + top + 18}">${cols}${decadeAxis(top + H + 14, current)}</svg>
    <div class="key">${key}</div></div>`;
}

// ---------------------------------------------------------------------
// DEMO numbers: invented, only so the design can be seen before the real
// census numbers are in. Neighborhoods further west "change" earlier,
// following the story's thesis, which is exactly why they must not be
// mistaken for evidence.
// ---------------------------------------------------------------------
function addDemoStats() {
  const baseRent = { 1970: 120, 1980: 260, 1990: 500, 2000: 720, 2010: 1100, 2020: 1500 };
  for (const f of areas.features) {
    const p = f.properties;
    const turn = 1983 + p.stop * 3;                    // when this neighborhood "changes"
    for (const d of DECADES) {
      const s = 1 / (1 + Math.exp(-(d - turn) / 7));   // 0 before, 1 after
      p[`median_rent_${d}`] = baseRent[d] * (0.8 + 0.9 * s);
      p[`median_income_${d}`] = baseRent[d] * 40 * (0.7 + s);
      p[`pct_hispanic_${d}`] = 48 - 30 * s;
      p[`pct_black_${d}`] = 18 - 8 * s;
      p[`pct_white_${d}`] = 22 + 40 * s;
      p[`pct_asian_${d}`] = 4 + 5 * s;
      p[`pct_foreign_born_${d}`] = 36 - 12 * s;
    }
  }
}
