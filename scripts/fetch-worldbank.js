/**
 * Fetches World Bank income classification data directly from the World Bank API,
 * and the matching fiscal year and thresholds from the World Bank help desk page.
 * No local Excel file needed. Run with: node scripts/fetch-worldbank.js
 */

const fs = require('fs');
const path = require('path');
const { writeSource } = require('./lib/sources');

// World Bank API returns paginated results; per_page=500 covers all countries
const API_URL = 'https://api.worldbank.org/v2/country/all?format=json&per_page=500';
const INFO_URL = 'https://datahelpdesk.worldbank.org/knowledgebase/articles/906519';
const MIN_COUNTRIES = 200;

const INCOME_MAP = {
  'High income':          'High Income',
  'Upper middle income':  'Upper Middle Income',
  'Lower middle income':  'Lower Middle Income',
  'Low income':           'Low Income',
};

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res;
}

// "For the current 2027 fiscal year, low-income economies are defined as those with a
//  GNI per capita, ..., of $1,175 or less in 2025; ... between $1,176 and $4,635; ..."
function parseInfo(html) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const m = text.match(
    /current (\d{4}) fiscal year.{0,300}?\$([\d,]+) or less in (\d{4}).{0,200}?\$([\d,]+) and \$([\d,]+).{0,200}?\$([\d,]+) and \$([\d,]+)/
  );
  if (!m) throw new Error(`Could not read fiscal year and thresholds from ${INFO_URL}`);
  return {
    fiscalYear: Number(m[1]),
    gniYear: Number(m[3]),
    lowMax: m[2],
    lowerMiddleMin: m[4],
    lowerMiddleMax: m[5],
    upperMiddleMin: m[6],
    upperMiddleMax: m[7],
  };
}

async function main() {
  console.log('Fetching World Bank income data...');

  const [response, info] = await Promise.all([
    get(API_URL).then(res => res.json()),
    get(INFO_URL).then(res => res.text()).then(parseInfo),
  ]);

  if (!Array.isArray(response[1])) {
    throw new Error('Unexpected API response structure');
  }

  const incomeData = {};
  for (const country of response[1]) {
    const code = country.id;           // ISO3 code
    const group = country.incomeLevel?.value;
    if (code && group && INCOME_MAP[group]) {
      incomeData[code] = INCOME_MAP[group];
    }
  }

  // Never overwrite good data with a partial response
  const count = Object.keys(incomeData).length;
  if (count < MIN_COUNTRIES) throw new Error(`Expected at least ${MIN_COUNTRIES} countries, got ${count}`);

  const outputPath = path.join(__dirname, '../public/world-bank-income-data.json');
  fs.writeFileSync(outputPath, JSON.stringify(incomeData, null, 2));
  writeSource('income', info);
  console.log(`✓ world-bank-income-data.json: ${count} countries (fiscal year ${info.fiscalYear})`);
}

main().catch(err => { console.error(err); process.exit(1); });
