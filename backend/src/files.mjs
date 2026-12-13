import {z} from 'zod';
import {assetRequestSchema,exportRequestSchema,originalRequestSchema,snapshotSchema} from './contracts.ts';
import {body,record,missing,publicRecord,fail,stamp} from './http.mjs';
import {listing,parent} from './records.mjs';
export const extensions={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','text/plain':'txt','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx'};
export const assetFields={logoAssetId:'logo',signatureAssetId:'signature',stampAssetId:'stamp'};
export async function validateAssets(ctx,branding){
 for(const [field,kind] of Object.entries(assetFields)){if(!branding[field])continue;const value=record(await ctx.repository.get(ctx.owner,'ASSET#'+branding[field]));if(value.status!=='complete'||(value.kind&&value.kind!==kind))throw fail(409,'Choose a completed '+kind+' image.');}
}
export function filename(value,extension='.pdf'){
 let name=value.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').replace(/^[ .]+|[ .]+$/g,'');
 if(name.toLowerCase().endsWith(extension.toLowerCase()))name=name.slice(0,-extension.length);
 name=name.replace(/^[ .]+|[ .]+$/g,'').slice(0,120);if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i.test(name))name='_'+name;
 return (name||'invoice')+extension;
}
export const fileKey=data=>data.kind==='avatar'?'AVATAR#'+data.id:data.kind==='original'?'ORIGINAL#'+data.invoiceId+'#'+data.id:data.invoiceId?'EXPORT#'+data.invoiceId+'#'+data.id:'ASSET#'+data.id;
export const relativeKey=data=>(data.kind==='avatar'?'avatars/':data.kind==='original'?'originals/'+data.invoiceId+'/':data.invoiceId?'exports/'+data.invoiceId+'/':'assets/')+data.id+'.'+extensions[data.mime];
export const objectKey=(owner,data)=>'users/'+owner+'/'+relativeKey(data);
export const sameBytes=(a,b)=>['mime','size','checksum'].every(field=>a[field]===b[field]);
export async function pending(ctx,data,issueUpload=true){
 const key=fileKey(data);let current=await ctx.repository.get(ctx.owner,key);
 if(!current){try{current=await ctx.repository.put(ctx.owner,key,{...data,storageKey:relativeKey(data),status:'pending',createdAt:stamp(ctx)},{create:true});}catch(error){if(error.name!=='ConditionalCheckFailedException')throw error;current=await ctx.repository.get(ctx.owner,key);if(!current)throw error;}}
 if(missing(current)||current.archived)throw fail(409,'This file identifier has been retired.');
 if(Object.entries(data).some(([field,value])=>current[field]!==value))throw fail(409,'This file identifier already has different details.');
 let upload=null;
 if(current.status==='pending'){current=await ctx.repository.put(ctx.owner,key,{...current,_uploadExpiresAt:new Date(ctx.clock().getTime()+185000).toISOString()},{prior:current});if(issueUpload)upload=await ctx.files.upload(objectKey(ctx.owner,current),current);}
 return {record:publicRecord(current),upload};
}
export async function complete(ctx,key){
 const current=record(await ctx.repository.get(ctx.owner,key));
 if(current.archived)throw fail(409,'This image has been removed from saved choices.');
 if(current.status==='complete')return publicRecord(current);
 await ctx.files.verify(objectKey(ctx.owner,current),current);
 const data={...publicRecord(current),status:'complete'};
 try{return await ctx.repository.put(ctx.owner,key,data,{prior:current});}catch(error){const updated=record(await ctx.repository.get(ctx.owner,key));if(updated.status==='complete'&&!updated.archived)return publicRecord(updated);throw error;}
}
export async function download(ctx,key){const current=record(await ctx.repository.get(ctx.owner,key));if(current.status!=='complete')throw fail(409,'Complete the upload first.');return {url:await ctx.files.download(objectKey(ctx.owner,current),current,current.filename)};}
export async function removeFile(ctx,key,current){if(!current._deleting)current=await ctx.repository.put(ctx.owner,key,{...current,_deleting:true},{prior:current});await ctx.files.delete(objectKey(ctx.owner,current));}
export const assetsFetch=ctx=>listing(ctx,'ASSET#',true);
export const assetsPresignedUrl=ctx=>pending(ctx,body(ctx,assetRequestSchema));
export const assetsComplete=ctx=>complete(ctx,'ASSET#'+ctx.path.asset_id);
export const assetsDownload=ctx=>download(ctx,'ASSET#'+ctx.path.asset_id);
export async function assetsDelete(ctx){const key='ASSET#'+ctx.path.asset_id,current=await ctx.repository.get(ctx.owner,key);if(!current||current.archived)return;if(current.status==='complete')await ctx.repository.put(ctx.owner,key,{...current,archived:true},{prior:current});else await removeFile(ctx,key,current);}
export const originalsData=(invoiceId,data)=>({...data,kind:'original',invoiceId,filename:filename(data.filename,'.'+extensions[data.mime])});
export const exportsFetch=async ctx=>{await parent(ctx);return listing(ctx,'EXPORT#'+ctx.path.invoice_id+'#');};
export const originalsFetch=async ctx=>{await parent(ctx);return listing(ctx,'ORIGINAL#'+ctx.path.invoice_id+'#');};
export async function exportsPresignedUrl(ctx){
 await parent(ctx);const input=body(ctx,exportRequestSchema),saved=record(await ctx.repository.get(ctx.owner,'REVISION#'+ctx.path.invoice_id+'#'+input.revisionId)),snapshot=snapshotSchema.parse(saved.snapshot);
 if(input.templateVersion!==snapshot.templateVersion||input.rendererVersion!==snapshot.rendererVersion)throw fail(409,'The PDF versions must match the saved revision.');
 await validateAssets(ctx,snapshot);return pending(ctx,{...input,invoiceId:ctx.path.invoice_id,filename:filename(input.filename)});
}
export async function originalsPresignedUrl(ctx){await parent(ctx);return pending(ctx,originalsData(ctx.path.invoice_id,body(ctx,originalRequestSchema)));}
async function attachment(ctx,type,action){await parent(ctx);const key=type+'#'+ctx.path.invoice_id+'#'+ctx.path[type==='EXPORT'?'export_id':'original_id'];if(action==='complete')return complete(ctx,key);if(action==='download')return download(ctx,key);const current=await ctx.repository.get(ctx.owner,key);if(current&&!current._cleaned)await removeFile(ctx,key,current);}
export const exportsComplete=ctx=>attachment(ctx,'EXPORT','complete');
export const exportsDownload=ctx=>attachment(ctx,'EXPORT','download');
export const exportsDelete=ctx=>attachment(ctx,'EXPORT','delete');
export const originalsComplete=ctx=>attachment(ctx,'ORIGINAL','complete');
export const originalsDownload=ctx=>attachment(ctx,'ORIGINAL','download');
export const originalsDelete=ctx=>attachment(ctx,'ORIGINAL','delete');
export async function exportsRename(ctx){await parent(ctx);const {label}=body(ctx,z.strictObject({label:z.string().max(300)})),key='EXPORT#'+ctx.path.invoice_id+'#'+ctx.path.export_id,current=record(await ctx.repository.get(ctx.owner,key));return publicRecord(await ctx.repository.put(ctx.owner,key,{...current,label},{prior:current}));}
