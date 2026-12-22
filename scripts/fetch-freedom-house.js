/**
 * Fetches the latest Freedom House "Freedom in the World" statuses from the
 * official scores table. No local Excel file needed.
 *
 * Freedom House publishes a new edition every year in February/March. The page
 * always shows the newest one. Territories (marked with * on the page) are skipped.
 *
 * Run with: node scripts/fetch-freedom-house.js
 */

const fs = require('fs');
const path = require('path');
const { writeSource } = require('./lib/sources');

const URL = 'https://freedomhouse.org/country/scores';
const EXPECTED_COUNTRIES = 195;
const STATUSES = ['Free', 'Partly Free', 'Not Free'];

// Freedom House country slug (from the /country/<slug> links) → ISO3
const SLUG_TO_ISO3 = {
  'afghanistan': 'AFG',
  'albania': 'ALB',
  'algeria': 'DZA',
  'andorra': 'AND',
  'angola': 'AGO',
  'antigua-and-barbuda': 'ATG',
  'argentina': 'ARG',
  'armenia': 'ARM',
  'australia': 'AUS',
  'austria': 'AUT',
  'azerbaijan': 'AZE',
  'bahrain': 'BHR',
  'bangladesh': 'BGD',
  'barbados': 'BRB',
  'belarus': 'BLR',
  'belgium': 'BEL',
  'belize': 'BLZ',
  'benin': 'BEN',
  'bhutan': 'BTN',
  'bolivia': 'BOL',
  'bosnia-and-herzegovina': 'BIH',
  'botswana': 'BWA',
  'brazil': 'BRA',
  'brunei': 'BRN',
  'bulgaria': 'BGR',
  'burkina-faso': 'BFA',
  'burundi': 'BDI',
  'cabo-verde': 'CPV',
  'cambodia': 'KHM',
  'cameroon': 'CMR',
  'canada': 'CAN',
  'central-african-republic': 'CAF',
  'chad': 'TCD',
  'chile': 'CHL',
  'china': 'CHN',
  'colombia': 'COL',
  'comoros': 'COM',
  'costa-rica': 'CRI',
  'croatia': 'HRV',
  'cuba': 'CUB',
  'cyprus': 'CYP',
  'czechia': 'CZE',
  'cote-divoire': 'CIV',
  'democratic-republic-congo': 'COD',
  'denmark': 'DNK',
  'djibouti': 'DJI',
  'dominica': 'DMA',
  'dominican-republic': 'DOM',
  'ecuador': 'ECU',
  'egypt': 'EGY',
  'el-salvador': 'SLV',
  'equatorial-guinea': 'GNQ',
  'eritrea': 'ERI',
  'estonia': 'EST',
  'eswatini': 'SWZ',
  'ethiopia': 'ETH',
  'fiji': 'FJI',
  'finland': 'FIN',
  'france': 'FRA',
  'gabon': 'GAB',
  'georgia': 'GEO',
  'germany': 'DEU',
  'ghana': 'GHA',
  'greece': 'GRC',
  'grenada': 'GRD',
  'guatemala': 'GTM',
  'guinea': 'GIN',
  'guinea-bissau': 'GNB',
  'guyana': 'GUY',
  'haiti': 'HTI',
  'honduras': 'HND',
  'hungary': 'HUN',
  'iceland': 'ISL',
  'india': 'IND',
  'indonesia': 'IDN',
  'iran': 'IRN',
  'iraq': 'IRQ',
  'ireland': 'IRL',
  'israel': 'ISR',
  'italy': 'ITA',
  'jamaica': 'JAM',
  'japan': 'JPN',
  'jordan': 'JOR',
  'kazakhstan': 'KAZ',
  'kenya': 'KEN',
  'kiribati': 'KIR',
  'kosovo': 'XKX',
  'kuwait': 'KWT',
  'kyrgyzstan': 'KGZ',
  'laos': 'LAO',
  'latvia': 'LVA',
  'lebanon': 'LBN',
  'lesotho': 'LSO',
  'liberia': 'LBR',
  'libya': 'LBY',
  'liechtenstein': 'LIE',
  'lithuania': 'LTU',
  'luxembourg': 'LUX',
  'madagascar': 'MDG',
  'malawi': 'MWI',
  'malaysia': 'MYS',
  'maldives': 'MDV',
  'mali': 'MLI',
  'malta': 'MLT',
  'marshall-islands': 'MHL',
  'mauritania': 'MRT',
  'mauritius': 'MUS',
  'mexico': 'MEX',
  'micronesia': 'FSM',
  'moldova': 'MDA',
  'monaco': 'MCO',
  'mongolia': 'MNG',
  'montenegro': 'MNE',
  'morocco': 'MAR',
  'mozambique': 'MOZ',
  'myanmar': 'MMR',
  'namibia': 'NAM',
  'nauru': 'NRU',
  'nepal': 'NPL',
  'netherlands': 'NLD',
  'new-zealand': 'NZL',
  'nicaragua': 'NIC',
  'niger': 'NER',
  'nigeria': 'NGA',
  'north-korea': 'PRK',
  'north-macedonia': 'MKD',
  'norway': 'NOR',
  'oman': 'OMN',
  'pakistan': 'PAK',
  'palau': 'PLW',
  'panama': 'PAN',
  'papua-new-guinea': 'PNG',
  'paraguay': 'PRY',
  'peru': 'PER',
  'philippines': 'PHL',
  'poland': 'POL',
  'portugal': 'PRT',
  'qatar': 'QAT',
  'republic-congo': 'COG',
  'romania': 'ROU',
  'russia': 'RUS',
  'rwanda': 'RWA',
  'samoa': 'WSM',
  'san-marino': 'SMR',
  'saudi-arabia': 'SAU',
  'senegal': 'SEN',
  'serbia': 'SRB',
  'seychelles': 'SYC',
  'sierra-leone': 'SLE',
  'singapore': 'SGP',
  'slovakia': 'SVK',
  'slovenia': 'SVN',
  'solomon-islands': 'SLB',
  'somalia': 'SOM',
  'south-africa': 'ZAF',
  'south-korea': 'KOR',
  'south-sudan': 'SSD',
  'spain': 'ESP',
  'sri-lanka': 'LKA',
  'st-kitts-and-nevis': 'KNA',
  'st-lucia': 'LCA',
  'st-vincent-and-grenadines': 'VCT',
  'sudan': 'SDN',
  'suriname': 'SUR',
  'sweden': 'SWE',
  'switzerland': 'CHE',
  'syria': 'SYR',
  'sao-tome-and-principe': 'STP',
  'taiwan': 'TWN',
  'tajikistan': 'TJK',
  'tanzania': 'TZA',
  'thailand': 'THA',
  'bahamas': 'BHS',
  'gambia': 'GMB',
  'timor-leste': 'TLS',
  'togo': 'TGO',
  'tonga': 'TON',
  'trinidad-and-tobago': 'TTO',
  'tunisia': 'TUN',
  'turkey': 'TUR',
  'turkmenistan': 'TKM',
  'tuvalu': 'TUV',
  'uganda': 'UGA',
  'ukraine': 'UKR',
  'united-arab-emirates': 'ARE',
  'united-kingdom': 'GBR',
  'united-states': 'USA',
  'uruguay': 'URY',
  'uzbekistan': 'UZB',
  'vanuatu': 'VUT',
  'venezuela': 'VEN',
  'vietnam': 'VNM',
  'yemen': 'YEM',
  'zambia': 'ZMB',
  'zimbabwe': 'ZWE',
};

