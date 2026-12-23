import {z} from 'zod';
import {LABEL_PAPER_SIZES,PRINT_TEXT_SIZES} from './model';
import type {Drafts} from './storage';

const signature=new TextEncoder().encode('NYAYDESK-ENVELOPES/1\n');
const headerSize=signature.length+4;
const maxManifestSize=16*1024*1024;
const integer=z.number().int().nonnegative();
const text=z.string();
const id=text.min(1);
const blob=z.custom<Blob>(value=>value instanceof Blob);
const file=z.custom<File>(value=>value instanceof File);
const address=z.strictObject({name:text,street:text,city:text,district:text,state:text,pin:text,phones:text});
const fraction=z.number().min(0).max(1);
const region=z.strictObject({x:fraction,y:fraction,width:fraction,height:fraction});
const recipient=z.strictObject({
  id,raw:text,second:text,region:region.optional(),address,checked:z.boolean(),approved:z.boolean(),excluded:z.boolean(),
  keepBoth:z.boolean(),copies:integer.min(1).max(100),phoneReviewed:z.boolean(),proof:blob.optional(),
  priorReadings:z.array(z.strictObject({raw:text,second:text})).optional(),
});
const page=z.strictObject({
  number:integer.min(1),recipients:z.array(recipient),excluded:z.boolean(),rotation:integer.optional(),selection:region.optional(),
  issue:text.optional(),preview:blob.optional(),proposed:z.array(recipient).optional(),proposalPreview:blob.optional(),
  proposalRotation:integer.optional(),
});
const source=z.strictObject({
  id,kind:z.literal('manual').optional(),file,hash:text,status:z.enum(['queued','reading','ready','failed','cancelled']),
  pages:z.array(page),excluded:z.boolean(),duplicateOf:id.optional(),pdfReaderVersion:integer.optional(),
  progress:text.optional(),error:text.optional(),
});
const batch=z.strictObject({
  id,title:text,sender:address,senderChoice:text.optional(),senderConfirmed:z.boolean(),sources:z.array(source),
  spacious:z.boolean(),labelLayout:z.strictObject({
    rows:integer.min(1).max(4),columns:integer.min(1).max(3),
    fontSize:z.union(PRINT_TEXT_SIZES.map(size=>z.literal(size))).optional(),paperSize:z.enum(LABEL_PAPER_SIZES).optional(),
  }).optional(),
});
const manifest=z.strictObject({
  batches:z.array(batch).min(1),profiles:z.array(z.strictObject({id,label:text,address})),
  defaultSender:address.optional(),current:id.optional(),
});
const attachment=z.strictObject({
  $envelopeBlob:z.literal(true),size:integer,type:text,name:text.optional(),lastModified:integer.optional(),
});

export function createEnvelopeBackup(drafts:Drafts) {
  const payload:Blob[]=[];
  const metadata=new TextEncoder().encode(JSON.stringify(drafts,(_key,value:unknown)=>{
    if(!(value instanceof Blob))return value;
    payload.push(value);
    return {$envelopeBlob:true,size:value.size,type:value.type,
      ...(value instanceof File?{name:value.name,lastModified:value.lastModified}:{})};
  }));
  if(metadata.length>maxManifestSize)throw new Error('There are too many records for one envelope backup.');
  const header=new Uint8Array(headerSize);
  header.set(signature);
  new DataView(header.buffer).setUint32(signature.length,metadata.length);
  return new Blob([header,metadata,...payload],{type:'application/octet-stream'});
}

function unique<T>(values:T[],key:(value:T)=>string|number) {
  return new Set(values.map(key)).size===values.length;
}

export async function readEnvelopeBackup(archive:Blob):Promise<Drafts> {
  const invalid=()=>new Error('Choose a valid NyayDesk Envelope Labels backup.');
  const header=new Uint8Array(await archive.slice(0,headerSize).arrayBuffer());
  if(header.length!==headerSize||!signature.every((byte,index)=>header[index]===byte))throw invalid();
  const size=new DataView(header.buffer).getUint32(signature.length);
  let offset=headerSize+size;
  if(!size||size>maxManifestSize||offset>archive.size)throw invalid();
  const bytes=await archive.slice(headerSize,offset).text();
  let decoded:unknown;
  try {
    decoded=JSON.parse(bytes,(_key,value:unknown)=>{
      if(!value||typeof value!=='object'||!Object.hasOwn(value,'$envelopeBlob'))return value;
      const ref=attachment.parse(value);
      if(ref.size>archive.size-offset)throw invalid();
      const data=archive.slice(offset,offset+ref.size,ref.type);
      offset+=ref.size;
      return ref.name===undefined?data:new File([data],ref.name,{type:ref.type,lastModified:ref.lastModified});
    });
  } catch {throw invalid();}
  const result=manifest.safeParse(decoded);
  if(offset!==archive.size||!result.success)throw invalid();
  const drafts=result.data;
  if(!unique(drafts.batches,item=>item.id)||!unique(drafts.profiles,item=>item.id)||drafts.batches.some(item=>
    !unique(item.sources,entry=>entry.id)||!unique(item.sources.flatMap(entry=>entry.pages.flatMap(sheet=>sheet.recipients)),entry=>entry.id)
    ||item.sources.some(entry=>!unique(entry.pages,sheet=>sheet.number)
      ||(entry.duplicateOf!==undefined&&!item.sources.some(original=>original.id===entry.duplicateOf&&!original.duplicateOf)))))throw invalid();
  return drafts;
}

export function mergeEnvelopeBackup(current:Drafts,imported:Drafts) {
  const batches=imported.batches.filter(batch=>!current.batches.some(existing=>existing.id===batch.id)).map(batch=>({
    ...batch,sources:batch.sources.map(source=>source.status==='reading'?{...source,status:'queued' as const}:source),
  }));
  return {added:batches.length,drafts:{
    batches:[...current.batches,...batches],
    current:batches.find(batch=>batch.id===imported.current)?.id??batches[0]?.id??current.current,
    profiles:[...current.profiles,...imported.profiles.filter(profile=>!current.profiles.some(existing=>existing.id===profile.id))],
    defaultSender:current.defaultSender??imported.defaultSender,
  }};
}
