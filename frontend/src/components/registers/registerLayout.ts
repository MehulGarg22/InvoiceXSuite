import {numberByClient} from './numbering';
import type {CaseRecord} from '../cases/model';
import {totalFor} from '../cases/model';
import type {RecoveryRecord,RecoveryInput} from '../recoveries/model';
import {totalsFor,inr,statusNames} from '../recoveries/model';
import {asScaled} from '../../models/invoice';
export type PdfEntry={id:string;petition?:CaseRecord;recovery?:RecoveryRecord;payments?:RecoveryInput['recoveries']};
export type RegisterColumn={label:string;weight:number;numeric?:boolean};
export type RegisterTable={columns:RegisterColumn[];rows:{id:string;cells:string[]}[];kpis:{label:string;value:string}[]};
const money=(value:string)=>inr(asScaled(value,2)!);
const day=(value:string|null)=>value?value.slice(8,10)+'.'+value.slice(5,7)+'.'+value.slice(0,4):'—';
const title=(value:string)=>value.replace(/(^|\s)\w/g,s=>s.toUpperCase());
export function registerColumns(kind:'petitions'|'recoveries',includeFees=false):RegisterColumn[]{
 return kind==='petitions'?[['S. No.',3],['Court',4],['Client V/S Opposite Party',15],['District',7],['Filing Date',8],['File No. / Notice Date',8],['1st Hearing',8],['2nd Hearing',8],['3rd+ Hearing',8],['Arbitration',8],['Amt.',8,true],['Int.',8,true],['Total',9,true],['Stage',6]].map(([label,weight,numeric])=>({label:String(label),weight:Number(weight),numeric:!!numeric})):[{label:'S. No.',weight:3},{label:'Client / Party Name',weight:16},{label:'District / Petition Date',weight:9},{label:'Due Amount',weight:8,numeric:true},{label:'Recovery Date · Mode / Particulars · Recover Amount',weight:22},{label:'Total Recovery Till Date',weight:9,numeric:true},{label:'Client Remaining Balance',weight:9,numeric:true},{label:'Status',weight:8},...(includeFees?[{label:'Advocate Fee',weight:8,numeric:true},{label:'Less Part Payment',weight:8,numeric:true},{label:'Fee Balance',weight:8,numeric:true}]:[])];
}
export function registerTable(entries:PdfEntry[],includeFees=false,selectedColumns?:readonly string[]):RegisterTable{
 const table=fullRegisterTable(entries,includeFees);
 if(selectedColumns===undefined)return table;
 const indices=table.columns.flatMap((column,index)=>selectedColumns.includes(column.label)?[index]:[]);
 if(!indices.length)throw new Error('Choose at least one PDF column.');
 return {...table,columns:indices.map(i=>table.columns[i]),rows:table.rows.map(row=>({...row,cells:indices.map(i=>row.cells[i])}))};
}
function fullRegisterTable(entries:PdfEntry[],includeFees=false):RegisterTable{
 const petitions=entries.flatMap(e=>e.petition?[e.petition]:[]);
 const numbers=numberByClient(entries.flatMap(e=>{const row=e.petition??e.recovery;return row?[{id:row.id,clientName:row.clientName}]:[];}));
 if(petitions.length){
  const columns=registerColumns('petitions');
  const sum=(field:'principal'|'interest'|'recoveredAmount')=>petitions.reduce((s,r)=>s+asScaled(r[field],2)!,0n);
  return {columns,kpis:[{label:'Cases',value:String(petitions.length)},{label:'Active',value:String(petitions.filter(r=>!['settled','closed'].includes(r.stage)).length)},{label:'Arbitration',value:String(petitions.filter(r=>r.stage==='arbitration').length)},{label:'Principal · INR',value:inr(sum('principal'))},{label:'Total · INR',value:inr(petitions.reduce((s,r)=>s+totalFor(r),0n))},{label:'Recovered · INR',value:inr(sum('recoveredAmount'))}],
   rows:petitions.map(r=>{const hearing=(index:number)=>r.hearings[index]?day(r.hearings[index].date)+'\n'+r.hearings[index].note:'—';return {id:r.id,cells:[String(numbers.get(r.id)),r.courtName,r.clientName+'\nV/S\n'+r.oppositeParty,r.district||'—',day(r.filingDate),(r.noticeNumber||'—')+'\n'+day(r.noticeDate),hearing(0),hearing(1),r.hearings.slice(2).map(h=>day(h.date)+'\n'+h.note).join('\n\n')||'—',r.arbitrationNotes||'—',money(r.principal),money(r.interest),inr(totalFor(r))+'\nRecovered '+money(r.recoveredAmount),title(r.stage)]};})};
 }
 const records=entries.flatMap(e=>e.recovery?[{row:e.recovery,payments:e.payments??e.recovery.recoveries}]:[]);
 const columns=registerColumns('recoveries',includeFees);
 const sum=(fn:(r:RecoveryRecord)=>bigint)=>records.reduce((s,{row})=>s+fn(row),0n);
 return {columns,kpis:[{label:'Parties',value:String(records.length)},{label:'Due · INR',value:inr(sum(r=>asScaled(r.dueAmount,2)!))},{label:'Recovered · INR',value:inr(sum(r=>totalsFor(r).totalRecovered))},{label:'Remaining · INR',value:inr(sum(r=>totalsFor(r).remainingDue))},...(includeFees?[{label:'Advocate fees · INR',value:inr(sum(r=>totalsFor(r).feeAmount))},{label:'Fee balance · INR',value:inr(sum(r=>totalsFor(r).feeBalance))}]:[])],
  rows:records.map(({row:r,payments})=>{const t=totalsFor(r);return {id:r.id,cells:[String(numbers.get(r.id)),r.clientName+'\n'+r.partyName,(r.district||'—')+'\n'+day(r.petitionDate),money(r.dueAmount),payments.map(p=>day(p.recoveryDate)+' · '+p.mode+'\n'+(p.particulars?p.particulars+'\n':'')+money(p.amount)+(p.countsTowardRecovery?'':' (excluded from total)')).join('\n\n')||'No payments in this period',inr(t.totalRecovered),inr(t.remainingDue),statusNames[r.status],...(includeFees?[inr(t.feeAmount)+'\n'+r.feePercent+'%'+(r.feeOverride!==null?' · adjusted':''),money(r.lessPartPayment),r.feeSettled?'Settled':inr(t.feeBalance)]:[])]};})};
}
export function wrapCell(value:string,width:number,fontSize=7,numeric=false):string[]{
 const limit=Math.max(2,Math.floor((width-8)/(fontSize*(numeric?.52:.62)))),lines:string[]=[];
 for(const paragraph of value.split('\n')){
  if(!paragraph){lines.push('');continue;}
  let line='';for(const word of paragraph.split(/\s+/)){if(line&&line.length+word.length+1>limit){lines.push(line);line='';}let rest=word;while(rest.length>limit){if(line){lines.push(line);line='';}lines.push(rest.slice(0,limit));rest=rest.slice(limit);}if(rest)line+=(line?' ':'')+rest;}if(line)lines.push(line);
 }
 return lines.length?lines:[''];
}
export function registerPages(table:RegisterTable,contentWidth=786,bodyHeight=337){
 const total=table.columns.reduce((s,c)=>s+c.weight,0),widths=table.columns.map(c=>contentWidth*c.weight/total);
 const pages:{id:string;cells:string[];height:number;stripe:boolean}[][]=[[]];let used=0;
 for(const [index,row] of table.rows.entries()){
  const cells=row.cells.map((text,i)=>wrapCell(text,widths[i],7,table.columns[i].numeric)),count=Math.max(...cells.map(c=>c.length));
  for(let at=0;at<count;at+=7){
   const part=cells.map(c=>c.slice(at,at+7).join('\n'));if(at){const serial=table.columns.findIndex(c=>c.label==='S. No.');if(serial>=0)part[serial]=row.cells[serial];}
   const height=Math.max(...cells.map(c=>Math.min(7,Math.max(0,c.length-at))))*12+12;
   if(used+height>bodyHeight&&pages.at(-1)!.length){pages.push([]);used=0;}
   pages.at(-1)!.push({id:row.id+'-'+at,cells:part,height,stripe:index%2===1});used+=height;
  }
 }
 return {pages,widths};
}
