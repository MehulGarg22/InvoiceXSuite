import {blankAddress,differentFields,missing,newBatch,parseAddress,review,suspiciousPhones,type Address,type Batch,type Recipient,type Source} from './model';
import {PDFDocument,PrintScaling} from 'pdf-lib';
import {DEFAULT_ENVELOPE_LAYOUT,makeLabels,sheetCount} from './labelsPdf';

const sender:Address={...blankAddress(),name:'Example Chambers',street:'8 Synthetic Lane',city:'Meerut',state:'Uttar Pradesh',pin:'250002',phones:'0121 2345678'};
const raw='ROHTA STAIONERS\n7/8A Synthetic Road\nExample Town (Example Town) - 250002\nUttar Pradesh\nPh. 0121 2345678, +91 98765 43210';
const entry=(index:number):Recipient=>({id:'row-'+index,address:{...parseAddress(raw),name:'Synthetic Office '+index,street:index+'/8A Synthetic Road',phones:''},
  checked:true,approved:true,excluded:false,copies:1,keepBoth:false,phoneReviewed:false,raw:'',second:''});
const source=(recipient:Recipient,id=recipient.id):Source=>({id,file:new File(['fixture'],id+'.png'),hash:id,excluded:false,status:'ready',
  pages:[{number:1,excluded:false,recipients:[recipient]}]});
function batch(sources:Source[]):Batch {return {...newBatch(),sender,senderConfirmed:true,sources};}
beforeEach(()=>{Object.defineProperty(globalThis.crypto,'randomUUID',{configurable:true,value:()=> 'synthetic-uuid'});});

test('preserves printed spelling, slash numbers, repeated city and district and ordered phones',()=>{
  const address=parseAddress(raw);
  expect(address).toEqual({name:'ROHTA STAIONERS',street:'7/8A Synthetic Road',city:'Example Town',district:'Example Town',
    pin:'250002',state:'Uttar Pradesh',phones:'0121 2345678\n+91 98765 43210'});
  expect(missing(address)).toEqual([]);
  expect(suspiciousPhones(address.phones)).toBe(false);
  expect(suspiciousPhones('012X 123456')).toBe(true);
});
test('flags independent spelling, PIN and phone discrepancies',()=>{
  const second=raw.replace('ROHTA STAIONERS','ROTHA STATIONERS').replace('250002','250003').replace('98765','98766');
  expect(differentFields({...entry(1),raw,second})).toEqual(['name','pin','phones']);
  expect(differentFields({...entry(1),raw,second:''})).toContain('name');
});
test('repeat uploads preserve first ten recipients and require no extra copies',()=>{
  const original=Array.from({length:10},(_,i)=>source(entry(i+1)));
  const duplicateA=source({...entry(3),id:'repeat-3',approved:false},'photo-3');
  const duplicateB=source({...entry(5),id:'repeat-5',approved:false},'photo-5');
  expect(review(batch(original)).printed).toHaveLength(10);
  const repeated=review(batch([...original,duplicateA,duplicateB]));
  expect(repeated.issues).toEqual([]);
  expect(repeated.duplicates).toBe(2);
  const latest=review(batch([...original,duplicateA,duplicateB,source(entry(11)),source(entry(12))]));
  expect(latest.printed.map(item=>item.id)).toEqual(Array.from({length:12},(_,i)=>'row-'+(i+1)));
  expect(sheetCount(latest.printed.length)).toBe(2);
});
test('shared phone stays separate, an unaccounted source blocks export, and copies are deliberate',()=>{
  const a={...entry(1),copies:2,address:{...entry(1).address,phones:'0121 2345678'}};
  const b={...entry(2),approved:false,address:{...entry(2).address,phones:a.address.phones}};
  const failed={...source(entry(3)),status:'failed' as const,pages:[]};
  const result=review(batch([source(a),source(b),failed]));
  expect(result.duplicates).toBe(0);
  expect(result.items[1].similar).toEqual([a.id]);
  expect(result.printed).toEqual([a,a]);
  expect(result.issues).toHaveLength(2);
});
test.each([[0,0],[1,1],[6,1],[7,2],[12,2],[13,3],[30,5]])('paginates %i labels across %i sheets',async (copies,sheets)=>{
  expect(sheetCount(copies)).toBe(sheets);
  if(!copies){await expect(makeLabels(sender,[])).rejects.toThrow('Approve');return;}
  const recipients=Array.from({length:copies},(_,index)=>entry(index+1));
  const pdf=await makeLabels(sender,recipients);
  expect(pdf.expected).toHaveLength(sheets);
  expect(pdf.expected.flat().filter(line=>line.text==='To,')).toHaveLength(copies);
  expect(pdf.expected.flat().filter(line=>line.text===sender.name)).toHaveLength(copies);
});
test('prints one recipient copy per exact 9 by 4 inch envelope at actual size',async()=>{
  const recipients=[entry(1),entry(1),entry(2)];
  const {bytes,expected}=await makeLabels(sender,recipients,DEFAULT_ENVELOPE_LAYOUT);
  const document=await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(sheetCount(recipients.length,DEFAULT_ENVELOPE_LAYOUT));
  expect(document.catalog.getOrCreateViewerPreferences().getPrintScaling()).toBe(PrintScaling.None);
  document.getPages().forEach((page,index)=>{
    expect(page.getSize()).toEqual({width:648,height:288});
    expect(expected[index].filter(line=>line.text.startsWith('Synthetic Office')).map(line=>line.text))
      .toEqual([recipients[index].address.name]);
    const from=expected[index].find(line=>line.text==='From,')!;
    const to=expected[index].find(line=>line.text==='To,')!;
    expect(from.x).toBeLessThan(to.x);
    expect(from.y).toBeGreaterThan(to.y);
  });
});
test('blocks an overlong sender instead of clipping it',async ()=>{
  await expect(makeLabels({...sender,street:Array(28).fill(sender.street).join('\n')},[entry(1)])).rejects.toThrow('too tall');
});
test('requires review of disagreements on a duplicate recipient',()=>{
  const original=entry(1);
  const duplicate={...original,id:'duplicate-conflict',raw,second:raw.replace('98765','98766'),approved:false,checked:false};
  const pending=review(batch([source(original),source(duplicate)]));
  expect(pending.duplicates).toBe(1);
  expect(pending.issues).toEqual([{id:duplicate.id,message:'Check the duplicate reading for Synthetic Office 1'}]);
  const resolved=review(batch([source(original),source({...duplicate,checked:true,phoneReviewed:true})]));
  expect(resolved.issues).toEqual([]);
  expect(resolved.printed).toEqual([original]);
});

