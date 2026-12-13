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
