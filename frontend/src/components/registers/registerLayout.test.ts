import {registerTable,registerPages} from './registerLayout';
import {caseSchema} from '../cases/model';
import {recoverySchema} from '../recoveries/model';
import sample from '../cases/case-parity.json';
import recovery from '../recoveries/recovery-parity.json';
test('petition register retains all fourteen table columns and exact Indian totals',()=>{
 const table=registerTable([{id:sample.id,petition:caseSchema.parse(sample)}]);
 expect(table.columns.map(c=>c.label)).toEqual(['S. No.','Court','Client V/S Opposite Party','District','Filing Date','File No. / Notice Date','1st Hearing','2nd Hearing','3rd+ Hearing','Arbitration','Amt.','Int.','Total','Stage']);
 expect(table.kpis.find(k=>k.label==='Total · INR')?.value).toBe('1,299.75');
 expect(table.rows[0].cells.join(' ')).toContain('Example Publishing Ltd');
});
test('client recovery tables omit office fee columns and office tables retain exact rounded fees',()=>{
 const entries=[{id:recovery.id,recovery:recoverySchema.parse(recovery)}];
 const client=registerTable(entries),office=registerTable(entries,true);
 expect(client.columns).toHaveLength(8);expect(JSON.stringify(client)).not.toMatch(/Advocate Fee|Fee Balance|Less Part Payment/);
 expect(office.columns).toHaveLength(11);expect(office.kpis.find(k=>k.label==='Advocate fees · INR')?.value).toBe('10.01');
 expect(client.rows[0].cells.join(' ')).toContain('excluded from total');
});
test('large cells continue over pages with repeated column structure and no lost text',()=>{
 const row=caseSchema.parse(sample),long='LONGTOKEN'.repeat(80);row.arbitrationNotes=long;
 const table=registerTable(Array.from({length:12},(_,i)=>({id:String(i),petition:{...row,id:String(i),serialNo:i+1}}))),{pages}=registerPages(table);
 expect(pages.length).toBeGreaterThan(1);
 for(const page of pages){expect(page.reduce((s,r)=>s+r.height,0)).toBeLessThanOrEqual(337);for(const r of page)expect(r.cells).toHaveLength(14);}
 expect(pages.flat().filter(r=>r.id.startsWith('0-')).map(r=>r.cells[9]).join('').replace(/\s/g,'')).toBe(long);
});

 test.each(['petitions','recoveries'] as const)('%s numbers each client after selection without changing records',kind=>{
 const serials=[1,2,3,4,5,6,7], entries=serials.map(serialNo=>{
  const clientName=[2,5].includes(serialNo)?'University':'Vidya Prakashan';
  return kind==='petitions'?{id:String(serialNo),petition:{...caseSchema.parse(sample),id:String(serialNo),clientName,serialNo}}:{id:String(serialNo),recovery:{...recoverySchema.parse(recovery),id:String(serialNo),clientName,serialNo}};
 });
 const before=JSON.stringify(entries),table=registerTable(entries);
 expect(table.rows.map(row=>row.cells[0])).toEqual(['1','1','2','3','2','4','5']);
 const subset=registerTable(entries.filter(entry=>['4','5','7'].includes(entry.id)));
 expect(subset.rows.map(row=>row.cells[0])).toEqual(['1','1','2']);expect(JSON.stringify(entries)).toBe(before);
 });
 test.each(['petitions','recoveries'] as const)('%s selected columns fill the page, guard empty sets and preserve continuation without serial',kind=>{
 const long='RETAINEDWORD'.repeat(250),row=caseSchema.parse(sample),r=recoverySchema.parse(recovery);
 const entries=kind==='petitions'?[{id:row.id,petition:{...row,arbitrationNotes:long}}]:[{id:r.id,recovery:{...r,recoveries:[{...r.recoveries[0],particulars:long}]}}];
 const label=kind==='petitions'?'Arbitration':'Recovery Date · Mode / Particulars · Recover Amount';
 const table=registerTable(entries,false,[label]),layout=registerPages(table,786,100);
 expect(table.columns.map(c=>c.label)).toEqual([label]);expect(layout.widths).toEqual([786]);
 expect(layout.pages.length).toBeGreaterThan(1);
 const text=layout.pages.flat().map(row=>row.cells[0]).join('').replace(/\s/g,'');expect(text).toContain(long);
 expect(()=>registerTable(entries,false,[])).toThrow('Choose at least one PDF column.');
 });
 test('column choices cannot bypass the client-copy fee gate, and selected KPI totals stay exact',()=>{
 const r=recoverySchema.parse(recovery),entries=[{id:r.id,recovery:r}];
 const client=registerTable(entries,false,['Client / Party Name','Advocate Fee','Fee Balance']);
 expect(client.columns.map(c=>c.label)).toEqual(['Client / Party Name']);expect(JSON.stringify(client)).not.toMatch(/Advocate Fee|Fee Balance|Less Part Payment|Advocate fees/);
 expect(()=>registerTable(entries,false,['Advocate Fee'])).toThrow();
 const office=registerTable(entries,true,['Advocate Fee']);expect(office.columns).toHaveLength(1);expect(office.kpis.find(k=>k.label==='Advocate fees · INR')?.value).toBe('10.01');
 });
