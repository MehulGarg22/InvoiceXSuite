const { copyFileSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

copyFileSync(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), resolve(__dirname, '../public/pdf.worker.min.mjs'));

// CRA 5 supplies webpack-dev-server 4 options and a wildcard CORS header.
// Select InvoiceLedger's loopback-only configuration for the patched server at install time.
const start = require.resolve('react-scripts/scripts/start');
const source = readFileSync(start, 'utf8');
const upstream = "require('../config/webpackDevServer.config')";
const local = "require(paths.appPath + '/scripts/dev-server.cjs')";
if (!source.includes(local) && !source.includes(upstream)) {
  throw new Error('Unrecognized CRA start script. Check the pinned version.');
}
const patched = source.replace(upstream, local).replace(
  /devServer\.close\(\);\s*process\.exit\(\);/g,
  'devServer.stopCallback(error => {\n          if (error) console.error(error);\n          process.exit(error ? 1 : 0);\n        });'
);
if (patched !== source) writeFileSync(start, patched);
