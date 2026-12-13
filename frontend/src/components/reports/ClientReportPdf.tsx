import { Document, Image, Page, Text, View, pdf } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import '../invoices/fonts';
import { dossierSchema, displayDate, displayMoney, type Dossier } from './dossier';

export type ReportPageSize = 'A4' | 'LETTER';
const ink='#17243b', blue='#214b88', muted='#52627b', line='#dfe6f0';
const rowStyle={flexDirection:'row' as const,borderBottomWidth:0.5,borderBottomColor:line};
const status = (value: string) => ({ issued:'Unpaid',draft:'Draft',pending:'No recovery yet',partial:'Partial recovery',recovered:'Recovery done',bounced:'Cheque returned',settled:'Settled',closed:'Closed',filing:'Filing',notice:'Notice',hearing:'Hearing',publication:'Publication',arbitration:'Arbitration' }[value] || value);
function Cells({ values, widths, header = false }: { values: string[]; widths: number[]; header?: boolean }) {
  return <View wrap={false} style={{...rowStyle,backgroundColor:header?'#edf3fb':'#ffffff'}}>{values.map((value,i)=><Text key={i} style={{width:widths[i]+'%',padding:6,fontSize:header?8:8.5,lineHeight:1.4,fontWeight:header?700:400,color:header?blue:ink}}>{value || '—'}</Text>)}</View>;
}
function Snapshot({ data }: { data:Dossier }) {
  const cards=[['Active petitions',data.sections.petitions?String(data.summary.activePetitions):'Not included'],['Recovery received · INR',data.sections.recoveries?displayMoney(data.summary.recovered):'Not included'],['Remaining balance · INR',data.sections.recoveries?displayMoney(data.summary.remaining):'Not included'],['Open bills',!data.sections.bills?'Not included':data.summary.openBills.map(t=>t.currency+' '+displayMoney(t.amount)+(t.unknownCount?' + '+t.unknownCount+' amount(s) not entered':'')).join(' / ')||'No open bills']];
  return <View wrap={false} style={{marginVertical:14}}><Text style={{fontSize:11,fontWeight:700,marginBottom:8}}>Client Snapshot</Text><View style={{flexDirection:'row',gap:8}}>{cards.map(([label,value])=><View key={label} style={{flexGrow:1,flexBasis:0,minWidth:0,padding:10,backgroundColor:'#f3f6fb',borderWidth:0.5,borderColor:line,borderRadius:5}}><Text style={{fontSize:8,color:muted,marginBottom:6}}>{label}</Text><Text style={{fontSize:12,fontWeight:700,color:blue}}>{value}</Text></View>)}</View>{data.summary.overpaid!=='0.00'&&<Text style={{fontSize:8,marginTop:6}}>Overpayments recorded separately: INR {displayMoney(data.summary.overpaid)}</Text>}</View>;
}
export function ClientReportPdf({ dossier, size='A4', logo }: { dossier:Dossier; size?:ReportPageSize; logo?:string }) {
  const data=dossierSchema.parse(dossier);
  const blocks: { key:string; title:string; headers:string[]; widths:number[]; rows:ReactNode[] }[]=[];
  if(data.sections.petitions) blocks.push({key:'petitions',title:'MSME Petitions',headers:['S. No.','Court','Opposite Party','District','Filing Date','File No. / Notice Date / Latest Hearing','Claim Amount (Principal · INR)','Stage'],widths:[5,8,20,11,11,18,16,11],rows:data.petitions.map((r,i)=><Cells key={i} widths={[5,8,20,11,11,18,16,11]} values={[String(r.serialNo),r.court,r.party,r.district,displayDate(r.filingDate),[r.noticeNumber?'File No. '+r.noticeNumber:'',r.noticeDate?displayDate(r.noticeDate):'',r.latestHearing?'Hearing '+displayDate(r.latestHearing):''].filter(Boolean).join(' · '),displayMoney(r.principal),status(r.stage)]}/>)});
  if(data.sections.recoveries) blocks.push({key:'recoveries',title:'MSME Recoveries',headers:['S. No.','Opposite Party','District / Petition Date','Due Amount · INR','Payments Received','Total Recovered · INR','Remaining Balance · INR','Status'],widths:[5,17,14,12,22,11,11,8],rows:data.recoveries.flatMap((r,i)=>(r.payments.length?r.payments:[null]).map((p,j)=><Cells key={i+'-'+j} widths={[5,17,14,12,22,11,11,8]} values={[String(r.serialNo),r.party,r.district+' · '+displayDate(r.petitionDate),j?'':displayMoney(r.dueAmount),p?[displayDate(p.date),p.mode,p.particulars,'INR '+displayMoney(p.amount),p.included?'':'Not included in recovery total'].filter(Boolean).join(' · '):'No payments recorded',j?'':displayMoney(r.totalRecovered),j?'':displayMoney(r.remainingDue),j?'':status(r.status)]}/>))});
  if(data.sections.bills) blocks.push({key:'bills',title:'Pending / Open Bills',headers:['Bill Number','Title / Reference','Issue Date','Status','Amount Due'],widths:[15,40,15,12,18],rows:data.bills.map((r,i)=><Cells key={i} widths={[15,40,15,12,18]} values={[r.number||'Not numbered',[r.title,r.reference].filter(Boolean).join(' · '),displayDate(r.issueDate),status(r.status),r.amount===null?'Amount not entered':r.currency+' '+displayMoney(r.amount)]}/>)});
  if(!blocks.length) throw new Error('Choose at least one report section.');
  return <Document title={'Client Case & Recovery Statement — '+data.clientName} author={data.chamber.name||'NyayDesk'} subject={data.periodLabel}>
    {blocks.map((block,index)=><Page key={block.key} size={size} orientation="landscape" style={{fontFamily:'Inter',fontSize:9,color:ink,paddingTop:28,paddingHorizontal:30,paddingBottom:48}}>
      <View fixed style={{borderBottomWidth:1,borderBottomColor:blue,paddingBottom:10,marginBottom:10}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>{logo&&<Image src={logo} style={{width:38,height:38,objectFit:'contain'}}/>}<View style={{flexGrow:1,flexBasis:0,minWidth:0}}><Text style={{fontSize:16,fontWeight:700}}>{data.chamber.name}</Text>{data.chamber.designation&&<Text style={{fontSize:8,color:muted}}>{data.chamber.designation}</Text>}{data.chamber.contact&&<Text style={{fontSize:8,color:muted,marginTop:3}}>{data.chamber.contact}</Text>}{data.chamber.address&&<Text style={{fontSize:7.5,color:muted,marginTop:3}}>{data.chamber.address}</Text>}</View><Text style={{fontSize:8,color:muted}}>Prepared on {displayDate(data.preparedOn)}</Text></View>
        <Text style={{fontSize:14,fontWeight:700,color:blue,marginTop:10}}>Client Case &amp; Recovery Statement</Text><Text style={{fontSize:10,marginTop:4}}>{data.clientName} · {data.periodLabel}</Text>
      </View>
      {index===0&&<Snapshot data={data}/>}
      <View fixed wrap={false}><Text style={{fontSize:12,fontWeight:700,marginTop:8,marginBottom:7}}>{block.title}</Text><Cells header values={block.headers} widths={block.widths}/></View>
      {block.rows.length?block.rows:<Text style={{padding:12,color:muted}}>No matching records through {displayDate(data.throughDate)}.</Text>}
      {index===blocks.length-1&&<View wrap={false} style={{marginTop:18,paddingTop:10,borderTopWidth:0.5,borderTopColor:line}}><Text>{data.chamber.signOff}</Text><Text style={{marginTop:5,fontWeight:700}}>{data.chamber.name}</Text><Text style={{fontSize:7.5,color:muted,marginTop:8}}>Records through {displayDate(data.throughDate)}. Earlier records and undated entries are included. Statuses reflect the latest saved details. Returned or excluded payments do not increase recovery totals.</Text></View>}
      <View fixed style={{position:'absolute',bottom:20,left:30,right:30,flexDirection:'row',justifyContent:'space-between',borderTopWidth:0.5,borderTopColor:line,paddingTop:7}}><Text style={{fontSize:7,color:muted,maxWidth:'85%'}}>Confidential · Prepared for {data.clientName}</Text><Text style={{fontSize:7,color:muted}} render={({pageNumber,totalPages})=>'Page '+pageNumber+' / '+totalPages}/></View>
    </Page>)}
  </Document>;
}
let reportQueue:Promise<unknown>=Promise.resolve();
export async function renderClientReport(dossier:Dossier,size:ReportPageSize,logo?:string) {
  if(!['A4','LETTER'].includes(size))throw new Error('Choose A4 or Letter paper.');
  const safe=dossierSchema.parse(dossier);
  if(logo&&!/^data:image\/(png|jpeg);base64,/.test(logo)) throw new Error('The letterhead image could not be used.');
  const task=reportQueue.catch(()=>undefined).then(async()=>{
    const blob=await pdf(<ClientReportPdf dossier={safe} size={size} logo={logo}/>).toBlob();
    if(!blob.size) throw new Error('The PDF was empty. Please try again.');
    return blob;
  });
  reportQueue=task.catch(()=>undefined);
  return task;
}
