const { copyFileSync } = require('node:fs');
const { resolve } = require('node:path');
copyFileSync(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), resolve(__dirname, '../public/pdf.worker.min.mjs'));