test('recognizes a printed ampersand in the State or UT while retaining the source spelling',()=>{
  const parsed=parseAddress('Synthetic Office\n12 Sample Road\nSample Town (Sample District) - 181102\nJAMMU & KASHMIR');
  expect(parsed).toMatchObject({street:'12 Sample Road',city:'Sample Town',district:'Sample District',state:'JAMMU & KASHMIR',pin:'181102'});
  expect(missing(parsed)).toEqual([]);
});

test('fills columns across each row before continuing onto the next sheet', async ()=>{
  const rows=2, columns=3;
  const recipients=Array.from({length:7},(_,index)=>entry(index+1));
  const pdf=await makeLabels(sender,recipients,{rows,columns});
  const positions=pdf.expected.map(sheet=>sheet.filter(line=>line.text==='To,'));
  const [first,second,third,fourth]=positions[0];
  expect(sheetCount(recipients.length,{rows,columns})).toBe(2);
  expect(positions.map(sheet=>sheet.length)).toEqual([6,1]);
  expect(second.x-first.x).toBeCloseTo(third.x-second.x);
  expect(second.y).toBe(first.y);
  expect(fourth.x).toBe(first.x);
  expect(fourth.y).toBeLessThan(first.y);
  expect(positions[1][0]).toEqual(first);
  expect(pdf.expected.flat().filter(line=>line.text.startsWith('Synthetic Office')).map(line=>line.text))
    .toEqual(recipients.map(recipient=>recipient.address.name));
});
test('allows a roomier layout when a recipient does not fit in four rows', async ()=>{
  const recipient=entry(1);
  recipient.address.street=Array(8).fill('Synthetic Street').join('\n');
  await expect(makeLabels(sender,[recipient],{rows:4,columns:3})).rejects.toThrow('Choose fewer rows or columns');
  await expect(makeLabels(sender,[recipient],{rows:2,columns:3})).resolves.toMatchObject({expected:[expect.any(Array)]});
});
test('reads a parenthesized state and lets explicit directory fields define the location',()=>{
  const print='Example Shop\n8 Synthetic Road\nMeerut (U.P.) - 250002';
  expect(parseAddress(print)).toMatchObject({city:'Meerut',district:'',state:'U.P.',pin:'250002'});
  expect(parseAddress(print+'\nCity: Sample Town\nDistrict: Sample District\nState: Uttar Pradesh\nPIN: 250003'))
    .toMatchObject({city:'Sample Town',district:'Sample District',state:'Uttar Pradesh',pin:'250003'});
});

test('requires correction of an invalid phone on a previously approved recipient',()=>{
  const invalid=entry(1);
  invalid.address.phones='01X 3456789';
  expect(review(batch([source(invalid)]))).toMatchObject({printed:[],issues:[{id:invalid.id}]});
  invalid.address.phones='';
  expect(review(batch([source(invalid)])).printed).toEqual([invalid]);
});

test('keeps phone-like landmarks in the street and reads a labelled phone number',()=>{
  expect(parseAddress('Example Co.\n4 Sample Road, Near Mobile Tower 6\nMeerut - 250002\nUttar Pradesh\nPhone No.: 0121 2345678'))
    .toMatchObject({street:'4 Sample Road, Near Mobile Tower 6',phones:'0121 2345678'});
  expect(parseAddress('Example Co.\n4 Sample Road\nMeerut - 250002\nUttar Pradesh\nPh. N/A').phones).toBe('');
});

test('scales actual PDF points for both addresses and rejects text that cannot fit a dense grid',async()=>{
  const small=await makeLabels(sender,[entry(1)],{rows:2,columns:2,fontSize:10});
  const large=await makeLabels(sender,[entry(1)],{rows:2,columns:2,fontSize:16});
  for(const [label,before,after] of [['From,',10,16],['To,',10,16],['Synthetic Office 1',11,17]] as const){
    expect(small.expected[0].find(line=>line.text===label)?.size).toBe(before);
    expect(large.expected[0].find(line=>line.text===label)?.size).toBe(after);
  }
  await expect(makeLabels({...sender,phones:'',street:Array(10).fill('Long Example Road').join('\n')},[entry(1)],
    {rows:4,columns:3,fontSize:16})).rejects.toThrow('reduce the print text size');
});
