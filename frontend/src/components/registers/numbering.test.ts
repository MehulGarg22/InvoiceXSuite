import {numberByClient,nextClientOrder,selectedForPrint} from './numbering';
import {csvFor as petitionCsv,caseSchema} from '../cases/model';
import {csvFor as recoveryCsv,recoverySchema} from '../recoveries/model';
import petition from '../cases/case-parity.json';import recovery from '../recoveries/recovery-parity.json';
const rows=[1,2,3,4,5,6,7].map(serialNo=>({id:String(serialNo),serialNo,clientName:[2,5].includes(serialNo)?'University':'Vidya Prakashan'}));
test('per-client counters respect current order and normalized names; storage order suggestions stay client-specific',()=>{
 expect([...numberByClient(rows).values()]).toEqual([1,1,2,3,2,4,5]);expect(nextClientOrder(rows,'University')).toBe(6);expect(nextClientOrder(rows,'New client')).toBe(1);
 expect([...numberByClient([{id:'a',clientName:'Ａ Client'},{id:'b',clientName:' a  client '}]).values()]).toEqual([1,2]);expect(rows.map(row=>row.serialNo)).toEqual([1,2,3,4,5,6,7]);
});
test('only selected visible records print; hidden or disabled selections cannot filter a register',()=>{
 expect(selectedForPrint(rows,true,new Set(['3','7','hidden'])).map(row=>row.id)).toEqual(['3','7']);expect(selectedForPrint(rows,true,new Set(['hidden']))).toEqual(rows);expect(selectedForPrint(rows,false,new Set(['3']))).toEqual(rows);
});
test('CSV numbering restarts for each client and each filtered export, including recovery payment rows',()=>{
 const cases=rows.map(row=>({...caseSchema.parse(petition),...row})),recoveries=rows.map(row=>({...recoverySchema.parse(recovery),...row,recoveries:[]}));
 for(const text of [petitionCsv(cases),recoveryCsv(recoveries)])expect(text.split('\r\n').slice(1).map(line=>line.split(',')[0])).toEqual(['"1"','"1"','"2"','"3"','"2"','"4"','"5"']);
 expect(petitionCsv(cases.slice(4)).split('\r\n').slice(1).map(line=>line.split(',')[0])).toEqual(['"1"','"1"','"2"']);expect(recoveryCsv(recoveries)).not.toContain('Advocate Fee');
});
