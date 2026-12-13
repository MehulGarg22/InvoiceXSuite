import {isDeepStrictEqual as equal} from 'node:util';
import {z} from 'zod';
import {backupSchema,settingsSchema,assetRequestSchema,originalRequestSchema,exportRequestSchema,identifier,revisionSchema} from './contracts.ts';
import {body,record,missing,publicRecord,fail,stamp,nextVersion} from './http.mjs';
import {listing} from './records.mjs';
import {assetFields,fileKey,relativeKey,objectKey,filename,originalsData,sameBytes} from './files.mjs';
import {validateTransaction} from './aws.mjs';
const collections={invoices:'INVOICE#',revisions:'REVISION#',exports:'EXPORT#',originals:'ORIGINAL#',assets:'ASSET#',presets:'PRESET#'};
const fileCollections=new Set(['assets','exports','originals']);
export const backupManifest=async ctx=>({schemaVersion:1,createdAt:stamp(ctx),settings:(await ctx.repository.get(ctx.owner,'SETTINGS'))??settingsSchema.parse({})});
export async function backupCollection(ctx){
 const name=ctx.path.collection,prefix=Object.hasOwn(collections,name)?collections[name]:null;if(!prefix)throw fail(404,'Backup collection not found.');
 const page=await listing(ctx,prefix),items=[];
 for(const value of page.items){if(fileCollections.has(name)&&value.status!=='complete')continue;if(value.invoiceId&&missing(await ctx.repository.get(ctx.owner,'INVOICE#'+value.invoiceId)))continue;items.push(value);}
 return {...page,items};
}
export async function backupStage(ctx){
 const input=body(ctx,z.strictObject({asset:assetRequestSchema.optional(),original:originalRequestSchema.optional(),export:exportRequestSchema.optional(),invoiceId:identifier.optional()}));
 if([input.asset,input.original,input.export].filter(Boolean).length!==1)throw fail(422,'Choose one backup file.');
 if(input.asset&&input.invoiceId)throw fail(422,'A saved image does not belong to a single bill.');
 if(!input.asset&&!input.invoiceId)throw fail(422,'Choose the bill for this attachment.');
 const data=input.asset??(input.original?originalsData(input.invoiceId,input.original):{...input.export,invoiceId:input.invoiceId,filename:filename(input.export.filename)});
 const key=fileKey(data),previous=await ctx.repository.get(ctx.owner,key);
 if(previous){if(previous._deleted||previous._deleting||!sameBytes(previous,data))throw fail(409,'This file identifier belongs to a different or retired file.');if(previous.status==='complete')return {upload:null};if(!previous._restore)throw fail(409,'An active upload already uses this file identifier.');}
 const reserved={...data,_restore:true,_uploadExpiresAt:new Date(ctx.clock().getTime()+185000).toISOString(),status:'pending',createdAt:previous?.createdAt??stamp(ctx),storageKey:relativeKey(data)};
 await ctx.repository.put(ctx.owner,key,reserved,previous?{prior:previous}:{create:true});
 return {upload:await ctx.files.upload(objectKey(ctx.owner,reserved),reserved)};
}
export async function backupRestore(ctx){
 const input=body(ctx,z.strictObject({mode:z.enum(['merge','replace']),confirmed:z.literal(true),backup:backupSchema}));
 const rows=[];
 for(const [collection,prefix] of Object.entries(collections))for(const value of input.backup[collection]){
  let data=structuredClone(value),key=prefix+data.id;
  if(fileCollections.has(collection)){key=fileKey(data);data.storageKey=relativeKey(data);if(data.status!=='complete')throw fail(422,'Backup files must be complete.');if(data.invoiceId)data.filename=filename(data.filename,'.'+data.storageKey.split('.').at(-1));}
  else if(collection==='revisions')key=prefix+data.invoiceId+'#'+data.id;
  rows.push({key,collection,data});
 }
 if(rows.length>99)throw fail(413,'A restore supports up to 99 backup records plus settings.');
 const planned=new Map(),compared=new Map(),changes=new Map();
 for(const {key,collection,data:source} of rows){
  let data=source;if(planned.has(key))throw fail(422,'Duplicate backup identifiers.');
  const previous=await ctx.repository.get(ctx.owner,key);
  if(previous&&(previous._deleted||previous._deleting))throw fail(409,'A retired record identifier cannot be restored.');
  if(fileCollections.has(collection)){
   if(!previous||!sameBytes(previous,data))throw fail(409,'Upload the matching backup file first.');
   if(previous.status!=='complete'&&!previous._restore)throw fail(409,'An active upload already uses this file identifier.');
   if((data.kind??null)!==(previous.kind??null)||(data.revisionId??null)!==(previous.revisionId??null))throw fail(409,'Backup file details do not match the reserved file.');
   await ctx.files.verify(objectKey(ctx.owner,data),data);
  }
  if(collection==='revisions'&&previous&&!equal(revisionSchema.parse(previous),data))throw fail(409,'A saved revision cannot be overwritten with different content.');
  compared.set(key,previous);
  if(!missing(previous)&&(equal(previous,data)||input.mode==='merge')){planned.set(key,previous);continue;}
  if(collection==='invoices'&&previous)data={...data,version:nextVersion(previous.version),updatedAt:stamp(ctx)};
  planned.set(key,data);changes.set(key,data);
 }
 async function resolve(key){
  if(!planned.has(key)){const previous=await ctx.repository.get(ctx.owner,key);planned.set(key,previous);compared.set(key,previous);}
  const value=planned.get(key);if(missing(value))throw fail(409,'The backup refers to a record missing from the restored workspace.');return value;
 }
 for(const {key,collection} of rows){
  const data=planned.get(key);
  if(['revisions','exports','originals'].includes(collection))await resolve('INVOICE#'+data.invoiceId);
  if(collection==='exports')await resolve('REVISION#'+data.invoiceId+'#'+data.revisionId);
  if(['invoices','revisions','presets'].includes(collection)){
   const branding=collection==='presets'?data:data.snapshot;
   for(const [field,kind] of Object.entries(assetFields))if(branding[field]){const asset=await resolve('ASSET#'+branding[field]);if(asset.status!=='complete'||(asset.kind&&asset.kind!==kind))throw fail(409,'The backup requires complete saved images of the matching kind.');}
  }
 }
 const settings=await ctx.repository.get(ctx.owner,'SETTINGS');
 if(!settings||input.mode==='replace'){compared.set('SETTINGS',settings);changes.set('SETTINGS',{...input.backup.settings,version:nextVersion(settings?.version??0)});}
 const writes=[...changes].map(([key,data])=>({key,data,prior:compared.get(key)})),checks=[...compared].filter(([key])=>!changes.has(key)).map(([key,prior])=>({key,prior}));
 validateTransaction(writes,checks);if(writes.length)await ctx.repository.restore(ctx.owner,writes,checks);
 return {restored:writes.length};
}
async function cleanFile(ctx,key,value,force=false){
 if(value._cleaned)return false;
 if(value._uploadExpiresAt&&Date.parse(value._uploadExpiresAt)>ctx.clock().getTime())return false;
 if(!(value._deleting||force||(value.status==='pending'&&Date.parse(value.createdAt)<ctx.clock().getTime()-86400000)))return false;
 const tombstone={...value,_deleting:true};
 try{await ctx.repository.put(ctx.owner,key,tombstone,{prior:value});}catch(error){if(error.name==='ConditionalCheckFailedException')return false;throw error;}
 await ctx.files.delete(objectKey(ctx.owner,tombstone));
 const retained=Object.fromEntries(['id','invoiceId','mime','kind','status'].filter(field=>field in tombstone).map(field=>[field,tombstone[field]]));
 try{await ctx.repository.put(ctx.owner,key,{...retained,_deleting:true,_cleaned:true},{prior:tombstone});}catch(error){if((await ctx.repository.get(ctx.owner,key))?._cleaned)return false;throw error;}
 return true;
}
export async function maintenanceAbandoned(ctx){
 const name=ctx.query.collection??'assets';if(!fileCollections.has(name))throw fail(422,'Choose saved images, exports or originals.');
 const page=await ctx.repository.page(ctx.owner,collections[name],ctx.query.cursor);let removed=0;
 for(const value of page.items)removed+=Number(await cleanFile(ctx,fileKey(value),value));
 return {removed,cursor:page.cursor};
}
export async function maintenanceInvoice(ctx){
 const parent=await ctx.repository.get(ctx.owner,'INVOICE#'+ctx.path.invoice_id);
 if(!parent?._deleted)throw fail(404,'Deleted bill not found.');
 const trash=await ctx.repository.get(ctx.owner,'TRASH#'+ctx.path.invoice_id);
 if(trash&&Date.parse(trash.expiresAt)>ctx.clock().getTime())throw fail(409,'Restore this bill or delete it permanently before removing its saved files.');
 const name=ctx.query.collection??'revisions';if(!['revisions','exports','originals'].includes(name))throw fail(422,'Choose revisions, exports or originals.');
 const prefix=collections[name]+ctx.path.invoice_id+'#',page=await ctx.repository.page(ctx.owner,prefix,ctx.query.cursor);let removed=0;
 for(const value of page.items){if(name==='revisions'){await ctx.repository.delete(ctx.owner,prefix+value.id,value);removed++;}else removed+=Number(await cleanFile(ctx,fileKey(value),value,true));}
 return {removed,cursor:page.cursor};
}
