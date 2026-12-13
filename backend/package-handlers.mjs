import {readFileSync,mkdirSync,writeFileSync,cpSync,renameSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {build} from 'esbuild';
const root=path.dirname(fileURLToPath(import.meta.url)),routes=JSON.parse(readFileSync(path.join(root,'routes.json'),'utf8'));
async function bundle(options){const result=await build({...options,write:false});for(const file of result.outputFiles){const previous=existsSync(file.path)?readFileSync(file.path):null;if(previous?.equals(file.contents))continue;const temporary=file.path+'.new';writeFileSync(temporary,file.contents);let renamed=false;for(let attempt=0;attempt<50;attempt++){try{renameSync(temporary,file.path);renamed=true;break;}catch(error){if(!['EPERM','EBUSY','EACCES'].includes(error.code)||attempt===49)throw error;await new Promise(resolve=>setTimeout(resolve,100));}}if(!renamed)throw Error('Could not publish '+file.path);}}
const camel=folder=>folder.replace(/-([a-z])/g,(_,v)=>v.toUpperCase());
export const moduleFor=folder=>/^(session|invoices|revisions|presets|settings|trash)-/.test(folder)?'records':/^(assets|exports|originals)-/.test(folder)?'files':/^(cases|recoveries)-/.test(folder)?'registers':/^(backup|maintenance)-/.test(folder)?'backup':folder.startsWith('import-')?'imports':'profile';
const banner="import {createRequire} from 'node:module';const require=createRequire(import.meta.url);";
const created=new Set(['invoices-post','invoices-duplicate','revisions-post','presets-post','assets-presigned-url','exports-presigned-url','originals-presigned-url','import-attach','cases-post','recoveries-post','profile-image-presigned-url']);
let completed=0;
for(const route of routes){
 const folder=path.join(root,route.folder);mkdirSync(folder,{recursive:true});
 cpSync(path.join(root,'THIRD_PARTY_NOTICES.txt'),path.join(folder,'THIRD_PARTY_NOTICES.txt'));
 const spec={...route,status:created.has(route.folder)?201:route.method==='DELETE'?204:200};
 const source=(route.folder==='session-get'?'':"import {services} from './src/aws.mjs';")+"import {createHandler} from './src/http.mjs';import {"+camel(route.folder)+" as operation} from './src/"+moduleFor(route.folder)+".mjs';export const handler=createHandler(operation,"+JSON.stringify(spec)+",'"+(route.folder.startsWith('recoveries-')?'recoveries':'invoices')+"',"+(route.folder==='session-get'?'{}':'{dependencies:services}')+");";
 writeFileSync(path.join(folder,'entry.mjs'),source.replaceAll("'./src/","'../src/")+'\n');
 await bundle({stdin:{contents:source,resolveDir:root,sourcefile:route.folder+'.mjs'},outfile:path.join(folder,'index.mjs'),bundle:true,platform:'node',target:'node24',format:'esm',banner:{js:banner},minify:true,legalComments:'eof',logLevel:'error'});
 if(route.folder.startsWith('import-')&&route.folder!=='import-text'){
  await bundle({entryPoints:[path.join(root,'src/extract-worker.mjs')],outfile:path.join(folder,'extract-worker.mjs'),bundle:true,platform:'node',target:'node24',format:'esm',external:['./pdf.mjs'],banner:{js:banner},minify:true,legalComments:'eof',logLevel:'error'});
  for(const file of ['pdf.mjs','pdf.worker.mjs'])cpSync(path.join(root,'node_modules/pdfjs-dist/legacy/build',file),path.join(folder,file));
  cpSync(path.join(root,'node_modules/pdfjs-dist/standard_fonts'),path.join(folder,'standard_fonts'),{recursive:true});
 }
 if(++completed%10===0)console.log('Packaged '+completed+'/'+routes.length+' operations');
 // Contract examples contain only synthetic tenant data.
 const params=Object.fromEntries([...route.path.matchAll(/{([^}]+)}/g)].map(m=>[m[1],m[1]==='collection'?'invoices':'example-id']));
 writeFileSync(path.join(root,'events',route.folder+'.json'),JSON.stringify({httpMethod:route.method,path:route.path.replace(/{[^}]+}/g,'example-id'),headers:{Origin:'http://localhost:3000'},pathParameters:params,requestContext:{authorizer:{claims:{sub:'example-user',aud:'example-public-client',token_use:'id',exp:'4102444800'}}},body:null},null,2)+'\n');
}
console.log('Packaged '+routes.length+' independent Node.js 24 ESM operations. No deployed layers or external npm dependencies.');
