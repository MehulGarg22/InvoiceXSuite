import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync,cpSync} from 'node:fs';
import {PDFDocument,StandardFonts,PDFName} from 'pdf-lib';
import {zipSync,strToU8} from 'fflate';
import {createHandler} from '../src/http.mjs';
import * as records from '../src/records.mjs';
import * as files from '../src/files.mjs';
import * as registers from '../src/registers.mjs';
import * as backups from '../src/backup.mjs';
import * as profiles from '../src/profile.mjs';
import * as imports from '../src/imports.mjs';
import {draftSchema,lineItemSchema} from '../src/contracts.ts';
import {caseInputSchema} from '../src/case-contracts.ts';
import {recoveryInputSchema} from '../src/recovery-contracts.ts';
import {repository,validateTransaction} from '../src/aws.mjs';
const routes=JSON.parse(readFileSync(new URL('../routes.json',import.meta.url)));
function fixture(){
 const rows=new Map(),key=(owner,k)=>owner+'|'+k;
 const conflict=()=>Object.assign(new Error('changed'),{name:'ConditionalCheckFailedException'});
 const repository={
  async get(owner,k){return structuredClone(rows.get(key(owner,k)));},
  async page(owner,prefix){return {items:[...rows].filter(([k])=>k.startsWith(key(owner,prefix))).map(([,v])=>structuredClone(v)),cursor:null};},
  async put(owner,k,data,guard={}){
   const previous=rows.get(key(owner,k));
   if((guard.create&&previous)||(guard.version!==undefined&&previous?.version!==guard.version)||(guard.prior&&JSON.stringify(previous)!==JSON.stringify(guard.prior)))throw conflict();
   rows.set(key(owner,k),structuredClone(data));return data;
  },
  async delete(owner,k,prior){if(JSON.stringify(rows.get(key(owner,k)))!==JSON.stringify(prior))throw conflict();rows.delete(key(owner,k));},
  async restore(owner,writes,checks=[]){validateTransaction(writes,checks);for(const r of [...writes,...checks])if(JSON.stringify(rows.get(key(owner,r.key))??null)!==JSON.stringify(r.prior??null))throw conflict();for(const r of writes)r.remove?rows.delete(key(owner,r.key)):rows.set(key(owner,r.key),structuredClone(r.data));}
 };
 const env={INVOICE_LEDGER_ORIGIN:'http://localhost:3000,https://nyaydesk.netlify.app',INVOICE_LEDGER_CLIENT_ID:'test'};
 const objects=new Map(),files={upload:async()=>({url:'https://example.s3.us-east-1.amazonaws.com/test',headers:{}}),download:async()=> 'https://example.s3.us-east-1.amazonaws.com/test',verify:async(k,d)=>{if(objects.get(k)!==d.checksum)throw Object.assign(new Error('checksum mismatch'),{status:422});},write:async(k,data,d)=>{objects.set(k,d.checksum);},delete:async k=>{objects.delete(k);}};
 const clock=()=>new Date('2026-12-13T00:00:00Z'),ctx={repository,files,env,clock,owner:'alice',path:{},query:{},body:{},headers:{}};
 return {rows,ctx,objects,env};
}
const draft=()=>draftSchema.parse({name:'Example bill',snapshot:{issuer:{name:'Example Advocate'},lineItems:[lineItemSchema.parse({id:'one',amount:'10.03',particular:'Services'})]}});
test('all 62 operations exist, are standalone, and enforce preflight and ID-token ownership',async()=>{
 const all={...records,...files,...registers,...backups,...profiles,...imports};
 assert.equal(routes.length,62);
 const f=fixture();
 for(const route of routes){
  const operation=all[route.folder.replace(/-([a-z])/g,(_,s)=>s.toUpperCase())];assert.equal(typeof operation,'function',route.folder);
  assert.ok(statSync(new URL('../'+route.folder+'/index.mjs',import.meta.url)).size>0);
  const handler=createHandler(operation,route,'invoices',f.ctx);
  const pre=await handler({httpMethod:'OPTIONS',headers:{Origin:'http://localhost:3000'}});assert.equal(pre.statusCode,204,route.folder);assert.equal(pre.body,'');assert.equal(pre.headers['Access-Control-Allow-Origin'],'http://localhost:3000');
  assert.equal((await handler({httpMethod:'OPTIONS',headers:{Origin:'https://unrelated.example'}})).statusCode,403);
  assert.equal((await handler({httpMethod:route.method})).statusCode,401);
 }
 const route=routes[0],handler=createHandler(records.sessionGet,route,'invoices',f.ctx),claims={sub:'alice',token_use:'id',aud:'test',exp:4102444800};
 for(const bad of [{token_use:'access'},{aud:'wrong'},{exp:1},{sub:'../bob'}])assert.equal((await handler({httpMethod:'GET',requestContext:{authorizer:{claims:{...claims,...bad}}}})).statusCode,401);
 assert.deepEqual(JSON.parse((await handler({httpMethod:'GET',requestContext:{authorizer:{claims}}})).body),{owner:'alice'});
});
test('bill saves are version conditional, retries idempotent and tenants isolated',async()=>{
 const {ctx}=fixture();ctx.body={id:'bill',...draft()};const bill=await records.invoicesPost(ctx);assert.equal(bill.version,1);assert.deepEqual(await records.invoicesPost(ctx),bill);
 ctx.path={invoice_id:'bill'};await assert.rejects(records.invoicesGet({...ctx,owner:'bob'}),{status:404});
 ctx.body={version:1,draft:draft()};assert.equal((await records.invoicesUpdate(ctx)).version,2);await assert.rejects(records.invoicesUpdate(ctx),{status:409});
});
test('Trash preserves the complete bill, blocks maintenance, and restores with a new version',async()=>{
 const {ctx,rows}=fixture();ctx.body={id:'bill',...draft()};const before=await records.invoicesPost(ctx);ctx.path={invoice_id:'bill'};ctx.body={version:1};await records.invoicesDelete(ctx);
 assert.equal((await records.trashFetch(ctx)).items.length,1);
 await assert.rejects(backups.maintenanceInvoice(ctx),{status:409});
 ctx.body={version:2};const restored=await records.trashRestore(ctx);assert.deepEqual(restored.snapshot,before.snapshot);assert.equal(restored.version,3);
 ctx.body={version:3};await records.invoicesDelete(ctx);
 await assert.rejects(records.trashRestore({...ctx,body:{version:4},clock:()=>new Date('2027-01-12T00:00:00Z')}),{status:404});
 ctx.body={version:4};await records.trashDelete(ctx);assert.equal(rows.get('alice|INVOICE#bill')._deleted,true);await assert.rejects(records.trashRestore(ctx),{status:404});
});
test('immutable revisions reject reused identifiers and restore only current bill versions',async()=>{
 const {ctx}=fixture();ctx.body={id:'bill',...draft()};await records.invoicesPost(ctx);ctx.path={invoice_id:'bill'};ctx.body={id:'rev',snapshot:draft().snapshot,name:'First'};
 const saved=await records.revisionsPost(ctx);assert.equal(saved.invoiceId,'bill');assert.deepEqual(await records.revisionsPost(ctx),saved);
 ctx.body={...ctx.body,name:'Different'};await assert.rejects(records.revisionsPost(ctx),{status:409});
 ctx.path.revision_id='rev';ctx.body={version:1};assert.equal((await records.revisionsRestore(ctx)).version,2);await assert.rejects(records.revisionsRestore(ctx),{status:409});
});
test('saved images are archived while historical downloads remain available',async()=>{
 const {ctx,objects}=fixture(),data={id:'logo',kind:'logo',name:'Example',mime:'image/png',size:8,checksum:'a'.repeat(64)};
 ctx.body=data;await files.assetsPresignedUrl(ctx);ctx.path={asset_id:'logo'};
 await assert.rejects(files.assetsComplete(ctx),{status:422});objects.set('users/alice/assets/logo.png',data.checksum);await files.assetsComplete(ctx);await files.assetsDelete(ctx);
 assert.equal((await files.assetsFetch(ctx)).items.length,0);assert.ok((await files.assetsDownload(ctx)).url);
 await assert.rejects(files.assetsPresignedUrl(ctx),{status:409});
});
test('removed avatar returns a nullable profile rather than a missing-image error',async()=>{
 const {ctx}=fixture();ctx.body={assetId:null,version:0};const saved=await profiles.profileImageSave(ctx);assert.equal(saved.version,1);assert.deepEqual(await profiles.profileImageFetch(ctx),saved);
 await assert.rejects(profiles.profileImageSave(ctx),{status:409});
});
test('register totals use exact decimal arithmetic and version checks',async()=>{
 const {ctx}=fixture();
 const raw=JSON.parse(readFileSync(new URL('../../frontend/src/components/cases/case-parity.json',import.meta.url)));
 ctx.body={...caseInputSchema.parse(Object.fromEntries(Object.keys(caseInputSchema.shape).filter(k=>k in raw).map(k=>[k,raw[k]]))),id:'case'};const petition=await registers.casesPost(ctx);assert.equal(petition.total,'1299.75');
 const recovery=JSON.parse(readFileSync(new URL('../../frontend/src/components/recoveries/recovery-parity.json',import.meta.url)));ctx.body={...recoveryInputSchema.parse(Object.fromEntries(Object.keys(recoveryInputSchema.shape).filter(k=>k in recovery).map(k=>[k,recovery[k]]))),id:'recovery'};const payment=await registers.recoveriesPost(ctx);assert.equal(payment.version,1);assert.equal(payment.feeAmount,'10.01');
 ctx.path={recovery_id:'recovery'};ctx.query={version:'0'};await assert.rejects(registers.recoveriesDelete(ctx),{status:409});
});
test('Dynamo JSON envelope keeps original serialized bytes for compare-and-swap',async()=>{
 const calls=[],original='{"id": "example", "version": 3, "name": "Example"}',client={send:async command=>{calls.push(command.input);return {Item:{PK:'USER#alice',SK:'INVOICE#example',data:original,version:3}};}},db=repository('existing-table',client);
 const prior=await db.get('alice','INVOICE#example');await db.put('alice','INVOICE#example',{...prior,name:'Changed'},{prior});
 assert.equal(calls[1].ExpressionAttributeValues[':prior'],original);assert.equal(typeof calls[1].Item.data,'string');assert.equal(calls[1].Item.version,3);assert.equal(calls[1].Item.PK,'USER#alice');
});
test('atomic restores reject duplicate keys, more than 100 keys and excessive bytes',()=>{
 assert.throws(()=>validateTransaction(Array.from({length:101},(_,i)=>({key:String(i),data:{}}))),{status:413});
 assert.throws(()=>validateTransaction([{key:'a',data:{}},{key:'a',data:{}}]),{status:413});
 assert.throws(()=>validateTransaction([],Array.from({length:20},(_,i)=>({key:String(i),prior:{text:'a'.repeat(220000)}}))),{status:413});
 assert.throws(()=>validateTransaction(Array.from({length:20},(_,i)=>({key:String(i),data:{text:'a'.repeat(220000)}}))),{status:413});
});
test('text import preserves ambiguous dates, exact Indian amounts and unclassified content',()=>{
 const result=imports.mapped('Example Advocate\n(Advocate)\nMobile: 0000000000 Email: example@example.test\nTo:\nExample Company\nBill date: 11/12/2026\nItems\n1 | Example party | Services | 1,23,456.78\nTotal (One lakh) | 1,23,456.78\nUnclassified paragraph');
 assert.equal(result.issuer.name,'Example Advocate');assert.equal(result.issuer.email,'example@example.test');assert.equal(result.recipient.name,'Example Company');assert.equal(result.metadata.issueDate,undefined);assert.equal(result.total,'123456.78');assert.equal(result.lineItems[0].amount,'123456.78');assert.ok(result.unclassified.includes('Unclassified paragraph'));assert.equal(imports.amount('12,34'),null);
});
const worker=new URL('../import-file/extract-worker.mjs',import.meta.url),docxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
test('bounded DOCX import preserves body order, duplicate paragraphs, tables and links',async()=>{
 const zip=zipSync({'[Content_Types].xml':strToU8('<Types/>'),'word/document.xml':strToU8('<w:document xmlns:w="urn:w" xmlns:r="urn:r"><w:body><w:p><w:r><w:t>Repeated</w:t></w:r></w:p><w:p><w:r><w:t>Repeated</w:t></w:r></w:p><w:p><w:hyperlink r:id="link"><w:r><w:t>Reference</w:t></w:r></w:hyperlink></w:p><w:p><w:r><w:t>Items</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Services</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10.03</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'),'word/_rels/document.xml.rels':strToU8('<Relationships><Relationship Id="link" Target="https://example.test/reference" TargetMode="External"/></Relationships>')});
 const result=await imports.extract(Buffer.from(zip),docxMime,worker);assert.equal(result.unclassified.filter(s=>s==='Repeated').length,2);assert.ok(result.unclassified.some(s=>s.includes('https://example.test/reference')));assert.equal(result.lineItems[0].amount,'10.03');
});
test('DOCX expansion bombs, traversal, entities and oversized files are rejected',async()=>{
 const make=extra=>Buffer.from(zipSync({'[Content_Types].xml':strToU8('<Types/>'),'word/document.xml':strToU8('<document/>'),...extra}));
 for(const extra of [{'../escape':strToU8('bad')},{'word/embeddings/file':strToU8('bad')},{'word/evil.xml':strToU8('<!DOCTYPE x [<!ENTITY y "z">]><x/>')},{'word/big.xml':new Uint8Array(13*1024*1024)}])await assert.rejects(imports.extract(make(extra),docxMime,worker),{status:422});
 await assert.rejects(imports.extract(Buffer.alloc(2*1024*1024+1),'text/plain'),{status:413});
});
test('PDF extraction reads real text and rejects more than 35 pages',async()=>{
 const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),page=doc.addPage();page.drawText('From: Example Advocate',{font,x:50,y:750});page.drawText('Items',{font,x:50,y:720});page.drawText('1 Services 10.03',{font,x:50,y:690});
 const result=await imports.extract(Buffer.from(await doc.save()),'application/pdf',worker);assert.equal(result.issuer.name,'Example Advocate');assert.equal(result.lineItems[0].amount,'10.03');
 for(let i=0;i<35;i++)doc.addPage();await assert.rejects(imports.extract(Buffer.from(await doc.save()),'application/pdf',worker),{status:422});
});
test('multipart accepts one bounded file and refuses extra parts or transfer encodings',()=>{
 const ctx={headers:{'content-type':'multipart/form-data; boundary=example'},content:Buffer.from('--example\r\nContent-Disposition: form-data; name="document"; filename="example.txt"\r\nContent-Type: text/plain\r\n\r\nExample text\r\n--example--\r\n')};
 assert.equal(imports.multipart(ctx).data.toString(),'Example text');
 assert.throws(()=>imports.multipart({...ctx,content:Buffer.from(ctx.content.toString().replace('--example--','--example\r\nextra\r\n--example--'))}),{status:422});
});

