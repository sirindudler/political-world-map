/**
 * Downloads and processes the latest V-Dem "Regimes of the World" dataset.
 *
 * Generates two files in one pass:
 *   public/regime-data.json        — current year (used for map colors)
 *   public/regime-timeseries.json  — 10-year history per country (used for sparklines)
 *
 * V-Dem releases data annually (usually Feb/March). The newest version is detected
 * from https://v-dem.net/data/the-v-dem-dataset/ and only downloaded if it is not
 * already in public/.
 *
 * Run with: node scripts/fetch-vdem.js
 * Force download: VDEM_FORCE=true node scripts/fetch-vdem.js
 * Override URL:  VDEM_URL=https://... node scripts/fetch-vdem.js
 * Override year: VDEM_YEAR=2023 node scripts/fetch-vdem.js
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { readSources, writeSource } = require('./lib/sources');

// Parse a single CSV row respecting double-quoted fields (which may contain commas)
function parseCSVRow(line) {
  const fields = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '"') {
      // Quoted field
      let val = '';
      i++; // skip opening quote
      while (i < line.length) {
        if (line[i] === '"' && line[i + 1] === '"') { val += '"'; i += 2; }
        else if (line[i] === '"') { i++; break; }
        else { val += line[i++]; }
      }
      fields.push(val);
      if (line[i] === ',') i++; // skip comma
    } else {
      // Unquoted field
      const end = line.indexOf(',', i);
      if (end === -1) { fields.push(line.slice(i).trim()); break; }
      fields.push(line.slice(i, end).trim());
      i = end + 1;
    }
  }
  return fields;
}

const DATASET_PAGE = 'https://v-dem.net/data/the-v-dem-dataset/';
const MIN_COUNTRIES = 170;

// The dataset page links the current release as ".../country-year-v-dem-fullothers-v16/".
// Point releases drop the dot there (v11.1 → v111) but keep it in the file name.
async function detectLatestVersion() {
  const html = (await downloadToBuffer(DATASET_PAGE)).toString('utf-8');
  const versions = [...html.matchAll(/country-year-v-dem-fullothers-v(\d{2})(\d*)/g)]
    .map(([, major, minor]) => (minor ? `${major}.${minor}` : major))
    .sort((a, b) => parseFloat(b) - parseFloat(a));
  if (!versions.length) throw new Error(`No V-Dem version found on ${DATASET_PAGE}`);
  return `v${versions[0]}`;
}

// If VDEM_YEAR is set, use it; otherwise auto-detect from CSV (set after parsing header)
const OVERRIDE_YEAR = process.env.VDEM_YEAR || null;
const MIN_TS_POINTS = 3;

const REGIME_MAP = {
  '0': 'Closed Autocracy',
  '1': 'Electoral Autocracy',
  '2': 'Electoral Democracy',
  '3': 'Liberal Democracy',
};

function downloadToBuffer(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'PoliticalMap-updater/1.0' } }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return resolve(downloadToBuffer(res.headers.location));
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

async function main() {
  let VDEM_URL = process.env.VDEM_URL;
  let version;
  if (VDEM_URL) {
    version = (VDEM_URL.match(/-(v\d+(?:\.\d+)?)_csv/) || [])[1] || 'custom';
  } else {
    version = await detectLatestVersion();
    if (readSources().regime?.version === version && !OVERRIDE_YEAR && process.env.VDEM_FORCE !== 'true') {
      console.log(`✓ V-Dem ${version} is already the current version, nothing to download`);
      return;
    }
    VDEM_URL = `https://v-dem.net/media/datasets/V-Dem-CY-FullOthers-${version}_csv.zip`;
  }

  console.log(`Downloading V-Dem data from ${VDEM_URL}...`);
  const zipBuffer = await downloadToBuffer(VDEM_URL);

  const tmpZip = path.join(__dirname, '../_vdem_tmp.csv.zip');
  fs.writeFileSync(tmpZip, zipBuffer);

  const { execSync } = require('child_process');
  const tmpDir = path.join(__dirname, '../_vdem_tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  execSync(`unzip -o "${tmpZip}" -d "${tmpDir}"`);

  const files = fs.readdirSync(tmpDir).filter(f => f.endsWith('.csv'));
  if (!files.length) throw new Error('No CSV found in zip');

  const csvPath = path.join(tmpDir, files[0]);
  const lines = fs.readFileSync(csvPath, 'utf-8').split('\n');

  // Detect column indices from header
  const header = parseCSVRow(lines[0]);
  const codeIdx   = header.indexOf('country_text_id');
  const yearIdx   = header.indexOf('year');
  const regimeIdx = header.indexOf('v2x_regime');
  const boixIdx   = header.indexOf('e_boix_regime');  // fallback: 0=autocracy, 1=democracy

  if (codeIdx === -1 || yearIdx === -1 || regimeIdx === -1) {
    throw new Error(`Could not find required columns. Found: code=${codeIdx}, year=${yearIdx}, regime=${regimeIdx}`);
  }
  console.log(`Columns: code=${codeIdx}, year=${yearIdx}, regime=${regimeIdx}, boix=${boixIdx}`);

  // Boix fallback: maps 0→Closed Autocracy, 1→Electoral Democracy
  // Used when v2x_regime is missing (V-Dem expert survey incomplete for that country-year)
  const BOIX_MAP = { '0': 'Closed Autocracy', '1': 'Electoral Democracy' };

  // Auto-detect the most recent year with actual regime data, unless overridden.
  // This ensures the script automatically picks up new data when V-Dem releases a new
  // dataset version (e.g. v16 covering 2025) without requiring a code change.
  let CURRENT_YEAR = OVERRIDE_YEAR;
  if (!CURRENT_YEAR) {
    let maxYear = 0;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const parts = parseCSVRow(line);
      if (parts.length <= regimeIdx) continue;
      const year   = parts[yearIdx] || '';
      const regime = parts[regimeIdx] || '';
      const boix   = boixIdx !== -1 ? (parts[boixIdx] || '') : '';
      if (!year) continue;
      const category = REGIME_MAP[regime] || BOIX_MAP[boix];
      if (category) {
        const yr = parseInt(year, 10);
        if (yr > maxYear) maxYear = yr;
      }
    }
    if (!maxYear) throw new Error('Could not detect current year from CSV data');
    CURRENT_YEAR = String(maxYear);
    console.log(`Auto-detected current year: ${CURRENT_YEAR}`);
  } else {
    console.log(`Using override year: ${CURRENT_YEAR}`);
  }

  const TIMESERIES_START = parseInt(CURRENT_YEAR) - 9;  // 10 years including current

  const regimeData = {};       // { ISO: category } for current year
  const timeseries = {};       // { ISO: { year: category } } for 10-year window

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;

    const parts = parseCSVRow(line);
    if (parts.length <= regimeIdx) continue;

    const code   = parts[codeIdx] || '';
    const year   = parts[yearIdx] || '';
    const regime = parts[regimeIdx] || '';
    const boix   = boixIdx !== -1 ? (parts[boixIdx] || '') : '';

    if (!code || !year) continue;

    // Prefer v2x_regime; fall back to Boix-Miller-Rosato when missing
    const category = REGIME_MAP[regime] || (BOIX_MAP[boix] ?? null);
    if (!category) continue;

    const yr = parseInt(year, 10);

    // Current year → regime-data.json
    if (year === CURRENT_YEAR) {
      regimeData[code] = category;
    }

    // 10-year window → regime-timeseries.json
    if (yr >= TIMESERIES_START && yr <= parseInt(CURRENT_YEAR)) {
      if (!timeseries[code]) timeseries[code] = {};
      timeseries[code][year] = category;
    }
  }

  // Filter timeseries: only countries with enough data points
  const filteredTimeseries = {};
  for (const [code, years] of Object.entries(timeseries)) {
    if (Object.keys(years).length >= MIN_TS_POINTS) {
      filteredTimeseries[code] = years;
    }
  }

  // Fill missing current-year entries using the most recent available year in timeseries.
  // This covers countries where V-Dem/Boix data lags (e.g. surveys not yet completed).
  let filledFromHistory = 0;
  for (const [code, years] of Object.entries(timeseries)) {
    if (!regimeData[code]) {
      const lastYear = Object.keys(years).sort().pop();
      regimeData[code] = years[lastYear];
      filledFromHistory++;
    }
  }

  // Never overwrite good data with a partial parse
  const countryCount = Object.keys(regimeData).length;
  if (countryCount < MIN_COUNTRIES) {
    throw new Error(`Expected at least ${MIN_COUNTRIES} countries, got ${countryCount}`);
  }

  const publicDir = path.join(__dirname, '../public');
  fs.writeFileSync(
    path.join(publicDir, 'regime-data.json'),
    JSON.stringify(regimeData, null, 2)
  );
  console.log(`✓ regime-data.json: ${Object.keys(regimeData).length} countries (${CURRENT_YEAR}, ${filledFromHistory} filled from last known year)`);

  fs.writeFileSync(
    path.join(publicDir, 'regime-timeseries.json'),
    JSON.stringify(filteredTimeseries, null, 2)
  );
  console.log(`✓ regime-timeseries.json: ${Object.keys(filteredTimeseries).length} countries (${TIMESERIES_START}–${CURRENT_YEAR})`);

  writeSource('regime', { version, year: Number(CURRENT_YEAR) });

  // Cleanup
  fs.rmSync(tmpZip, { force: true });
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch(err => { console.error(err); process.exit(1); });
