const { copyFileSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

copyFileSync(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), resolve(__dirname, '../public/pdf.worker.min.mjs'));

// CRA 5 supplies webpack-dev-server 4 options and a wildcard CORS header.
// Select InvoiceLedger's loopback-only configuration for the patched server at install time.
const start = require.resolve('react-scripts/scripts/start');
const source = readFileSync(start, 'utf8');
const upstream = "require('../config/webpackDevServer.config')";
const local = "require(paths.appPath + '/scripts/dev-server.cjs')";
if (!source.includes(local)) {
  if (!source.includes(upstream)) throw new Error('Unrecognized CRA start script. Check the pinned version.');
  writeFileSync(start, source.replace(upstream, local));
}
