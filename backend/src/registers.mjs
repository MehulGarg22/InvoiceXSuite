import {z} from 'zod';
import {caseInputSchema,caseSchema,totalFor} from './case-contracts.ts';
import {recoveryInputSchema,recoverySchema,computedStrings} from './recovery-contracts.ts';
import {decimalAmount} from './amounts.ts';
import {body,record,fail,stamp,nextVersion} from './http.mjs';
import {listing} from './records.mjs';
const domains={
 cases:{prefix:'CASE#',id:'case_id',input:caseInputSchema,schema:caseSchema,computed:row=>({total:decimalAmount(totalFor(row))})},
 recoveries:{prefix:'RECOVERY#',id:'recovery_id',input:recoveryInputSchema,schema:recoverySchema,computed:computedStrings}
};
function actions(domain){
 const d=domains[domain],key=ctx=>d.prefix+ctx.path[d.id],get=async ctx=>record(await ctx.repository.get(ctx.owner,key(ctx)));
 return {
  fetch:ctx=>listing(ctx,d.prefix),get,
  async post(ctx){const input=body(ctx,d.input),time=stamp(ctx),data=d.schema.parse({...input,...d.computed(input),version:1,createdAt:time,updatedAt:time});return ctx.repository.put(ctx.owner,d.prefix+input.id,data,{create:true});},
  async update(ctx){
   const input=body(ctx,d.input.extend({version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1)})),previous=await get(ctx);
   if(input.id!==ctx.path[d.id])throw fail(422,'The record identifier does not match.');
   if(input.version!==previous.version)throw fail(409,'This record changed. Reload before saving.');
   const data=d.schema.parse({...input,...d.computed(input),version:nextVersion(input.version),createdAt:previous.createdAt,updatedAt:stamp(ctx)});
   return ctx.repository.put(ctx.owner,key(ctx),data,{version:input.version});
  },
  async remove(ctx){const previous=await get(ctx),raw=ctx.query.version;if(typeof raw!=='string'||!/^\d{1,16}$/.test(raw))throw fail(422,'Reload this record before deleting.');if(previous.version!==Number(raw))throw fail(409,'This record changed. Reload before deleting.');await ctx.repository.delete(ctx.owner,key(ctx),previous);},
  async restore(ctx){
   const input=body(ctx,z.strictObject({schemaVersion:z.literal(1).default(1),mode:z.enum(['merge','replace']),records:d.schema.array().min(1).max(100)})),writes=[],checks=[],seen=new Set();
   for(const row of input.records){if(seen.has(row.id))throw fail(422,'Duplicate record identifiers.');seen.add(row.id);const key=d.prefix+row.id,previous=await ctx.repository.get(ctx.owner,key);if(input.mode==='merge'&&previous){checks.push({key,prior:previous});continue;}const data=d.schema.parse({...row,version:previous?nextVersion(previous.version):1,updatedAt:stamp(ctx)});writes.push({key,data,prior:previous});}
   await ctx.repository.restore(ctx.owner,writes,checks);return {restored:writes.length,skipped:checks.length};
  }
 };
}
const cases=actions('cases'),recoveries=actions('recoveries');
export const casesFetch=cases.fetch,casesGet=cases.get,casesPost=cases.post,casesUpdate=cases.update,casesDelete=cases.remove,casesBackup=cases.fetch,casesRestore=cases.restore;
export const recoveriesFetch=recoveries.fetch,recoveriesGet=recoveries.get,recoveriesPost=recoveries.post,recoveriesUpdate=recoveries.update,recoveriesDelete=recoveries.remove,recoveriesBackup=recoveries.fetch,recoveriesRestore=recoveries.restore;
