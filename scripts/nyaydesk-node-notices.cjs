const fs=require('fs'),path=require('path'),root=path.resolve(__dirname,'..');
const inventory=path.join(root,'THIRD_PARTY_LICENSES.md'),frontNotice=path.join(root,'frontend/public/invoice-ledger-third-party-notices.txt');
let table=fs.readFileSync(inventory,'utf8'),notices=fs.readFileSync(frontNotice,'utf8');
const rows=[],backendText=['NyayDesk Node runtime dependency notices\n'];
for(const domain of ['frontend','backend']){
 const base=path.join(root,domain),lock=JSON.parse(fs.readFileSync(path.join(base,'package-lock.json'),'utf8'));
 for(const [location,pkg] of Object.entries(lock.packages)){
  if(!location||domain==='backend'&&pkg.dev)continue;
  const dir=path.join(base,location);if(!fs.existsSync(path.join(dir,'package.json')))continue;
  const installed=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8')),name=installed.name,version=pkg.version;
  if(!table.includes('| '+name+' | '+version+' |'))rows.push('| '+name+' | '+version+' | '+(pkg.license??installed.license??'See package notice')+' | '+domain+' '+(pkg.dev?'development':'runtime')+' |');
  const excerpts=[];
  for(const file of fs.readdirSync(dir))if(/^(license|licence|notice|copying|copyright)(?:$|[._ -])/i.test(file)&&fs.statSync(path.join(dir,file)).isFile())excerpts.push('\n--- '+name+' '+version+' / '+file+' ---\n'+fs.readFileSync(path.join(dir,file),'utf8'));
  if(domain==='frontend'&&!notices.includes('--- '+name+' '+version+' /'))notices+='\n'+excerpts.join('\n');
  if(domain==='backend')backendText.push(...excerpts);
 }
}
if(rows.length)table+='\n## December 2026 Node and UI additions\n\n| Package | Version | Declared license | Scope |\n| --- | --- | --- | --- |\n'+[...new Set(rows)].join('\n')+'\n';
fs.writeFileSync(inventory,table);fs.writeFileSync(frontNotice,notices);
const fonts=path.join(root,'backend/node_modules/pdfjs-dist/standard_fonts');
for(const file of fs.readdirSync(fonts))if(/^license/i.test(file))backendText.push('\n--- PDF standard fonts / '+file+' ---\n'+fs.readFileSync(path.join(fonts,file),'utf8'));
fs.writeFileSync(path.join(root,'backend/THIRD_PARTY_NOTICES.txt'),backendText.join('\n').split(/\r?\n/).map(s=>s.trimEnd()).join('\n')+'\n');
console.log('Updated pinned frontend and Node runtime attributions.');
