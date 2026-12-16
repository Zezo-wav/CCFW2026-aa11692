// =====================================================================
// census.js – turns Brown University's LTDB census files into numbers
// per neighborhood and decade: median rent, income, who lived there.
//
// The LTDB files are huge, so they never leave your computer: this reads
// them here, keeps only the Manhattan, Brooklyn and Queens tracts the
// story needs, and throws the rest away. Nothing from the raw files is
// published, only neighborhood totals, so their redistribution rule holds.
//
// What you need in the prep folder:
//   raw/ltdb/            the LTDB .csv files (list their names below)
//   raw/tracts.csv       which neighborhood each census tract is in.
//                        In mapshaper: load nyct2010.dbf (the table alone is
//                        enough), then run:  -o format=csv tracts.csv
// =====================================================================

const LTDB_FOLDER = 'raw/ltdb/';

// Write the exact file names of the LTDB files you put in raw/ltdb/,
// for example 'LTDB_Std_1970_fullcount.csv'. Any order is fine.
const LTDB_FILES = [
  "ltdb_std_1970_sample.csv", "ltdb_std_1980_sample.csv", "ltdb_std_1990_sample.csv",
  "LTDB_Std_2000_Sample.csv", "LTDB_std_200812_Sample.csv", "LTDB_std_201519_Sample.csv",
  // Add the "fullcount" files here too. They hold each tract's population and
  // its Hispanic, Black, White and Asian residents, e.g.:
  // "LTDB_Std_1970_fullcount.csv", "LTDB_Std_1980_fullcount.csv", …
];

// Rents and incomes from different decades aren't comparable as-is
// ($100 in 1970 bought far more than $100 today). true = convert all of
// them to 2020 dollars using the consumer price index (CPI-U, yearly average).
const ADJUST_FOR_INFLATION = true;
const CPI = { 1970: 38.8, 1980: 82.4, 1990: 130.7, 2000: 172.2, 2010: 218.1, 2012: 229.6, 2019: 255.7, 2020: 258.8 };

// LTDB column names end in a two-digit year, e.g. hisp80 or mrent12.
// 12 = the 2008–12 survey (counted as the 2010s), 19 = 2015–19 (counted as the 2020s).
const LTDB_YEARS = { '70': 1970, '80': 1980, '90': 1990, '00': 2000, '10': 2010, '12': 2012, '19': 2019, '20': 2020 };

// Which column-name starts mean what. Extend these if the report shows
// a column wasn't recognized.
const LTDB_VARS = {
  pop:    /^(pop|trtpop)$/,
  white:  /^(nhwht|white)$/,
  black:  /^(nhblk|black)$/,
  hisp:   /^(hisp)$/,
  asian:  /^(asian|nhasn|asn)$/,
  fb:     /^(fb|fborn)$/,
  rent:   /^(mrent)$/,
  income: /^(hinc)$/
};

const COUNTY_OF_BOROUGH = { 1: '061', 2: '005', 3: '047', 4: '081', 5: '085' };  // NYC borough code -> census county
const decadeOf = year => year >= 2019 ? 2020 : Math.floor(year / 10) * 10;