test('backup replacement increments existing versions and rejects missing dependencies atomically',async()=>{
 const {ctx,rows}=fixture();ctx.body={id:'bill',...draft()};const bill=await records.invoicesPost(ctx);
 const backup={schemaVersion:1,createdAt:ctx.clock().toISOString(),invoices:[{...bill,name:'Restored backup bill'}],assets:[],presets:[],revisions:[],exports:[],originals:[],settings:{version:0}};
 ctx.body={confirmed:true,mode:'replace',backup};assert.equal((await backups.backupRestore(ctx)).restored,2);assert.equal(rows.get('alice|INVOICE#bill').version,2);
 const before=JSON.stringify([...rows]);ctx.body={confirmed:true,mode:'replace',backup:{...backup,invoices:[{...bill,id:'another',snapshot:{...bill.snapshot,logoAssetId:'missing',issuer:{...bill.snapshot.issuer,logoAssetId:'missing'}}}]}};
 await assert.rejects(backups.backupRestore(ctx),{status:409});assert.equal(JSON.stringify([...rows]),before);
});
test('register merge and replacement preserve existing records and reject duplicate backup identifiers',async()=>{
 const {ctx}=fixture(),row=JSON.parse(readFileSync(new URL('../../frontend/src/components/cases/case-parity.json',import.meta.url)));
 const input=Object.fromEntries(Object.keys(caseInputSchema.shape).filter(k=>k in row).map(k=>[k,row[k]]));const customFields=[{id:'judge',label:'Judge',value:'Example Judge'}];const universalFieldValues=[{id:'bench',label:'Bench',value:'Example Bench'}];ctx.body={...input,customFields,universalFieldValues};const saved=await registers.casesPost(ctx);
 ctx.body={schemaVersion:1,mode:'merge',records:[saved]};assert.deepEqual(await registers.casesRestore(ctx),{restored:0,skipped:1});
 ctx.body={...ctx.body,mode:'replace'};assert.deepEqual(await registers.casesRestore(ctx),{restored:1,skipped:0});
 ctx.path={case_id:saved.id};const restored=await registers.casesGet(ctx);
 assert.equal(restored.version,2);assert.deepEqual(restored.customFields,customFields);assert.deepEqual(restored.universalFieldValues,universalFieldValues);
 ctx.body={...input,version:restored.version};const updated=await registers.casesUpdate(ctx);
 assert.equal(updated.customFields,undefined);
 ctx.body={schemaVersion:1,mode:'replace',records:[saved,saved]};await assert.rejects(registers.casesRestore(ctx),{status:422});
});
test('imported original stores the exact bytes and rejects a reused identifier for different content',async()=>{
 const {ctx,objects}=fixture();ctx.body={id:'bill',...draft()};await records.invoicesPost(ctx);
 ctx.path={invoice_id:'bill',original_id:'original'};
 ctx.headers={'content-type':'multipart/form-data; boundary=example'};
 const multipart=text=>Buffer.from('--example\r\nContent-Disposition: form-data; name="document"; filename="original.txt"\r\nContent-Type: text/plain\r\n\r\n'+text+'\r\n--example--\r\n');
 ctx.content=multipart('From: Example Advocate\nItems\n1 Services 10.03');
 const result=await imports.importAttach(ctx);assert.equal(result.original.status,'complete');assert.equal(result.review.lineItems[0].amount,'10.03');assert.equal(objects.get('users/alice/originals/bill/original.txt'),result.original.checksum);
 ctx.content=multipart('Changed original');await assert.rejects(imports.importAttach(ctx),{status:409});
});
test('REST errors retain readable allowed-origin CORS and reject malformed encodings before storage',async()=>{
 const f=fixture(),route=routes.find(r=>r.folder==='invoices-post'),handler=createHandler(records.invoicesPost,{...route,status:201},'invoices',f.ctx),claims={sub:'alice',token_use:'id',aud:'test',exp:4102444800};
 const event={httpMethod:'POST',headers:{Origin:'http://localhost:3000','Content-Type':'application/json'},requestContext:{authorizer:{claims}},body:'{'};
 const invalid=await handler(event);assert.equal(invalid.statusCode,422);assert.equal(invalid.headers['Access-Control-Allow-Origin'],'http://localhost:3000');assert.equal(invalid.headers['Cache-Control'],'no-store');
 assert.equal((await handler({...event,body:'not+base64!',isBase64Encoded:true})).statusCode,422);
 const ok=await handler({...event,body:{id:'direct-object',...draft()}});assert.equal(ok.statusCode,201);assert.equal(JSON.parse(ok.body).id,'direct-object');
});