async function main() {
  console.log(`Fetching Freedom House data from ${URL}...`);
  const res = await fetch(URL, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${URL}`);
  const html = await res.text();

  const freedomData = {};
  const editions = new Set();
  const problems = [];

  // Parse row by row: some rows (e.g. Antarctica) have no Freedom in the World score,
  // and matching across rows would assign them the next country's status.
  for (const row of html.split(/<tr\b/).slice(1)) {
    const country = row.match(/data-code="country_name"><a href="\/country\/([^"]+)">([^<]+)</);
    const edition = row.match(/\/freedom-world\/(\d{4})"/);
    const status = row.match(/class="status status-[^"]*">([^<]+)</);
    if (!country || !edition || !status) continue;

    const [, slug, name] = country;
    if (name.trim().endsWith('*')) continue; // territory

    const iso3 = SLUG_TO_ISO3[slug];
    if (!iso3) { problems.push(`no ISO3 code for "${slug}"`); continue; }
    if (!STATUSES.includes(status[1])) { problems.push(`unknown status "${status[1]}" for "${slug}"`); continue; }

    freedomData[iso3] = status[1];
    editions.add(edition[1]);
  }

  // Never overwrite good data with a partial parse
  const count = Object.keys(freedomData).length;
  if (count !== EXPECTED_COUNTRIES) problems.push(`expected ${EXPECTED_COUNTRIES} countries, got ${count}`);
  if (editions.size !== 1) problems.push(`mixed editions: ${[...editions].join(', ')}`);
  if (problems.length) throw new Error(`Freedom House page not parsed cleanly:\n  ${problems.join('\n  ')}`);

  const outputPath = path.join(__dirname, '../public/freedom-house-data.json');
  fs.writeFileSync(outputPath, JSON.stringify(freedomData, null, 2));
  writeSource('freedom', { edition: Number([...editions][0]) });
  console.log(`✓ freedom-house-data.json: ${count} countries (${[...editions][0]} edition)`);
}

main().catch(err => { console.error(err); process.exit(1); });
