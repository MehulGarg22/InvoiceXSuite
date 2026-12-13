import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {identifier,imageMimeSchema} from './contracts.ts';
import {body,record,fail,stamp,nextVersion} from './http.mjs';
import {pending,complete,objectKey} from './files.mjs';
export async function profileImagePresignedUrl(ctx){
 const input=body(ctx,z.strictObject({id:identifier.optional(),name:z.string().max(300).default('Profile image'),mime:imageMimeSchema,size:z.number().int().min(1).max(2*1024*1024),checksum:z.string().regex(/^[a-f0-9]{64}$/)}));
 return pending(ctx,{...input,id:input.id??randomUUID(),kind:'avatar'});
}
export async function profileImageFetch(ctx){
 const saved=await ctx.repository.get(ctx.owner,'PROFILE#AVATAR');
 if(!saved)return {assetId:null,url:null,version:0};
 if(saved.assetId===null)return {...saved,url:null};
 const image=record(await ctx.repository.get(ctx.owner,'AVATAR#'+saved.assetId));
 if(image.status!=='complete')throw fail(409,'Complete your profile-image upload.');
 return {...saved,url:await ctx.files.download(objectKey(ctx.owner,image),image)};
}
export async function profileImageSave(ctx){
 const {assetId,version}=body(ctx,z.strictObject({assetId:identifier.nullable(),version:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1)}));
 const current=await ctx.repository.get(ctx.owner,'PROFILE#AVATAR');
 if((current?.version??0)!==version)throw fail(409,'Your profile image changed. Reload and try again.');
 if(assetId)await complete(ctx,'AVATAR#'+assetId);
 const saved={assetId,version:nextVersion(version),updatedAt:stamp(ctx)};
 await ctx.repository.put(ctx.owner,'PROFILE#AVATAR',saved,current?{prior:current}:{create:true});
 return {...saved,url:assetId?await ctx.files.download(objectKey(ctx.owner,record(await ctx.repository.get(ctx.owner,'AVATAR#'+assetId))),record(await ctx.repository.get(ctx.owner,'AVATAR#'+assetId))):null};
}