test('PDF imports retain ASCII85, run-length and LZW text streams with bounded decoding',async()=>{
 const content=Buffer.from('BT /F1 12 Tf 50 700 Td (From: Example Advocate) Tj ET\n%'+ 'example'.repeat(800)+'\n');
 function ascii85(bytes){let output='';for(let at=0;at<bytes.length;at+=4){const part=Buffer.alloc(4),count=Math.min(4,bytes.length-at);bytes.copy(part,0,at,at+count);let n=part.readUInt32BE(),encoded='';for(let i=0;i<5;i++){encoded=String.fromCharCode(33+n%85)+encoded;n=Math.floor(n/85);}output+=encoded.slice(0,count+1);}return Buffer.from(output+'~>');}
 function runLength(bytes){const parts=[];for(let at=0;at<bytes.length;at+=128){const part=bytes.subarray(at,at+128);parts.push(Buffer.from([part.length-1]),part);}return Buffer.concat([...parts,Buffer.from([128])]);}
 function lzw(bytes){const bits=[];let width=9,next=258,prior=false;const emit=value=>{for(let b=width-1;b>=0;b--)bits.push((value>>b)&1);};emit(256);for(const value of bytes){emit(value);if(prior&&next<4096){next++;if(width<12&&next+1===(1<<width))width++;}prior=true;}emit(257);const output=Buffer.alloc(Math.ceil(bits.length/8));bits.forEach((bit,i)=>{output[i>>3]|=bit<<(7-(i&7));});return output;}
 for(const [filter,encode] of [['ASCII85Decode',ascii85],['RunLengthDecode',runLength],['LZWDecode',lzw]]){
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),page=doc.addPage();
  page.node.set(PDFName.of('Resources'),doc.context.obj({Font:{F1:font.ref}}));page.node.set(PDFName.of('Contents'),doc.context.register(doc.context.stream(encode(content),{Filter:PDFName.of(filter)})));
  const review=await imports.extract(Buffer.from(await doc.save()),'application/pdf',worker);assert.equal(review.issuer.name,'Example Advocate',filter);
 }
 const doc=await PDFDocument.create(),page=doc.addPage();page.node.set(PDFName.of('Contents'),doc.context.register(doc.context.flateStream(Buffer.alloc(4*1024*1024+1,32))));
 await assert.rejects(imports.extract(Buffer.from(await doc.save()),'application/pdf',worker),{status:422});
});

