import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {DynamoDBDocumentClient,GetCommand,QueryCommand,PutCommand,DeleteCommand,TransactWriteCommand} from '@aws-sdk/lib-dynamodb';
import {S3Client,PutObjectCommand,GetObjectCommand,HeadObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {createHash} from 'node:crypto';
import {fail} from './http.mjs';
export const maxItem=320*1024,maxTransaction=4*1024*1024-128*1024;
const sdk=DynamoDBDocumentClient.from(new DynamoDBClient({region:'us-east-1'}));
const s3=new S3Client({region:'us-east-1',endpoint:'https://s3.us-east-1.amazonaws.com',forcePathStyle:false});
const raw=new WeakMap();
export function packed(value){const text=JSON.stringify(value);if(Buffer.byteLength(text)>maxItem)throw fail(413,'Record is too large. Shorten descriptions or split the document.');return text;}
const unpack=item=>{if(!item)return undefined;const value=JSON.parse(item.data);raw.set(value,item.data);return value;};
const key=(owner,SK)=>({PK:'USER#'+owner,SK});
const item=(owner,SK,data,ttl)=>({...key(owner,SK),data:packed(data),...(data.version!==undefined?{version:data.version}:{}),...(ttl?{expiresAt:ttl}:{})});
const condition=prior=>prior===undefined||prior===null?{ConditionExpression:'attribute_not_exists(SK)'}:{ConditionExpression:'#data = :prior',ExpressionAttributeNames:{'#data':'data'},ExpressionAttributeValues:{':prior':raw.get(prior)??packed(prior)}};
export function validateTransaction(writes,checks=[]){
  const keys=[...writes,...checks].map(row=>row.key);
  if(keys.length>100||new Set(keys).size!==keys.length)throw fail(413,'A restore supports at most 100 distinct records.');
  if([...writes,...checks].reduce((size,row)=>size+(row.data?Buffer.byteLength(packed(row.data)):0)+(row.prior?Buffer.byteLength(raw.get(row.prior)??packed(row.prior)):0),0)>maxTransaction)throw fail(413,'Records exceed the atomic restore size limit.');
}
export function repository(table,client=sdk){
  if(!table)throw fail(500,'Storage is not configured.');
  return {
    async get(owner,SK){return unpack((await client.send(new GetCommand({TableName:table,Key:key(owner,SK),ConsistentRead:true}))).Item);},
    async page(owner,prefix,cursor,size=25){
      if(cursor&&(typeof cursor!=='string'||!cursor.startsWith(prefix)||cursor.length>260))throw fail(422,'Invalid pagination cursor.');
      const result=await client.send(new QueryCommand({TableName:table,ConsistentRead:true,KeyConditionExpression:'PK = :owner AND begins_with(SK, :prefix)',ExpressionAttributeValues:{':owner':'USER#'+owner,':prefix':prefix},Limit:size,...(cursor?{ExclusiveStartKey:key(owner,cursor)}:{})}));
      return {items:(result.Items??[]).map(unpack),cursor:result.LastEvaluatedKey?.SK??null};
    },
    async put(owner,SK,data,{create=false,version,prior,ttl}={}){
      const guard=version!==undefined?{ConditionExpression:'#version = :version',ExpressionAttributeNames:{'#version':'version'},ExpressionAttributeValues:{':version':version}}:create?condition(null):prior?condition(prior):{};
      await client.send(new PutCommand({TableName:table,Item:item(owner,SK,data,ttl),...guard}));return data;
    },
    async delete(owner,SK,prior){await client.send(new DeleteCommand({TableName:table,Key:key(owner,SK),...condition(prior)}));},
    async restore(owner,writes,checks=[]){
      validateTransaction(writes,checks);
      const TransactItems=[...writes.map(row=>row.remove?{Delete:{TableName:table,Key:key(owner,row.key),...condition(row.prior)}}:{Put:{TableName:table,Item:item(owner,row.key,row.data,row.ttl),...condition(row.prior)}}),...checks.map(row=>({ConditionCheck:{TableName:table,Key:key(owner,row.key),...condition(row.prior)}}))];
      if(TransactItems.length)await client.send(new TransactWriteCommand({TransactItems}));
    }
  };
}
export const checksum64=hex=>Buffer.from(hex,'hex').toString('base64');
export function verifyMagic(mime,data){
  const signatures={'application/pdf':'255044462d','image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'504b0304'};
  if(mime==='text/plain'){if(data.includes(0))throw fail(422,'The uploaded file is not plain text.');return;}
  if(!signatures[mime]||!data.toString('hex').startsWith(signatures[mime]))throw fail(422,'The uploaded file does not match its declared format.');
}
async function bytes(stream,limit){let length=0;const chunks=[];for await(const chunk of stream){length+=chunk.length;if(length>limit){stream.destroy?.();throw fail(413,'The uploaded file is too large.');}chunks.push(chunk);}return Buffer.concat(chunks);}
export function files(bucket){return {
  async upload(Key,data){
    const headers={'Content-Type':data.mime,'If-None-Match':'*','x-amz-checksum-sha256':checksum64(data.checksum)};
    const url=await getSignedUrl(s3,new PutObjectCommand({Bucket:bucket,Key,ContentType:data.mime,ContentLength:data.size,ChecksumSHA256:headers['x-amz-checksum-sha256'],IfNoneMatch:'*'}),{expiresIn:180,unhoistableHeaders:new Set(['x-amz-checksum-sha256']),signableHeaders:new Set(['content-type','if-none-match','content-length'])});
    return {url,headers};
  },
  async verify(Key,data){
    let head;try{head=await s3.send(new HeadObjectCommand({Bucket:bucket,Key,ChecksumMode:'ENABLED'}));}catch(error){if([403,404].includes(error.$metadata?.httpStatusCode))throw fail(422,'Upload is missing. Retry the upload.');throw error;}
    if(head.ContentLength!==data.size||head.ContentType!==data.mime||head.ChecksumSHA256!==checksum64(data.checksum))throw fail(422,'Upload size, media type or checksum does not match.');
    const result=await s3.send(new GetObjectCommand({Bucket:bucket,Key,Range:'bytes=0-15'}));verifyMagic(data.mime,await bytes(result.Body,16));
  },
  async download(Key,data,name){
    return getSignedUrl(s3,new GetObjectCommand({Bucket:bucket,Key,ResponseContentType:data.mime,...(name?{ResponseContentDisposition:"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}:{})}),{expiresIn:180});
  },
  async write(Key,content,data){
    if(content.length!==data.size||createHash('sha256').update(content).digest('hex')!==data.checksum)throw fail(422,'Upload size or checksum does not match.');
    verifyMagic(data.mime,content.subarray(0,16));
    try{await s3.send(new PutObjectCommand({Bucket:bucket,Key,Body:content,ContentType:data.mime,ContentLength:data.size,ChecksumSHA256:checksum64(data.checksum),IfNoneMatch:'*'}));}
    catch(error){if([409,412].includes(error.$metadata?.httpStatusCode))throw fail(409,'This file has already been uploaded.');throw error;}
  },
  async delete(Key){await s3.send(new DeleteObjectCommand({Bucket:bucket,Key}));}
};}
export function services(env,domain){return {repository:repository(domain==='recoveries'?env.MSME_RECOVERY_TABLE:env.INVOICE_LEDGER_TABLE),files:files(env.INVOICE_LEDGER_BUCKET)};}
