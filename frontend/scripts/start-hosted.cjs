const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parseEnv } = require('node:util');

const envFile = resolve(__dirname, '../.env.production.local');
let settings;
try {
  settings = parseEnv(readFileSync(envFile, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  settings = {};
}

const required = {
  REACT_APP_USER_POOL_ID: /^us-east-1_[A-Za-z0-9]+$/,
  REACT_APP_CLIENT_ID: /^[a-z0-9]{8,128}$/,
  REACT_APP_BASE_URL: /^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com\/prod\/?$/,
};
for (const [key, pattern] of Object.entries(required)) {
  const value = process.env[key] ?? settings[key];
  if (!pattern.test(value ?? '')) {
    console.error('Configure ' + key + ' in frontend/.env.production.local for the InvoiceLedger stack.');
    process.exit(1);
  }
  process.env[key] = value;
}

const caseKey = 'REACT_APP_MSME_PETITIONS_BASE_URL';
const caseUrl = (process.env[caseKey] ?? settings[caseKey])?.trim();
if (caseUrl) {
  if (!required.REACT_APP_BASE_URL.test(caseUrl)) throw new Error('Configure a valid regional MSME Petitions API URL.');
  process.env[caseKey] = caseUrl;
}

process.env.REACT_APP_INVOICE_LEDGER_DEVELOPMENT = 'false';
process.env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV = 'true';
console.log('InvoiceLedger uses the deployed AWS API. Changes affect your signed-in workspace.');
require('react-scripts/scripts/start');