test('isolated deployment parser runs without workspace node_modules or optional native canvas',async()=>{
 const source=new URL('../import-file/',import.meta.url),destination=new URL('../../.invoice-ledger-artifacts/isolated-import/',import.meta.url);
 cpSync(source,destination,{recursive:true});
 const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);doc.addPage().drawText('From: Example Advocate',{font,x:50,y:700});
 const result=await imports.extract(Buffer.from(await doc.save()),'application/pdf',new URL('extract-worker.mjs',destination));assert.equal(result.issuer.name,'Example Advocate');
});

test('optional column labels preserve old documents and travel through saves, revisions, presets and section copying',async()=>{
 const f=fixture(),ctx=f.ctx,labels={particular:'Services provided',amount:'Payable'};
 const legacy=draft();assert.equal(legacy.snapshot.columnLabels,undefined);
 ctx.body={id:'source',...legacy,snapshot:{...legacy.snapshot,columnLabels:labels}};const saved=await records.invoicesPost(ctx);assert.deepEqual(saved.snapshot.columnLabels,labels);
 ctx.path={invoice_id:'source'};ctx.body={id:'revision',name:'Custom headings',snapshot:saved.snapshot};const revision=await records.revisionsPost(ctx);assert.deepEqual(revision.snapshot.columnLabels,labels);
 ctx.body={name:'Custom preset',columnLabels:labels};assert.deepEqual((await records.presetsPost(ctx)).columnLabels,labels);
 ctx.body={id:'target',...legacy};await records.invoicesPost(ctx);ctx.path={invoice_id:'target'};ctx.body={version:1,sourceVersion:1,sourceId:'source',sections:['visibility']};assert.deepEqual((await records.invoicesCopySections(ctx)).snapshot.columnLabels,labels);
 ctx.body={id:'legacy-source',...legacy};await records.invoicesPost(ctx);ctx.body={version:2,sourceVersion:1,sourceId:'legacy-source',sections:['visibility']};assert.equal((await records.invoicesCopySections(ctx)).snapshot.columnLabels,undefined);
 assert.throws(()=>draftSchema.parse({...legacy,snapshot:{...legacy.snapshot,columnLabels:{unexpected:'Unsafe'}}}));
 assert.equal(readFileSync(new URL('../src/contracts.ts',import.meta.url),'utf8'),readFileSync(new URL('../../frontend/src/models/invoice.ts',import.meta.url),'utf8'));
});

