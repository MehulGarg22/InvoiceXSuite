const { copyFileSync } = require('node:fs');
const { resolve } = require('node:path');
copyFileSync(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), resolve(__dirname, '../public/pdf.worker.min.mjs'));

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
