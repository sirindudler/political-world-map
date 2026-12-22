/**
 * Reads and writes data/sources.json: which edition of each dataset is currently
 * in public/. The "?" dialog shows these values, so they always match the data.
 */

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../../data/sources.json');

function readSources() {
  return fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf-8')) : {};
}

function writeSource(key, value) {
  const { regime, freedom, income } = { ...readSources(), [key]: value };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ regime, freedom, income }, null, 2) + '\n');
}

module.exports = { readSources, writeSource };
