import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {body,fail} from './http.mjs';
import {parent} from './records.mjs';
import {pending,complete,objectKey,originalsData} from './files.mjs';
export const MAX_IMPORT=2*1024*1024,MAX_TEXT=70000;
const amountPattern=/(?:(?:INR|USD|EUR|GBP|Rs\.?)\s*|[$€£₹]\s*)?(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)\s*$/i;
export function amount(value){
 const match=new RegExp('^'+amountPattern.source,'i').exec(value.trim());if(!match)return null;
 const n=match[1];if(n.includes(',')&&!/^(?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(n))return null;return n.replaceAll(',','');
}
function dateValue(value){
 let y,m,d;if(/^\d{4}-\d{2}-\d{2}$/.test(value))[y,m,d]=value.split('-').map(Number);
 else { [d,m,y]=value.split(/[./-]/).map(Number);if(d<=12&&m<=12&&d!==m)return null; }
 const date=new Date(Date.UTC(y,m-1,d));return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?date.toISOString().slice(0,10):null;
}
function lineItem(line,sequence){
 const cells=line.split('|').map(s=>s.trim());let label,raw,party='';
 if([3,4].includes(cells.length)&&/^\d+\.?$/.test(cells[0])){[label,raw]=cells.slice(-2);if(cells.length===4)party=cells[1];}
 else {const match=/^\s*(\d{1,4})\s*[.)]?\s+(.*?)\s+((?:(?:INR|USD|EUR|GBP|Rs\.?)\s*|[$€£₹]\s*)?\d+(?:,\d{2,3})*(?:\.\d{1,2})?)\s*$/i.exec(line);if(!match)return;[, ,label,raw]=match;}
 const value=amount(raw);if(!label||value===null)return;
 return {id:'import-'+sequence,particular:label,amount:value,...(party?{partyName:party}:{})};
}
export function mapped(text){
 if(text.length>MAX_TEXT)throw fail(422,'Extracted text exceeds the review limit. Import fewer pages or paste selected text.');
 const result={issuer:{},recipient:{},metadata:{},lineItems:[],unclassified:[],warnings:['Verify extracted fields and amounts against the original document.']},review=result.unclassified;
 let lines=text.split(/\r\n|\n|\r/).map(s=>s.trim()).filter(Boolean),waiting=null,inItems=false;
 if(lines.length>=3){const role=/^\(([\p{L}\p{N}_][\p{L}\p{N}_ .,&/-]{0,149})\)$/u.exec(lines[1]);if(role&&/^[\p{L}\p{N}_][\p{L}\p{N}_ .,&'’/-]{0,149}$/u.test(lines[0])&&/^(mobile|email)\s*:/i.test(lines[2])){Object.assign(result.issuer,{name:lines[0],designation:role[1]});lines=lines.slice(2);}}
 for(const line of lines){
  const label=/^(from|issuer|supplier|vendor|bill to|recipient|to|mobile|email|office|residence)\s*[:,]\s*(.*)$/i.exec(line),date=/\b(?:issue date|invoice date|bill date|date|dated)\s*[:.]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\b/i.exec(line);
  if(label){
   const tag=label[1].toLowerCase(),value=label[2].trim(),side=['to','bill to','recipient'].includes(tag)?'recipient':'issuer',field=({office:'officeAddress',residence:'residenceAddress',mobile:'mobile',email:'email'})[tag]??'name';
   if(['mobile','email'].includes(tag)&&/\b(?:email|mobile)\s*:/i.test(value)){for(const piece of line.split(/\s+(?=(?:email|mobile)\s*:)/i)){const contact=/^(mobile|email)\s*:\s*(.+)$/i.exec(piece);if(contact)result.issuer[contact[1].toLowerCase()]??=contact[2];}}
   else if(value&&!(field in result[side]))result[side][field]=value;
   else if(!value&&field==='name'){waiting=side;continue;}else review.push(line);waiting=null;continue;
  }
  if(date){const value=dateValue(date[1]);if(value&&!result.metadata.issueDate)result.metadata.issueDate=value;review.push(line);}
  else if((/\bparticulars?\b/i.test(line)&&/\bamount\b/i.test(line))||/^(expenses|line items|items):?$/i.test(line))inItems=true;
  else if(/^(?:grand\s+)?total\b/i.test(line)){
   const rest=line.replace(/^(?:grand\s+)?total\b/i,''),fields=rest.split('|').map(s=>s.trim()).filter(Boolean),tail=/\s([0-9][0-9,.]*)\s*$/.exec(rest),parsed=amount(fields.length>1?fields.at(-1):rest.replace(/^[ :]+|[ :]+$/g,''))??(tail?amount(tail[1]):null);
   if(parsed!==null&&!('total' in result)){result.total=parsed;const words=/\(([^()]{1,300})\)/.exec(line);if(words)result.amountInWords=words[1].trim();}else review.push(line);inItems=false;
  }else {const item=inItems?lineItem(line,result.lineItems.length+1):null;if(item)result.lineItems.push(item);else if(waiting&&/^[\p{L}\p{N}_][\p{L}\p{N}_ .,&'’()/\-]{0,149}$/u.test(line))result[waiting].name??=line;else review.push(line);}
  waiting=null;
 }
 if(result.lineItems.length>250)throw fail(422,'Import at most 250 bill entries at a time.');return result;
}
export function multipart(ctx){
 const type=ctx.headers['content-type']??'',match=/^multipart\/form-data;\s*boundary=(?:"([^"]{1,70})"|([^;\s]{1,70}))\s*$/i.exec(type);
 if(type.length>1024||/[^\x20-\x7e]/.test(type)||!match)throw fail(422,'Supply one multipart document file.');
 const boundary=Buffer.from('--'+(match[1]??match[2])),content=ctx.content;
 if(!content.subarray(0,boundary.length).equals(boundary)||!content.subarray(boundary.length,boundary.length+2).equals(Buffer.from('\r\n')))throw fail(422,'Invalid multipart upload.');
 const start=content.indexOf(Buffer.from('\r\n\r\n'),boundary.length);if(start<0||start>8192)throw fail(422,'Invalid multipart document headers.');
 const headerBytes=content.subarray(boundary.length+2,start);let headers;try{headers=new TextDecoder('utf-8',{fatal:true}).decode(headerBytes);}catch{headers=headerBytes.toString('latin1');}const end=content.indexOf(Buffer.concat([Buffer.from('\r\n'),boundary]),start+4);
 if(end<0||!/^--\r?\n?$/.test(content.subarray(end+2+boundary.length).toString('latin1'))||/content-transfer-encoding:/i.test(headers))throw fail(422,'Supply one multipart document file.');
 const disposition=/^content-disposition:\s*form-data;\s*name="document"(?:;\s*filename="([^"\r\n]*)")?\s*$/im.exec(headers);
 if(!disposition)throw fail(422,'Invalid multipart document part.');
 const data=content.subarray(start+4,end);if(!data.length)throw fail(422,'The document is empty.');if(data.length>MAX_IMPORT)throw fail(413,'Imports are limited to 2 MiB.');
 return {data,name:disposition[1]||'original',mime:data.subarray(0,5).toString()==='%PDF-'?'application/pdf':data.subarray(0,4).equals(Buffer.from('504b0304','hex'))?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'text/plain'};
}
export async function extract(data,mime,workerUrl=new URL('./extract-worker.mjs',import.meta.url)){
 if(data.length>MAX_IMPORT)throw fail(413,'Imports are limited to 2 MiB.');
 if(mime==='text/plain'){
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{throw fail(422,'Plain text must contain readable UTF-8 text.');}
  if(!text.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))throw fail(422,'Plain text must contain readable UTF-8 text.');return mapped(text);
 }
 const text=await new Promise((resolve,reject)=>{
  const worker=fork(workerUrl,[],{execArgv:['--max-old-space-size=160','--max-semi-space-size=24'],stdio:['ignore','ignore','ignore','ipc'],serialization:'advanced'});
  let settled=false;
  const done=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);worker.kill();error?reject(error):resolve(value);};
  const timer=setTimeout(()=>done(fail(422,'Document parsing timed out. Try a smaller file or paste the text.')),8000);
  worker.once('message',message=>message.error?done(fail(422,message.error)):done(null,message.text));
  worker.once('error',()=>done(fail(422,'The file is malformed, unsafe, or too complex to import.')));
  worker.once('exit',()=>{if(!settled)done(fail(422,'The document could not be read.'));});
  worker.send({data,mime});
 });
 return mapped(text);
}
export const importText=ctx=>mapped(body(ctx,z.strictObject({text:z.string().min(1).max(MAX_TEXT)})).text);
export async function importFile(ctx){const {data,mime}=multipart(ctx);return extract(data,mime);}
export async function importAttach(ctx){
 await parent(ctx);const {data,mime,name}=multipart(ctx),review=await extract(data,mime),info=originalsData(ctx.path.invoice_id,{id:ctx.path.original_id,filename:name.slice(0,150),mime,size:data.length,checksum:createHash('sha256').update(data).digest('hex')});
 const reserved=(await pending(ctx,info,false)).record;
 if(reserved.status==='pending'){try{await ctx.files.write(objectKey(ctx.owner,reserved),data,reserved);}catch(error){if(error.status!==409)throw error;await ctx.files.verify(objectKey(ctx.owner,reserved),reserved);}}
 return {review,original:await complete(ctx,'ORIGINAL#'+ctx.path.invoice_id+'#'+ctx.path.original_id)};
}
