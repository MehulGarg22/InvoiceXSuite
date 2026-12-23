const { copyFileSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
copyFileSync(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), resolve(__dirname, '../public/pdf.worker.min.mjs'));

const ocr = resolve(__dirname, '../public/envelope-ocr');
mkdirSync(ocr, {recursive:true});
copyFileSync(require.resolve('tesseract.js/dist/worker.min.js'), resolve(ocr, 'worker.min.js'));
const core = dirname(require.resolve('tesseract.js-core/package.json'));
for (const name of ['tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js']) {
  copyFileSync(resolve(core, name), resolve(ocr, name));
}
const english = dirname(require.resolve('@tesseract.js-data/eng/package.json'));
copyFileSync(resolve(english, '4.0.0_best_int/eng.traineddata.gz'), resolve(ocr, 'eng.traineddata.gz'));
copyFileSync(resolve(core, 'LICENSE'), resolve(ocr, 'LICENSE'));
const envelopeNotices = [
  ['Tesseract.js', resolve(dirname(require.resolve('tesseract.js/package.json')), 'LICENSE.md')],
  ['Tesseract.js Core and the Apache-2.0 English trained data', resolve(core, 'LICENSE')],
  ['PDF.js', resolve(dirname(require.resolve('pdfjs-dist/package.json')), 'LICENSE')],
  ['pdf-lib', resolve(dirname(require.resolve('pdf-lib/package.json')), 'LICENSE.md')],
];
writeFileSync(resolve(ocr, 'THIRD_PARTY_NOTICES.txt'), [
  'NyayDesk Envelope Labels dependencies',
  'English model package: @tesseract.js-data/eng (MIT package metadata).',
  'Model distribution: https://github.com/naptha/tessdata',
  'Original model and training project: https://github.com/tesseract-ocr/tessdata_best',
  ...envelopeNotices.map(([name,file])=>name+'\n\n'+readFileSync(file,'utf8').trimEnd()),
].join('\n\n')+'\n');

/* Published react-text-gradients maps refer to sources absent from its package. */
{
  const fs = require('node:fs'), path = require('node:path');
  const packageRoot = path.dirname(require.resolve('react-text-gradients/package.json'));
  function cleanMissingSourceMaps(directory) {
    for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
      if (entry.isSymbolicLink()) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) cleanMissingSourceMaps(file);
      else if (entry.name.endsWith('.js')) {
        const code = fs.readFileSync(file,'utf8');
        const match = /\/\/# sourceMappingURL=([^\r\n]+)/.exec(code);
        if (!match || match[1].startsWith('data:')) continue;
        const mapFile = path.resolve(directory,match[1].trim());
        if (!mapFile.startsWith(packageRoot + path.sep)) continue;
        if (!fs.existsSync(mapFile)) continue;
        const map = JSON.parse(fs.readFileSync(mapFile,'utf8'));
        if (!map.sourcesContent && map.sources?.some(source=>!fs.existsSync(path.resolve(path.dirname(mapFile),source)))) {
          fs.writeFileSync(file, code.replace(/\/\/# sourceMappingURL=[^\r\n]+/g,''));
        }
      }
    }
  }
  cleanMissingSourceMaps(path.join(packageRoot,'lib'));
}