test('bundled typefaces survive versioned bill saves and unrecognized faces are rejected',async()=>{
 const {ctx}=fixture();
 const legacy=draft();
 ctx.body={id:'typeset-bill',...legacy};
 let saved=await records.invoicesPost(ctx);
 assert.equal(saved.snapshot.design.font,'Noto Serif');
 ctx.path={invoice_id:'typeset-bill'};
 for(const font of ['EB Garamond','Libre Baskerville']){
  const snapshot={...legacy.snapshot,design:{...legacy.snapshot.design,font}};
  ctx.body={version:saved.version,draft:{...legacy,snapshot}};
  saved=await records.invoicesUpdate(ctx);
  assert.equal((await records.invoicesGet(ctx)).snapshot.design.font,font);
 }
 const invalid={...legacy.snapshot,design:{...legacy.snapshot.design,font:'Unknown private font'}};
 assert.equal(draftSchema.safeParse({...legacy,snapshot:invalid}).success,false);
});

test('multipart header casing and Unicode filenames remain compatible, and unknown backup collections return 404',async()=>{
 const f=fixture(),ctx=f.ctx;ctx.path={collection:'__proto__'};await assert.rejects(backups.backupCollection(ctx),{status:404});
 const content=Buffer.from('--example\r\nContent-Disposition: form-data; name="document"; filename="हिसाब.txt"\r\nContent-Type: text/plain\r\n\r\nFrom: Example Advocate\r\n--example--\r\n');
 assert.equal(imports.multipart({...ctx,headers:{'content-type':'Multipart/Form-Data; boundary=example'},content}).name,'हिसाब.txt');
 const route=routes.find(r=>r.folder==='import-file'),handler=createHandler(imports.importFile,route,'invoices',ctx);
 const result=await handler({httpMethod:'POST',headers:{'Content-Type':'Multipart/Form-Data; boundary=example'},body:content.toString(),requestContext:{authorizer:{claims:{aud:'test',token_use:'id',sub:'alice',exp:4102444800}}}});
 assert.equal(result.statusCode,200);assert.equal(JSON.parse(result.body).issuer.name,'Example Advocate');
});

