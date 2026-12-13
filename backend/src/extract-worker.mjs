import {inflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {unzipSync,strFromU8} from 'fflate';
const MAX_TEXT=70000,MAX_STREAM=4*1024*1024,MAX_EXPANDED=12*1024*1024;
const reject=message=>{throw new Error(message);};
function bounded(text){if(text.length>MAX_TEXT)reject('Extracted text exceeds the review limit.');return text;}
function zipEntries(data){
 let end=-1;for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(data.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0||data.readUInt16LE(end+4)||data.readUInt16LE(end+6))reject('The DOCX archive is malformed.');
 const count=data.readUInt16LE(end+10),offset=data.readUInt32LE(end+16),size=data.readUInt32LE(end+12);
 if(count>250||offset+size>end||offset===0xffffffff)reject('DOCX archive exceeds the expansion limit.');
 const names=new Set();let at=offset,total=0;
 for(let i=0;i<count;i++){
  if(at+46>offset+size||data.readUInt32LE(at)!==0x02014b50)reject('The DOCX archive is malformed.');
  const flags=data.readUInt16LE(at+8),expanded=data.readUInt32LE(at+24),length=data.readUInt16LE(at+28),extra=data.readUInt16LE(at+30),comment=data.readUInt16LE(at+32),name=data.subarray(at+46,at+46+length).toString('utf8');
  total+=expanded;
  if(total>MAX_EXPANDED||expanded===0xffffffff||names.has(name))reject('DOCX archive exceeds the expansion limit.');
  if(flags&1||name.startsWith('/')||name.split('/').includes('..')||name.includes('\\')||/^[a-z]:/i.test(name)||/vbaproject|^word\/embeddings\//i.test(name))reject('DOCX contains unsafe archive entries.');
  names.add(name);at+=46+length+extra+comment;
 }
 if(at!==offset+size||!names.has('[Content_Types].xml')||!names.has('word/document.xml'))reject('The ZIP file is not a DOCX document.');
 return names;
}
function docx(data){
 const names=zipEntries(data),files=unzipSync(data);let expanded=0;
 for(const [name,value] of Object.entries(files)){
  expanded+=value.length;if(expanded>MAX_EXPANDED)reject('DOCX archive exceeds the expansion limit.');
  if(/\.(xml|rels)$/i.test(name)&&/<!\s*(?:DOCTYPE|ENTITY)|macroEnabled/i.test(strFromU8(value)))reject('DOCX contains unsupported XML declarations or macros.');
 }
 const xml=new XMLParser({preserveOrder:true,ignoreAttributes:false,attributeNamePrefix:'@_',processEntities:true});
 const parse=name=>{const value=strFromU8(files[name]);if(XMLValidator.validate(value)!==true)reject('The DOCX XML is malformed.');return xml.parse(value);};
 const text=nodes=>nodes.map(n=>n['#text']!==undefined?String(n['#text']):n['w:tab']?' ':n['w:br']?'\n':Object.entries(n).filter(([k])=>k!==':@').map(([,v])=>Array.isArray(v)?text(v):'').join('')).join('');
 function paragraphs(nodes,links){
  const output=[];
  for(const n of nodes)for(const [name,children] of Object.entries(n)){
   if(!Array.isArray(children))continue;
   if(name==='w:p'){
    let value=text(children),urls=[];const visit=parts=>{for(const part of parts){const id=part[':@']?.['@_r:id'];if(part['w:hyperlink']&&/^https?:\/\//.test(links[id]??'')&&!value.includes(links[id]))urls.push(links[id]);for(const child of Object.values(part))if(Array.isArray(child))visit(child);}};visit(children);
    const bullet=JSON.stringify(children).includes('"w:numPr"');output.push((bullet?'• ':'')+value+(urls.length?' '+[...new Set(urls)].join(' '):''));
   }else if(name==='w:tbl'){
    for(const row of children.filter(n=>n['w:tr']).map(n=>n['w:tr']))output.push(row.filter(n=>n['w:tc']).map(n=>paragraphs(n['w:tc'],links).join(' ')).join(' | '));
   }else output.push(...paragraphs(children,links));
  }
  return output;
 }
 function linksFor(name){
  const base=name.slice(0,name.lastIndexOf('/')+1),rel=base+'_rels/'+name.slice(base.length)+'.rels',links={};
  if(files[rel]){const visit=nodes=>{for(const n of nodes){if(n.Relationship){const a=n[':@'];if(a?.['@_TargetMode']==='External')links[a['@_Id']]=a['@_Target'];}for(const v of Object.values(n))if(Array.isArray(v))visit(v);}};visit(parse(rel));}
  return links;
 }
 const chunks=paragraphs(parse('word/document.xml'),linksFor('word/document.xml'));
 for(const name of names)if(/^word\/(?:header|footer)\d+\.xml$/.test(name))for(const chunk of paragraphs(parse(name),linksFor(name)))if(chunk&&!chunks.includes(chunk))chunks.push(chunk);
 return bounded(chunks.join('\n'));
}

function decodeAscii85(data){
 const source=data.toString('ascii').replace(/\s/g,'').replace(/^<~/,'').replace(/~>$/,''),output=[];let group=[];
 const write=count=>{while(group.length<5)group.push(84);let n=group.reduce((n,v)=>n*85+v,0);if(n>0xffffffff)reject('Malformed ASCII85 PDF stream.');for(let j=0;j<count;j++)output.push((n>>>((3-j)*8))&255);group=[];if(output.length>MAX_STREAM)reject('PDF content exceeds the expanded stream limit.');};
 for(const ch of source){if(ch==='z'){if(group.length)reject('Malformed ASCII85 PDF stream.');group=[0,0,0,0,0];write(4);}else{const value=ch.charCodeAt(0)-33;if(value<0||value>84)reject('Malformed ASCII85 PDF stream.');group.push(value);if(group.length===5)write(4);}}
 if(group.length===1)reject('Malformed ASCII85 PDF stream.');if(group.length)write(group.length-1);return Buffer.from(output);
}
function decodeRunLength(data){
 const output=Buffer.alloc(MAX_STREAM);let at=0,out=0;
 while(at<data.length){const n=data[at++];if(n===128)return output.subarray(0,out);const size=n<128?n+1:257-n;if(out+size>MAX_STREAM)reject('PDF content exceeds the expanded stream limit.');
 if(n<128){if(at+size>data.length)reject('Malformed run-length PDF stream.');data.copy(output,out,at,at+size);at+=size;}else {if(at>=data.length)reject('Malformed run-length PDF stream.');output.fill(data[at++],out,out+size);}out+=size;}
 reject('Malformed run-length PDF stream.');
}
function decodeLzw(data,earlyChange){
 const output=Buffer.alloc(MAX_STREAM);let table,bits,next,previous,bit=0,out=0;
 const clear=()=>{table=Array.from({length:256},(_,i)=>Buffer.from([i]));bits=9;next=258;previous=undefined;};clear();
 while(bit+bits<=data.length*8){
  let code=0;for(let i=0;i<bits;i++,bit++)code=(code<<1)|((data[bit>>3]>>(7-(bit&7)))&1);
  if(code===256){clear();continue;}if(code===257)return output.subarray(0,out);
  let value=table[code];if(!value&&code===next&&previous)value=Buffer.concat([previous,previous.subarray(0,1)]);
  if(!value)reject('Malformed LZW PDF stream.');if(out+value.length>MAX_STREAM)reject('PDF content exceeds the expanded stream limit.');value.copy(output,out);out+=value.length;
  if(previous&&next<4096){table[next++]=Buffer.concat([previous,value.subarray(0,1)]);if(bits<12&&next+earlyChange===(1<<bits))bits++;}
  previous=value;
 }
 reject('Malformed LZW PDF stream.');
}

function preflightPdf(data){
 const raw=data.toString('latin1');if(/\/Encrypt\b/.test(raw))reject('Password-protected PDFs are unsupported.');
 let total=0,offset=0;
 while(true){
  const begin=raw.indexOf('stream',offset);if(begin<0)break;
  const marker=/^stream(?:\r\n|\n|\r)/.exec(raw.slice(begin,begin+9));if(!marker){offset=begin+6;continue;}
  const start=begin+marker[0].length,end=raw.indexOf('endstream',start);if(end<0)reject('The PDF stream is malformed.');
  const dict=raw.slice(Math.max(0,raw.lastIndexOf('<<',begin)),begin),length=/\/Length\s+(\d+)(?!\d)(?!\s+\d+\s+R)/.exec(dict);
  let payload=data.subarray(start,length?start+Number(length[1]):end);
  if(payload.length>MAX_STREAM)reject('PDF content exceeds the expanded stream limit.');
  const filters=/\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict)?.[1]??'';
  if(filters){
   // Image codecs remain bounded by the isolated parser heap and are never rasterized.
   if(/DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode/.test(filters)){offset=end+9;continue;}
   const list=filters.match(/\/[A-Za-z0-9]+/g)??[];
   for(const filter of list){
    if(filter==='/FlateDecode'||filter==='/Fl'){try{payload=inflateSync(payload,{maxOutputLength:MAX_STREAM});}catch{reject('PDF content exceeds the expanded stream limit or is malformed.');}}
    else if(filter==='/ASCIIHexDecode'||filter==='/AHx'){let hex=payload.toString('ascii').replace(/\s/g,'').replace(/>$/,'');if(!/^[a-f0-9]*$/i.test(hex))reject('Malformed PDF stream.');if(hex.length%2)hex+='0';payload=Buffer.from(hex,'hex');}
    else if(filter==='/ASCII85Decode'||filter==='/A85')payload=decodeAscii85(payload);
    else if(filter==='/RunLengthDecode'||filter==='/RL')payload=decodeRunLength(payload);
    else if(filter==='/LZWDecode'||filter==='/LZW')payload=decodeLzw(payload,/\/EarlyChange\s+0\b/.test(dict)?0:1);
    else reject('This PDF uses an unsupported stream encoding. Paste selected text instead.');
    if(payload.length>MAX_STREAM)reject('PDF content exceeds the expanded stream limit.');
   }
  }
  total+=payload.length;if(total>MAX_EXPANDED)reject('PDF exceeds the expansion limit.');offset=end+9;
 }
}
async function pdf(data){
 preflightPdf(data);
 const {getDocument,GlobalWorkerOptions}=await import('./pdf.mjs');GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.mjs',import.meta.url).href;
 const task=getDocument({data:new Uint8Array(data),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,stopAtErrors:true,maxImageSize:0,standardFontDataUrl:fileURLToPath(new URL('./standard_fonts/',import.meta.url))});
 const doc=await task.promise,chunks=[];
 try{
  if(doc.numPages>35)reject('PDF has too many pages.');
  for(let i=1;i<=doc.numPages;i++){
   const page=await doc.getPage(i),content=await page.getTextContent(),rows=[];
   for(const item of content.items){if(!('str' in item)||!item.str.trim())continue;const y=item.transform[5],x=item.transform[4];let row=rows.find(row=>Math.abs(row.y-y)<2);if(!row){row={y,items:[]};rows.push(row);}row.items.push({x,text:item.str,width:item.width});}
   rows.sort((a,b)=>b.y-a.y);let columns=null,pending=null;
   const flush=()=>{if(pending){chunks.push(pending.join(' | '));pending=null;}};
   for(const row of rows){
    row.items.sort((a,b)=>a.x-b.x);const value=row.items.map(n=>n.text).join(' ');
    if(/party\s+name.*particular.*amount/i.test(value)){flush();columns={party:row.items.find(n=>/party/i.test(n.text))?.x,particular:row.items.find(n=>/particular/i.test(n.text))?.x,amount:row.items.find(n=>/amount/i.test(n.text))?.x};chunks.push(value);}
    else if(columns&&/^(?:grand\s+)?total\b|^thank you\b/i.test(value)){flush();columns=null;chunks.push(value);}
    else if(columns&&columns.particular!==undefined&&columns.amount!==undefined){
     const cells=['','','',''];for(const item of row.items){const idx=item.x<columns.party-5?0:item.x<columns.particular-5?1:item.x<columns.amount-5?2:3;cells[idx]+=(cells[idx]?' ':'')+item.text;}
     if(/^\d+[.)]?$/.test(cells[0])&&cells[3]){flush();pending=cells;}else if(pending&&!cells[0]){for(let j=1;j<4;j++)if(cells[j])pending[j]+=' '+cells[j];}else {flush();chunks.push(value);}
    }else chunks.push(value);
    bounded(chunks.join('\n'));
   }
   flush();
   for(const annotation of await page.getAnnotations())if(/^https?:\/\//.test(annotation.url??'')&&!chunks.join('\n').includes(annotation.url))chunks.push(annotation.url);
   bounded(chunks.join('\n'));page.cleanup();
  }
 }finally{await doc.destroy();}
 const result=chunks.join('\n');if(!result.trim())reject('This PDF contains no readable text. Paste text from another source or enter it manually.');return bounded(result);
}
process.once('message',async message=>{
 try{const data=Buffer.from(message.data),text=message.mime==='application/pdf'?await pdf(data):docx(data);process.send({text});}
 catch(error){process.send({error:error.message?.length<300?error.message:'The file is malformed, unsafe, or too complex to import.'});}
});
