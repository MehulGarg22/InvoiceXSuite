import {Document,Page,View,Text,Image,pdf} from '@react-pdf/renderer';
import '../invoices/fonts';
import {registerTable,registerPages,wrapCell,type PdfEntry} from './registerLayout';
export type {PdfEntry} from './registerLayout';
export type Letterhead={name:string;advocate:boolean;logo?:string;mobile?:string};
export async function renderRegister(title:string,scope:string,entries:PdfEntry[],letterhead:Letterhead,options:{includeFees?:boolean;columns?:readonly string[];preparedAt?:Date}={}){
 const table=registerTable(entries,options.includeFees,options.columns),scopeLines=wrapCell(scope,540,8),nameLines=letterhead.name?wrapCell(letterhead.name,160,11):[],mobileLines=letterhead.mobile?wrapCell('Mobile: '+letterhead.mobile,160,8):[];
 const leftHeight=52+scopeLines.length*11.2,rightHeight=Math.max(letterhead.logo?34:0,nameLines.length*14+(letterhead.advocate?11:0)+mobileLines.length*11)+40,bodyHeight=Math.floor(430-Math.max(leftHeight,rightHeight));
 const {pages,widths}=registerPages(table,786,Math.max(100,bodyHeight)),prepared=(options.preparedAt??new Date()).toLocaleDateString('en-IN',{timeZone:'Asia/Calcutta',day:'2-digit',month:'short',year:'numeric'});
 const subtitle=title==='MSME Petitions'?'Client case register':'Recovery register';
 return pdf(<Document title={title} author={letterhead.name||'NyayDesk'}>
 {pages.map((rows,index)=><Page key={index} size="A4" orientation="landscape" style={{minHeight:595.28,paddingTop:25,paddingHorizontal:28,paddingBottom:30,fontFamily:'Noto Sans',fontSize:7,color:'#17243b'}}>
  <View fixed style={{flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',borderBottomWidth:1,borderBottomColor:'#294567',paddingBottom:10}}>
   <View style={{flexGrow:1,paddingRight:20}}><Text style={{fontSize:7,color:'#52627b',letterSpacing:1.5,marginBottom:4}}>CLIENT {title==='MSME Petitions'?'CASE':'RECOVERY'} REGISTER</Text><Text style={{fontSize:21,fontWeight:700}}>{title}</Text><Text style={{fontSize:8,color:'#52627b',marginTop:6,lineHeight:1.4}}>{scopeLines.join('\n')}</Text></View>
   <View style={{width:205,alignItems:'flex-end'}}>
    {(letterhead.logo||letterhead.name||letterhead.advocate||letterhead.mobile)&&<View style={{flexDirection:'row',alignItems:'center',marginBottom:9}}>
     {letterhead.logo&&<Image src={letterhead.logo} style={{width:34,height:34,objectFit:'contain',marginRight:8}}/>}
     <View style={{maxWidth:160}}>{!!letterhead.name&&<Text style={{fontSize:11,fontWeight:700,textAlign:'right'}}>{nameLines.join('\n')}</Text>}{letterhead.advocate&&<Text style={{fontSize:8,textAlign:'right',marginTop:2}}>Advocate</Text>}{mobileLines.length>0&&<Text style={{fontSize:8,textAlign:'right',marginTop:2}}>{mobileLines.join('\n')}</Text>}</View>
    </View>}
    <Text style={{fontSize:8,color:'#52627b'}}>Prepared on {prepared}</Text><Text style={{fontSize:7,color:'#52627b',marginTop:4}}>{entries.length} {title==='MSME Petitions'?(entries.length===1?'petition':'petitions'):(entries.length===1?'party':'parties')} · All amounts in INR</Text>
   </View>
  </View>
  <View fixed style={{flexDirection:'row',marginTop:10,marginBottom:12,borderWidth:.5,borderColor:'#c8d2e0'}}>
   {table.kpis.map((k,i)=><View key={k.label} style={{flex:1,padding:8,backgroundColor:i===table.kpis.length-2?'#eaf0f8':'#f5f7fb',borderRightWidth:i<table.kpis.length-1?.5:0,borderColor:'#c8d2e0'}}><Text style={{fontSize:7,color:'#52627b',marginBottom:5}}>{k.label}</Text><Text style={{fontSize:Math.min(11,(786/table.kpis.length-16)/(Math.max(1,k.value.length)*.62)),fontWeight:700}}>{k.value}</Text></View>)}
  </View>
  <Text fixed style={{fontSize:8,fontWeight:700,marginBottom:6}}>{title==='MSME Petitions'?'Petition details':options.includeFees?'Recovery details · Office copy':'Recovery details · Client copy'}</Text>
  <View fixed style={{flexDirection:'row',backgroundColor:'#eaf0f8',borderTopWidth:.6,borderBottomWidth:.6,borderColor:'#b5c4d8',height:32,alignItems:'center'}}>
   {table.columns.map((column,i)=><Text key={column.label} style={{width:widths[i],paddingHorizontal:4,fontSize:6.5,fontWeight:700,textAlign:column.numeric?'right':'left',lineHeight:1.25}}>{column.label}</Text>)}
  </View>
  {rows.map(row=><View key={row.id} wrap={false} style={{flexDirection:'row',minHeight:row.height,flexShrink:0,backgroundColor:row.stripe?'#f5f7fb':'#ffffff',borderBottomWidth:.4,borderColor:'#d4deeb'}}>
   {row.cells.map((cell,i)=><View key={i} style={{width:widths[i],paddingHorizontal:4,paddingVertical:5}}><Text style={{fontSize:7,lineHeight:1.4,textAlign:table.columns[i].numeric?'right':'left',fontWeight:table.columns[i].label==='Total'?700:400}}>{cell}</Text></View>)}
  </View>)}
  <Text fixed style={{position:'absolute',bottom:15,left:28,fontSize:6.5,color:'#52627b'}}>{title} | {subtitle}</Text><Text fixed style={{position:'absolute',bottom:15,right:28,fontSize:6.5,color:'#52627b'}} render={({pageNumber,totalPages})=>'Page '+pageNumber+' of '+totalPages}/>
 </Page>)}
 </Document>).toBlob();
}