test('versioned settings store shared petition definitions and reject duplicate names',async()=>{
 const {ctx}=fixture();
 const universalPetitionFields=[{id:'judge',label:'Judge'}];
 ctx.body={universalPetitionFields};
 const saved=await records.settingsPut(ctx);
 assert.deepEqual((await records.settingsGet(ctx)).universalPetitionFields,universalPetitionFields);
 ctx.body={version:saved.version,universalPetitionFields:[...universalPetitionFields,{id:'other',label:'judge'}]};
 await assert.rejects(records.settingsPut(ctx));
});

test('recovery custom fields survive versioned updates and backup restore with strict validation', async () => {
  const { ctx } = fixture();
  const raw = JSON.parse(readFileSync(new URL('../../frontend/src/components/recoveries/recovery-parity.json', import.meta.url)));
  const input = Object.fromEntries(Object.keys(recoveryInputSchema.shape).filter(key => key in raw).map(key => [key, raw[key]]));
  const customFields = [{ id: 'office', label: 'Office reference', value: 'Private Example' }];
  const universalFieldValues = [{ id: 'contact', label: 'Payment contact', value: 'Example Contact' }];
  const universalRecoveryFields = [{ id: 'contact', label: 'Payment contact' }];
  const universalPetitionFields = [{ id: 'judge', label: 'Judge' }];
  ctx.body = { universalRecoveryFields, universalPetitionFields };
  await records.settingsPut(ctx);
  const settings = await records.settingsGet(ctx);
  assert.deepEqual(settings.universalRecoveryFields, universalRecoveryFields);
  assert.deepEqual(settings.universalPetitionFields, universalPetitionFields);
  ctx.body = { ...input, customFields, universalFieldValues };
  const created = await registers.recoveriesPost(ctx);
  ctx.path = { recovery_id: created.id };
  ctx.body = { ...ctx.body, status: 'settled', version: created.version };
  const updated = await registers.recoveriesUpdate(ctx);
  assert.deepEqual(updated.customFields, customFields);
  assert.deepEqual(updated.universalFieldValues, universalFieldValues);
  assert.equal(updated.feeAmount, created.feeAmount);
  await assert.rejects(registers.recoveriesUpdate(ctx), { status: 409 });
  ctx.body = { schemaVersion: 1, mode: 'replace', records: [updated] };
  await registers.recoveriesRestore(ctx);
  const restored = await registers.recoveriesGet(ctx);
  assert.deepEqual(restored.customFields, customFields);
  assert.deepEqual(restored.universalFieldValues, universalFieldValues);
  ctx.body = { ...input, customFields: [{ ...customFields[0], extra: true }] };
  assert.equal(recoveryInputSchema.safeParse(ctx.body).success, false);
});
