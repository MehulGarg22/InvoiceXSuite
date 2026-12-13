import {z} from 'zod';
import {api} from './apiClient';
import {id,identifier,imageMimeSchema} from '../models/invoice';
import {sha256,sendFile,downloadSignedBlob} from './files';
const profileSchema=z.strictObject({assetId:identifier.nullable(),url:z.string().url().nullable(),version:z.number().int().min(0),updatedAt:z.string().datetime().optional()});
export type AccountImage=z.infer<typeof profileSchema>;
export const profileEnabled=process.env.REACT_APP_PROFILE_ENABLED==='true';
export const profileApi={
 get:async()=>profileSchema.parse(await api('/profile/image')),
 remove:async(version:number)=>profileSchema.parse(await api('/profile/image','PUT',{assetId:null,version})),
 async upload(file:File,version:number){
  if(!file.size||file.size>2*1024*1024)throw new Error('Choose a PNG or JPEG up to 2 MiB.');
  const mime=imageMimeSchema.parse(file.type);
  const result=z.strictObject({upload:z.strictObject({url:z.string().url(),headers:z.record(z.string(),z.string())}).nullable(),record:z.object({id:identifier,status:z.enum(['pending','complete'])})}).parse(await api('/profile/image/presigned-url','POST',{id:id(),name:file.name.slice(0,300),mime,size:file.size,checksum:await sha256(file)}));
  await sendFile(result.upload,file);
  return profileSchema.parse(await api('/profile/image','PUT',{assetId:result.record.id,version}));
 },
 download:(value:AccountImage)=>value.url?downloadSignedBlob(value.url):Promise.resolve(undefined)
};
