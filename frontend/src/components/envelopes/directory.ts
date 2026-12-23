import {missing,parseAddress,type Region} from './model';

export type PositionedText = {text:string; region:Region};
export type DirectoryField = 'name' | 'address' | 'phones' | 'city' | 'district' | 'state' | 'pin';
export type DirectoryCells = Partial<Record<DirectoryField,Region>>;
const addressColumns = {city:'City',district:'District',state:'State',pin:'PIN'} as const;
export type DirectoryRow = {raw:string; region:Region; cells:DirectoryCells};
type Field = keyof DirectoryCells | 'serial' | 'other';
type Column = {field:Field; left:number; right:number};

const aliases:Record<Exclude<Field,'other'>,RegExp> = {
  name:/^(?:(?:customer|client|party|recipient|consignee|company|business|firm)(?:(?:full)?name)?|name(?:of(?:customer|client|party|recipient|company))?)$/,
  address:/^(?:(?:customer|client|party|recipient|postal|mailing|shipping|delivery|billing|full|registered)?address(?:es|details|line1)?|street(?:address|line1)?)$/,
  phones:/^(?:(?:phones?|telephones?|tel|mobiles?|mob)(?:numbers?|nos?)?|contact(?:numbers?|nos?))$/,
  serial:/^(?:s|sl|sn|sr|no|sno|srno|slno|serial|serialno|serialnumber|rowno|index|#)$/,
  city:/^(?:city|citytown|town|locality|postoffice|cityorpostoffice)$/,
  district:/^(?:district|dist)$/,
  state:/^(?:state|stateut|stateorut|province)$/,
  pin:/^(?:pin|pincode|postalcode|postcode|zip|zipcode)$/,
};
const headingKey = (text:string) => text.toLowerCase().replace(/[^a-z0-9#]/g,'');
function fieldFor(text:string):Field {
  const key=headingKey(text);
  return (Object.keys(aliases) as (keyof typeof aliases)[]).find(field=>aliases[field].test(key))??'other';
}
const right = (item:PositionedText) => item.region.x+item.region.width;
const baseline = (item:PositionedText) => item.region.y+item.region.height*.8;
const center = (item:PositionedText) => item.region.y+item.region.height/2;

export function textRows(items:PositionedText[]) {
  const rows:PositionedText[][]=[];
  for(const item of [...items].sort((a,b)=>center(a)-center(b)||a.region.x-b.region.x)){
    const row=rows[rows.length-1];
    const reference=row?.[0];
    if(reference&&Math.abs(center(item)-center(reference))<=Math.max(.003,Math.max(item.region.height,reference.region.height)*.46)) row.push(item);
    else rows.push([item]);
  }
  return rows.map(row=>row.sort((a,b)=>a.region.x-b.region.x));
}

function box(items:PositionedText[]):Region | undefined {
  if(!items.length)return undefined;
  const x=Math.max(0,Math.min(...items.map(item=>item.region.x))-.004);
  const y=Math.max(0,Math.min(...items.map(item=>item.region.y))-.003);
  return {x,y,width:Math.min(1,Math.max(...items.map(right))+.004)-x,
    height:Math.min(1,Math.max(...items.map(item=>item.region.y+item.region.height))+.003)-y};
}
function heading(row:PositionedText[]):Column[] | undefined {
  const groups:PositionedText[][]=[];
  for(const item of row){
    const current=groups[groups.length-1],previous=current?.at(-1);
    if(previous&&item.region.x-right(previous)<=.012) current.push(item);
    else groups.push([item]);
  }
  const labels=groups.flatMap(group=>{
    const field=fieldFor(group.map(item=>item.text).join(' '));
    const words=group.map(item=>({field:fieldFor(item.text),x:item.region.x}));
    return field==='other'&&words.length>1&&words.every(word=>word.field!=='other')
      ? words : [{field,x:group[0].region.x}];
  });
  if(labels.filter(label=>label.field==='name').length!==1||labels.filter(label=>label.field==='address').length!==1)return undefined;
  return labels.map((label,index)=>({field:label.field,left:Math.max(0,label.x-.019),right:labels[index+1] ? labels[index+1].x-.019 : 1}));
}
function joinWords(row:PositionedText[]) {
  return row.map((item,index)=>{
    const previous=row[index-1];
    return (previous&&item.region.x-right(previous)>.002?' ':'')+item.text;
  }).join('');
}

export function directoryText(name:string,address:string,phones:string,details:Partial<Record<keyof typeof addressColumns,string>> = {}) {
  const singleName=name.replace(/\s+/g,' ').trim();
  const addressLines=address.trim();
  const phoneLines=phones.split(/[\r\n]+/).map(line=>line.trim().replace(/^(?:ph(?:one)?|mob(?:ile)?|tel)\.?\s*:?\s*/i,'').replace(/[,;]\s*$/,'')).filter(line=>line&&!/^(?:n\/?a|nil|none|[-–—]+)$/i.test(line));
  // An empty name must stay empty for review. Never promote a street line into the name field.
  const fields=(Object.keys(addressColumns) as (keyof typeof addressColumns)[]).flatMap(field=>{
    const value=details[field]?.replace(/\s+/g,' ').trim();
    return value&& !/^[-–—]+$/.test(value) ? [addressColumns[field]+': '+value] : [];
  });
  return [singleName,addressLines,...fields,phoneLines.length?'Ph. '+phoneLines.join(', '):''].join('\n').trimEnd();
}

function directoryFooter(line:PositionedText[]) {
  const text=joinWords(line).trim();
  if(line.some(item=>/^page\s+\d+(?:\s+of\s+\d+)?\s*$/i.test(item.text)))return true;
  return /^(?:(?:grand\s+)?total(?:\s+(?:unique\s+)?(?:(?:customer|recipient|address)\s+)?(?:entries|records|customers|recipients|addresses|labels|rows))?\s*(?::\s*\d+|$))/i.test(text);
}

export function readDirectory(items:PositionedText[]):DirectoryRow[] | undefined {
  const lines=textRows(items);
  const header=lines.findIndex(row=>!!heading(row));
  if(header<0)return undefined;
  const columns=heading(lines[header])!;
  if(lines.slice(header+1).some(row=>heading(row)))return [];
  const numbered=columns.some(column=>column.field==='serial');
  const getColumn=(item:PositionedText)=>columns.find(column=>item.region.x>=column.left&&item.region.x<column.right);
  const getField=(item:PositionedText)=>getColumn(item)?.field;
  const data=lines.slice(header+1);
  const batches: PositionedText[][][]=[];
  let current:PositionedText[][] | undefined, previous:PositionedText[] | undefined;
  const startsNumberedRow=(line:PositionedText[])=>/^\d{1,5}[.)]?$/.test(joinWords(line.filter(item=>getField(item)==='serial')).trim());
  for(const [index,line] of data.entries()){
    const hasName=line.some(item=>getField(item)==='name');
    const hasAddress=line.some(item=>getField(item)==='address');
    const numberedStart=startsNumberedRow(line);
    if(!numberedStart&&directoryFooter(line)){
      if(!numbered||!data.slice(index+1).some(startsNumberedRow))break;
      current=undefined;
      previous=undefined;
      continue;
    }
    const gap=previous ? baseline(line[0])-baseline(previous[0]) : 0;
    const height=Math.max(...line.map(item=>item.region.height));
    const separated=gap>(numbered ? Math.max(.055,height*3.2) : Math.max(.025,height*1.85));
    if(numbered ? numberedStart : hasName&&hasAddress&&(!current||separated||current.length===1)){
      current=[];batches.push(current);
    } else if(numbered && !current && (hasName||hasAddress)) return [];
    else if(!numbered && hasName&&hasAddress) return [];
    else if(current&&separated){
      // A gap without a recognised row start could be a new recipient or a footer.
      if(hasName||hasAddress)return [];
      current=undefined;
    }
    if(current)current.push(line);
    previous=line;
  }
  if(!numbered&&batches.length>1&&batches.some(group=>group.length>1)){
    // A wrapped name on the same baseline as a wrapped address is not a reliable row boundary.
    for(let i=1;i<batches.length;i++){
      const last=batches[i-1].at(-1)![0],first=batches[i][0][0];
      if(baseline(first)-baseline(last)<=Math.max(.025,first.region.height*1.85))return [];
    }
  }
  if(batches.some(group=>group.flat().some(item=>{
    const column=getColumn(item);
    return column && column.field!=='other' && right(item)>column.right+.021;
  })))return [];
  const rows=batches.flatMap(group=>{
    const values=(field:keyof DirectoryCells)=>group.map(row=>row.filter(item=>getField(item)===field)).filter(row=>row.length);
    const fields=columns.flatMap(column=>column.field==='other'||column.field==='serial'?[]:[column.field]);
    const rowsByField=Object.fromEntries(fields.map(field=>[field,values(field)])) as Partial<Record<DirectoryField,PositionedText[][]>>;
    const cellText=(field:DirectoryField)=>rowsByField[field]?.map(joinWords).join('\n')??'';
    const cells=Object.fromEntries(fields.map(field=>[field,box(rowsByField[field]?.flat()??[])]));
    const region=box(Object.values(rowsByField).flat(2))??box(group.flat());
    if(!region)return [];
    return [{raw:directoryText(cellText('name'),cellText('address'),cellText('phones'),{
      city:cellText('city'),district:cellText('district'),state:cellText('state'),pin:cellText('pin'),
    }),region,cells}];
  });
  return !numbered&&rows.some(row=>missing(parseAddress(row.raw)).length>0) ? [] : rows;
}