// Returns { neighborhood: { median_rent_1990: …, pct_hispanic_1990: …, … } } or null.
async function loadCensus(log, show = () => {}) {
  show('Reading raw/tracts.csv…');
  const tractText = await fetchText('raw/tracts.csv');
  if (!tractText) { log.push('No raw/tracts.csv yet, so census files are skipped (see census.js).'); return null; }
  if (LTDB_FILES.length === 0) { log.push('No LTDB files listed in census.js yet, so census numbers are skipped.'); return null; }

  // 1. which neighborhood each tract belongs to
  const tractRows = parseCSV(tractText);
  const col = name => tractRows.header.findIndex(h => h.toLowerCase() === name.toLowerCase());
  const [iBoro, iTract, iName] = [col('BoroCode'), col('CT2010'), col('NTAName')];
  if (iBoro < 0 || iTract < 0 || iName < 0) { log.push('raw/tracts.csv needs the columns BoroCode, CT2010 and NTAName.'); return null; }
  const hoodOf = {};
  for (const r of tractRows.rows) {
    const county = COUNTY_OF_BOROUGH[parseInt(r[iBoro])];
    if (county) hoodOf['36' + county + String(r[iTract]).padStart(6, '0')] = r[iName];
  }

  // 2. read each LTDB file, keeping only NYC tracts
  const tracts = {};                                     // id -> year -> variable -> value
  for (const [n, file] of LTDB_FILES.entries()) {
    show(`Census file ${n + 1} of ${LTDB_FILES.length}: loading ${file}… (big files take a while)`);
    const text = await fetchText(LTDB_FOLDER + file);
    if (!text) { log.push(`Couldn't open ${LTDB_FOLDER}${file}: check the name.`); continue; }
    const lines = text.split(/\r?\n/);
    const delim = lines[0].includes('\t') && !lines[0].includes(',') ? '\t' : ',';   // comma- or tab-separated
    const header = splitCSVLine(lines[0], delim).map(h => h.toLowerCase());
    let idCol = header.findIndex(h => /^(trtid10|tractid|geoid|trtid)$/.test(h));
    if (idCol < 0) idCol = 0;
    const cols = [];
    header.forEach((h, i) => {
      // the sample files' own population count, e.g. POP70SP1
      const sp = h.match(/^pop(\d{2})sp1$/);
      if (sp && LTDB_YEARS[sp[1]]) { cols.push({ i, name: 'spop', year: LTDB_YEARS[sp[1]] }); return; }
      const m = h.match(/^([a-z]+)(\d{2})$/);
      if (!m || !LTDB_YEARS[m[2]]) return;
      const name = Object.keys(LTDB_VARS).find(k => LTDB_VARS[k].test(m[1]));
      if (name) cols.push({ i, name, year: LTDB_YEARS[m[2]] });
    });
    let kept = 0;
    // A quick check before fully reading a row: if the tract id is the first
    // column, rows from outside Manhattan, Brooklyn and Queens are skipped at once.
    const fast = idCol === 0;
    const nycStart = /^"?\s*(36061|36047|36081)/;
    for (let li = 1; li < lines.length; li++) {
      if (!lines[li]) continue;
      if (fast && !nycStart.test(lines[li])) continue;
      if (li % 20000 === 0) {                            // let the screen update now and then
        show(`Census file ${n + 1} of ${LTDB_FILES.length}: ${file}, row ${li.toLocaleString()} of ${lines.length.toLocaleString()}`);
        await new Promise(r => setTimeout(r, 0));
      }
      const parts = splitCSVLine(lines[li], delim);
      const id = String(parts[idCol]).split('.')[0].padStart(11, '0');
      if (!hoodOf[id]) continue;                         // not one of our tracts
      kept++;
      for (const c of cols) {
        const v = parseFloat(parts[c.i]);
        if (!isFinite(v) || v < 0) continue;             // LTDB marks missing values with negatives
        ((tracts[id] ??= {})[c.year] ??= {})[c.name] ??= v;
      }
    }
    const found = [...new Set(cols.map(c => c.name + String(c.year).slice(2)))];
    log.push(`${file}: ${kept} NYC tracts · ${found.length ? found.join(' ') : 'NO RECOGNIZED COLUMNS (send me the first line of this file)'}`);
  }

  // 3. add tracts up into neighborhoods, decade by decade
  const sums = {};                                       // hood -> decade -> running totals
  let noPopulation = false;
  for (const id in tracts) {
    const hood = hoodOf[id];
    for (const d of [1970, 1980, 1990, 2000, 2010, 2020]) {
      // within a decade, prefer the census year itself (2010) over the survey (2012)
      const years = Object.keys(tracts[id]).map(Number).filter(y => decadeOf(y) === d).sort((a, b) => Math.abs(a - d) - Math.abs(b - d));
      if (years.length === 0) continue;
      const get = name => { for (const y of years) if (tracts[id][y][name] !== undefined) return [tracts[id][y][name], y]; return [undefined]; };
      const [pop] = get('pop');            // full count (fullcount files)
      const [spop] = get('spop');          // sample population (sample files)
      const s = ((sums[hood] ??= {})[d] ??= { pop: 0, white: 0, black: 0, hisp: 0, asian: 0, fb: 0, groupPop: 0, fbPop: 0, rent: 0, rentPop: 0, income: 0, incomePop: 0 });
      // Shares of residents need the tract's population (from the fullcount files).
      if (pop) {
        s.pop += pop;
        const groups = ['white', 'black', 'hisp', 'asian'].map(g => get(g)[0]);
        if (groups.some(v => v !== undefined)) { groups.forEach((v, k) => s[['white', 'black', 'hisp', 'asian'][k]] += v || 0); s.groupPop += pop; }
      }
      // born abroad comes from the sample, so it's measured against the sample population
      const [fb] = get('fb'); const fbBase = spop || pop;
      if (fb !== undefined && fbBase) { s.fb += fb; s.fbPop += fbBase; }
      // A neighborhood's median is estimated as the population-weighted average of
      // its tracts' medians. Without any population count, every tract counts equally.
      const w = pop || spop || 1;
      if (!pop) noPopulation = true;
      const [rent, ry] = get('rent'); if (rent !== undefined) { s.rent += dollars(rent, ry) * w; s.rentPop += w; }
      const [inc, iy] = get('income'); if (inc !== undefined) { s.income += dollars(inc, iy) * w; s.incomePop += w; }
    }
  }

  const stats = {};
  for (const hood in sums) for (const d in sums[hood]) {
    const s = sums[hood][d], o = (stats[hood] ??= {});
    if (s.groupPop) {
      o[`pct_white_${d}`] = 100 * s.white / s.groupPop;
      o[`pct_black_${d}`] = 100 * s.black / s.groupPop;
      o[`pct_hispanic_${d}`] = 100 * s.hisp / s.groupPop;
      o[`pct_asian_${d}`] = 100 * s.asian / s.groupPop;
    }
    if (s.fbPop) o[`pct_foreign_born_${d}`] = 100 * s.fb / s.fbPop;
    if (s.rentPop) o[`median_rent_${d}`] = s.rent / s.rentPop;
    if (s.incomePop) o[`median_income_${d}`] = s.income / s.incomePop;
  }
  log.push(`Census: numbers for ${Object.keys(stats).length} neighborhoods${ADJUST_FOR_INFLATION ? ', money in 2020 dollars' : ''}.`);
  if (noPopulation) log.push('No fullcount files for some decades, so the Hispanic/Black/White/Asian shares are missing there (rent, income and born-abroad still work).');
  return stats;
}

function dollars(v, year) {
  return ADJUST_FOR_INFLATION && CPI[year] ? v * CPI[2020] / CPI[year] : v;
}

async function fetchText(path) {
  try { const r = await fetch(path); return r.ok ? await r.text() : null; } catch (e) { return null; }
}

// Splits one CSV line, respecting "quoted, values".
function splitCSVLine(line, delim = ',') {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === delim && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.length);
  return { header: splitCSVLine(lines[0]), rows: lines.slice(1).map(l => splitCSVLine(l)) };
}

// The census numbers as a table you can open and check (saved with S).
function censusTableLines(stats) {
  const fields = ['median_rent', 'median_income', 'pct_hispanic', 'pct_black', 'pct_white', 'pct_asian', 'pct_foreign_born'];
  const lines = ['neighborhood,decade,' + fields.join(',')];
  for (const hood of Object.keys(stats).sort()) for (const d of [1970, 1980, 1990, 2000, 2010, 2020]) {
    const vals = fields.map(f => stats[hood][`${f}_${d}`]);
    if (vals.every(v => v === undefined)) continue;
    lines.push(`"${hood}",${d},` + vals.map(v => v === undefined ? '' : Math.round(v * 10) / 10).join(','));
  }
  return lines;
}
