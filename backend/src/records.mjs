import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {z} from 'zod';
import {draftSchema,invoiceSchema,revisionSchema,revisionRequestSchema,presetRequestSchema,presetSchema,settingsSchema,identifier} from './contracts.ts';
import {body,record,missing,publicRecord,fail,stamp,nextVersion} from './http.mjs';
import {validateAssets} from './files.mjs';
export async function listing(ctx,prefix,excludeArchived=false){
  const page=await ctx.repository.page(ctx.owner,prefix,ctx.query.cursor);
  return {...page,items:page.items.filter(value=>!missing(value)&&(!excludeArchived||!value.archived)).map(publicRecord)};
}
export const parent=async ctx=>record(await ctx.repository.get(ctx.owner,'INVOICE#'+ctx.path.invoice_id));
export const sessionGet=async ctx=>({owner:ctx.owner});
export const invoicesFetch=ctx=>listing(ctx,'INVOICE#');
export const invoicesGet=parent;
async function add(ctx,id,draft){
  const key='INVOICE#'+id,previous=await ctx.repository.get(ctx.owner,key);
  if(previous){if(!missing(previous)&&equal(draftSchema.parse(Object.fromEntries(Object.keys(draft).map(name=>[name,previous[name]]))),draft))return previous;throw fail(409,'This bill identifier is already in use.');}
  await validateAssets(ctx,draft.snapshot);
  const created=stamp(ctx),data=invoiceSchema.parse({...draft,id,version:1,createdAt:created,updatedAt:created});
  return ctx.repository.put(ctx.owner,key,data,{create:true});
}
export async function invoicesPost(ctx){const {id,...draft}=body(ctx,draftSchema.extend({id:identifier}));return add(ctx,id,draft);}
export async function invoicesUpdate(ctx){
  const input=body(ctx,z.strictObject({version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1),draft:draftSchema}));
  const previous=await parent(ctx);
  if(previous.version!==input.version)throw fail(409,'This bill changed. Reload before saving.');
  await validateAssets(ctx,input.draft.snapshot);
  const data=invoiceSchema.parse({...previous,...input.draft,version:nextVersion(previous.version),updatedAt:stamp(ctx)});
  return ctx.repository.put(ctx.owner,'INVOICE#'+ctx.path.invoice_id,data,{version:input.version});
}
export async function invoicesDuplicate(ctx){
  const input=body(ctx,z.strictObject({id:identifier,name:z.string().trim().min(1).max(150).optional()}));
  const previous=structuredClone(await parent(ctx));
  previous.snapshot.metadata={...previous.snapshot.metadata,number:'',invoiceNumber:'',status:'draft'};
  return add(ctx,input.id,draftSchema.parse({name:input.name??previous.name.slice(0,145)+' copy',archived:false,snapshot:previous.snapshot}));
}
const sections={issuer:['issuer'],recipient:['recipient'],lineItems:['lineItems','total','amountInWords','customColumns'],branding:['logoAssetId','signatureAssetId','stampAssetId','logoSize','signatureSize','stampSize'],visibility:['columns','columnLabels','fields'],notes:['notes'],terms:['terms']};
export async function invoicesCopySections(ctx){
  const input=body(ctx,z.strictObject({version:z.number().int().positive(),sourceVersion:z.number().int().positive(),sourceId:identifier,sections:z.array(z.enum(Object.keys(sections))).min(1).max(7)}));
  if(input.sourceId===ctx.path.invoice_id)throw fail(409,'Choose a different source bill.');
  const destination=await parent(ctx),sourceKey='INVOICE#'+input.sourceId,source=record(await ctx.repository.get(ctx.owner,sourceKey));
  if(destination.version!==input.version||source.version!==input.sourceVersion)throw fail(409,'A bill changed. Reload before copying.');
  if(input.sections.includes('lineItems')&&destination.snapshot.metadata.currency!==source.snapshot.metadata.currency)throw fail(409,'Both bills must use the same currency.');
  const snapshot=structuredClone(destination.snapshot);
  for(const name of input.sections)for(const field of sections[name]){if(field==='columnLabels'&&!source.snapshot[field])delete snapshot[field];else snapshot[field]=structuredClone(source.snapshot[field]??(field==='customColumns'?[]:null));}
  for(const [section,field] of [['notes','notes'],['terms','terms'],['lineItems','amountInWords']])if(input.sections.includes(section))snapshot.metadata[field]=source.snapshot.metadata[field]||source.snapshot[field]||'';
  for(const field of ['logoAssetId','signatureAssetId','stampAssetId'])snapshot.issuer[field]=snapshot[field];
  const updated=invoiceSchema.parse({...destination,snapshot,version:nextVersion(destination.version),updatedAt:stamp(ctx)});
  await validateAssets(ctx,updated.snapshot);
  await ctx.repository.restore(ctx.owner,[{key:'INVOICE#'+ctx.path.invoice_id,data:updated,prior:destination}],[{key:sourceKey,prior:source}]);return updated;
}
export const revisionsFetch=async ctx=>{await parent(ctx);return listing(ctx,'REVISION#'+ctx.path.invoice_id+'#');};
export const revisionsGet=async ctx=>{await parent(ctx);return record(await ctx.repository.get(ctx.owner,'REVISION#'+ctx.path.invoice_id+'#'+ctx.path.revision_id));};
export async function revisionsPost(ctx){
  const input=body(ctx,revisionRequestSchema),previous=await parent(ctx),key='REVISION#'+ctx.path.invoice_id+'#'+input.id,existing=await ctx.repository.get(ctx.owner,key);
  if(existing){if(Object.entries(input).every(([name,value])=>equal(existing[name],value)))return existing;throw fail(409,'This revision identifier is already in use.');}
  await validateAssets(ctx,input.snapshot);
  const data=revisionSchema.parse({...input,invoiceId:ctx.path.invoice_id,createdAt:stamp(ctx)});
  await ctx.repository.restore(ctx.owner,[{key,data,prior:null}],[{key:'INVOICE#'+ctx.path.invoice_id,prior:previous}]);return data;
}
export async function revisionsRestore(ctx){
  const {version}=body(ctx,z.strictObject({version:z.number().int().positive()})),previous=await parent(ctx),saved=await revisionsGet(ctx);
  if(previous.version!==version)throw fail(409,'This bill changed. Reload before restoring.');
  await validateAssets(ctx,saved.snapshot);
  const data=invoiceSchema.parse({...previous,snapshot:saved.snapshot,version:nextVersion(version),updatedAt:stamp(ctx)});
  return ctx.repository.put(ctx.owner,'INVOICE#'+ctx.path.invoice_id,data,{version});
}
export const presetsFetch=ctx=>listing(ctx,'PRESET#');
export async function presetsPost(ctx){const input=body(ctx,presetRequestSchema);await validateAssets(ctx,input);const data=presetSchema.parse({...input,id:randomUUID(),createdAt:stamp(ctx)});return ctx.repository.put(ctx.owner,'PRESET#'+data.id,data,{create:true});}
export async function presetsDelete(ctx){const key='PRESET#'+ctx.path.preset_id,previous=await ctx.repository.get(ctx.owner,key);if(previous)await ctx.repository.delete(ctx.owner,key,previous);}
export const settingsGet=async ctx=>(await ctx.repository.get(ctx.owner,'SETTINGS'))??settingsSchema.parse({});
export async function settingsPut(ctx){const input=body(ctx,settingsSchema),data={...input,version:nextVersion(input.version)};return ctx.repository.put(ctx.owner,'SETTINGS',data,input.version?{version:input.version}:{create:true});}
export async function invoicesDelete(ctx){
  const {version}=body(ctx,z.strictObject({version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-2)})),key='INVOICE#'+ctx.path.invoice_id,previous=record(await ctx.repository.get(ctx.owner,key));
  if(previous.version!==version)throw fail(409,'This bill changed. Reload before deleting.');
  const deletedAt=stamp(ctx),expiresAt=new Date(Date.parse(deletedAt)+30*86400000).toISOString();
  const data={id:ctx.path.invoice_id,name:previous.name,version:version+1,deletedAt,expiresAt,invoice:previous};
  await ctx.repository.restore(ctx.owner,[{key,data:{_deleted:true,deletedAt,version:version+1},prior:previous},{key:'TRASH#'+ctx.path.invoice_id,data,prior:null,ttl:Math.floor(Date.parse(expiresAt)/1000)}]);
}
export async function trashFetch(ctx){const page=await ctx.repository.page(ctx.owner,'TRASH#',ctx.query.cursor);return {...page,items:page.items.filter(row=>Date.parse(row.expiresAt)>ctx.clock().getTime()).map(({invoice,...value})=>value)};}
async function trashRecord(ctx){
 const input=body(ctx,z.strictObject({version:z.number().int().positive()})),key='TRASH#'+ctx.path.invoice_id,previous=await ctx.repository.get(ctx.owner,key);
 if(!previous||Date.parse(previous.expiresAt)<=ctx.clock().getTime())throw fail(404,'This bill is no longer in Trash.');
 if(previous.version!==input.version)throw fail(409,'Trash changed. Reload before continuing.');return {key,previous};
}
export async function trashRestore(ctx){const {key,previous}=await trashRecord(ctx),invoiceKey='INVOICE#'+ctx.path.invoice_id,tombstone=await ctx.repository.get(ctx.owner,invoiceKey);if(!tombstone?._deleted||tombstone.version!==previous.version)throw fail(409,'This bill changed. Reload Trash.');const data=invoiceSchema.parse({...previous.invoice,version:nextVersion(previous.version),updatedAt:stamp(ctx)});await ctx.repository.restore(ctx.owner,[{key:invoiceKey,data,prior:tombstone},{key,prior:previous,remove:true}]);return data;}
export async function trashDelete(ctx){const {key,previous}=await trashRecord(ctx);await ctx.repository.delete(ctx.owner,key,previous);}
