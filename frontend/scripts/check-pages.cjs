// Local-only smoke check. Every external request is fulfilled with synthetic data.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),{chromium}=require('playwright');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const root=path.resolve(__dirname,'..'),env=Object.fromEntries(fs.readFileSync(path.join(root,'.env'),'utf8').split(/\r?\n/).filter(line=>/^[A-Z_a-z].*=/.test(line)).map(line=>{const i=line.indexOf('=');return[line.slice(0,i),line.slice(i+1)];}));
const model=require('../src/models/invoice.ts'),cases=require('../src/components/cases/model.ts'),recoveries=require('../src/components/recoveries/model.ts');
const petition=cases.caseSchema.parse(require('../src/components/cases/case-parity.json')),recovery=recoveries.recoverySchema.parse(require('../src/components/recoveries/recovery-parity.json'));
const draft=model.newDraft();draft.name='Synthetic bill';draft.snapshot.issuer.name='Example Advocate';draft.snapshot.issuer.businessName='Example Advocate';
draft.name='Monthly professional services bill — Example Manufacturing and Publishing Private Limited';
draft.snapshot.recipient.organization=petition.clientName;
draft.snapshot.recipient.clientName=petition.clientName;
draft.snapshot.issuer.officeAddress='Suite 12, Example Chambers, High Court Road, Example District';
draft.snapshot.lineItems=[model.lineItemSchema.parse({id:'entry-one',serialLabel:'1',partyName:'Example Manufacturing and Publishing Private Limited',particular:'Professional services, appearances and related correspondence for the month',quantity:'187',amount:'48200.00'})];
recovery.clientName=petition.clientName;
const invoice=model.invoiceSchema.parse({...draft,id:'synthetic-bill',version:1,createdAt:'2026-12-13T00:00:00Z',updatedAt:'2026-12-13T00:00:00Z'});
if(process.argv.includes('--empty-entry'))invoice.snapshot.lineItems=[];
if(process.argv.includes('--editor-layout')){
 const company='Example Manufacturing and Professional Educational Supplies Private Limited';
 invoice.snapshot.recipient={...invoice.snapshot.recipient,organization:company,clientName:company};
}
const envelopeIssuer={...draft.snapshot.issuer,name:'Example Chambers',businessName:'Example Chambers',officeAddress:'8 Synthetic Lane, Meerut, UP - 250002',mobile:'0121 2345678'};
const preset=model.presetSchema.parse({id:'synthetic-profile',name:'InvoiceLedger — My Default Profile',
 issuer:(process.argv.includes('--envelope-labels')||process.argv.includes('--envelope-camera'))?envelopeIssuer:draft.snapshot.issuer,createdAt:'2026-12-13T00:00:00Z'});
const petitionDetail=process.argv.includes('--petition-detail');
let detailMode='empty';
const detailFixture=()=>cases.caseSchema.parse({...petition,...(detailMode==='empty'?{hearings:[],notes:'',arbitrationNotes:''}:{clientName:'Example Manufacturing and Publishing Private Limited',oppositeParty:'Example Distribution and Educational Supplies Private Limited',notes:'Saved client note. '.repeat(100),arbitrationNotes:'Saved arbitration note. '.repeat(80),hearings:[...petition.hearings,{...petition.hearings[0],id:'second-hearing',date:'2027-01-04',note:'Saved second order. '.repeat(80)}],totalOverride:'1300.00',total:'1300.00'})});
const registerScroll=process.argv.includes('--register-scroll');
const registerOptions=process.argv.includes('--register-options')||registerScroll;
const numberedRows=(row,kind)=>[1,2,3,4,5,6,7].map(serialNo=>({...row,id:kind+'-'+serialNo,serialNo,...(registerScroll?(kind==='case'?{oppositeParty:row.oppositeParty+' '+serialNo}:{partyName:row.partyName+' '+serialNo}):{}),clientName:[2,5].includes(serialNo)?'University':'Vidya Prakashan',...(kind==='case'?{arbitrationNotes:'Retained arbitration detail. '.repeat(100)}:{recoveries:[...row.recoveries.map(p=>({...p,particulars:'Retained payment detail. '.repeat(10)})),...Array.from({length:6},(_,i)=>({...row.recoveries[0],id:'extra-'+i,amount:'0',countsTowardRecovery:false,particulars:'Retained payment detail. '.repeat(10)}))]})}));
const base=process.argv.find(arg=>arg.startsWith('--base='))?.slice(7)||'http://localhost:3001';
if(!/^http:\/\/(?:localhost|127\.0\.0\.1):300[01]$/.test(base))throw Error('Use an isolated localhost development server.');
async function extractedPdf(file){const{fork}=require('node:child_process');const worker=fork(path.resolve(root,'../backend/import-file/extract-worker.mjs'),[],{stdio:['ignore','ignore','ignore','ipc'],serialization:'advanced'});return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{worker.kill();reject(Error('PDF extraction timed out'));},25000);worker.once('message',value=>{clearTimeout(timer);worker.kill();value.error?reject(Error(value.error)):resolve(value.text);});worker.send({data:fs.readFileSync(file),mime:'application/pdf'});});}
let previewTheme='system';
let envelopePreset;
let gatedRequest;
let layoutSave;
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const context=await browser.newContext(process.argv.includes('--envelope-camera')?{
 viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,
}:{});
await context.addInitScript(({client})=>{
  const username='synthetic-user',prefix='CognitoIdentityServiceProvider.'+client+'.',now=Math.floor(Date.now()/1000);
  const token=kind=>btoa(JSON.stringify({alg:'none'}))+'.'+btoa(JSON.stringify({sub:username,aud:client,token_use:kind,iat:now,exp:now+3600}))+'.synthetic';
  localStorage.setItem(prefix+'LastAuthUser',username);
  for(const [key,value] of Object.entries({idToken:token('id'),accessToken:token('access'),refreshToken:'synthetic',clockDrift:'0'}))localStorage.setItem(prefix+username+'.'+key,value);
  localStorage.setItem('invoice-ledger:session:'+client+':expiresAt',String(Date.now()+3600000));
},{client:env.REACT_APP_ClientId});
await context.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.origin===base&&url.pathname==='/__fresh-envelope-device')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Fresh envelope test device</title>'});
 if(url.origin===base)return route.continue();
 const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'};
 if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
 const resource=url.pathname.includes('/api/')?url.pathname.slice(url.pathname.indexOf('/api/')):url.pathname.replace(/^\/prod/,'');
 if (gatedRequest?.path===resource) await gatedRequest.ready;
 const page=items=>({items,cursor:null});
 let data;
 if(resource==='/api/session')data={owner:'synthetic-user'};
 else if(resource==='/api/settings')data=route.request().method()==='PUT'?{...route.request().postDataJSON(),version:route.request().postDataJSON().version+1}:model.settingsSchema.parse({theme:previewTheme});
 else if(resource==='/api/invoices/synthetic-bill'){
  if((process.argv.includes('--bill-layout-controls')||process.argv.includes('--bill-template-dock')||process.argv.includes('--bill-format-toolbar'))&&route.request().method()==='PUT'){
   layoutSave=route.request().postDataJSON();
   Object.assign(invoice,model.invoiceSchema.parse({...invoice,...layoutSave.draft,version:invoice.version+1}));
  }
  data=invoice;
 }
 else if(resource==='/api/invoices')data=page([invoice]);
 else if(resource==='/api/presets'){
  if(route.request().method()==='POST'&&process.argv.includes('--envelope-print-settings')){
   envelopePreset=model.presetSchema.parse({...route.request().postDataJSON(),id:'envelope-synthetic',createdAt:'2026-12-14T00:00:00Z'});
   data=envelopePreset;
  }else data=page(envelopePreset?[preset,envelopePreset]:[preset]);
 }
 else if(resource==='/api/trash')data=page([]);
 else if(resource==='/api/profile/image')data={assetId:null,url:null,version:0};
 else if(resource==='/api/assets'||/^\/api\/invoices\/synthetic-bill\/(revisions|exports|originals)$/.test(resource))data=page([]);
 else if(resource==='/api/msmepetitions/cases')data=page(petitionDetail?[detailFixture()]:registerOptions?numberedRows(petition,'case'):(process.argv.includes('--pdf')||process.argv.includes('--reports-scroll'))?Array.from({length:12},(_,i)=>({...petition,id:'case-'+i,serialNo:i+1,arbitrationNotes:i===0?'Example arbitration note and retained order details. '.repeat(3):''})):[petition]);
 else if(resource==='/api/msmepetitions/recoveries')data=page(registerOptions?numberedRows(recovery,'recovery'):(process.argv.includes('--pdf')||process.argv.includes('--reports-scroll'))?Array.from({length:12},(_,i)=>({...recovery,id:'recovery-'+i,serialNo:i+1,recoveries:recovery.recoveries.map(p=>({...p,particulars:i===0?'Example payment reference and retained correspondence. '.repeat(2):p.particulars}))})):[recovery]);
 else return route.abort();
 return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
});
const page=await context.newPage();
if(registerScroll)page.setDefaultNavigationTimeout(60000);
const errors=[];page.on('pageerror',error=>errors.push(error.message));

const output=path.join(root,'../.invoice-ledger-artifacts/ui');fs.mkdirSync(output,{recursive:true});
async function assertFits(name){
 const result=await page.evaluate(()=>{
  const width=innerWidth,items=[...document.querySelectorAll('.app-bar .app-tools > button,.bill-editor-toolbar button,.bill-details-toggle,.floating-editor-actions button,.floating-register-actions button,dialog[open],.ant-modal-content')];
  const clipped=items.filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden').filter(el=>{const r=el.getBoundingClientRect();return r.right>width+1||r.left< -1;}).map(el=>el.getAttribute('aria-label')||el.textContent.trim().slice(0,70));
  return {width,scroll:document.documentElement.scrollWidth,clipped};
 });
 if(result.scroll>result.width||result.clipped.length)throw Error(name+' fails layout '+JSON.stringify(result));
}
async function waitForPdf(selector){
 await page.locator(selector+' canvas').first().waitFor({state:'visible',timeout:45000});
 await page.waitForFunction(selector=>{
  const canvas=document.querySelector(selector+' canvas');
  if(!canvas||!canvas.width||!canvas.height)return false;
  const bytes=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  for(let index=0;index<bytes.length;index+=64)if(bytes[index+3]>0&&bytes[index]<160)return true;
  return false;
 },selector,{timeout:45000});
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function screenshot(name){await page.screenshot({path:path.join(output,name+'.png')});}
async function closeDialog(){
 const native=page.locator('dialog[open]').last();
 if(await native.count()){await native.getByRole('button',{name:'Close dialog',exact:true}).click();return;}
 await page.getByRole('button',{name:'Close',exact:true}).last().click();
}
const layout=process.argv.includes('--layout');
if(petitionDetail){
 for(const [width,height,theme,mode] of [[320,852,'light','empty'],[375,852,'dark','full'],[768,1024,'light','full'],[1280,900,'dark','full'],[1440,900,'light','empty'],[844,390,'light','full']]){
  previewTheme=theme;detailMode=mode;await page.setViewportSize({width,height});await page.goto(base+'/cases',{waitUntil:'networkidle'});
  await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption('__ALL__');
  await page.getByRole('button',{name:'View details for case 1',exact:true}).filter({visible:true}).click();const dialog=page.getByRole('dialog',{name:'Petition details · 1'});await dialog.waitFor();
  await assertFits('Petition detail '+width);const amounts=dialog.getByRole('region',{name:'Claim amounts'});await amounts.getByText('1,234.50',{exact:true}).waitFor();
  if(mode==='empty'){await dialog.getByText('No hearings added yet.',{exact:true}).waitFor();await dialog.getByText('No notes.',{exact:true}).waitFor();}else{await dialog.getByText('Total uses the saved amount override.',{exact:true}).waitFor();await amounts.getByText('1,300.00',{exact:true}).waitFor();}
  const valid=await dialog.evaluate(el=>{const body=el.querySelector('.dialog-body'),close=el.querySelector('button'),r=close.getBoundingClientRect();return el.scrollWidth<=el.clientWidth+1&&body.scrollWidth<=body.clientWidth+1&&el.getBoundingClientRect().height<=innerHeight&&r.height>=44&&r.width>=44&&[...el.querySelectorAll('.petition-detail-content *')].every(node=>!(/auto|scroll/.test(getComputedStyle(node).overflowY)&&node.scrollHeight>node.clientHeight+2));});if(!valid)throw Error('Petition detail has overflow or nested scrolling '+width);
  await screenshot('petition-detail-'+width+'-'+mode);await dialog.locator('.dialog-body').evaluate(el=>el.scrollTop=el.scrollHeight);await assertFits('Petition detail bottom '+width);await closeDialog();console.log('Petition detail layout, amounts and history passed '+width+'x'+height+' '+theme+' '+mode);
 }
 if(errors.length)throw Error(errors.join(' | '));return;
}
if(registerScroll){
 numberedRows(petition,'case').forEach(row=>cases.caseSchema.parse(row));numberedRows(recovery,'recovery').forEach(row=>recoveries.recoverySchema.parse(row));
 const viewports=[{width:320,height:852},{width:375,height:852},{width:430,height:932},{width:768,height:1024},{width:1024,height:768},{width:1280,height:900},{width:1440,height:900},{width:844,height:390}];
 const requestedWidth=process.argv.find(arg=>arg.startsWith('--width='))?.split('=')[1],requestedRoute=process.argv.find(arg=>arg.startsWith('--route='))?.slice(8);
 for(const viewport of viewports.filter(v=>!requestedWidth||requestedWidth.split(',').includes(String(v.width)))){
  previewTheme=viewport.width===768?'system':[375,1280].includes(viewport.width)?'dark':'light';await page.setViewportSize(viewport);
  for(const [route,kind] of [['/cases','petition'],['/recoveries','recovery']].filter(([route])=>!requestedRoute||route===requestedRoute)){
   await page.goto(base+route,{waitUntil:'networkidle'});const clientSelect=page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})});await clientSelect.waitFor({timeout:20000}).catch(async error=>{console.log('Scroll preview state',route,page.url(),(await page.locator('body').innerText()).slice(0,2000),errors);await screenshot('scroll-loading-diagnostic');throw error;});await clientSelect.selectOption('__ALL__');
   const main=page.locator('main.page');
   await page.getByLabel('Select '+(kind==='petition'?'petitions':'recoveries')+' for PDF',{exact:true}).check();
   await page.getByRole('button',{name:'Select displayed',exact:true}).click();await page.getByText('7 displayed '+(kind==='petition'?'petitions':'recoveries')+' selected',{exact:true}).waitFor();
   const summary=page.locator('.register-summary-frame'),desktop=await summary.isVisible();
   const records=desktop?page.locator('.register-summary-table tbody tr'):page.locator(kind==='petition'?'.case-mobile-cards>li':'.recovery-mobile-cards>li');
   if(await records.count()!==7)throw Error('Missing summary records');
   await page.evaluate(()=>{const frame=document.createElement('iframe');frame.id='nl-badge-frame';frame.title='Powered by Netlify';frame.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(frame);});
   const scrollers=await page.evaluate(()=>[...document.querySelectorAll('main.page,.case-table-scroll,.recovery-table-scroll,.register-summary-frame,.case-mobile-cards,.recovery-mobile-cards')].filter(el=>el.getClientRects().length&&/auto|scroll/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+2).map(el=>el.className));
   if(scrollers.length!==1||!scrollers[0].includes('page'))throw Error('Competing register scrollers '+JSON.stringify(scrollers));
   await records.first().scrollIntoViewIfNeeded();const before=await main.evaluate(el=>el.scrollTop),box=await records.first().boundingBox();
   await page.mouse.move(box.x+box.width/2,Math.min(innerHeightSafe(viewport),Math.max(110,box.y+40)));await page.mouse.wheel(0,240);await page.waitForFunction(before=>document.querySelector('main.page').scrollTop>before,before);
   await main.evaluate(el=>el.scrollTop=el.scrollHeight);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await assertFits(route+' single-scroll '+viewport.width);
   const clear=await records.last().locator('button').evaluateAll(buttons=>buttons.filter(el=>el.getClientRects().length).every(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.height>=44&&r.width>=44&&(hit===el||el.contains(hit));}));if(!clear){console.log(await records.last().locator('button').evaluateAll(buttons=>buttons.map(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:el.textContent,rect:r.toJSON(),hit:hit?.outerHTML.slice(0,250)};})));await screenshot('final-recovery-actions-diagnostic');throw Error('Final row action is covered or too small '+route+' '+viewport.width);}
   const shell=await page.evaluate(()=>{const page=document.querySelector('.workspace-content').getBoundingClientRect(),sidebar=document.querySelector('.app-sidebar').getBoundingClientRect(),pill=document.querySelector('.floating-register-actions').getBoundingClientRect(),badge=document.getElementById('nl-badge-frame').getBoundingClientRect();return Math.abs(page.height-innerHeight)<=1&&(!sidebar.width||Math.abs(sidebar.height-innerHeight)<=1)&&pill.bottom<=badge.top-2;});if(!shell)throw Error('Shell or badge clearance regressed');
   if(desktop){await main.evaluate(el=>el.scrollTop=document.querySelector('.register-summary-table').getBoundingClientRect().top-el.getBoundingClientRect().top+el.scrollTop+120);const sticky=await page.evaluate(()=>Math.abs(document.querySelector('.register-summary-table thead th').getBoundingClientRect().top-document.querySelector('main.page').getBoundingClientRect().top)<=2);if(!sticky){console.log(await page.evaluate(()=>({top:document.querySelector('.register-summary-table thead th').getBoundingClientRect().top,page:document.querySelector('main.page').getBoundingClientRect().top,scroll:document.querySelector('main.page').scrollTop,ancestors:[...document.querySelectorAll('.register-summary-frame,.register-summary-table,main.page,.workspace-content')].map(el=>({name:el.className,overflow:getComputedStyle(el).overflow,top:el.getBoundingClientRect().top,height:el.getBoundingClientRect().height}))})));await screenshot('summary-sticky-diagnostic');throw Error('Summary headings are not sticky to the page');}await main.evaluate(el=>el.scrollTop=el.scrollHeight);}
   await screenshot('single-scroll-'+kind+'-'+viewport.width);
   await records.last().getByRole('button',{name:new RegExp('^View details for ')}).click();await page.getByRole('dialog',{name:new RegExp('^'+(kind==='petition'?'Petition':'Recovery')+' details')}).waitFor();await assertFits('Full details '+route+' '+viewport.width);await closeDialog();
   if (kind === 'recovery') {
    const openRowDialog = async (button, title) => {
      await records.last().getByRole('button', { name: button, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: title, exact: true });
      await dialog.waitFor();
      await assertFits(title + ' ' + viewport.width);
      const fits = await dialog.evaluate(el => {
        const body = el.querySelector('.dialog-body');
        return el.scrollWidth <= el.clientWidth + 1 && body.scrollWidth <= body.clientWidth + 1;
      });
      if (!fits) throw Error(title + ' has horizontal dialog overflow at ' + viewport.width);
      return dialog;
    };
    const payments = await openRowDialog('Payments', 'Payments');
    await payments.getByRole('button', { name: 'Add payment', exact: true }).click();
    await payments.getByRole('button', { name: /Remove payment/ }).last().scrollIntoViewIfNeeded();
    await assertFits('Payment editor ' + viewport.width);
    await closeDialog();
    const status = await openRowDialog('Change status', 'Change recovery status');
    const statusChoice = status.getByRole('combobox');
    await statusChoice.selectOption(await statusChoice.inputValue() === 'partial' ? 'settled' : 'partial');
    await status.getByRole('button', { name: 'Review status change' }).click();
    await status.getByRole('heading', { name: 'Confirm the new status' }).waitFor();
    await assertFits('Status confirmation ' + viewport.width);
    await closeDialog();
    const edit = await openRowDialog('Edit', 'Edit recovery');
    await edit.getByRole('button', { name: 'Add custom field', exact: true }).click();
    const field = edit.getByRole('textbox', { name: 'Field name' });
    await field.fill('Office reference');
    if (viewport.width <= 430 && await field.evaluate(el => parseFloat(getComputedStyle(el).fontSize)) < 16) throw Error('Recovery input font is too small');
    await assertFits('Custom field editor ' + viewport.width);
    await closeDialog();
   }
   if(viewport.width===1440){
    await page.emulateMedia({media:'print'});const print=await page.evaluate(()=>({full:getComputedStyle(document.querySelector('.register-print-table')).display!=='none',summary:getComputedStyle(document.querySelector('.register-summary-frame')).display,rows:document.querySelectorAll('.register-print-table tbody tr').length,fees:[...document.querySelectorAll('.register-print-table .recovery-internal')].every(el=>getComputedStyle(el).display==='none')}));
    if(!print.full||print.summary!=='none'||print.rows!==7||(route==='/recoveries'&&!print.fees))throw Error('Complete client print table regressed '+JSON.stringify(print));
    const file=path.join(output,'browser-print-'+kind+'.pdf');await page.pdf({path:file,preferCSSPageSize:true,printBackground:true});const text=(await extractedPdf(file)).replace(/\s+/g,' ');if(!text.includes(kind==='petition'?'Example Trading Ltd 7':'Fictional Supply House 7'))throw Error('Final record missing from browser print');await page.emulateMedia({media:'screen'});
   }
   console.log('Single-scroll, final actions, details and shell passed '+route+' '+viewport.width+'x'+viewport.height+' '+previewTheme);
  }
 }
 if(errors.length)throw Error(errors.join(' | '));return;
}
function innerHeightSafe(viewport){return viewport.height-220;}
if(process.argv.includes('--register-themes')){
 for(const [theme,width,scheme] of [['dark',320,'dark'],['light',768,'light'],['system',1440,'dark']]){
  previewTheme=theme;await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:scheme});
  for(const route of ['/cases','/recoveries']){
   await page.goto(base+route,{waitUntil:'networkidle'});await page.waitForFunction(theme=>document.querySelector('.workspace')?.dataset.theme===theme,theme);
   await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption('__ALL__');
   await page.getByRole('button',{name:'Print register',exact:true}).click();await page.getByRole('group',{name:'PDF columns'}).waitFor();
   await page.waitForFunction(({theme,scheme})=>document.documentElement.dataset.theme===theme&&getComputedStyle(document.querySelector('dialog[open]')).colorScheme===scheme,{theme,scheme});
   await assertFits('Register column theme '+theme+' '+width);await page.locator('.register-column-options').scrollIntoViewIfNeeded();await screenshot('columns-'+theme+'-'+route.slice(1));await closeDialog();
  }
  console.log('Register chooser theme '+theme+' passed at '+width);
 }
 if(errors.length)throw Error(errors.join(' | '));return;
}
if(registerOptions){
 numberedRows(petition,'case').forEach(row=>cases.caseSchema.parse(row));numberedRows(recovery,'recovery').forEach(row=>recoveries.recoverySchema.parse(row));
 for(const width of process.argv.includes('--register-desktop')?[1440]:[320,375,768,1280,1440]){
  await page.setViewportSize({width,height:900});
  for(const [route,kind,item] of [['/cases','petitions','petition'],['/recoveries','recoveries','recovery']]){
   await page.goto(base+route,{waitUntil:'networkidle'});await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption('__ALL__');
   await page.getByLabel('Select '+kind+' for PDF',{exact:true}).check();
   await page.getByRole('button',{name:'Select displayed',exact:true}).click();
   await page.getByText('7 displayed '+kind+' selected',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Clear selection',exact:true}).click();
   const rowChoice=page.getByLabel('Select '+item+' 1',{exact:true}).filter({visible:true}).first();await rowChoice.check();
   await page.evaluate(()=>{const frame=document.createElement('iframe');frame.id='nl-badge-frame';frame.title='Powered by Netlify';frame.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(frame);});
   await assertFits(route+' selection '+width);
   const safe=await page.evaluate(()=>{const badge=document.getElementById('nl-badge-frame').getBoundingClientRect(),shell=document.querySelector('.workspace-content').getBoundingClientRect(),sidebar=document.querySelector('.app-sidebar').getBoundingClientRect(),pill=document.querySelector('.floating-register-actions').getBoundingClientRect();return Math.abs(shell.height-innerHeight)<=1&&(!sidebar.width||Math.abs(sidebar.height-innerHeight)<=1)&&pill.bottom<=badge.top-2;});
   if(!safe)throw Error('Shell or floating pill regressed '+route+' '+width);
   await page.getByRole('button',{name:'Print selected',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Prepare register PDF',exact:true});await dialog.waitFor();
   const options=dialog.getByRole('group',{name:'PDF columns'}),choices=options.getByRole('checkbox');
   if(route==='/recoveries'&&await options.getByLabel('Advocate Fee',{exact:true}).count())throw Error('Office field offered in client copy');
   const label=route==='/cases'?'Arbitration':'Recovery Date · Mode / Particulars · Recover Amount';
   for(const checkbox of await choices.all())if(await checkbox.getAttribute('type')==='checkbox'&&await checkbox.evaluate(el=>el.parentElement.textContent.trim())!==label)await checkbox.uncheck();
   await options.getByLabel(label,{exact:true}).click();await dialog.getByText('Keep at least one column selected.',{exact:true}).waitFor();
   await assertFits('PDF chooser '+route+' '+width);
   const touch=await options.locator('label').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height>=44));if(!touch)throw Error('Small column touch target');
   await screenshot('register-options-'+item+'-'+width);
   if(width===375||width===1440){
    await dialog.getByRole('button',{name:'Preview PDF',exact:true}).click();await waitForPdf('.register-pdf-dialog');await assertFits('Selected-column PDF '+width);
    const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF',exact:true}).click();const file=path.join(output,'selected-'+item+'-'+width+'.pdf');await(await download).saveAs(file);
    const text=await extractedPdf(file);if(!text.includes('Retained')||/Advocate Fee|Fee Balance|Less Part Payment/.test(text))throw Error('Selected PDF lost text or leaked fees');
    const {PDFDocument}=require(path.join(root,'../backend/node_modules/pdf-lib'));const doc=await PDFDocument.load(fs.readFileSync(file));if(doc.getPages().some(p=>Math.abs(p.getWidth()-841.89)>1))throw Error('PDF is not landscape A4');
   }
   await closeDialog();console.log('Selection, columns, badge and shell passed '+route+' '+width);
  }
 }
 if(errors.length)throw Error(errors.join(' | '));return;
}
if(process.argv.includes('--editor-layout')){
 await context.addInitScript(()=>localStorage.removeItem('invoice-ledger:draft:synthetic-user:synthetic-bill'));
 const touch=await context.newCDPSession(page);
 for(const viewport of [{width:1440,height:900},{width:1280,height:800},{width:768,height:1024},{width:375,height:852},{width:320,height:852},{width:844,height:390}]){
  const coarse=viewport.width<=844;
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:coarse,maxTouchPoints:1});
  await page.setViewportSize(viewport);
  await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
  const form=page.locator('.bill-sheet-scroll');
  await form.waitFor();
  const details=page.locator('.bill-details-bar'),detailsToggle=details.locator('.bill-details-toggle');
  const compact=viewport.width<=600||viewport.height<=570;
  const field=name=>(name==='Document number'?page.locator('.bill-editor-toolbar'):form).getByRole('textbox',{name,exact:true});
  const dates=['Issue date','Due date'].map(name=>details.getByLabel(name,{exact:true}));
  const longName=invoice.snapshot.recipient.organization;
  if(await field('Client or company name').inputValue()!==longName||await field('Contact person (optional)').count())throw Error('Client name was repeated');
  await form.getByRole('button',{name:'Edit client',exact:true}).click();
  await page.getByRole('menuitem',{name:'Switch saved client',exact:true}).click();
  const chooser=page.getByRole('dialog',{name:'Choose saved client',exact:true});
  const option=chooser.getByRole('button',{name:longName,exact:true});
  if(!await option.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1))throw Error('Client name did not wrap at '+viewport.width);
  await assertFits('Saved client chooser '+viewport.width);
  await option.click();
  if(await form.locator('.bill-recipient .complete-field-value').count())throw Error('Client picker duplicated the selected name');
  const cover=field('Cover note'),coverBefore=await cover.inputValue();
  await cover.click();
  if(!coverBefore||await cover.inputValue()!==coverBefore)throw Error('The default cover note disappeared on focus');
  const amount=field('Amount override'),amountBefore=await amount.inputValue();
  await amount.click();
  if(await amount.inputValue()!==amountBefore)throw Error('Formatted amount changed on focus');
  const heading=field('Column heading: Particular');
  if(await heading.count()){
   await heading.click();
   if(await heading.inputValue()!=='Particular')throw Error('The default column heading disappeared on focus');
  }
  for(const label of ['Notes','Terms','Bank details']){
   if(await field(label).count())throw Error('Empty optional field is on the paper: '+label);
   await form.getByRole('button',{name:'Add '+label,exact:true}).click();
  }
  for(const [name,value] of [
   ['Document number','EDITOR-2026'],['Business or advocate name','Test Advocate'],
   ['Client or company name','Reviewed Sample Company'],['Recipient address','14 Example Road\nExample City'],
   ['Cover note','Reviewed cover note'],['Particular','Reviewed bill entry'],['Amount override','1200.10'],
   ['Total override','1250.20'],['Notes','Reviewed notes'],['Terms','Reviewed terms'],['Bank details','Reviewed bank account'],
  ]){
   if(name==='Document number'&&compact)await detailsToggle.click();
   await field(name).fill(value);
   if(name==='Document number'&&compact)await detailsToggle.click();
  }
  const title=page.getByRole('textbox',{name:'Document name',exact:true});
  await title.fill('Reviewed synthetic bill');
  if(compact)await detailsToggle.click();
  await dates[0].fill('2026-12-24');
  await dates[1].fill('2026-12-31');
  for(const date of dates)if(!await date.evaluate(el=>el.clientWidth>=104&&el.scrollWidth<=el.clientWidth+1))throw Error('Date input is too narrow at '+viewport.width);
  if(compact)await detailsToggle.click();
  await form.getByRole('button',{name:'Add row',exact:true}).click();
  await field('Particular').nth(1).fill('Second row');
  await form.getByRole('button',{name:'Move row 2 up',exact:true}).click();
  if(await field('Particular').first().inputValue()!=='Second row')throw Error('Visible row movement did not work');
  await form.getByRole('button',{name:'More for row 2',exact:true}).click();
  const more=page.getByRole('dialog',{name:'More for row 2',exact:true});
  await more.getByLabel('Quantity',{exact:true}).fill('2');
  await assertFits('Row options '+viewport.width);
  await more.getByRole('button',{name:'Done',exact:true}).click();
  await form.getByRole('button',{name:'Remove row 1',exact:true}).click();
  await form.getByRole('button',{name:'Add column',exact:true}).click();
  await field('Column name').fill('Case file');
  await form.getByRole('button',{name:'Add',exact:true}).click();
  await field('Case file').fill('File 42');
  await form.getByRole('button',{name:'Manage columns',exact:true}).click();
  const columns=page.getByRole('dialog',{name:'Manage columns',exact:true});
  const showFile=columns.getByRole('checkbox',{name:'Show Case file',exact:true});
  await showFile.uncheck();
  if(await field('Case file').count())throw Error('Hidden custom column stayed in the table');
  await showFile.check();
  await assertFits('Manage columns '+viewport.width);
  await closeDialog();
  if(await field('Case file').inputValue()!=='File 42')throw Error('Column value was lost when hidden');
  const rowActions=form.getByRole('group',{name:'Actions for row 1'});
  if(!await rowActions.evaluate(el=>Number(getComputedStyle(el).opacity)===1))throw Error('Row actions are hidden until hover');
  if(coarse&&!await rowActions.evaluate(el=>[...el.querySelectorAll('button')].every(btn=>btn.offsetHeight>=44&&btn.offsetWidth>=44)))
   throw Error('Row touch targets are too small at '+viewport.width);
  await rowActions.evaluate(el=>el.scrollIntoView({block:'center'}));
  const accessible=await rowActions.evaluate(el=>{
   const rail=document.querySelector('.floating-editor-actions').getBoundingClientRect();
   return [...el.querySelectorAll('button')].every(button=>{
    const row=button.getBoundingClientRect();
    return row.bottom<=rail.top+1||row.right<=rail.left+1||row.top>=rail.bottom-1;
   });
  });
  if(!accessible)throw Error('Row actions overlap Save / Export at '+viewport.width);
  const bounds=await form.evaluate(el=>({height:el.clientHeight,width:el.clientWidth,scrollWidth:el.scrollWidth,
   clipped:[...el.querySelectorAll('.bill-inline-text textarea')].filter(field=>field.getClientRects().length
    &&(field.scrollHeight>field.clientHeight+2||field.scrollWidth>field.clientWidth+2)).map(field=>({
    field:field.getAttribute('aria-label'),client:field.clientHeight,scroll:field.scrollHeight,
   }))}));
  if(bounds.height<80||bounds.scrollWidth>bounds.width+1||bounds.clipped.length)throw Error('Document does not fit at '+viewport.width+' '+JSON.stringify(bounds));
  await assertFits('Inline document '+viewport.width);
  if(await form.getByRole('columnheader',{name:'Actions',exact:true}).count())throw Error('Controls changed the printed table columns');
  if(!await form.locator('tfoot').getByLabel('Document total').count())throw Error('Total is outside the printed table');
  if(await form.locator('.bill-sheet').getByLabel('Issue date',{exact:true}).count())throw Error('Advocate issue-date picker is on the paper');
  await page.getByText('1 PDF page',{exact:true}).waitFor({timeout:12000});
  await page.getByRole('button',{name:'Preview PDF',exact:true}).click();
  await waitForPdf('.preview-panel');
  const pdfText=page.locator('.preview-panel .textLayer');
  for(const text of ['Reviewed Sample Company','Reviewed cover note','Reviewed bill entry','1250.20','Reviewed notes','Terms:','Reviewed terms','Bank Details:','Reviewed bank account','File 42'])
   await pdfText.getByText(text,{exact:true}).waitFor({timeout:8000});
  if(await page.getByText(/Blank PDF pages:/).count())throw Error('Preview has blank PDF pages');
  await assertFits('PDF preview '+viewport.width);
  const previewClear=await page.locator('.bill-pdf-preview .viewer-workspace').evaluate(el=>{
   const dock=document.querySelector('.floating-editor-actions');
   const view=el.getBoundingClientRect(),actions=dock.getBoundingClientRect();
   return el.clientHeight>=48&&(view.right<=actions.left+1||parseFloat(getComputedStyle(el).scrollPaddingBlockEnd)>=view.bottom-actions.top);
  });
  if(!previewClear)throw Error('PDF preview has no usable space above the dock at '+viewport.width);
  await screenshot('editor-layout-'+viewport.width);
  console.log('Edited and previewed bill at '+viewport.width+'x'+viewport.height);
 }
 if(errors.length)throw Error(errors.join(' | '));
 await touch.detach();
 return;
}





if(process.argv.includes('--advocate-left-alignment')){
 const template='advocate-expense-bill';
 for(const existing of [true,false]){
  invoice.snapshot=model.snapshotSchema.parse({
   ...model.newDraft(template).snapshot,issuer:{name:'Example Advocate'},
   recipient:{organization:'Example Company',address:'12 Example Road',email:existing?'office@example.test':''},
   fields:{recipientContact:true,stamp:false,notes:true},
   metadata:existing?{coverNote:'Please find enclosed the expense bill.',notes:'Reviewed bill notes'}:{},
   design:existing?{blockLayouts:{[template]:{align:{cover:'center',closing:'right',signOff:'right',signatory:'center',recipient:'right'}}}}:{},
   lineItems:[{id:'row',particular:'Sample work',amount:'125.00'}],
  });
  await page.setViewportSize(existing?{width:1440,height:900}:{width:320,height:568});
  await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
  const paper=page.locator('.bill-sheet'),cover=paper.getByRole('textbox',{name:'Cover note',exact:true});
  await cover.waitFor();
  const spacing=await cover.evaluate(el=>{
   const details=el.closest('.bill-sheet').querySelector('.bill-recipient-print');
   return {gap:el.getBoundingClientRect().top-details.getBoundingClientRect().bottom,line:parseFloat(getComputedStyle(el.closest('.bill-cover')).lineHeight)};
  });
  if(Math.abs(spacing.gap-spacing.line)>1)throw Error('Expected one line above the cover note: '+JSON.stringify(spacing));
  const closingGap=await paper.getByRole('textbox',{name:'Sign-off',exact:true}).evaluate((el,existing)=>{
   const field=el.closest('.bill-inline-text'), css=getComputedStyle(field);
   const previous=field.closest('.bill-closing').parentElement.previousElementSibling?.firstElementChild;
   return {line:parseFloat(css.lineHeight),gap:existing?field.getBoundingClientRect().top-previous.getBoundingClientRect().bottom:parseFloat(css.marginBlockStart)};
  },existing);
  if(Math.abs(closingGap.gap-closingGap.line)>1)throw Error('Expected one line above the closing: '+JSON.stringify(closingGap));
  if(await cover.inputValue()!=='Please find enclosed the expense bill.')throw Error('Expense bill cover text changed');
  const editorLeft=await paper.evaluate(el=>{
   const left=el.querySelector('.bill-item-table').getBoundingClientRect().left;
   return [...el.querySelectorAll('[aria-label="Cover note"],[aria-label="Sign-off"],.bill-signatory,.bill-recipient-heading h3')].map(node=>{
    const css=getComputedStyle(node),box=node.getBoundingClientRect();
    return {aligned:css.textAlign==='left'||css.textAlign==='start',
     offset:box.left+parseFloat(css.paddingLeft)+parseFloat(css.borderLeftWidth)-left};
   });
  });
  if(editorLeft.length!==4||editorLeft.some(result=>!result.aligned||Math.abs(result.offset)>1))
   throw Error('Editor text does not align with the table: '+JSON.stringify(editorLeft));
  await page.getByRole('button',{name:'Preview PDF',exact:true}).click();
  await waitForPdf('.bill-pdf-preview');
  const layer=page.locator('.bill-pdf-preview .textLayer');
  const values=['To,','Please find enclosed the expense bill.','Thank you.','Example Advocate'];
  const left=[];
  for(const value of values){
   const text=layer.getByText(value,{exact:true}).last();
   await text.waitFor();
   left.push(await text.evaluate(el=>el.getBoundingClientRect().left));
  }
  if(left.some(x=>Math.abs(x-left[0])>1))throw Error('PDF cover, closing and signer are not on the To line: '+JSON.stringify(await layer.locator('span').evaluateAll(nodes=>nodes.filter(el=>el.textContent.trim()).map(el=>[el.textContent,Math.round(el.getBoundingClientRect().x),Math.round(el.getBoundingClientRect().y)]))));
  const pdfCover=layer.getByText('Please find enclosed the expense bill.',{exact:true});
  const pdfDetail=layer.getByText(existing?'office@example.test':'Example Road',{exact:true});
  const before=await pdfDetail.boundingBox(),after=await pdfCover.boundingBox();
  const to=await layer.getByText('To,',{exact:true}).boundingBox();
  if(after.y-before.y<1.9*to.height||after.y-before.y>3.15*to.height)
   throw Error('PDF cover note is missing its one-line gap: '+JSON.stringify({before,after,to}));
  const pdfClosing=await layer.getByText('Thank you.',{exact:true}).boundingBox();
  const priorClosing=await layer.getByText(existing?'Reviewed bill notes':/^Total/,{exact:existing}).first().boundingBox();
  if(pdfClosing.y-priorClosing.y<1.9*to.height||pdfClosing.y-priorClosing.y>4*to.height)
   throw Error('PDF closing line is missing its gap: '+JSON.stringify({priorClosing,pdfClosing,to}));
  console.log('Verified cover and closing spacing for '+(existing?'an existing bill with notes':'a new bill with the table only'));
 }
 if(errors.length)throw Error(errors.join(' | '));
 return;
}


if(process.argv.includes('--bill-total-controls')){
 page.setDefaultNavigationTimeout(60000);
 const touch=await context.newCDPSession(page);
 const generated='One Hundred Twenty Five and Twenty Five Paise Only';
 for(const [width,height] of [[320,568],[375,812],[768,1024],[1280,800],[1440,900],[844,390]]){
  const size=width+'x'+height;
  const useTouch=width<=844;
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:useTouch,maxTouchPoints:1});
  await page.setViewportSize({width,height});
  invoice.snapshot=model.snapshotSchema.parse({...model.newDraft().snapshot,fields:{...model.newDraft().snapshot.fields,amountInWords:true},
   recipient:{organization:'Example Company'},lineItems:[{id:'total-test',particular:'Example services',amount:'100.50'}]});
  await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
  const panel=page.getByRole('region',{name:'Bill total',exact:true});
  const override=panel.getByRole('textbox',{name:'Total override',exact:true});
  const wording=panel.getByRole('textbox',{name:'Amount in words',exact:true});
  const fill=panel.getByRole('button',{name:'Fill amount in words',exact:true});
  const dock=page.getByRole('region',{name:'Bill actions',exact:true});
  const table=page.getByRole('table',{name:'Bill entries',exact:true});
  const documentTotal=table.getByLabel('Document total',{exact:true});
  const checkControl=async(control,name)=>{
   await control.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
   const {metrics,...visible}=await control.evaluate((el,useTouch)=>{
    const bounds=el.getBoundingClientRect(),scroller=el.closest('.bill-sheet-scroll').getBoundingClientRect();
    const dock=document.querySelector('.floating-editor-actions').getBoundingClientRect();
    const css=getComputedStyle(el);
    const clearsDock=bounds.bottom<=dock.top||bounds.top>=dock.bottom||bounds.right<=dock.left||bounds.left>=dock.right;
    return {fits:bounds.left>=Math.max(0,scroller.left)&&bounds.right<=Math.min(innerWidth,scroller.right)
      &&bounds.top>=Math.max(0,scroller.top)-1&&bounds.bottom<=Math.min(innerHeight,scroller.bottom)+1,
     size:bounds.height>=(useTouch?44:38)&&parseFloat(css.fontSize)>=13.6&&css.fontFamily.includes('Ledger'),
     interactable:clearsDock&&el.contains(document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)),
     wholeText:el.scrollHeight<=el.clientHeight+2&&el.scrollWidth<=el.clientWidth+2,
     metrics:{height:bounds.height,font:css.fontFamily,fontSize:css.fontSize}};
   },useTouch);
   if(!Object.values(visible).every(Boolean))throw Error(size+' failed total control check for '+name+' '+JSON.stringify({...visible,metrics}));
  };
  await panel.waitFor();
  const layout=await panel.evaluate(el=>{
   const entry=el.closest('.bill-entries'),paper=el.closest('.bill-sheet'),scroller=el.closest('.bill-sheet-scroll');
   const toolbar=entry.querySelector('.bill-entry-toolbar');
   const style=getComputedStyle(scroller);
   const wide=scroller.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)>=1100;
   const panel=el.getBoundingClientRect();
   const placed=wide?getComputedStyle(el).position==='absolute'&&panel.left>=paper.getBoundingClientRect().right&&panel.right<=scroller.getBoundingClientRect().right-1
    :getComputedStyle(el).position==='static'&&paper.scrollWidth<=paper.clientWidth+2;
   return placed&&toolbar.nextElementSibling===el&&toolbar.querySelectorAll('.bill-table-buttons > button').length===3
    &&el.closest('dialog,details')===null&&scroller.scrollWidth<=scroller.clientWidth+2;
  });
  if(!layout)throw Error(size+' totals or table actions overflowed or lost their placement');
  await checkControl(override,'Total override');
  await override.fill('125.25');
  if(await documentTotal.textContent()!=='125.25'||await wording.getAttribute('placeholder')!==generated)
   throw Error(size+' override and automatic wording disagree with the total');
  await checkControl(wording,'Amount in words');
  await wording.fill('Exact custom wording');
  await table.getByText('Total ( Exact custom wording )',{exact:true}).waitFor();
  await checkControl(fill,'Fill amount in words');
  await fill.click();
  if(await wording.inputValue()!==generated)throw Error(size+' failed to fill exact amount in words');
  await table.getByText('Total ( '+generated+' )',{exact:true}).waitFor();
  const clear=panel.getByRole('button',{name:'Clear override',exact:true});
  await checkControl(clear,'Clear override');
  await clear.click();
  if(await documentTotal.textContent()!=='100.50'||await override.inputValue()!=='')throw Error(size+' failed to clear the override');
  await assertFits('Bill total '+size);
  if(width===1440){
   await page.getByRole('button',{name:'Undo',exact:true}).click();
   if(await documentTotal.textContent()!=='125.25')throw Error('Undo did not restore the override');
   await page.getByRole('button',{name:'Redo',exact:true}).click();
   if(await documentTotal.textContent()!=='100.50')throw Error('Redo did not clear the override');
   await dock.getByRole('button',{name:'Preview PDF',exact:true}).click();
   await waitForPdf('.bill-pdf-preview');
   await page.waitForFunction(words=>{
    const text=document.querySelector('.bill-pdf-preview .textLayer')?.textContent?.replace(/\s+/g,'');
    return text?.includes('Total('+words.replace(/\s+/g,'')+')')&&text.includes('100.50');
   },generated);
  }
  console.log('Verified bill total placement, dock clearance, exact override, wording and reset at '+size);
 }
 if(errors.length)throw Error(errors.join(' | '));
 await touch.detach();
 return;
}

if(process.argv.includes('--bill-format-toolbar')){
 const touch=await context.newCDPSession(page);
 page.setDefaultTimeout(45000);
 for(const [width,height] of (process.argv.includes('--short')?[[844,390]]:[[320,568],[844,390],[1440,900]])){
  const label=width+'x'+height;
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:width<900,maxTouchPoints:1});
  await page.setViewportSize({width,height});
  invoice.name='Example bill formatting';
  invoice.snapshot=model.snapshotSchema.parse({...model.newDraft().snapshot,recipient:{organization:'Example Company'},
   metadata:{coverNote:'Sample formatted bill '+String.fromCodePoint(0x20b9)+'125.00'},lineItems:[{id:'one',particular:'Example services',amount:'125.00'}]});
  await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
  const controls=page.getByRole('group',{name:'Bill formatting'}),paper=page.locator('.bill-sheet'),sheet=page.locator('.bill-sheet-scroll');
  const choose=name=>page.getByRole('combobox',{name,exact:true});
  const button=name=>page.getByRole('button',{name,exact:true});
  await controls.waitFor();
  const fit=await controls.evaluate(group=>[...group.querySelectorAll('select,button')].every(el=>{
   const r=el.getBoundingClientRect();
   return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&(innerWidth>=900||r.height>=44);
  }));
  if(!fit)throw Error(label+' formatting controls clip or have undersized touch targets');
  const family=width===844?'Libre Baskerville':'EB Garamond';
  await choose('Bill font').selectOption(family);
  await choose('Bill font size').selectOption('110');
  await button('Increase bill font size').click();
  if(await choose('Bill font size').inputValue()!=='115')throw Error(label+' size did not increase');
  await button('Undo').click();
  if(await choose('Bill font size').inputValue()!=='110')throw Error(label+' Undo lost the last size');
  await button('Redo').click();
  await button('Decrease bill font size').click();
  const original=await paper.evaluate(el=>({width:el.getBoundingClientRect().width,font:getComputedStyle(el).fontFamily,size:getComputedStyle(el).fontSize}));
  const loadedFaces=await page.evaluate(async family=>(await Promise.all(
   ['400','italic 400','700','italic 700'].map(style=>document.fonts.load(style+' 14px \"'+family+'\"'))
  )).every(faces=>faces.some(face=>face.status==='loaded')),family);
  if(!loadedFaces||!original.font.includes(family)||await choose('Bill font size').inputValue()!=='110')throw Error(label+' paper did not use selected typography');
  await choose('Editor zoom').selectOption('1.25');
  if(await paper.evaluate(el=>el.getBoundingClientRect().width)<=original.width)throw Error(label+' editor zoom did not enlarge paper');
  await assertFits(label+' zoomed editor');
  await choose('Editor zoom').selectOption('fit');
  if(await sheet.evaluate(el=>el.scrollWidth>el.clientWidth+2))throw Error(label+' Fit width left horizontal overflow');
  const savedRequest=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/api/invoices/synthetic-bill'));
  await button('Save').click();
  const saved=await (await savedRequest).json();
  if(saved.snapshot.design.font!=='Noto Serif'||layoutSave.draft.snapshot.design.font!=='Noto Serif'||saved.snapshot.design.fontScale!==110||Object.hasOwn(saved.snapshot.design,'zoom')||await choose('Editor zoom').inputValue()!=='fit')
   throw Error(label+' save did not retain typography independently of zoom');
  await button('Preview PDF').click();
  await waitForPdf('.bill-pdf-preview');
  await page.waitForFunction(()=>document.querySelector('.bill-pdf-preview .textLayer')?.textContent
   .replace(/\s/g,'').includes('Sampleformattedbill'+String.fromCodePoint(0x20b9)+'125.00'));
  await button('Export').click();
  const fileDownload=page.waitForEvent('download');
  await page.getByRole('dialog',{name:'Export PDF',exact:true}).getByRole('button',{name:'Download PDF',exact:true}).click();
  const savedFile=await (await fileDownload).path();
  if(!(await extractedPdf(savedFile)).replace(/\s/g,'').includes('Sampleformattedbill'+String.fromCodePoint(0x20b9)+'125.00'))
   throw Error(label+' exported PDF lost the rupee symbol');
  await closeDialog();
  await page.getByRole('dialog',{name:'Export PDF',exact:true}).waitFor({state:'hidden'});
  await assertFits(label+' PDF');
  await button('Edit Bill').click();
  await page.locator('.page.editor[data-bill-view=edit]').waitFor();
  if(await choose('Bill font').inputValue()!==family||await choose('Bill font size').inputValue()!=='110')
   throw Error(label+' typography changed after preview');
  await page.reload({waitUntil:'domcontentloaded'});
  if(await choose('Bill font').inputValue()!==family)throw Error(label+' lost the device font after reloading');
  await choose('Bill font').selectOption('Noto Serif');
  await button('Save').click();
  await page.getByText('Changes saved on this device.',{exact:true}).waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  if(await choose('Bill font').inputValue()!=='Noto Serif')throw Error(label+' kept an obsolete device font');
  console.log('Verified '+family+' faces, size, zoom, Undo/Redo, compatible Save, reload and preview at '+label);
 }
 if(errors.length)throw Error(errors.join(' | '));
 await touch.detach();
 return;
}

if(process.argv.includes('--bill-template-dock')){
 const touch=await context.newCDPSession(page);
 await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 for(const [width,height] of [[320,568],[844,390]]){
  await page.setViewportSize({width,height});
  for(const template of model.templateIds.filter(id=>id!=='advocate-expense-bill')){
   const scenario=template+' '+width+'x'+height;
   const closing='Verified closing '+template.replaceAll('-',' ');
   Object.assign(invoice,model.invoiceSchema.parse({...invoice,...model.newDraft(template),name:'Sample professional services bill',
    snapshot:{...model.newDraft(template).snapshot,lineItems:[{id:'entry',particular:'Sample services',amount:'1250.00'}]}}));
   await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
   const panel=page.locator('.bill-sheet-scroll'),dock=page.getByRole('region',{name:'Bill actions'});
   const last=panel.getByRole('textbox',{name:'Sign-off',exact:true});
   await last.waitFor();
   await last.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
   const state=await last.evaluate(el=>{
    const r=el.getBoundingClientRect(),a=document.querySelector('.floating-editor-actions').getBoundingClientRect();
    const scroll=el.closest('.bill-sheet-scroll'),bounds=scroll.getBoundingClientRect();
    return {visible:r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1,
     clear:r.bottom<=a.top+1||r.right<=a.left+1,
     hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),fits:scroll.scrollWidth<=scroll.clientWidth+2};
   });
   if(!Object.values(state).every(Boolean))throw Error(scenario+' last field is clipped '+JSON.stringify(state));
   await last.click();
   await last.fill(closing);
   await assertFits(scenario+' edit');
   const request=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/api/invoices/synthetic-bill'));
   await dock.getByRole('button',{name:'Save',exact:true}).click();
   const saved=await (await request).json();
   if(saved.snapshot.issuer.signOffText!==closing||saved.snapshot.template!==template)throw Error(scenario+' failed to save');
   await dock.getByRole('button',{name:'Preview PDF',exact:true}).click();
   await waitForPdf('.bill-pdf-preview');
   await page.locator('.bill-pdf-preview .textLayer').getByText(closing,{exact:true}).waitFor();
   await assertFits(scenario+' preview');
   const previewClear=await page.locator('.bill-pdf-preview .viewer-workspace').evaluate(el=>{
    el.scrollTop=el.scrollHeight;
    const paper=el.querySelector('.pdf-page').getBoundingClientRect(),dock=document.querySelector('.floating-editor-actions').getBoundingClientRect();
    return paper.bottom<=dock.top+2||paper.right<=dock.left+2;
   });
   if(!previewClear)throw Error(scenario+' PDF does not scroll clear of the dock');
   await dock.getByRole('button',{name:'Export',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Export PDF',exact:true});
   const downloaded=page.waitForEvent('download');
   await dialog.getByRole('button',{name:'Download PDF',exact:true}).click();
   const file=await (await downloaded).path();
   if(!(await extractedPdf(file)).replace(/\s+/g,' ').includes(closing))throw Error(scenario+' downloaded PDF lost the last field');
   await closeDialog();
   await dock.getByRole('button',{name:'Edit Bill',exact:true}).click();
   await panel.waitFor();
   if(await last.inputValue()!==closing)throw Error(scenario+' lost the closing line when returning to edit');
   console.log('Verified last field, Save, Preview PDF and Export for '+scenario);
  }
 }
 if(errors.length)throw Error(errors.join(' | '));
 await touch.detach();
 return;
}

if(process.argv.includes('--bill-preview-dock')){
 const touch=await context.newCDPSession(page);
 page.setDefaultNavigationTimeout(60000);
 invoice.snapshot.lineItems.push(...['second','third'].map(id=>model.lineItemSchema.parse({
  id,particular:'Short entry '+id,amount:'15.50'
 })));
 for(const [width,height] of (process.argv.includes('--short')?[[844,390]]:[[320,568],[375,812],[768,1024],[1280,800],[1440,900],[844,390]])){
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:width<=844,maxTouchPoints:1});
  await page.setViewportSize({width,height});
  await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
  const dock=page.getByRole('region',{name:'Bill actions'});
  const toggle=dock.getByRole('button',{name:'Preview PDF',exact:true});
  await toggle.waitFor();
  const checkDock=async()=> {
   const result=await dock.evaluate(el=>{
    const bar=el.getBoundingClientRect();
    const buttons=[...el.querySelectorAll('button')].map(button=>{
     const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     return {width:r.width,height:r.height,left:r.left,right:r.right,
      hit:button.contains(hit),target:hit?.tagName};
    });
    return {viewport:innerWidth,clearance:innerHeight-bar.bottom,buttons};
   });
   const fits=result.clearance>=95&&result.buttons.length===3&&result.buttons.every(button=>
    button.width>=44&&button.height>=44&&button.left>=0&&button.right<=result.viewport&&button.hit);
   if(!fits)throw Error('Dock clipped or too small at '+width+'x'+height+' '+JSON.stringify(result));
  };
  const checkPanel=async(selector,content)=>{
   const panel=page.locator(selector);
   const result=await panel.evaluate((el,content)=>{
    el.scrollTop=el.scrollHeight;
    const area=document.querySelector('.bill-editor-workspace').getBoundingClientRect();
    const dock=document.querySelector('.floating-editor-actions').getBoundingClientRect();
    const scroller=el.getBoundingClientRect(), last=el.querySelector(content).getBoundingClientRect();
    return {height:scroller.height,bottomGap:area.bottom-scroller.bottom,screenGap:innerHeight-scroller.bottom,
     dockClearsScrollbar:dock.right<=scroller.right-5||dock.left>=scroller.right,overflow:el.scrollWidth-el.clientWidth,
     clearsDock:last.bottom<=dock.top+2||last.right<=dock.left+2, chrome:[...document.querySelectorAll('.app-bar,.bill-editor-toolbar,.bill-editor-identity,.bill-editor-controls,.bill-format-tools,.bill-format-tools select,.bill-format-tools .complete-field-value,.bill-font-size,.bill-details-bar')].map(e=>[e.className,e.offsetWidth,e.offsetHeight])};
   },content);
   if(result.height<110||Math.abs(result.bottomGap)>6||result.screenGap>14||!result.dockClearsScrollbar||result.overflow>2||!result.clearsDock)
    throw Error(selector+' fails at '+width+'x'+height+' '+JSON.stringify(result));
  };
  await checkDock();
  if(await page.locator('.bill-editor-toolbar').getByRole('button',{name:/^Preview PDF$|^Edit Bill$/}).count())throw Error('Duplicate view toggle');
  if(await page.locator('.bill-sheet').getByRole('button',{name:'Show stamp',exact:true}).count())throw Error('Disabled stamp is visible');
  await checkPanel('.bill-sheet-scroll','.bill-sheet');
  const toolbar=page.getByRole('group',{name:'Bill toolbar'});
  const details=toolbar.getByRole('region',{name:'Bill details',exact:true});
  const detailsToggle=details.getByRole('button',{name:'Bill details',exact:true});
  const number=toolbar.getByRole('textbox',{name:'Document number',exact:true});
  const compact=width<=600||height<=570;
  if(compact){
   if(await detailsToggle.getAttribute('aria-expanded')!=='false'||await number.isVisible()
    ||await details.getByRole('button',{name:'Other details',exact:true}).isVisible())
    throw Error(width+'x'+height+' compact tracking fields did not start collapsed');
   await detailsToggle.click();
   if(!await details.getByLabel('Document number',{exact:true}).isVisible())throw Error('Compact Bill # is missing');
  }else if(await detailsToggle.count()||!await toolbar.locator('.bill-editor-heading').getByLabel('Document number',{exact:true}).isVisible()){
   throw Error(width+'x'+height+' desktop Bill # is missing beside the title');
  }
  const layout=await toolbar.evaluate((bar,{compact,width})=>{
   const title=bar.querySelector('h1'),number=bar.querySelector('.bill-number-field');
   const layout=bar.querySelector('.bill-layout-toggle'),details=bar.querySelector('.bill-details-bar');
   const a=layout.getBoundingClientRect(),d=details.getBoundingClientRect();
   const fits=el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;};
   return {number:compact||title.nextElementSibling===number,
    placement:layout.nextElementSibling===details&&details.parentElement.matches('.bill-editor-controls'),
    inline:compact||width<1440||(d.left>=a.right&&a.y>=d.y-1&&a.bottom<=d.bottom+1),
    inside:[title,number,layout,details].every(fits)};
  },{compact,width});
  if(!Object.values(layout).every(Boolean))throw Error(width+'x'+height+' invalid header placement '+JSON.stringify(layout));
  if(await page.locator('.bill-editor-workspace .bill-details-bar').count())throw Error('Tracking fields occupy a separate workspace row');
  for(const name of ['Editor zoom','Bill font']){
   const widthCheck=await toolbar.getByRole('combobox',{name,exact:true}).evaluate(el=>{
    const ctx=document.createElement('canvas').getContext('2d'),style=getComputedStyle(el);
    ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    const required=Math.max(...[...el.options].map(option=>ctx.measureText(option.textContent).width));
    const available=el.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)-19;
    return {fits:available>=required-1,available,required};
   });
   if(!widthCheck.fits)throw Error(width+'x'+height+' clipped '+name+' '+JSON.stringify(widthCheck));
  }
  for(const label of ['Issue date','Due date']){
   const date=details.getByLabel(label,{exact:true});
   await date.scrollIntoViewIfNeeded();
   const valid=await date.evaluate(el=>{
    const rect=el.getBoundingClientRect(),icon=el.parentElement.querySelector('.bill-date-icon');
    const display=el.parentElement.querySelector('.bill-date-placeholder')||el.parentElement.querySelector('.bill-date-display');
    const canvas=document.createElement('canvas').getContext('2d'),style=getComputedStyle(display);
    canvas.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    return rect.left>=0&&rect.right<=innerWidth&&rect.height>=(matchMedia('(pointer:coarse)').matches?44:38)
     &&icon.getBoundingClientRect().width>0&&getComputedStyle(icon).visibility==='visible'
     &&[display.textContent,'10 Dec 2026'].every(value=>canvas.measureText(value).width<=display.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)+1);
   });
   if(!valid)throw Error(width+'x'+height+' clipped '+label+' or its calendar icon');
  }
  await details.getByLabel('Issue date',{exact:true}).fill('2026-12-10');
  await details.getByRole('button',{name:'Other details',exact:true}).click();
  await page.getByRole('dialog',{name:'Other bill details',exact:true}).waitFor();
  await closeDialog();
  if(compact)await detailsToggle.click();
  const rows=page.locator('.bill-sheet tbody[data-entry]');
  const count=await rows.count();
  if(count!==3)throw Error('Expected three rows to check their action placement');
  for(let i=0;i<count;i++){
   const row=rows.nth(i),actions=row.locator('.bill-row-actions');
   await actions.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
   const position=await row.evaluate(el=>{
    const scroller=el.closest('.bill-sheet-scroll'),style=getComputedStyle(scroller);
    const panel=scroller.getBoundingClientRect(),dock=document.querySelector('.floating-editor-actions').getBoundingClientRect();
    const tools=el.querySelector('.bill-row-tools'),actions=tools.querySelector('.bill-row-actions');
    const rail=actions.getBoundingClientRect(),cells=el.querySelector('.bill-item-cells').getBoundingClientRect();
    const wide=scroller.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)>=980;
    return {
     placement:wide?getComputedStyle(tools).position==='absolute'&&rail.left>=cells.right-1&&Math.abs(rail.top-cells.top)<4
      :getComputedStyle(tools).position==='static'&&rail.top>=cells.bottom-1,
     fits:rail.left>=panel.left&&rail.right<=panel.right-1,
     clearsDock:rail.bottom<=dock.top||rail.right<=dock.left||rail.left>=dock.right||rail.top>=dock.bottom,
     buttons:[...actions.querySelectorAll('button')].every(button=>{
      const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return (wide||r.height>=44&&r.width>=44)&&(button.disabled||button.contains(hit));
     }),
    };
   });
   if(!Object.values(position).every(Boolean))throw Error(width+'x'+height+' incorrect actions on row '+(i+1)+' '+JSON.stringify(position));
  }
  await rows.last().getByRole('button',{name:'More for row 3',exact:true}).click();
  await page.getByRole('dialog',{name:'More for row 3',exact:true}).waitFor();
  await closeDialog();
  await assertFits('Bill header and row actions '+width+'x'+height);
  await toggle.click();
  await waitForPdf('.bill-pdf-preview');
  if(await page.getByRole('combobox',{name:'Preview zoom'}).inputValue()!=='width')throw Error('Preview did not open in Fit width');
  await checkDock();
  await checkPanel('.bill-pdf-preview .viewer-workspace','.pdf-page');
  await assertFits('Bill preview '+width+'x'+height);
  await dock.getByRole('button',{name:'Edit Bill',exact:true}).click();
  await page.locator('.bill-sheet-scroll').waitFor();
  console.log('Checked bill header, row actions, dock and full-height panels at '+width+'x'+height);
 }
 if(errors.length)throw Error(errors.join(' | '));
 await touch.detach();
 return;
}

if(process.argv.includes('--bill-layout-controls')){
 const touch=await context.newCDPSession(page);
 invoice.name='Sample bill layout';
 invoice.snapshot.metadata.notes='Layout note';
 invoice.snapshot.metadata.coverNote='Layout cover line';
 invoice.snapshot.metadata.sectionHeading='Layout entries';
 invoice.snapshot.issuer.designation='Advocate';
 invoice.snapshot.recipient={...invoice.snapshot.recipient,clientName:'Example Company',organization:'Example Company'};
 invoice.snapshot.lineItems=[model.lineItemSchema.parse({id:'layout-row',particular:'Sample services',amount:'2500'})];
 page.setDefaultTimeout(10000);
 const rect=async el=>el.evaluate(node=>node.getBoundingClientRect().toJSON());
 const button=name=>page.getByRole('button',{name,exact:true});
 let lastViewport;
 for(const viewport of [{width:320,height:568},{width:375,height:812},{width:768,height:1024},{width:1280,height:800},{width:1440,height:900},{width:844,height:390}]){
  lastViewport=viewport;
  const windowName=viewport.width+'x'+viewport.height;
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:viewport.width<=844,maxTouchPoints:1});
  await page.setViewportSize(viewport);
  await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
  const paper=page.locator('.bill-sheet'), sheet=page.locator('.bill-sheet-scroll'), details=page.locator('.bill-details-bar');
  await paper.waitFor();
  const toggle=details.locator('.bill-details-toggle');
  const compact=viewport.width<=600||viewport.height<=570;
  if(compact ? await toggle.getAttribute('aria-expanded')!=='false' : await toggle.count())
   throw Error(windowName+' Bill details opened in the wrong state');
  const toolbar=page.getByRole('group',{name:'Bill toolbar'});
  for(const name of ['Edit Layout','Undo','Redo','More options'])
   if(!await toolbar.getByRole('button',{name,exact:true}).isVisible())throw Error(windowName+' missing toolbar button '+name);
  const pin=await rect(details);
  await sheet.evaluate(el=>{el.scrollTop=400;});
  if(Math.abs((await rect(details)).top-pin.top)>1||await sheet.locator('.bill-details-bar').count())
   throw Error(windowName+' Bill details scrolls with the bill');
  if(compact)await toggle.click();
  const number=toolbar.getByRole('textbox',{name:'Document number',exact:true});
  await number.fill('LAYOUT-42');
  if(compact){
   await toggle.click();
   if(await number.isVisible())throw Error(windowName+' details did not collapse');
  }
  await button('More options').click();
  await page.getByRole('group',{name:'Customize & check'}).waitFor();
  await page.getByRole('group',{name:'Document actions'}).waitFor();
  for(const name of ['Style & Template','Page options','Logo & Stamp','Check Bill','Import','Status','History','Duplicate','Move to Trash']){
   const item=page.getByRole('menuitem',{name,exact:true});
   await item.scrollIntoViewIfNeeded();
   const box=await rect(item);
   if(box.height<44||box.left<0||box.right>viewport.width+1||box.top<0||box.bottom>viewport.height+1)
    throw Error(windowName+' clipped menu item '+name);
  }
  const check=page.getByRole('menuitem',{name:'Check Bill',exact:true});
  await check.click();
  await page.getByRole('dialog',{name:'Check Bill',exact:true}).waitFor();
  await closeDialog();
  const recipient=paper.getByRole('region',{name:'Recipient'});
  if(await recipient.getByRole('button').count()!==1)throw Error(windowName+' populated recipient still has a button row');
  if(viewport.width===320||viewport.width===1440){
   const editClient=recipient.getByRole('button',{name:'Edit client',exact:true});
   await editClient.click();
   if(await page.getByRole('menuitem',{name:'Save client',exact:true}).count())throw Error('Unchanged client offers Save client');
   await page.getByRole('menuitem',{name:'Switch saved client',exact:true}).click();
   const chooser=page.getByRole('dialog',{name:'Choose saved client',exact:true});
   await chooser.getByRole('searchbox').fill('Example');
   await chooser.getByRole('button',{name:'Example Company',exact:true}).click();
   await page.locator('.studio-toast').getByText('Saved client applied.',{exact:true}).waitFor();
   if(await paper.getByText('Saved client applied.',{exact:true}).count())throw Error('Client toast is inside the paper');
   await editClient.click();
   await page.getByRole('menuitem',{name:'Client details',exact:true}).click();
   await page.getByRole('dialog',{name:'Client details',exact:true}).getByLabel('Client mobile').fill(viewport.width===320?'12345':'67890');
   await closeDialog();
   await editClient.click();
   await page.getByRole('menuitem',{name:'Save client',exact:true}).click();
   await page.locator('.studio-toast').getByText('Client details saved on this device.',{exact:true}).waitFor();
   await editClient.click();
   if(await page.getByRole('menuitem',{name:'Save client',exact:true}).count())throw Error('Saved client still offers Save client');
   await page.keyboard.press('Escape');
  }
  await button('Edit Layout').click();
  const active=paper.locator('[data-layout-block=closing]');
  await active.getByRole('button',{name:'Position Signature and closing',exact:true}).click();
  await active.getByRole('group',{name:'Signature and closing position'}).getByRole('button',{name:'Right',exact:true}).click();
  const sign=paper.locator('[data-layout-block=signOff]');
  if(await sign.getAttribute('data-layout-align')!=='left')throw Error(windowName+' closing alignment is missing');
  const cover=paper.locator('[data-layout-block=cover]');
  const heading=paper.locator('[data-layout-block=section]');
  await cover.getByRole('button',{name:'Position Cover note',exact:true}).click();
  const coverControls=cover.getByRole('group',{name:'Cover note position'});
  await coverControls.getByRole('button',{name:'Down',exact:true}).click();
  if(!await heading.evaluate((el,selector)=>el.compareDocumentPosition(document.querySelector(selector))&Node.DOCUMENT_POSITION_FOLLOWING,
   '.bill-sheet [data-layout-block=cover]'))throw Error(windowName+' cover was not reordered');
  const signature=paper.locator('[data-layout-block=signature]');
  const handle=signature.getByRole('button',{name:'Position Signature',exact:true});
  await handle.click();
  await signature.getByRole('group',{name:'Signature position'}).getByRole('button',{name:'Left',exact:true}).click();
  if(await signature.getAttribute('data-layout-align')!=='left')throw Error(windowName+' signature placement was not applied');
  if(viewport.width===1440){
   await button('Undo').click();
   if(await signature.getAttribute('data-layout-align')!=='right')throw Error('Undo did not restore inherited signature alignment');
   await button('Redo').click();
   if(await signature.getAttribute('data-layout-align')!=='left')throw Error('Redo did not reapply signature placement');
   // Start from a visible handle. A horizontal pointer drag snaps the text onto the right lane.
   const noteHandle=paper.getByRole('button',{name:'Position Notes',exact:true});
   await noteHandle.evaluate(el=>el.scrollIntoView({block:'center'}));
   const start=await rect(noteHandle), bounds=await rect(paper);
   await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
   await page.mouse.down();
   await page.mouse.move(bounds.x+bounds.width*.8,start.y+start.height/2,{steps:12});
   await page.mouse.up();
   if(await paper.locator('[data-layout-block=notes]').getAttribute('data-layout-align')!=='right')
    throw Error('Pointer drag did not snap Notes to the right');
  }
  await button('Done').click();
  if(await paper.getByRole('button',{name:/^Position /}).count())throw Error(windowName+' layout controls stayed visible');
  const fit=await sheet.evaluate(el=>({h:el.clientHeight,w:el.clientWidth,scroll:el.scrollWidth,
   chrome:[...document.querySelectorAll('.workspace-content > *,main.editor > *,.bill-editor-workspace > *')].map(item=>[item.className,item.offsetTop,item.offsetHeight])}));
  if(fit.h<80||fit.scroll>fit.w+1)throw Error(windowName+' bill workspace has insufficient space '+JSON.stringify(fit));
  await assertFits(windowName+' editor');
  await button('Preview PDF').click();
  await waitForPdf('.bill-pdf-preview');
  const layer=page.locator('.bill-pdf-preview .textLayer');
  const signOff=layer.getByText('Thank you.',{exact:true});
  await signOff.waitFor();
  const coverBox=await rect(layer.getByText('Layout cover line',{exact:true}));
  const sectionBox=await rect(layer.getByText('Layout entries',{exact:true}));
  const signBox=await rect(signOff);
  const to=await rect(layer.getByText('To,',{exact:true}));
  if(!(coverBox.top>sectionBox.top&&Math.abs(coverBox.x-to.x)<=1&&Math.abs(signBox.x-to.x)<=1))
   throw Error(windowName+' PDF layout differs from editor');
  if(await page.getByText(/Blank PDF pages:/).count())throw Error(windowName+' has a blank page');
  const dock=await rect(page.locator('.floating-editor-actions')), workspace=await rect(page.locator('.viewer-workspace'));
  if(workspace.height<48||!(workspace.right<=dock.left+1||await page.locator('.viewer-workspace').evaluate(el=>parseFloat(getComputedStyle(el).scrollPaddingBlockEnd)>=el.getBoundingClientRect().bottom-document.querySelector('.floating-editor-actions').getBoundingClientRect().top)))throw Error(windowName+' preview collides with Save and Export');
  await assertFits(windowName+' preview');
  await button('Save').click();
  await page.getByText('Changes saved.',{exact:true}).waitFor();
  if(!layoutSave||Object.hasOwn(layoutSave.draft.snapshot.design,'blockLayouts')||
    layoutSave.draft.snapshot.design.signaturePlacement!=='left')throw Error(windowName+' layout wire gate or image placement failed');
  if(viewport.width===1440){
   await button('Export').click();
   await page.getByRole('dialog',{name:'Export PDF',exact:true}).waitFor();
   const downloadEvent=page.waitForEvent('download');
   await page.getByRole('button',{name:'Download PDF',exact:true}).click();
   const download=await downloadEvent;
   const exported=await extractedPdf(await download.path());
   if(!/Layout entries[\s\S]*Layout cover line/.test(exported)||!exported.includes('Thank you.'))
    throw Error('Downloaded PDF did not retain the edited order and closing line');
   await closeDialog();
  }
  await page.reload({waitUntil:'domcontentloaded'});
  const saved=paper.locator('[data-layout-block=closing]');
  await saved.waitFor();
  if(await saved.getAttribute('data-layout-align')!=='right')throw Error(windowName+' saved local layout did not reopen');
  await button('Edit Layout').click();
  await button('More options').click();
  await page.getByRole('menuitem',{name:'Reset layout',exact:true}).click();
  if(await saved.getAttribute('data-layout-align'))throw Error(windowName+' reset did not restore the template layout');
  await page.keyboard.press('Control+s');
  await page.getByText('Changes saved.',{exact:true}).waitFor();
  console.log('Checked unified toolbar, pinned details, client controls, layout and preview at '+windowName);
 }
 invoice.snapshot.recipient=model.recipientSchema.parse({});
 await page.reload({waitUntil:'domcontentloaded'});
 const empty=page.locator('.bill-sheet .bill-recipient');
 await empty.getByRole('button',{name:'Choose saved client',exact:true}).waitFor();
 if(await empty.getByRole('button').count()!==1)throw Error('Blank recipient offers more than the quick pick');
 if(errors.length)throw Error(errors.join(' | '));
 await touch.detach();
 return;
}

if(process.argv.includes('--editor-templates-mobile')){
 await context.addInitScript(()=>localStorage.removeItem('invoice-ledger:draft:synthetic-user:synthetic-bill'));
 const touch=await context.newCDPSession(page);
 await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 page.setDefaultTimeout(10000);
 invoice.snapshot.recipient={...invoice.snapshot.recipient,clientName:'Example Company',organization:'Example Company'};
 invoice.snapshot.lineItems=[model.lineItemSchema.parse({id:'mobile-test-row',particular:'Sample services',amount:'2500'})];
 invoice.snapshot.metadata={...invoice.snapshot.metadata,documentKind:'invoice',documentType:'invoice',invoiceNumber:'MOBILE-42',number:'MOBILE-42'};
 async function controlFits(control,description,{touchTarget=false}={}){
  await control.scrollIntoViewIfNeeded();
  const state=await control.evaluate(el=>{
   const box=el.getBoundingClientRect(),dock=document.querySelector('.floating-editor-actions').getBoundingClientRect();
   const clip=el.closest('.bill-sheet-scroll')?.getBoundingClientRect();
   const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   return {width:box.width,height:box.height,inside:box.left>=0&&box.right<=innerWidth+1
    &&box.top>=0&&box.bottom<=innerHeight+1&&(!clip||box.left>=clip.left-1&&box.right<=clip.right+1&&box.top>=clip.top-1&&box.bottom<=clip.bottom+1),
    clear:!!el.closest('.floating-editor-actions')||box.bottom<=dock.top+1||box.right<=dock.left+1||box.top>=dock.bottom-1||box.left>=dock.right-1,
    hit:el.contains(hit),box:box.toJSON(),dock:dock.toJSON(),clip:clip?.toJSON(),
    workspace:document.querySelector('.bill-editor-workspace').getBoundingClientRect().toJSON(),
    padding:getComputedStyle(document.querySelector('.bill-editor-workspace')).paddingBlockEnd,
    chrome:[...document.querySelectorAll('.workspace-content > *, .editor-heading > *, .bill-editor-toolbar > *')].map(el=>[el.className,el.offsetTop,el.offsetHeight])};
  });
  if(!state.inside||!state.clear||!state.hit||(touchTarget&&state.height<44))
   throw Error(description+' is clipped or obscured: '+JSON.stringify(state));
 }
 for(const viewport of [{width:320,height:568},{width:320,height:852},{width:844,height:390}]){
  await page.setViewportSize(viewport);
  for(const template of model.templateIds.filter(value=>value!=='advocate-expense-bill')){
   invoice.snapshot.template=template;
   const label=template+' '+viewport.width+'x'+viewport.height;
   await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
   const paper=page.locator('.bill-sheet[data-template="'+template+'"]');
   await paper.getByRole('heading',{name:'Bill to',exact:true}).waitFor();
   const edit=name=>paper.getByRole('textbox',{name,exact:true});
   const button=name=>paper.getByRole('button',{name,exact:true});
   const addColumn=button('Add column');
   await controlFits(addColumn,label+' Add column',{touchTarget:true});
   await addColumn.click();
   const columnName=edit('Column name'),add=button('Add');
   await controlFits(columnName,label+' column name',{touchTarget:true});
   await columnName.fill('Case file');
   await controlFits(add,label+' Add confirmation',{touchTarget:true});
   await add.click();
   await edit('Case file').fill('File 42');
   for(const [name,value] of [['Notes','Template notes'],['Terms','Template terms'],['Bank details','Template bank account']]){
    if(await edit(name).count())throw Error(label+' has an empty '+name+' field on the page');
    const toggle=button('Add '+name);
    await controlFits(toggle,label+' '+name+' toggle',{touchTarget:true});
    await toggle.click();
    await controlFits(edit(name),label+' '+name+' editor',{touchTarget:true});
    await edit(name).fill(value);
   }
   const signOff=edit('Sign-off');
   await controlFits(signOff,label+' closing line',{touchTarget:true});
   if(await signOff.inputValue()!=='Thank you.'||await paper.getByText('Sign-off',{exact:true}).count())
    throw Error(label+' closing line display is incorrect');
   await signOff.fill('Thank you for your business.');
   const horizontal=await page.locator('.bill-sheet-scroll').evaluate(el=>el.scrollWidth>el.clientWidth+1);
   if(horizontal)throw Error(label+' document scrolls horizontally');
   await assertFits(label+' inline editor');
   const previewButton=page.getByRole('button',{name:'Preview PDF',exact:true});
   await controlFits(previewButton,label+' Preview PDF',{touchTarget:true});
   await previewButton.click();
   await waitForPdf('.bill-pdf-preview');
   const pdfText=page.locator('.bill-pdf-preview .textLayer');
   for(const text of ['File 42','Template notes','Terms:','Template terms','Bank Details:','Template bank account','Thank you for your business.'])
    await pdfText.getByText(text,{exact:true}).waitFor({timeout:8000});
   if(await page.getByText(/Blank PDF pages:/).count())throw Error(label+' preview has blank pages');
   const clear=await page.locator('.bill-pdf-preview').evaluate(el=>{
    const workspace=el.querySelector('.viewer-workspace'),dock=document.querySelector('.floating-editor-actions').getBoundingClientRect();
    const view=workspace.getBoundingClientRect();
    const actions=[...document.querySelectorAll('.floating-editor-actions button')];
    return actions.length===3&&actions.every(control=>{
      const box=control.getBoundingClientRect();
      const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      return box.top>=0&&box.bottom<=innerHeight+1&&control.contains(hit);
    })&&workspace.clientHeight>=48&&(view.right<=dock.left+1||parseFloat(getComputedStyle(workspace).scrollPaddingBlockEnd)>=view.bottom-dock.top)
      &&[...el.querySelectorAll('.viewer-bar button,.viewer-bar select')].every(control=>{
        const box=control.getBoundingClientRect();
        return box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1;
      });
   });
   if(!clear)throw Error(label+' preview or controls are clipped by the dock');
   await assertFits(label+' PDF preview');
   console.log('Checked Add column, Optional sections and PDF preview for '+label);
  }
 }
 await touch.detach();
 if(errors.length)throw Error(errors.join(' | '));
 return;
}

if(process.argv.includes('--editor-templates')){
 previewTheme='dark';
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'domcontentloaded'});
 const paper=page.locator('.bill-sheet');
 await paper.waitFor();
 const {AxeBuilder}=require('@axe-core/playwright');
 async function checkEditorContrast(){
  const result=await new AxeBuilder({page}).include('.bill-editor-toolbar').include('.bill-sheet').withRules(['color-contrast']).analyze();
  if(result.violations.length)throw Error('Bill editor contrast: '+JSON.stringify(result.violations.flatMap(item=>item.nodes.map(node=>node.target))));
 }
 await checkEditorContrast();
 for(const [template,title] of [['classic-tax','Tax Invoice'],['modern-saas','Invoice'],['minimalist','Invoice'],['compact-freelance','Invoice'],['detailed-ledger','Itemized Invoice']]){
  await page.getByRole('button',{name:'More options',exact:true}).click();
  await page.getByRole('menuitem',{name:'Style & Template',exact:true}).click();
  const style=page.getByRole('dialog',{name:'Style & Template',exact:true});
  await style.getByRole('combobox',{name:'Template',exact:true}).selectOption(template);
  await style.getByRole('combobox',{name:'Bill or invoice',exact:true}).selectOption('invoice');
  await closeDialog();
  await paper.getByRole('heading',{name:title,exact:true}).waitFor();
  await paper.getByRole('heading',{name:'Bill to',exact:true}).waitFor();
  await page.locator('.bill-details-bar').getByLabel('Issue date',{exact:true}).fill('2026-12-24');
  await page.locator('.bill-editor-heading').getByLabel('Document number',{exact:true}).fill('INVOICE-42');
  await paper.getByLabel('Cover note',{exact:true}).fill('Template PDF sample');
  await assertFits(template+' editor');
  if(template==='modern-saas')await checkEditorContrast();
  await page.getByRole('button',{name:'Preview PDF',exact:true}).click();
  await waitForPdf('.preview-panel');
  const text=page.locator('.preview-panel .textLayer');
  for(const value of [title,'Bill to','INVOICE-42','Template PDF sample'])await text.getByText(value,{exact:true}).waitFor({timeout:7000});
  if(await page.getByText(/Blank PDF pages:/).count())throw Error('Blank page in '+template);
  await assertFits(template+' preview');
  await page.getByRole('button',{name:'Edit Bill',exact:true}).click();
  console.log('Matched bill editor and PDF for '+template);
 }
 if(errors.length)throw Error(errors.join(' | '));
 return;
}
if(process.argv.includes('--preview')){for(const width of [320,1440]){await page.setViewportSize({width,height:900});await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'networkidle'});await page.locator('#workspace-pane-tab-preview').waitFor();const tab=page.getByRole('button',{name:'Preview PDF',exact:true});if(await tab.isVisible())await tab.click();await waitForPdf('.preview-panel');await assertFits('Final preview toolbar '+width);if(await page.locator('.viewer-bar .complete-field-value').count())throw Error('Zoom value duplicated');const fits=await page.locator('.viewer-controls').evaluateAll(nodes=>nodes.every(el=>{const p=el.closest('.viewer'),r=el.getBoundingClientRect(),b=p.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1;}));if(!fits)throw Error('Preview controls overflow');}console.log('Final PDF preview controls fit at 320 and 1440');return;}
if(process.argv.includes('--fields')){for(const width of [320,1440]){await page.setViewportSize({width,height:900});await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'networkidle'});const name=page.getByRole('textbox',{name:'Document name',exact:true});await name.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('textarea[name],textarea[aria-label="Document name"]')].some(el=>el.value.startsWith('Monthly professional services')&&el.clientHeight>=el.scrollHeight-2));const field=page.getByRole('textbox',{name:'Particular',exact:true}).first();await field.fill('Long professional services description and retained correspondence. '.repeat(8));await page.waitForFunction(()=>[...document.querySelectorAll('textarea')].some(el=>el.value.startsWith('Long professional')&&el.clientHeight>=el.scrollHeight-2));await assertFits('Full field values '+width);await screenshot('readable-fields-'+width);}if(await page.locator('.viewer-bar .complete-field-value').count())throw Error('Preview toolbar duplicated a readable zoom value');console.log('Full long input and textarea values remain visible at 320 and 1440');return;}
if(process.argv.includes('--account-layout')){
 for(const viewport of [{width:1440,height:900},{width:375,height:852},{width:844,height:390}]){
  await page.setViewportSize(viewport);await page.goto(base+'/dashboard',{waitUntil:'networkidle'});await page.locator('main.page').waitFor();
  if(viewport.width<=900){await page.getByRole('button',{name:'Open navigation menu'}).click();await page.getByRole('dialog',{name:'Navigation menu'}).getByRole('button',{name:'My account',exact:true}).click();}else{await page.getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My account',exact:true}).click();}
  const dialog=page.getByRole('dialog',{name:'My account',exact:true});await dialog.waitFor();await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,250)));
  const before=await dialog.boundingBox();await page.evaluate(()=>{const f=document.createElement('iframe');f.id='nl-badge-frame';f.style.cssText='position:fixed;bottom:0;right:0;width:216px;height:92px;z-index:2147483645';document.body.append(f);});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const after=await dialog.boundingBox();if(after.y<0||after.y+after.height>viewport.height||Math.abs(before.y-after.y)>1)throw Error('Account modal clipped or moved '+viewport.width+' '+JSON.stringify(after));await assertFits('Account layout');await screenshot('shell-account-'+viewport.width);await page.getByRole('button',{name:'Close',exact:true}).last().click();console.log('Account modal fits normal/badge viewport '+viewport.width+'x'+viewport.height);
 }
 return;
}
if(process.argv.includes('--shell-audit')||process.argv.includes('--shell-tail')){
 const badge=async(target=page)=>{await target.evaluate(()=>{const f=document.createElement('iframe');f.id='nl-badge-frame';f.title='Powered by Netlify';f.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(f);});await target.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
 const settled=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const shell=async(label)=>{await settled();await assertFits(label);const result=await page.evaluate(()=>{const w=document.querySelector('.workspace-content').getBoundingClientRect(),s=document.querySelector('.app-sidebar'),sidebar=s.getBoundingClientRect(),footer=document.querySelector('.site-footer'),f=footer.getBoundingClientRect(),header=document.querySelector('.app-bar').getBoundingClientRect(),main=document.querySelector('main.page').getBoundingClientRect();return{full:Math.abs(w.height-innerHeight)<1&&Math.abs(w.bottom-innerHeight)<1,sidebar:!s.getClientRects().length||Math.abs(sidebar.bottom-innerHeight)<1,footer:!footer.getClientRects().length||Math.abs(f.bottom-innerHeight)<1,header:main.top>=header.bottom-1};});if(Object.values(result).some(v=>!v))throw Error(label+' shell '+JSON.stringify(result));};
 const modal=async(label)=>{const d=page.locator('dialog[open]').last();await d.waitFor();await page.evaluate(()=>document.getElementById('nl-badge-frame')?.remove());await settled();const normal=await d.boundingBox();await page.evaluate(()=>{const f=document.createElement('iframe');f.id='nl-badge-frame';f.title='Powered by Netlify';f.style.cssText='position:fixed;bottom:0;right:0;width:216px;height:92px;z-index:2147483645';document.body.append(f);});await settled();const branded=await d.boundingBox();if(normal.y<0||normal.y+normal.height>await page.evaluate(()=>innerHeight)+1||Math.abs(normal.y-branded.y)>1||Math.abs(normal.height-branded.height)>1)throw Error(label+' shifted or clipped dialog');await assertFits(label);await screenshot('shell-dialog-'+label.replace(/[^a-z0-9]/gi,'-')+'-'+await page.evaluate(()=>innerWidth));await closeDialog();};
 for(const viewport of [{width:1440,height:900},{width:1280,height:900},{width:768,height:1024},{width:375,height:852},{width:844,height:390}].filter(v=>(!process.argv.includes('--shell-tail')||[1440,768,375,844].includes(v.width))&&(!process.argv.includes('--landscape-only')||v.width===844))){
  await page.setViewportSize(viewport);
  for(const route of ['/dashboard','/invoices/synthetic-bill','/cases','/recoveries','/reports'].filter(r=>!process.argv.includes('--shell-tail')||['/invoices/synthetic-bill','/cases','/recoveries'].includes(r))){
   await page.goto(base+route,{waitUntil:'networkidle'});await page.locator('main.page').waitFor();
   if(route==='/cases'||route==='/recoveries'){await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption(cases.allClients);await page.locator('.case-table tbody tr,.recovery-table tbody tr,.case-mobile-cards li,.recovery-mobile-cards li').first().waitFor({state:'attached'});}
   if(route.startsWith('/invoices')){await page.locator('#workspace-pane-tab-preview').waitFor();const preview=page.getByRole('button',{name:'Preview PDF',exact:true});if(await preview.isVisible())await preview.click();await waitForPdf('.preview-panel');}
   await shell('normal '+route+' '+viewport.width);await screenshot('shell-normal-'+route.split('/')[1]+'-'+viewport.width);
   await badge();await shell('badge '+route+' '+viewport.width);if(route.startsWith('/invoices')){const clear=await page.locator('.viewer-bar button,.viewer-bar select').evaluateAll(els=>els.filter(el=>el.getClientRects().length&&!el.disabled).every(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));if(!clear)throw Error('PDF toolbar covered by floating actions '+viewport.width);}await screenshot('shell-badge-'+route.split('/')[1]+'-'+viewport.width);
   const actions=page.locator('.floating-editor-actions,.floating-register-actions');if(await actions.count()){const safe=await actions.evaluate(el=>{const r=el.getBoundingClientRect(),b=document.getElementById('nl-badge-frame').getBoundingClientRect();return getComputedStyle(el).position==='fixed'&&r.left>=0&&r.right<=innerWidth&&r.bottom<b.top-2&&r.width<innerWidth-16&&[...el.querySelectorAll('button')].every(btn=>{const p=btn.getBoundingClientRect();return p.height>=44&&btn.contains(document.elementFromPoint(p.x+p.width/2,p.y+p.height/2));});});if(!safe)throw Error('Corner action collision '+route+' '+viewport.width);}
   await page.locator('main.page').evaluate(el=>el.scrollTop=el.scrollHeight);await settled();
   if(process.argv.includes('--shell-tail')){
    if(route.startsWith('/invoices')){const tab=page.getByRole('button',{name:'Edit Bill',exact:true});if(await tab.isVisible())await tab.click();await page.locator('.bill-sheet-scroll').evaluate(el=>el.scrollTop=el.scrollHeight);await page.locator('.bill-sheet-scroll input,.bill-sheet-scroll textarea,.bill-sheet-scroll select,.bill-sheet-scroll button').locator('visible=true').last().scrollIntoViewIfNeeded();}
    else {await page.locator('.case-table-scroll,.recovery-table-scroll').evaluateAll(els=>els.forEach(el=>{el.scrollTop=el.scrollHeight;el.scrollLeft=el.scrollWidth;}));await page.locator('main.page').evaluate(el=>el.scrollTop=el.scrollHeight);}
    if(route.startsWith('/invoices')){const fields=page.locator('.bill-sheet-scroll input,.bill-sheet-scroll textarea,.bill-sheet-scroll select,.bill-sheet-scroll button').locator('visible=true');const count=await fields.count();for(let n=Math.max(0,count-3);n<count;n++){const field=fields.nth(n);await field.scrollIntoViewIfNeeded();await settled();const clear=await field.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});if(!clear)throw Error('Final bill field covered by corner chrome '+viewport.width+' field '+n);} }
    await settled();const last=await page.evaluate(()=>{const selector=document.querySelector('.bill-sheet-scroll')?'.bill-sheet-scroll input,.bill-sheet-scroll textarea,.bill-sheet-scroll select,.bill-sheet-scroll button':'.case-mobile-cards li:last-child button,.recovery-mobile-cards li:last-child button,.case-table tbody tr:last-child button,.recovery-table tbody tr:last-child button';const controls=[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length),el=controls.at(-1),r=el?.getBoundingClientRect(),a=document.querySelector('.floating-editor-actions,.floating-register-actions').getBoundingClientRect();if(!r)return false;const overlap=r.right>a.left&&r.left<a.right;return r.top>=0&&r.bottom<=innerHeight&&(!overlap||r.bottom<a.top-4)&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});if(!last)throw Error('Final control trapped behind floating actions '+route+' '+viewport.width);
    await screenshot('shell-tail-'+route.split('/')[1]+'-'+viewport.width);
   }
   if(route==='/reports'){const download=page.getByRole('button',{name:'Download Client Summary PDF',exact:true});await download.scrollIntoViewIfNeeded();const free=await download.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});if(!free)throw Error('Report download covered by badge '+viewport.width);}
   if(!process.argv.includes('--shell-tail')&&(viewport.width===1440||viewport.width===375)&&route==='/dashboard'){
    await page.getByRole('button',{name:'Trash',exact:true}).click();await modal('Trash');await page.getByRole('button',{name:'New invoice / bill',exact:true}).click();await modal('New bill');
    for(const action of ['backup','clients']){await page.goto(base+'/dashboard?action='+action,{waitUntil:'networkidle'});await modal(action);}
    if(viewport.width===375){await page.getByRole('button',{name:'Open navigation menu'}).click();await page.getByRole('button',{name:'My Default Profile',exact:true}).click();}else{await page.getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My Default Profile',exact:true}).click();}await modal('Default profile');
   }
   if(!process.argv.includes('--shell-tail')&&(viewport.width===1440||viewport.width===375)&&route.startsWith('/invoices')){
    const editor=page.getByRole('button',{name:'Edit Bill',exact:true});if(await editor.isVisible())await editor.click();for(const name of ['Import','Status','History','Export']){await page.getByRole('button',{name,exact:true}).click();await modal(name);}
   }
   if(!process.argv.includes('--shell-tail')&&(viewport.width===1440||viewport.width===375)&&(route==='/cases'||route==='/recoveries')){
    await page.getByRole('button',{name:route==='/cases'?'New petition':'New recovery',exact:true}).click();await modal(route.slice(1)+' form');
    const more=page.getByRole('button',{name:route==='/cases'?'More petition actions':'More recovery actions',exact:true});if(await more.isVisible())await more.click();await page.getByRole('button',{name:route==='/cases'?'Petition backups':'Recovery backups',exact:true}).last().click();await modal(route.slice(1)+' backup');
    await page.getByRole('button',{name:'Print register',exact:true}).click();await page.getByRole('button',{name:'Preview PDF',exact:true}).click();await waitForPdf('.register-pdf-dialog');await modal(route.slice(1)+' PDF');
   }
   console.log('Full-height normal/badge shell passed '+route+' '+viewport.width+'x'+viewport.height);
  }
  if(viewport.width<=900){await page.getByRole('button',{name:'Open navigation menu'}).click();await page.getByRole('dialog',{name:'Navigation menu'}).waitFor();await assertFits('Navigation '+viewport.width);await page.keyboard.press('Escape');await page.getByRole('dialog',{name:'Navigation menu'}).waitFor({state:'detached'});}
 }
 if(process.argv.includes('--shell-tail')){console.log('Final form and register controls scroll clear of floating pills');return;}
 const anonymous=await browser.newContext();await anonymous.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());const login=await anonymous.newPage();
 for(const viewport of [{width:1440,height:900},{width:1280,height:900},{width:768,height:1024},{width:375,height:852},{width:844,height:390}]){await login.setViewportSize(viewport);await login.goto(base,{waitUntil:'networkidle'});await login.getByRole('heading',{name:'Sign in to your workspace',exact:true}).waitFor();const before=await login.locator('.entry').boundingBox();await badge(login);const after=await login.locator('.entry').boundingBox();if(Math.abs(before.height-after.height)>1||after.height<viewport.height||await login.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Auth shell shrank for badge');await login.screenshot({path:path.join(output,'shell-auth-'+viewport.width+'.png')});}
 await anonymous.close();if(errors.length)throw Error(errors.join(' | '));console.log('All requested shell, auth, modal and corner-action checks passed');return;
}
if(process.argv.includes('--reports-scroll')){
 for(const viewport of [{width:1920,height:1000},{width:1440,height:900},{width:1024,height:768},{width:768,height:1024},{width:393,height:852},{width:320,height:852},{width:844,height:390}].filter(v=>!process.argv.includes('--compact-only')||[768,844].includes(v.width))){
  await page.setViewportSize(viewport);await page.goto(base+'/reports',{waitUntil:'networkidle'});await page.getByRole('region',{name:'Client setup',exact:true}).waitFor();await page.evaluate(()=>{const marker=document.createElement('script');marker.dataset.nfVariant='public';document.head.append(marker);});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const clients=page.locator('.report-client-step select');await clients.locator('option').filter({hasNotText:'Select a client...'}).first().waitFor({state:'attached',timeout:10000}).catch(async error=>{console.log('Report diagnostics',await page.evaluate(()=>({url:location.pathname,select:document.querySelector('.report-client-step select')?.outerHTML,preview:document.querySelector('.report-preview-content')?.textContent,body:document.querySelector('main')?.textContent?.slice(0,1000)})),errors);throw error;});const values=await clients.locator('option').evaluateAll(options=>options.map(o=>o.value).filter(Boolean));await clients.selectOption(values[0]);
  await page.getByRole('region',{name:'Client-safe report preview',exact:true}).waitFor();await page.getByText('Change the period label',{exact:true}).click();
  const readable=await page.locator('.report-options-step .report-section-card strong').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().width>=80));if(!readable)throw Error('Report option text is squeezed '+viewport.width);
  const split=await page.locator('.client-reports').evaluate(el=>getComputedStyle(el).overflowY==='hidden');
  if(split){const geometry=await page.evaluate(()=>{const p=document.querySelector('.report-preview-panel').getBoundingClientRect(),c=document.querySelector('.report-client-step').getBoundingClientRect(),d=document.querySelector('.report-download').getBoundingClientRect(),w=document.querySelector('.workspace-content').getBoundingClientRect();return{aligned:Math.abs(p.top-c.top)<2,download:d.bottom<=w.bottom+1};});if(!geometry.aligned||!geometry.download)throw Error('Report panes or download row do not fit');}
  for(const selector of ['.report-client-step .report-section-scroll','.report-options-step .report-section-scroll','.report-preview-content']){
   const body=page.locator(selector);await body.scrollIntoViewIfNeeded();
   const before=await body.evaluate(el=>{const parent=el.closest('.report-step');return {heading:parent.firstElementChild.getBoundingClientRect().top,page:document.querySelector('.client-reports').scrollTop,overflow:getComputedStyle(el).overflowY,height:el.clientHeight,scroll:el.scrollHeight};});
   if(before.height<80||before.overflow!=='auto')throw Error('Report section has no usable scroll area '+selector+' '+viewport.width+' '+JSON.stringify(before));
   await body.evaluate(el=>el.scrollTop=el.scrollHeight);const after=await body.evaluate(el=>({heading:el.closest('.report-step').firstElementChild.getBoundingClientRect().top,page:document.querySelector('.client-reports').scrollTop,scroll:el.scrollTop}));
   if(Math.abs(after.heading-before.heading)>1||after.page!==before.page||(before.scroll>before.height+2&&after.scroll<=0))throw Error('Scrolling moved another report section '+selector);
   await body.evaluate(el=>el.scrollTop=0);
  }
  const download=page.getByRole('button',{name:'Download Client Summary PDF',exact:true});await download.scrollIntoViewIfNeeded();if(!await download.isEnabled())throw Error('Report download unavailable');
  await assertFits('Client Reports scroll '+viewport.width);await page.locator('.client-reports').evaluate(el=>el.scrollTop=0);await screenshot('report-scroll-'+viewport.width);
  if(viewport.width===1440){await page.getByRole('tab',{name:'PDF file',exact:true}).click();await waitForPdf('.report-preview-panel');await assertFits('Scrollable report PDF');}
  console.log('Independent report sections and reachable download passed '+viewport.width+'x'+viewport.height);
 }
 if(errors.length)throw Error(errors.join(' | '));return;
}
if(process.argv.includes('--badge-fixed')){
 for(const viewport of [{width:320,height:852},{width:393,height:852},{width:768,height:1024},{width:1024,height:768},{width:1920,height:1000},{width:844,height:390}]){
  await page.setViewportSize(viewport);
  for(const route of ['/invoices/synthetic-bill','/cases','/recoveries']){
   await page.goto(base+route,{waitUntil:'networkidle'});await page.locator('.workspace-content').waitFor();
   await page.evaluate(()=>{const marker=document.createElement('script');marker.dataset.nfVariant='public';document.head.append(marker);});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const actions=page.locator('.floating-editor-actions,.floating-register-actions');await actions.waitFor();
   const verify=async()=>{await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const result=await actions.evaluate(el=>{const r=el.getBoundingClientRect(),frame=document.getElementById('nl-badge-frame'),top=frame?frame.getBoundingClientRect().top:innerHeight-72;return {fixed:getComputedStyle(el).position==='fixed',clear:r.bottom<=top-2,left:r.left>=0,right:r.right<=innerWidth,top:r.top>=0,clickable:[...el.querySelectorAll('button')].filter(b=>!b.disabled).every(b=>{const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit&&b.contains(hit);})};});if(Object.values(result).some(v=>!v))throw Error('Badge action protection failed '+route+' '+JSON.stringify(viewport)+' '+JSON.stringify(result));};
   await verify();
   await page.evaluate(()=>{const f=document.createElement('iframe');f.id='nl-badge-frame';f.title='Powered by Netlify';f.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(f);});await verify();
   await page.evaluate(()=>document.getElementById('nl-badge-frame').style.height='64px');await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await verify();
   await page.evaluate(()=>document.getElementById('nl-badge-frame').remove());await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await verify();
   if(route.startsWith('/invoices'))await screenshot('fixed-above-netlify-'+viewport.width);
  }
  console.log('Fixed clickable actions above badge passed '+viewport.width+'x'+viewport.height);
 }
 return;
}
if (process.argv.includes('--bill-cards')) {
 for (const [width, height, theme] of [
  [320,852,'light'], [375,852,'dark'], [430,932,'system'], [768,1024,'light'],
  [844,390,'dark'], [1024,768,'system'], [1280,900,'dark'], [1440,900,'light'],
 ]) {
  previewTheme=theme;
  await page.setViewportSize({width,height});
  await page.goto(base+'/dashboard',{waitUntil:'networkidle'});
  const card=page.locator('.document-card').first();
  await card.getByText('INR 48,200.00',{exact:true}).waitFor();
  const company=page.getByRole('combobox',{name:/^Company/});
  await company.selectOption({label:petition.clientName});
  const summary=page.getByRole('region',{name:'Document overview'});
  const summaryFailures=await summary.evaluate(el=>[...el.querySelectorAll('button')].some(control=>
    control.getBoundingClientRect().height<44 || control.scrollWidth>control.clientWidth+1));
  if(summaryFailures) throw Error('Bill overview is undersized or clipped '+width);
  await summary.getByText('Unpaid',{exact:true}).waitFor();
  await summary.getByText('Paid',{exact:true}).waitFor();
  for (const view of ['Grid','List']) {
   const layoutButton=page.getByRole('button',{name:view+' view',exact:true});
   if (await layoutButton.getAttribute('aria-pressed')!=='true') {
    await layoutButton.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await layoutButton.click();
   }
   await page.locator('.document-cards.'+view.toLowerCase()).waitFor();
   await assertFits(view+' bill card '+width);
   const failures=await card.evaluate(el=>{
    const bounds=el.getBoundingClientRect();
    return [...el.querySelectorAll('.card-actions a,.card-actions button')].filter(control=>{
     const box=control.getBoundingClientRect();
     return box.width<44||box.height<44||box.left<bounds.left||box.right>bounds.right||control.scrollWidth>control.clientWidth+1;
    }).map(control=>control.textContent.trim());
   });
   if(failures.length) throw Error(view+' bill card '+width+' has undersized or clipped actions: '+failures.join(', '));
   const openLink=card.getByRole('link',{name:'Open',exact:true});
   await openLink.hover();
   const accentHover=await openLink.evaluate(link=>{
    const probe=document.createElement('span');
    probe.style.cssText='position:absolute;visibility:hidden;background:var(--accent-hover);color:var(--on-accent)';
    link.append(probe);
    const expected=getComputedStyle(probe), actual=getComputedStyle(link);
    const matches=actual.backgroundColor===expected.backgroundColor&&actual.color===expected.color;
    probe.remove();
    return matches;
   });
   if(!accentHover) throw Error('Open loses its themed hover colors in '+view+' view at '+width);
   await card.getByRole('link',{name:'Print PDF',exact:true}).waitFor();
   if ((width===320||width===1440) && view==='Grid') {
    await card.scrollIntoViewIfNeeded();
    await screenshot('bill-card-'+width);
    await card.getByRole('button',{name:/^Other options for /}).click();
    const other=page.getByRole('dialog',{name:'Other options',exact:true});
    await other.getByRole('link',{name:'History',exact:true}).waitFor();
    await other.getByRole('button',{name:'Duplicate',exact:true}).waitFor();
    await assertFits('Other bill options '+width);
    await closeDialog();
    await card.getByRole('button',{name:/^Move to Trash:/}).click();
    await page.getByRole('alertdialog',{name:'Move bill to Trash'}).waitFor();
    await closeDialog();
   }
  }
  console.log('Bill card and list views passed '+width+'x'+height+' '+theme);
 }
 if(errors.length)throw Error(errors.join(' | '));
 return;
}
if (process.argv.includes('--loading-pages')) {
 const targets = [
  ['/dashboard','bills','/api/invoices','main.dashboard'],
  ['/cases','petitions','/api/msmepetitions/cases','main.case-register'],
  ['/recoveries','recoveries','/api/msmepetitions/recoveries','main.recovery-register'],
  ['/reports','reports','/api/presets','main.client-reports'],
  ['/invoices/synthetic-bill','document','/api/assets','main.editor'],
 ];
 function hold(path) {
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  gatedRequest = { path, ready };
  return () => { gatedRequest = undefined; release(); };
 }
 const viewports = [[320,852,'light'],[768,1024,'system'],[844,390,'dark'],[1440,900,'light']];
 for (const [width,height,theme] of viewports) {
  previewTheme=theme;
  await page.setViewportSize({width,height});
  if(width===320) {
   const release = hold('/api/session');
   try {
    await page.goto(base+'/dashboard',{waitUntil:'domcontentloaded',timeout:60000});
    await page.locator('.loading-workspace').waitFor({timeout:60000});
    await assertFits('Workspace startup '+width);
   } finally { release(); }
   await page.locator('main.dashboard').waitFor({timeout:60000});
  }
  for (const [route,kind,request,loaded] of targets) {
   const release = hold(request);
   try {
    await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:60000});
    const skeleton=page.locator('.page-skeleton');
    await skeleton.locator('[data-layout="'+kind+'"]').waitFor({timeout:60000});
    await assertFits('Loading '+route+' '+width);
    const fits=await skeleton.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && !el.querySelector('button,input,select'));
    if(!fits || await page.locator(loaded).count()) throw Error('Interactive or overflowing loading UI '+route+' '+width);
    if(width===320||width===1440)await screenshot('loading-'+kind+'-'+width);
   } finally { release(); }
   await page.locator(loaded).waitFor({timeout:60000});
   if(await page.locator('.page-skeleton').count())throw Error('Loading skeleton did not clear '+route);
  }
  console.log('All five page skeletons passed '+width+'x'+height+' '+theme);
 }
 if(errors.length)throw Error(errors.join(' | '));
 return;
}
if (process.argv.includes('--address-directory')) {
 const {PDFDocument,StandardFonts}=require('pdf-lib');
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
 const add=(sheet,rows)=>rows.forEach(([x,y,text])=>sheet.drawText(text,{x,y,font,size:12}));
 add(pdf.addPage([600,800]),[
  [45,744,'Synthetic directory'],[45,725,'Issuer phone 0199 9876543'],
  [50,675,'No.'],[96,675,'Customer Name'],[240,675,'Address'],[445,675,'Phone No.'],
  [55,644,'1'],[96,644,'Example Trade'],[96,629,'Distribution'],[240,644,'9/12 Sample Road'],
  [240,629,'Sample Town - 181102'],[240,614,'Jammu & Kashmir'],[445,644,'0123 4567890,'],[445,629,'+91 98765 43210'],
  [55,580,'2'],[96,580,'Demo Shop'],[240,580,'19 Demo Lane'],[240,565,'Sample Town - 250002'],[240,550,'Uttar Pradesh'],
  [45,532,'Total unique customer entries: 2 (no duplicate directory rows are included in this synthetic sample).'],[500,35,'Page 1 of 2'],
 ]);
 add(pdf.addPage([600,800]),[
  [60,707,'Mobile No.'],[195,707,'Mailing Address'],[435,707,'Party Name'],
  [60,670,'09876543210'],[195,670,'42 Example Lane'],[195,655,'Demo Town - 250003'],
  [195,640,'Uttar Pradesh'],[435,670,'Reordered Office'],
 ]);
 if(process.argv.includes('--address-directory-recovery')){
  const seedUrl=base+'/__seed-envelope-recovery';
  await page.route(seedUrl,route=>route.fulfill({contentType:'text/html',body:'<html><title>Draft fixture</title></html>'}));
  await page.goto(seedUrl);
  await page.evaluate(bytes=>new Promise((resolve,reject)=>{
   const request=indexedDB.open('nyaydesk-envelope-labels',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('owners');
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result,transaction=db.transaction('owners','readwrite');
    const address={name:'',street:'',city:'',district:'',state:'',pin:'',phones:''};
    const blank={id:'blank',address,raw:'',second:'',checked:false,phoneReviewed:false,excluded:false,approved:false,keepBoth:false,copies:1};
    const edited={...blank,id:'edited',checked:true,approved:true,address:{...address,name:'Edited Office',street:'47 Synthetic Road',city:'Test Town',state:'Uttar Pradesh',pin:'250004'}};
    const file=new File([new Uint8Array(bytes)],'synthetic-saved-directory.pdf',{type:'application/pdf'});
    const batch={id:'legacy',title:'Saved directory',sender:address,senderConfirmed:false,spacious:false,sources:[
     {id:'pdf',file,hash:'synthetic',status:'ready',excluded:false,pages:[
      {number:1,issue:'No clear address block or directory table.',excluded:false,recipients:[blank]},
      {number:2,excluded:false,recipients:[edited]},
     ]},
    ]};
    transaction.objectStore('owners').put({current:batch.id,batches:[batch],profiles:[]},'synthetic-user');
    transaction.oncomplete=()=>{db.close();resolve();};
    transaction.onerror=()=>{db.close();reject(transaction.error);};
   };
  }),Array.from(await pdf.save()));
  await page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000});
  const review=page.getByRole('region',{name:'Recipient review'});
  const picker=review.getByLabel('Recipient',{exact:true});
  await picker.getByRole('option',{name:'Demo Shop · review'}).waitFor({state:'attached',timeout:120000});
  await picker.getByRole('option',{name:'Edited Office · approved'}).waitFor({state:'attached'});
  await page.getByRole('region',{name:'Add recipients'}).getByText('Reading your files…',{exact:true}).waitFor({state:'hidden'});
  await page.reload({waitUntil:'domcontentloaded'});
  await picker.getByRole('option',{name:'Example Trade Distribution · review'}).waitFor({state:'attached',timeout:30000});
  await picker.getByRole('option',{name:'Edited Office · approved'}).waitFor({state:'attached'});
  if(errors.length)throw Error(errors.join(' | '));
  console.log('Saved blank directory page recovered automatically and the approved edit on the other page was preserved.');
  return;
 }
 await page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000});
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Add files'}).click()]);
 await chooser.setFiles({name:'synthetic-address-directory.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
 const review=page.getByRole('region',{name:'Recipient review'}), picker=review.getByLabel('Recipient',{exact:true});
 await picker.getByRole('option',{name:'Reordered Office · review'}).waitFor({state:'attached',timeout:120000});
 const actual=await picker.locator('option').allTextContents();
 if(actual.length!==4)throw Error('Expected exactly three independently reviewable directory rows '+JSON.stringify(actual));
 for(const [name,expectedPhone,expectedPin] of [
  ['Example Trade Distribution','0123 4567890\n+91 98765 43210','181102'],
  ['Demo Shop','','250002'],['Reordered Office','09876543210','250003'],
 ]){
  await picker.selectOption({label:name+' · review'});
  if(await review.getByLabel('Phone numbers',{exact:false}).inputValue()!==expectedPhone ||
     await review.getByRole('textbox',{name:/^PIN/}).inputValue()!==expectedPin)throw Error('A phone number or PIN crossed a directory row');
 }
 await picker.selectOption({label:'Demo Shop · review'});
 await review.getByRole('button',{name:'Remove',exact:true}).click();
 await picker.getByRole('option',{name:'Demo Shop · removed'}).waitFor({state:'attached'});
 if(!(await picker.inputValue()))throw Error('Remove did not advance to another recipient');
 if(errors.length)throw Error(errors.join(' | '));
 console.log('Add files imported a two-page PDF directory with wrapped names, two phones on one row, an empty phone, and reordered headings.');
 if(process.argv.includes('--address-directory-scan')){
  const pixels=await page.evaluate(()=>{
   const image=document.createElement('canvas');image.width=1050;image.height=950;
   const context=image.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,image.width,image.height);
   context.font='26px Arial';context.fillStyle='#000';
   const lines=[[60,80,'Synthetic Directory'],[60,130,'Issuer phone 0199 9876543'],
    [60,240,'No.'],[135,240,'Customer Name'],[415,240,'Address'],[810,240,'Phone No.'],
    [65,310,'1'],[135,310,'Scan Sample Office'],[415,310,'27 Sample Road'],[810,310,'01234567890'],
    [415,346,'Sample Town - 250004'],[415,382,'Uttar Pradesh']];
   for(const [x,y,text] of lines)context.fillText(text,x,y);
   return image.toDataURL('image/png').split(',')[1];
  });
  const scanned=await PDFDocument.create(),sheet=scanned.addPage([600,543]);
  const image=await scanned.embedPng(Buffer.from(pixels,'base64'));
  sheet.drawImage(image,{x:0,y:0,width:600,height:543});
  const [scanChooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Add files'}).click()]);
  await scanChooser.setFiles({name:'synthetic-scanned-directory.pdf',mimeType:'application/pdf',buffer:Buffer.from(await scanned.save())});
  await picker.getByRole('option',{name:/Scan Sample Office/i}).waitFor({state:'attached',timeout:120000});
  await picker.selectOption({label:await picker.getByRole('option',{name:/Scan Sample Office/i}).textContent()});
  if(await review.getByLabel('Phone numbers',{exact:false}).inputValue()!=='01234567890' ||
     await review.getByRole('textbox',{name:/^City or post office/}).inputValue()!=='Sample Town' ||
     await review.getByRole('textbox',{name:/^PIN/}).inputValue()!=='250004')throw Error('Scanned directory address or phone did not match its row');
  console.log('Real local OCR recovered the recipient city, PIN and phone from an image-only directory PDF.');
  const uploads=page.getByRole('list',{name:'Uploaded files'});
  await uploads.getByRole('button',{name:'Remove synthetic-address-directory.pdf',exact:true}).click();
  let removal=page.getByRole('dialog',{name:'Remove uploaded file?'});
  await removal.getByRole('button',{name:'Cancel',exact:true}).click();
  await uploads.getByText('synthetic-address-directory.pdf',{exact:true}).waitFor();
  await uploads.getByRole('button',{name:'Remove synthetic-address-directory.pdf',exact:true}).click();
  await removal.getByRole('button',{name:'Remove file',exact:true}).click();
  await uploads.getByText('synthetic-address-directory.pdf',{exact:true}).waitFor({state:'hidden'});
  if(await review.getByText(/Example Trade Distribution|Reordered Office/).count())throw Error('Removed file recipients still appear');
  await review.getByRole('textbox',{name:/^Name/}).waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  await uploads.getByText('synthetic-scanned-directory.pdf',{exact:true}).waitFor();
  if(await uploads.getByText('synthetic-address-directory.pdf',{exact:true}).count())throw Error('Removed file returned after refresh');
  const [replacement]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Add files'}).click()]);
  await replacement.setFiles({name:'replacement-directory.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
  await picker.getByRole('option',{name:'Reordered Office · review'}).waitFor({state:'attached',timeout:120000});
  await page.getByRole('button',{name:'Clear files',exact:true}).click();
  removal=page.getByRole('dialog',{name:'Clear uploaded files?'});
  await removal.getByRole('button',{name:'Clear files',exact:true}).click();
  await uploads.waitFor({state:'hidden'});
  await review.waitFor({state:'hidden'});
  if(await page.getByRole('button',{name:'Preview PDF',exact:true}).count())throw Error('A cleared batch can still preview old recipients');
  console.log('Removing a file preserved the other file, persisted after reload, and allowed a fresh upload. Clear files removed all recipients.');
 }

 return;
}



if(process.argv.includes('--envelope-print-settings')){
 await page.setViewportSize({width:1280,height:840});
 await page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000});
 const intake=page.getByRole('region',{name:'Add recipients'});
 const review=page.getByRole('region',{name:'Recipient review'});
 const sender=page.getByRole('region',{name:'Envelope PDF'});
 const preview=page.getByRole('dialog',{name:'Envelope labels preview'});
 async function addReviewedRecipient(){
  await intake.getByRole('button',{name:'Add manually'}).click();
  for(const [label,value] of [['Name','Synthetic Recipient'],['Street, locality and landmark','24 Example Road'],
    ['City or post office','Sample Town'],['State or UT','Uttar Pradesh'],['PIN','250004']]){
   await review.getByRole('textbox',{name:new RegExp('^'+label)}).fill(value);
  }
  await review.getByRole('button',{name:'Approve',exact:true}).click();
 }
 await addReviewedRecipient();
 const senderPicker=sender.getByLabel('Sender',{exact:true});
 await senderPicker.selectOption('custom');
 for(const [label,value] of [['Name','Envelope Sender'],['Street, locality and landmark','11 Sample Lane'],
   ['City or post office','Example Road, Meerut'],['State or UT','U.P.'],['PIN','250002'],['Phone numbers','0123 4567890']]){
  await sender.getByRole('textbox',{name:new RegExp('^'+label)}).fill(value);
 }
 await sender.getByRole('button',{name:'Save as default sender'}).click();
 await sender.getByText('Default sender saved to your account.',{exact:true}).waitFor();
 if(!envelopePreset)throw Error('The envelope sender did not reach the private presets API');
 await page.getByRole('button',{name:'My account',exact:true}).click();
 await page.getByLabel('App text size',{exact:true}).selectOption('larger');
 if(await page.evaluate(()=>document.documentElement.dataset.textSize)!=='larger')throw Error('App text size did not update');
 await page.keyboard.press('Escape');
 // A fresh Envelope Labels database represents a phone with the same signed-in account.
 await page.goto(base+'/__fresh-envelope-device',{waitUntil:'domcontentloaded'});
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.deleteDatabase('nyaydesk-envelope-labels');
  request.onsuccess=resolve;request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Old synthetic database is open'));
 }));
 await page.setViewportSize({width:320,height:800});
 await page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000});
 await addReviewedRecipient();
 await senderPicker.getByRole('option',{name:'Envelope Sender · Default sender',exact:true}).waitFor({state:'attached'});
 await sender.getByText(/11 Sample Lane.*Example Road, Meerut.*U\.P\..*250002.*0123 4567890/).waitFor();
 if(await page.evaluate(()=>document.documentElement.dataset.textSize)!=='larger')throw Error('App text size did not persist');
 await assertFits('Envelope Labels at 320px with extra-large app text');
 await sender.getByRole('button',{name:'Preview PDF',exact:true}).click();
 if(await preview.getByRole('combobox',{name:'Print on',exact:true}).inputValue()!=='envelope-4x9')throw Error('Direct envelope printing did not default');
 if(await preview.getByLabel('Rows per sheet').isVisible())throw Error('Sheet grid controls appeared in the direct envelope layout');
 await waitForPdf('.envelope-preview');
 await assertFits('4 by 9 inch envelope preview at 320px');
 const [directDownload]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);
 const {PDFDocument,PrintScaling}=require('pdf-lib');
 const directPdf=await PDFDocument.load(fs.readFileSync(await directDownload.path()));
 const directPage=directPdf.getPage(0);
 if(directPdf.getPageCount()!==1||directPage.getWidth()!==648||directPage.getHeight()!==288
  ||directPdf.catalog.getOrCreateViewerPreferences().getPrintScaling()!==PrintScaling.None){
  throw Error('The direct PDF did not match the 4 by 9 inch envelope at actual size');
 }
 await preview.getByRole('combobox',{name:'Print on',exact:true}).selectOption('a4');
 await preview.getByLabel('Rows per sheet').selectOption('2');
 await preview.getByLabel('Print text size').selectOption('16');
 await waitForPdf('.envelope-preview');
 await preview.locator('.textLayer').getByText('Envelope Sender',{exact:true}).waitFor();
 await assertFits('16 pt label preview at 320px');
 const [download]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);
 await download.saveAs(path.join(output,'envelope-print-settings.pdf'));
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const pdf=await pdfjs.getDocument({data:Uint8Array.from(fs.readFileSync(await download.path())),isEvalSupported:false,
  standardFontDataUrl:path.join(root,'node_modules/pdfjs-dist/standard_fonts').replace(/\\/g,'/')+'/'}).promise;
 try {
  const sheet=await pdf.getPage(1);
  if(Math.abs(sheet.view[2]-841.89)>.1||Math.abs(sheet.view[3]-595.28)>.1)throw Error('A4 sheet size was not retained');
  const lines=(await sheet.getTextContent()).items;
  for(const expected of ['Envelope Sender','From,','To,']){
   const line=lines.find(item=>item.str===expected);
   if(!line||Math.abs(line.transform[0]-16)>.1)throw Error('Downloaded PDF did not print '+expected+' at 16 pt');
  }
 } finally {await pdf.destroy();}
 await preview.getByRole('button',{name:'Close dialog'}).click();
 await sender.getByRole('button',{name:'Preview PDF',exact:true}).click();
 if(await preview.getByRole('combobox',{name:'Print on',exact:true}).inputValue()!=='a4')throw Error('A4 print choice was not retained');
 if(await preview.getByLabel('Print text size').inputValue()!=='16')throw Error('Print size choice was not retained');
 await page.setViewportSize({width:1440,height:900});
 await assertFits('16 pt label preview at 1440px');
 await preview.getByRole('button',{name:'Close dialog'}).click();
 await page.setViewportSize({width:320,height:800});
 await page.getByRole('button',{name:'Open navigation menu'}).click();
 const navigation=page.getByRole('dialog',{name:'Navigation menu'});
 await navigation.getByLabel('App text size',{exact:true}).selectOption('large');
 if(await page.evaluate(()=>document.documentElement.dataset.textSize)!=='large')throw Error('Mobile appearance did not change app text size');
 await navigation.getByLabel('App text size',{exact:true}).selectOption('larger');
 const destinations=['/dashboard','/invoices/synthetic-bill','/cases','/recoveries','/reports','/envelope-labels'];
 for(const [width,height] of [[320,800],[1440,900]]){
  await page.setViewportSize({width,height});
  for(const url of destinations){
   await page.goto(base+url,{waitUntil:'domcontentloaded',timeout:60000});
   await page.locator('main.page:not(.page-skeleton):not([role=status])').first().waitFor({timeout:45000});
   await assertFits('Extra-large app text '+url+' at '+width+'x'+height);
  }
 }
 envelopePreset=undefined;
 await page.goto(base+'/__fresh-envelope-device',{waitUntil:'domcontentloaded'});
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('nyaydesk-envelope-labels',1);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const database=request.result;
   const transaction=database.transaction('owners','readwrite');
   transaction.objectStore('owners').put({batches:[],profiles:[],defaultSender:{name:'Legacy Envelope Sender',
    street:'19 Sample Lane',city:'Example Road, Meerut',district:'',state:'U.P.',pin:'250002',phones:'0123 4567890'}},'synthetic-user');
   transaction.oncomplete=()=>{database.close();resolve(undefined);};
   transaction.onerror=()=>{database.close();reject(transaction.error);};
  };
 }));
 const [sync]=await Promise.all([page.waitForResponse(response=>response.request().method()==='POST'&&response.url().includes('/presets')),
  page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000})]);
 if(!sync.ok()||envelopePreset?.issuer?.name!=='Legacy Envelope Sender')throw Error('The existing browser-only sender did not sync to the account');
 if(errors.length)throw Error(errors.join(' | '));
 console.log('Synced exact sender via the private preset, recovered it on a fresh mobile draft, retained separate app and PDF text sizes, and verified the exported font size.');
 return;
}
if (process.argv.includes('--envelope-camera')) {
 await page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000});
 const cameraPanel=page.getByRole('region',{name:'Add recipients'});
 const review=page.getByRole('region',{name:'Recipient review'});
 const sender=page.getByRole('region',{name:'Envelope PDF'});
 const preview=page.getByRole('dialog',{name:'Envelope labels preview'});
 const manual=cameraPanel.getByRole('button',{name:'Add manually',exact:true});
 const takePhoto=cameraPanel.getByRole('button',{name:'Take photo',exact:true});
 const previewButton=sender.getByRole('button',{name:'Preview PDF',exact:true});
 const field=label=>review.getByRole('textbox',{name:new RegExp('^'+label)});
 const approve=review.getByRole('button',{name:'Approve',exact:true});
 for(const [width,height] of [[320,700],[390,844],[768,1024],[844,390],[1440,900]]){
  await page.setViewportSize({width,height});
  await assertFits('Envelope recipient intake '+width+'x'+height);
  const buttonsFit=await cameraPanel.locator('.envelope-entry-actions').evaluate(group=>[...group.querySelectorAll('button')].every(button=>{
   const box=button.getBoundingClientRect();return box.width===0||(box.left>=0&&box.right<=innerWidth&&box.height>=44);
  }));
  if(!buttonsFit)throw Error('Envelope camera or entry controls do not fit at '+width+'x'+height);
 }
 await page.setViewportSize({width:390,height:844});
 await screenshot('envelope-camera-entry-390');
 await manual.tap();
 await field('Name').waitFor();
 if(!await field('Name').evaluate(input=>input===document.activeElement))throw Error('Manual entry did not focus the name field');
 await field('Name').fill('Manual Camera Workflow');
 await field('Street, locality and landmark').fill('14 Synthetic Avenue');
 await field('City or post office').fill('Sample Town');
 await field('State or UT').fill('Uttar Pradesh');
 await field('PIN').fill('250008');
 await approve.tap();
 await review.getByText('1 label ready · 0 to review',{exact:true}).waitFor();
 if(await cameraPanel.getByRole('list',{name:'Uploaded files'}).count())throw Error('Manual entry should require no file');
 await previewButton.tap();
 await preview.locator('.textLayer').getByText('Manual Camera Workflow',{exact:true}).waitFor();
 await preview.getByRole('button',{name:'Close dialog'}).tap();
 await page.reload({waitUntil:'domcontentloaded'});
 await review.getByText('1 label ready · 0 to review',{exact:true}).waitFor();

 const jpeg=await page.evaluate(()=>{
  const letter=document.createElement('canvas');letter.width=1200;letter.height=1000;
  const ctx=letter.getContext('2d');
  const shade=ctx.createLinearGradient(0,0,letter.width,letter.height);
  shade.addColorStop(0,'#848277');shade.addColorStop(.42,'#c9c6b7');shade.addColorStop(1,'#fff9e8');
  ctx.fillStyle=shade;ctx.fillRect(0,0,letter.width,letter.height);
  ctx.font='bold 40px Arial';ctx.fillStyle='#211f1a';
  ctx.fillText('From, Unrelated Office',140,830);ctx.fillText('Ph. 09999999999',140,888);
  ctx.translate(155,225);ctx.rotate(4*Math.PI/180);
  ctx.font='bold 45px Arial';ctx.fillStyle='#211f1a';
  ['Camera Sample Store','24 Synthetic Road','Sample Town - 250005','Uttar Pradesh','Ph. 0123 4567890']
   .forEach((row,i)=>ctx.fillText(row,0,i*63));
  const raw=document.createElement('canvas');raw.width=letter.height;raw.height=letter.width;
  const rotated=raw.getContext('2d');
  rotated.translate(raw.width/2,raw.height/2);rotated.rotate(-Math.PI/2);
  rotated.drawImage(letter,-letter.width/2,-letter.height/2);
  return raw.toDataURL('image/jpeg',.9).split(',')[1];
 });
 const raster=Buffer.from(jpeg,'base64');
 // EXIF orientation 6 restores the phone's rotated stored JPEG to its intended view.
 const orientation=Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex');
 const cameraBytes=Buffer.concat([raster.subarray(0,2),orientation,raster.subarray(2)]);
 await page.evaluate(()=>{
  const decode=window.createImageBitmap.bind(window);
  window.createImageBitmap=(source,...options)=>source instanceof File&&source.name==='synthetic-camera-exif-cropped.jpg'
   ? Promise.reject(new Error('Synthetic bitmap decoding fallback')) : decode(source,...options);
 });
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),takePhoto.tap()]);
 if(await chooser.element().getAttribute('capture')!=='environment'||chooser.isMultiple())throw Error('The camera button did not open rear-facing single-photo capture');
 await chooser.setFiles({name:'synthetic-camera-exif.jpg',mimeType:'image/jpeg',buffer:cameraBytes});
 const crop=page.getByRole('dialog',{name:'Crop address photo'});
 const frame=crop.locator('.envelope-photo-frame');
 await crop.locator('.envelope-photo-selection').waitFor();
 const grip=edge=>crop.getByRole('slider',{name:'Crop '+edge+' edge',exact:true});
 const optionalEdges=crop.getByText('Adjust crop edges',{exact:true});
 const rightEdge=crop.getByRole('slider',{name:'Right edge',exact:true});
 const resetCrop=crop.getByRole('button',{name:'Reset crop'});
 if(await rightEdge.isVisible())throw Error('Precision controls should start collapsed');
 if(await cameraPanel.getByRole('list',{name:'Uploaded files'}).count())throw Error('Uncropped photo entered the draft before saving');
 for(const [width,height] of [[320,700],[390,844],[768,1024],[844,390],[1440,900]]){
  await page.setViewportSize({width,height});
  await assertFits('Photo crop at '+width+'x'+height);
  const fit=await crop.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1
   &&[...dialog.querySelectorAll('button')].every(button=>button.getBoundingClientRect().height>=24));
  if(!fit)throw Error('Photo crop controls overflow at '+width+'x'+height);
  for(const edge of ['left','right','top','bottom']){
   const bounds=await grip(edge).boundingBox();
   if(!bounds||bounds.width<44||bounds.height<44)throw Error('Missing usable crop slider at '+width+'x'+height);
  }
 }
 await page.setViewportSize({width:390,height:844});
 await grip('right').press('ArrowLeft');
 if(await grip('right').getAttribute('aria-valuenow')!=='99')throw Error('Keyboard could not resize the crop on the photo');
 await optionalEdges.tap();
 if(await rightEdge.inputValue()!=='99')throw Error('Precision control did not reflect the on-photo slider');
 await rightEdge.press('ArrowLeft');
 if(await grip('right').getAttribute('aria-valuenow')!=='98')throw Error('On-photo slider did not reflect the precision control');
 await resetCrop.tap();
 if(await rightEdge.inputValue()!=='100')throw Error('Reset did not restore the full photo');
 await optionalEdges.tap();
 await frame.scrollIntoViewIfNeeded();
 const cropBounds=await frame.boundingBox();
 const touch=await page.context().newCDPSession(page);
 for(const [edge,dx,dy,expected] of [['left',.08,0,8],['right',-.10,0,90],['top',0,.14,86],['bottom',0,-.34,34]]){
  const {x,y,width,height}=await grip(edge).boundingBox();
  const from={x:x+width/2,y:y+height/2};
  const to={x:from.x+cropBounds.width*dx,y:from.y+cropBounds.height*dy};
  if(edge==='left'){
   await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});
   await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]});
   await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
   await page.mouse.move(from.x,from.y);
   await page.mouse.down();
   await page.mouse.move(to.x,to.y,{steps:5});
   await page.mouse.up();
  }
  if(Number(await grip(edge).getAttribute('aria-valuenow'))!==expected)throw Error('Could not drag the '+edge+' crop slider');
 }
 await touch.detach();
 await screenshot('envelope-camera-crop-390');
 await crop.getByRole('button',{name:'Save edit',exact:true}).click();
 await crop.waitFor({state:'hidden'}).catch(async error=>{
  console.error('Camera crop stayed open:',await crop.innerText(),errors);
  throw error;
 });
 await cameraPanel.getByText('synthetic-camera-exif-cropped.jpg',{exact:true}).waitFor();
 const recipient=review.getByLabel('Recipient',{exact:true});
 const cameraOption=recipient.getByRole('option',{name:/Camera Sample Store · review/i});
 await cameraOption.waitFor({state:'attached',timeout:120000});
 await recipient.selectOption({label:await cameraOption.textContent()});
 for(const [label,value] of [['Street, locality and landmark','24 Synthetic Road'],['City or post office','Sample Town'],
  ['PIN','250005'],['State or UT','Uttar Pradesh'],['Phone numbers','0123 4567890']]){
  if(await field(label).inputValue()!==value)throw Error('Camera extraction mismatch for '+label);
 }
 await approve.tap();
 await review.getByText('2 labels ready · 0 to review',{exact:true}).waitFor();
 await previewButton.tap();
 await waitForPdf('.envelope-preview');
 await preview.getByText('2 envelopes · One per page',{exact:true}).waitFor();
 await preview.locator('.textLayer').getByText('Manual Camera Workflow',{exact:true}).waitFor();
 await preview.getByRole('button',{name:'Next page'}).click();
 await preview.locator('.page-count').getByText('2 / 2',{exact:true}).waitFor();
 await preview.locator('.textLayer').getByText('Camera Sample Store',{exact:true}).waitFor();
 for(const [width,height] of [[320,700],[390,844],[768,1024],[844,390],[1440,900]]){
  await page.setViewportSize({width,height});
  await assertFits('Envelope camera and PDF preview '+width+'x'+height);
  const size=await preview.evaluate(dialog=>({
   overflow:dialog.scrollWidth>dialog.clientWidth+1,
   small:[...dialog.querySelectorAll('select,button')].some(control=>control.getBoundingClientRect().height<24)
  }));
  if(size.overflow||size.small)throw Error('Camera preview controls do not fit at '+width+'x'+height);
 }
 const [download]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);
 await download.saveAs(path.join(output,'envelope-camera-audit.pdf'));
 const {PDFDocument,PrintScaling}=require('pdf-lib');
 const envelopes=await PDFDocument.load(fs.readFileSync(await download.path()));
 if(envelopes.getPageCount()!==2||envelopes.getPages().some(sheet=>sheet.getWidth()!==648||sheet.getHeight()!==288)
  ||envelopes.catalog.getOrCreateViewerPreferences().getPrintScaling()!==PrintScaling.None){
  throw Error('The downloaded PDF did not contain two 9 by 4 inch envelopes at actual size');
 }
 await preview.getByRole('button',{name:'Close dialog'}).tap();
 const launchDrafts=page.getByRole('button',{name:'Manage drafts',exact:true});
 const draftManager=page.getByRole('dialog',{name:'Manage envelope drafts'});
 if(await page.getByRole('button',{name:'Download envelope backup',exact:true}).count())throw Error('Backup action is on the main workflow');
 await launchDrafts.tap();
 for(const [width,height] of [[320,700],[390,844],[768,1024],[844,390],[1440,900]]){
  await page.setViewportSize({width,height});
  await assertFits('Envelope draft manager '+width+'x'+height);
  if(!await draftManager.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1))throw Error('Draft controls overflow at '+width);
 }
 let backupDownloads=0;
 page.on('download',()=>backupDownloads++);
 await draftManager.getByRole('button',{name:'Download envelope backup',exact:true}).tap();
 const exportReview=page.getByRole('dialog',{name:'Download private backup?'});
 await exportReview.getByText(/recipient addresses, sender details and original files/).waitFor();
 if(backupDownloads)throw Error('A private archive downloaded without confirmation');
 await exportReview.getByRole('button',{name:'Cancel',exact:true}).tap();
 if(backupDownloads)throw Error('Cancelling export downloaded a private archive');
 await draftManager.getByRole('button',{name:'Download envelope backup',exact:true}).tap();
 const [backup]=await Promise.all([page.waitForEvent('download'),exportReview.getByRole('button',{name:'Download backup',exact:true}).tap()]);
 const archived=await backup.path();
 await draftManager.getByRole('button',{name:'Close dialog'}).tap();
 const [desktopChooser]=await Promise.all([page.waitForEvent('filechooser'),cameraPanel.getByRole('button',{name:'Add files',exact:true}).tap()]);
 await desktopChooser.setFiles({name:'desktop-cancel.jpg',mimeType:'image/jpeg',buffer:cameraBytes});
 await crop.locator('.envelope-photo-selection').waitFor();
 await crop.getByRole('button',{name:'Cancel',exact:true}).tap();
 if(await cameraPanel.getByText('desktop-cancel.jpg',{exact:true}).count())throw Error('A cancelled crop was added to the draft');
 await cameraPanel.getByRole('button',{name:'Remove synthetic-camera-exif-cropped.jpg',exact:true}).tap();
 await page.getByRole('dialog',{name:'Remove uploaded file?'}).getByRole('button',{name:'Remove file',exact:true}).tap();
 await cameraPanel.getByRole('list',{name:'Uploaded files'}).waitFor({state:'hidden'});
 await review.getByText('1 label ready · 0 to review',{exact:true}).waitFor();
 await previewButton.tap();
 await preview.locator('.textLayer').getByText('Manual Camera Workflow',{exact:true}).waitFor();
 if(await preview.locator('.textLayer').getByText('Camera Sample Store',{exact:true}).count())throw Error('Removed photo was still present in the PDF');
 await preview.getByRole('button',{name:'Close dialog'}).tap();
 await launchDrafts.tap();
 await draftManager.getByRole('button',{name:'Delete draft',exact:true}).tap();
 await page.getByRole('dialog',{name:'Delete envelope draft?'}).getByRole('button',{name:'Delete draft',exact:true}).tap();
 await draftManager.getByText('Draft deleted.',{exact:true}).waitFor();
 if(!await draftManager.getByLabel('Current draft').evaluate(select=>select===document.activeElement))throw Error('Focus did not return to the remaining draft');
 async function chooseBackup(){
  const [restore]=await Promise.all([page.waitForEvent('filechooser'),draftManager.getByRole('button',{name:'Restore envelope backup',exact:true}).tap()]);
  await restore.setFiles({name:'synthetic.envelopes',mimeType:'application/octet-stream',buffer:fs.readFileSync(archived)});
 }
 const importReview=page.getByRole('dialog',{name:'Restore envelope backup?'});
 await chooseBackup();
 await importReview.getByText(/1 new draft to restore/).waitFor();
 await importReview.getByRole('button',{name:'Cancel',exact:true}).tap();
 await draftManager.getByRole('button',{name:'Close dialog'}).tap();
 if(await review.count())throw Error('Cancelling the restore still added recipients');
 await launchDrafts.tap();
 await chooseBackup();
 await importReview.getByRole('button',{name:'Restore backup',exact:true}).tap();
 await draftManager.getByText('Restored 1 draft.',{exact:true}).waitFor();
 await draftManager.getByRole('button',{name:'Close dialog'}).tap();
 await review.getByText('2 labels ready · 0 to review',{exact:true}).waitFor();
 await previewButton.tap();
 await preview.locator('.textLayer').getByText('Manual Camera Workflow',{exact:true}).waitFor();
 await preview.getByRole('button',{name:'Next page'}).click();
 await preview.locator('.textLayer').getByText('Camera Sample Store',{exact:true}).waitFor();
 if(errors.length)throw Error(errors.join(' | '));
 console.log('Keyboard, touch and mouse crop, excluded text, desktop photo cancellation, rotated JPEG OCR, exact 4 by 9 inch envelope PDF, private backup confirmations and draft management passed at five viewport sizes.');
 return;
}
if (process.argv.includes('--envelope-labels')) {
 if(process.argv.includes('--envelope-audit')){
  for(const width of [1280,320]){
   await page.setViewportSize({width,height:850});
   await page.goto(base+'/dashboard',{waitUntil:'domcontentloaded',timeout:60000});
   const welcome=page.getByRole('button',{name:'Dismiss welcome',exact:true});
   if(await welcome.isVisible())await welcome.click();
   if(width===320)await page.getByRole('button',{name:'Open navigation menu'}).click();
   await page.getByRole('link',{name:'Envelope Labels',exact:true}).filter({visible:true}).click();
   await page.getByRole('heading',{name:'Envelope Labels',exact:true}).waitFor();
   if(!page.url().endsWith('/envelope-labels'))throw Error('Envelope Labels navigation failed at '+width);
  }
 } else await page.goto(base+'/envelope-labels',{waitUntil:'domcontentloaded',timeout:60000});
 const photo=degrees=>page.evaluate(degrees=>{
   const art=document.createElement('canvas');art.width=1000;art.height=1050;
   const ctx=art.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1000,1050);
   ctx.fillStyle='black';ctx.font='32px Arial';
   const rows=[['EXAMPLE LEDGER COMPANY',90],['Issuer phone: 011 99990000',139],['Issuer PAN: AAAAA9999A',186],
    ['To,',278],['ROHTA STAIONERS',324],['7/8A Synthetic Road',370],['Example Town (Example Town) - 250002',416],
    ['Uttar Pradesh',462],['Ph. 0121 2345678, +91 98765 43210',508],
    ['Document No.   Posting Date   Narration',628],['998877          2026-01-01      Opening balance',675]];
   for(const [text,y] of rows)ctx.fillText(text,90,y);
   const image=document.createElement('canvas');image.width=degrees%180?art.height:art.width;image.height=degrees%180?art.width:art.height;
   const rotated=image.getContext('2d');rotated.translate(image.width/2,image.height/2);rotated.rotate(degrees*Math.PI/180);rotated.drawImage(art,-art.width/2,-art.height/2);
   return image.toDataURL('image/png').split(',')[1];
 },degrees);
 const png=await photo(180);
 const welcome=page.getByRole('button',{name:'Dismiss welcome',exact:true});
 if(await welcome.isVisible())await welcome.click();
 await page.setViewportSize({width:320,height:850});
 await page.locator('input[type=file][multiple]').setInputFiles([
  {name:'synthetic-ledger-180.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')},
  {name:'identical-copy.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')},
  {name:'invalid-page.jpg',mimeType:'image/jpeg',buffer:Buffer.from('invalid fixture')}
 ]);
 const recipients=page.getByRole('region',{name:'Recipient review'});
 await recipients.getByRole('textbox',{name:/^Name/}).waitFor({timeout:120000});
 await page.getByRole('button',{name:'Remove invalid-page.jpg'}).click({timeout:60000});
 await page.getByRole('dialog',{name:'Remove uploaded file?'}).getByRole('button',{name:'Remove file',exact:true}).click();
 const field=label=>recipients.getByLabel(label,{exact:false});
 const name=await field('Name').inputValue(),street=await field('Street, locality and landmark').inputValue(),pin=await field('PIN').inputValue(),phones=await field('Phone numbers').inputValue();
 if(name!=='ROHTA STAIONERS'||!street.includes('7/8A')||pin!=='250002'||!phones.includes('0121 2345678')||!phones.includes('98765 43210')||phones.includes('99990000')){
   throw Error('Real OCR recipient mismatch '+JSON.stringify({name,street,pin,phones}));
 }
 await recipients.getByRole('heading',{name:'Review recipients'}).evaluate(el=>el.scrollIntoView({block:'start'}));
 await assertFits('Envelope review on a 320px phone');
 await screenshot('envelope-recipient-320');
 const actions=await recipients.getByRole('button').allTextContents();
 if(actions.join(',')!=='Approve,Remove'||await recipients.getByRole('checkbox').count())throw Error('Extra recipient controls are visible');
 await recipients.getByRole('button',{name:'Approve',exact:true}).click();
 const sender=page.getByRole('region',{name:'Envelope PDF'});
 const senderSelect=sender.getByLabel('Sender',{exact:true});
 await senderSelect.getByRole('option',{name:'Example Chambers · Default profile'}).waitFor({state:'attached'});
 await sender.getByText(/8 Synthetic Lane.*Meerut.*Uttar Pradesh.*250002/).waitFor();
 if(await senderSelect.inputValue()!=='default')throw Error('The sender did not default to the workspace profile');
 let downloads=0;
 page.on('download',()=>downloads++);
 await sender.getByRole('button',{name:'Preview PDF',exact:true}).click();
 const preview=page.getByRole('dialog',{name:'Envelope labels preview'});
 await preview.getByRole('combobox',{name:'Print on',exact:true}).selectOption('a4');
 await preview.locator('canvas').first().waitFor();
 await assertFits('Envelope PDF preview on a 320px phone');
 if(downloads!==0||await sender.getByRole('button',{name:'Download PDF',exact:true}).count())throw Error('PDF downloaded before review or exposed Download outside the preview');
 const [download]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);
 await download.saveAs(path.join(output,'envelope-labels-synthetic.pdf'));
 await preview.getByRole('button',{name:'Close dialog'}).click();
 await senderSelect.selectOption('custom');
 const nameInput=sender.getByLabel('Name',{exact:true});
 if(await nameInput.inputValue()!=='Example Chambers')throw Error('Custom sender did not start from the existing details');
 await nameInput.fill('Custom Synthetic Sender');
 await sender.getByRole('button',{name:'Preview PDF',exact:true}).click();
 await preview.getByText('Custom Synthetic Sender',{exact:true}).waitFor();
 if(downloads!==1)throw Error('Reopening the preview downloaded another PDF');
 await preview.getByRole('button',{name:'Close dialog'}).click();
 await senderSelect.selectOption('default');
 await sender.getByText(/8 Synthetic Lane.*Meerut.*Uttar Pradesh.*250002/).waitFor();
 await page.reload({waitUntil:'domcontentloaded'});
 await page.getByText('1 label ready · 0 to review',{exact:true}).waitFor({timeout:30000});

 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const downloaded=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(path.join(output,'envelope-labels-synthetic.pdf'))),isEvalSupported:false,
  standardFontDataUrl:path.join(root,'node_modules/pdfjs-dist/standard_fonts').replace(/\\/g,'/')+'/'}).promise;
 try {
  const sheet=await downloaded.getPage(1);
  const text=(await sheet.getTextContent()).items.filter(item=>item.str?.trim());
  const recipient=text.filter(item=>item.transform[4]>175 && item.transform[4]<422).map(item=>item.str.trim());
  const senderText=text.filter(item=>item.transform[4]<160).map(item=>item.str.trim());
  if(downloaded.numPages!==1 || !recipient.includes('ROHTA STAIONERS') || !recipient.includes('7/8A Synthetic Road')
    || !recipient.includes('Ph. 0121 2345678, +91 98765 43210') || !recipient.some(line=>line.endsWith('250002'))
    || !senderText.includes('Example Chambers') || text.some(item=>item.str.includes('99990000'))) {
   throw Error('Independent PDF region check did not match the approved recipient and sender');
  }
 } finally {await downloaded.destroy();}
 if(process.argv.includes('--envelope-rotations')){
  const {PDFDocument,StandardFonts}=require('pdf-lib');
  const digital=await PDFDocument.create(),sheet=digital.addPage([600,720]);
  const font=await digital.embedFont(StandardFonts.Helvetica);
  const lines=['Example Ledger Issuer','Issuer phone 011 99990000','To,','SYNTHETIC DIGITAL RECIPIENT','29/4 Example Road','Meerut - 250002','Uttar Pradesh','Document No.  Posting Date  Narration'];
  lines.forEach((text,index)=>sheet.drawText(text,{x:40,y:[670,640,554,524,494,464,434,366][index],font,size:20}));
  await page.locator('input[type=file][multiple]').setInputFiles([
   {name:'synthetic-ledger-0.png',mimeType:'image/png',buffer:Buffer.from(await photo(0),'base64')},
   {name:'synthetic-ledger-90.png',mimeType:'image/png',buffer:Buffer.from(await photo(90),'base64')},
   {name:'synthetic-ledger-270.png',mimeType:'image/png',buffer:Buffer.from(await photo(270),'base64')},
   {name:'synthetic-positioned.pdf',mimeType:'application/pdf',buffer:Buffer.from(await digital.save())}
  ]);
  await page.getByRole('option',{name:/SYNTHETIC DIGITAL RECIPIENT/}).waitFor({state:'attached',timeout:120000});
  const options=await page.getByRole('region',{name:'Recipient review'}).getByLabel('Recipient').locator('option').allTextContents();
  if(options.filter(value=>value==='ROHTA STAIONERS · duplicate').length!==3)throw Error('Rotated copies did not match: '+JSON.stringify({options,sources:await page.locator('.envelope-sources li').allTextContents()}));
  await page.getByRole('region',{name:'Recipient review'}).getByLabel('Recipient').selectOption({label:'SYNTHETIC DIGITAL RECIPIENT · review'});
  if(await page.getByRole('region',{name:'Recipient review'}).getByLabel('Phone numbers',{exact:false}).inputValue())throw Error('Issuer phone leaked into the recipient');
  console.log('Real local OCR on 0°, 90° and 270° copies, and positioned PDF extraction without recipient phones passed');
 }

 if(process.argv.includes('--envelope-audit')){
  const review=page.getByRole('region',{name:'Recipient review'});
  const upload=page.getByRole('region',{name:'Add recipients'});
  const input=upload.locator('input[type=file][multiple]');
  await upload.getByRole('button',{name:'Clear files',exact:true}).click();
  await page.getByRole('dialog',{name:'Clear uploaded files?'}).getByRole('button',{name:'Clear files',exact:true}).click();
  await review.waitFor({state:'hidden'});
  const plain=await page.evaluate(()=>{
   const image=document.createElement('canvas');image.width=1000;image.height=780;
   const ctx=image.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,image.width,image.height);
   ctx.fillStyle='black';ctx.font='34px Arial';
   ['Standalone Sample Shop','18 Synthetic Road','Sample Town - 250005','Uttar Pradesh','Ph. 0123 4567890']
    .forEach((text,i)=>ctx.fillText(text,110,160+i*46));
   return image.toDataURL('image/png').split(',')[1];
  });
  const {PDFDocument,StandardFonts}=require('pdf-lib');
  const directory=await PDFDocument.create(),sheet=directory.addPage([850,620]),font=await directory.embedFont(StandardFonts.Helvetica);
  const row=(values,y)=>values.forEach((text,i)=>sheet.drawText(text,{x:[30,76,250,414,530,650,775][i],y,font,size:14}));
  row(['No.','Name','Street','City','District','State','PIN Code'],530);
  row(['1','Column Sample Store','4 Synthetic Lane','Sample Town','Test District','Uttar Pradesh','250006'],478);
  const blank=await PDFDocument.create(),blankPage=blank.addPage([600,610]),blankFont=await blank.embedFont(StandardFonts.Helvetica);
  ['From,','Example Issuer','6 Company Road','Example Town - 250002','Uttar Pradesh']
    .forEach((text,i)=>blankPage.drawText(text,{x:60,y:515-i*30,font:blankFont,size:20}));
  await input.setInputFiles([
   {name:'standalone-address.png',mimeType:'image/png',buffer:Buffer.from(plain,'base64')},
   {name:'separate-address-columns.pdf',mimeType:'application/pdf',buffer:Buffer.from(await directory.save())},
   {name:'manual-review-needed.pdf',mimeType:'application/pdf',buffer:Buffer.from(await blank.save())}
  ]);
  await upload.getByText('Reading your files…',{exact:true}).waitFor({state:'hidden',timeout:120000});
  const picker=review.getByLabel('Recipient',{exact:true});
  await picker.getByRole('option',{name:'Standalone Sample Shop · review'}).waitFor({state:'attached',timeout:120000});
  await picker.getByRole('option',{name:'Unreadable address · review'}).waitFor({state:'attached',timeout:120000});
  const select=label=>picker.selectOption({label});
  const formField=label=>review.getByRole('textbox',{name:new RegExp('^'+label)});
  const approve=review.getByRole('button',{name:'Approve',exact:true});
  await select('Standalone Sample Shop · review');
  if(await formField('PIN').inputValue()!=='250005')throw Error('Standalone photo PIN failed');
  await formField('Phone numbers').fill('01X 4567890');
  if(await approve.isEnabled())throw Error('Malformed phone could be approved');
  await formField('Phone numbers').fill('0123 4567890');
  await approve.click();
  await select('Column Sample Store · review');
  for(const [label,value] of [['City or post office','Sample Town'],['District','Test District'],['State or UT','Uttar Pradesh'],['PIN','250006']]){
   if(await formField(label).inputValue()!==value)throw Error('Structured directory field did not match: '+label);
  }
  await approve.click();
  await select('Unreadable address · review');
  const manual=async(name,pin)=>{
   await formField('Name').fill(name);
   await formField('Street, locality and landmark').fill('14 Synthetic Avenue');
   await formField('City or post office').fill('Sample Town');
   await formField('State or UT').fill('Uttar Pradesh');
   await formField('PIN').fill(pin);
   await approve.click();
  };
  await manual('Manual Sample One','250007');
  await review.getByRole('button',{name:'Add another recipient from this page'}).click();
  await manual('Manual Sample Two','250008');
  await review.getByText('4 labels ready · 0 to review',{exact:true}).waitFor();
  const previewButton=sender.getByRole('button',{name:'Preview PDF',exact:true});
  await previewButton.focus();
  await page.keyboard.press('Enter');
  await preview.getByLabel('Columns per sheet').selectOption('1');
  await preview.getByLabel('Rows per sheet').selectOption('2');
  await preview.getByText('Up to 2 labels per sheet · 2 sheets',{exact:true}).waitFor();
  await preview.locator('.page-count').getByText('1 / 2',{exact:true}).waitFor();
  await waitForPdf('.envelope-preview');
  const {AxeBuilder}=require('@axe-core/playwright');
  for(const [width,height] of [[320,850],[844,390],[1280,820]]){
   await page.setViewportSize({width,height});
   await assertFits('Envelope preview layout at '+width+'x'+height);
   const visible=await preview.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1
    &&[...dialog.querySelectorAll('select,button')].every(target=>target.getBoundingClientRect().height>=24));
   if(!visible)throw Error('Preview controls overflow or fail target size at '+width);
  }
  const accessibility=await new AxeBuilder({page}).include('.envelope-preview').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  if(accessibility.violations.length)throw Error('Preview accessibility: '+JSON.stringify(accessibility.violations.map(({id,nodes})=>[id,nodes.map(node=>node.target)])));
  const [gridDownload]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);
  const gridPath=path.join(output,'envelope-grid-audit.pdf');
  await gridDownload.saveAs(gridPath);
  const gridBytes=fs.readFileSync(gridPath);
  const grid=await PDFDocument.load(gridBytes);
  if(grid.getPageCount()!==2)throw Error('Download did not match the selected 1 × 2 grid');
  const exported=await pdfjs.getDocument({data:Uint8Array.from(gridBytes),isEvalSupported:false,
   standardFontDataUrl:path.join(root,'node_modules/pdfjs-dist/standard_fonts').replace(/\\/g,'/')+'/'}).promise;
  try {
   const expectedNames=[['Standalone Sample Shop','Column Sample Store'],['Manual Sample One','Manual Sample Two']];
   for(const [i,names] of expectedNames.entries()){
    const sheet=await exported.getPage(i+1);
    const text=(await sheet.getTextContent()).items.flatMap(item=>item.str?.trim()?[item.str.trim()]:[]);
    if(text.filter(line=>line==='To,').length!==2 || names.some(name=>!text.includes(name)) || text.includes('Example Issuer')) {
     throw Error('Exported recipients do not match the reviewed labels on sheet '+(i+1));
    }
   }
  } finally {await exported.destroy();}
  await page.keyboard.press('Escape');
  await preview.waitFor({state:'hidden'});
  await previewButton.evaluate(element=>{if(document.activeElement!==element)throw Error('Preview did not restore keyboard focus');});
  const reviewAccessibility=await new AxeBuilder({page}).include('.envelope-page').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  if(reviewAccessibility.violations.length)throw Error('Envelope workflow accessibility: '+JSON.stringify(reviewAccessibility.violations.map(({id,nodes})=>[id,nodes.map(node=>node.target)])));
  console.log('Standalone photo OCR, structured directory columns, malformed phone correction, multi-recipient manual recovery, accessible preview controls and matching PDF download passed.');
 }
 if(errors.length)throw Error(errors.join(' | '));
 console.log('Real local OCR on an upside-down ledger, exact-file dedupe, failed-source exclusion, mobile review, checked PDF download and draft reopening passed');
 return;
}

if (process.argv.includes('--help-guide')) {
 for (const [width,height,theme] of [[320,852,'light'],[375,852,'dark'],[768,1024,'light'],[844,390,'dark'],[1280,900,'dark'],[1440,900,'light']]) {
  previewTheme=theme;
  await page.setViewportSize({width,height});
  await page.goto(base+'/recoveries',{waitUntil:'networkidle'});
  await page.locator('main.recovery-register').waitFor({timeout:60000});
  await page.evaluate(()=>{
   const badge=document.createElement('iframe');badge.id='nl-badge-frame';
   badge.style.cssText='position:fixed;right:0;bottom:0;width:130px;height:92px;z-index:90;border:0';
   document.body.append(badge);
  });
  const dismiss=page.getByRole('button',{name:'Dismiss welcome',exact:true});
  if(await dismiss.isVisible()) await dismiss.click();
  if(width<=900) {
   await page.getByRole('button',{name:'Open navigation menu',exact:true}).click();
   await page.getByRole('dialog',{name:'Navigation menu'}).getByRole('button',{name:'Help & walkthrough',exact:true}).click();
  } else {
   await page.locator('.app-sidebar').getByRole('button',{name:'Help & walkthrough',exact:true}).click();
  }
  const hub=page.getByRole('dialog',{name:'Help & walkthrough',exact:true});
  await hub.getByRole('tab',{name:'Find help',exact:true}).click();
  await hub.getByRole('searchbox',{name:'Ask or find help'}).fill('hide my 10% advocate fee before sending PDF to client');
  await hub.getByRole('article').getByRole('heading',{name:'Keep advocate fees out of client copies'}).waitFor();
  await hub.getByRole('searchbox').blur();
  await assertFits('Help center '+width);
  const fits=await hub.evaluate(dialog=>{
   const rail=document.querySelector('.floating-register-actions').getBoundingClientRect();
   const badge=document.getElementById('nl-badge-frame').getBoundingClientRect();
   const body=dialog.querySelector('.dialog-body');
   const shell=document.querySelector('.workspace-content').getBoundingClientRect();
   const sidebar=document.querySelector('.app-sidebar').getBoundingClientRect();
   return {bottom:dialog.getBoundingClientRect().bottom,limit:Math.min(rail.top,badge.top),scroll:body.scrollWidth,width:body.clientWidth,
    fullHeight:Math.abs(shell.bottom-innerHeight)<=1 && (!sidebar.width || Math.abs(sidebar.bottom-innerHeight)<=1)};
  });
  if(fits.bottom>fits.limit+1 || fits.scroll>fits.width+1 || !fits.fullHeight)throw Error('Help center obstructs floating controls or overflows at '+width+' '+JSON.stringify(fits));
  if(width===320||width===1440)await screenshot('help-center-'+width);
  await hub.getByRole('button',{name:'Show me on screen'}).click();
  const tour=page.getByRole('region',{name:'Guided walkthrough'});
  await tour.getByText('Step 1 of 1').waitFor();
  await page.locator('.recovery-print-choice[data-guide-highlight]').waitFor();
  await assertFits('Spotlight '+width);
  const clear=await tour.evaluate(panel=>{
   const box=panel.getBoundingClientRect(),rail=document.querySelector('.floating-register-actions').getBoundingClientRect();
   const badge=document.getElementById('nl-badge-frame').getBoundingClientRect();
   return box.top>=0 && box.left>=0 && box.right<=innerWidth && box.bottom<=Math.min(rail.top,badge.top)+1;
  });
  if(!clear)throw Error('Spotlight obstructs floating controls at '+width);
  if(width===320||width===1440)await screenshot('help-spotlight-'+width);
  await page.keyboard.press('Escape');
  await tour.waitFor({state:'hidden'});
  console.log('Help hub and spotlight passed '+width+'x'+height+' '+theme);
 }
 await page.locator('.app-sidebar').getByRole('button',{name:'Help & walkthrough',exact:true}).click();
 const hub=page.getByRole('dialog',{name:'Help & walkthrough',exact:true});
 await hub.getByRole('tab',{name:'Walkthroughs',exact:true}).click();
 await hub.getByRole('button',{name:'Start portal tour',exact:true}).click();
 const tour=page.getByRole('region',{name:'Guided walkthrough'});
 await page.locator('.dashboard-controls[data-guide-highlight]').waitFor();
 await tour.getByRole('button',{name:'Next',exact:true}).click();
 await page.locator('[data-guide="document-sheet"][data-guide-highlight]').waitFor();
 await tour.getByRole('button',{name:'Next',exact:true}).click();
 await page.locator('[data-guide="preview"][data-guide-highlight]').waitFor();
 await tour.getByRole('button',{name:'Next',exact:true}).click();
 await page.locator('.case-filters[data-guide-highlight]').waitFor();
 await tour.getByRole('button',{name:'Restart walkthrough'}).click();
 await page.locator('.dashboard-controls[data-guide-highlight]').waitFor();
 await tour.getByRole('button',{name:'Skip walkthrough'}).click();
 await tour.waitFor({state:'hidden'});
 console.log('Portal tour navigated across Bills, the editor, PDF preview and Petitions');
 if(errors.length)throw Error(errors.join(' | '));
 return;
}
if(process.argv.includes('--filter-layout')){
 for(const width of [768,1024])for(const route of ['/dashboard','/cases','/recoveries']){
  await page.setViewportSize({width,height:900});await page.goto(base+route,{waitUntil:'networkidle'});await page.locator('.workspace-content').waitFor();await assertFits('Filters '+route+' '+width);
  const fits=await page.locator('.bill-filter-grid input,.bill-filter-grid select,.recovery-filter-grid input,.recovery-filter-grid select').evaluateAll(els=>els.filter(el=>el.getClientRects().length).every(el=>{const r=el.getBoundingClientRect(),p=el.closest('label').getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1;}));if(!fits)throw Error('A filter overflows its column '+route+' '+width);
  console.log('Filter columns and controls fit '+route+' '+width);
 }
 return;
}
if(process.argv.includes('--header')){
 for(const width of [320,1440]){
  await page.setViewportSize({width,height:900});
  for(const route of ['/dashboard','/cases','/recoveries','/reports','/invoices/synthetic-bill']){
   await page.goto(base+route,{waitUntil:'networkidle'});await page.locator('.workspace-content').waitFor();
   const redundant=await page.locator('.heading').innerText();
   if(/Advocate expense bill|Payments, client balances|Track petitions, hearings|A clear statement/.test(redundant))throw Error('Redundant header copy remains '+route);
   await assertFits('Compact header '+route+' '+width);
   if(route==='/dashboard'){
    if(await page.getByText('Keyboard shortcuts',{exact:true}).count())throw Error('Shortcut help remains');
    const search=page.getByRole('searchbox',{name:'Search bills',exact:true});await page.locator('main').focus();await page.keyboard.press('/');if(!await search.evaluate(el=>el===document.activeElement))throw Error('Search shortcut stopped working');
    await search.fill('no-such-synthetic-company');await page.waitForFunction(()=>document.querySelector('.dashboard-results').textContent.includes('0 of 1'));
    await page.getByRole('button',{name:'Clear filters',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.dashboard-results').textContent.includes('1 of 1'));
    await page.getByLabel('Bill date from',{exact:true}).fill('2026-12-20');await page.getByLabel('Bill date to',{exact:true}).fill('2026-12-01');await page.getByRole('alert').filter({hasText:'The end date'}).waitFor();
    await page.getByRole('button',{name:'Clear filters',exact:true}).click();await screenshot('bill-filters-'+width);
   }
  }
  if(width===1440){
   const avatar=page.getByRole('button',{name:'My account',exact:true});
   await avatar.focus();await page.keyboard.press('Enter');await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My Default Profile'}).waitFor();
   await assertFits('Avatar menu');await page.keyboard.press('Escape');
   if(!await avatar.evaluate(el=>el===document.activeElement))throw Error('Avatar did not regain keyboard focus');
   await avatar.click();await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My Default Profile'}).click();
  }else{
   await page.getByRole('button',{name:'Open navigation menu'}).click();await page.getByRole('button',{name:'My Default Profile',exact:true}).click();
  }
  await page.getByRole('dialog',{name:'My Default Profile'}).waitFor();await assertFits('Default profile '+width);await closeDialog();
  if(width===1440){
   await page.getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('combobox',{name:'Theme',exact:true}).selectOption('dark');await page.keyboard.press('Escape');await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
   await page.getByRole('button',{name:'My account',exact:true}).click();
   const background=await page.getByRole('dialog',{name:'Account and appearance'}).evaluate(el=>getComputedStyle(el).backgroundColor);if(background==='rgb(255, 255, 255)')throw Error('Avatar menu lost dark theme');
   await screenshot('avatar-menu-dark');await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('dialog',{name:'My account'}).waitFor();await assertFits('Account profile');await closeDialog();
  }
  console.log('Compact feature headers, profile access and account controls passed '+width);
 }
 if(errors.length)throw Error(errors.join(' | '));return;
}
const viewports=process.argv.includes('--actions')?[{width:393,height:852},{width:1440,height:900}]:layout?[{width:430,height:932},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:1280,height:900}]:process.argv.includes('--pdf')?[{width:1440,height:1000}]:(process.argv.includes('--dialogs')||process.argv.includes('--a11y'))?[]:process.argv.includes('--baseline')?[{width:1440,height:900}]:[{width:320,height:852},{width:375,height:852},{width:1440,height:1000}];
for(const viewport of viewports){
 const width=viewport.width;await page.setViewportSize(viewport);
 for(const route of process.argv.includes('--pdf')?(process.argv.includes('--office')?['/recoveries']:['/cases','/recoveries']):process.argv.includes('--baseline')?['/invoices/synthetic-bill']:['/dashboard','/cases','/recoveries','/reports','/invoices/synthetic-bill']){
  await page.goto(base+route,{waitUntil:'networkidle'});
  if(route==='/cases'||route==='/recoveries'){
   await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption(cases.allClients);
   await page.locator('.case-mobile-cards li,.recovery-mobile-cards li,.case-table tbody tr,.recovery-table tbody tr').first().waitFor({state:'attached'});
  }
  if(route==='/reports'){
   const select=page.locator('.report-client-step select'),values=await select.locator('option').evaluateAll(options=>options.map(option=>option.value).filter(Boolean));
   if(values[0])await select.selectOption(values[0]);
  }
  if(route.startsWith('/invoices/')&&!layout){
   await page.locator('#workspace-pane-tab-preview').waitFor();
   const previewTab=page.getByRole('button',{name:'Preview PDF',exact:true});
   if(await previewTab.isVisible())await previewTab.click();
   await waitForPdf('.preview-panel');await assertFits('Rendered bill preview '+width);
   const editorTab=page.getByRole('button',{name:'Edit Bill',exact:true});
   if(await editorTab.isVisible())await editorTab.click();
   if(width===320||width===1440)for(const label of ['Style & Template','Page options','Logo & Stamp','Check Bill']){await page.getByRole('button',{name:'More options',exact:true}).click();await page.getByRole('menuitem',{name:label,exact:true}).click();await page.getByRole('dialog',{name:label,exact:true}).waitFor();await assertFits('Editor '+label+' '+width);await closeDialog();}
  }
  await assertFits(route+' '+width);
  if(process.argv.includes('--badge')){
    await page.locator('.workspace-content').waitFor();
    await page.evaluate(()=>{const frame=document.createElement('iframe');frame.id='nl-badge-frame';frame.title='Powered by Netlify';frame.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(frame);});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const safe=await page.evaluate(()=>{const top=document.getElementById('nl-badge-frame').getBoundingClientRect().top;return Math.abs(document.querySelector('.workspace-content').getBoundingClientRect().bottom-innerHeight)<=1&&[...document.querySelectorAll('.floating-editor-actions,.floating-register-actions')].every(el=>el.getBoundingClientRect().bottom<=top-2);});
    if(!safe)throw Error('Netlify badge overlaps application '+route+' '+JSON.stringify(await page.evaluate(()=>({workspace:document.querySelector('.workspace-content').getBoundingClientRect().toJSON(),badge:document.getElementById('nl-badge-frame').getBoundingClientRect().toJSON(),actions:[...document.querySelectorAll('.floating-editor-actions,.floating-register-actions')].map(el=>el.getBoundingClientRect().toJSON())}))));
    await page.evaluate(()=>document.getElementById('nl-badge-frame').style.height='64px');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.evaluate(()=>document.getElementById('nl-badge-frame').remove());
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    console.log('Hosting badge insertion, resize and removal passed '+route+' '+viewport.width);
  }
  if(process.argv.includes('--actions')){const bad=await page.locator('.heading > .actions').evaluateAll(groups=>groups.filter(el=>el.getClientRects().length).filter(el=>Math.abs(el.getBoundingClientRect().right-el.parentElement.getBoundingClientRect().right)>2).map(el=>el.className));if(bad.length)throw Error('Toolbar not right aligned '+route+' '+bad.join(','));const edges=await page.locator('.heading > .actions').evaluateAll(groups=>groups.filter(el=>el.getClientRects().length).filter(el=>{const buttons=[...el.querySelectorAll('button,a,select')].filter(x=>x.getClientRects().length);return buttons.length&&Math.abs(Math.max(...buttons.map(x=>x.getBoundingClientRect().right))-el.parentElement.getBoundingClientRect().right)>2;}).map(el=>el.className));if(edges.length)throw Error('Visible buttons not right aligned '+route);const docked=await page.locator('.floating-editor-actions,.floating-register-actions').evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).position==='fixed'&&Math.abs(innerWidth-el.getBoundingClientRect().right-16)<=2&&Math.abs(innerHeight-el.getBoundingClientRect().bottom-96)<=2));if(!docked)throw Error('Primary actions not fixed to bottom right '+route);}
  if(width===375||width===1440)await screenshot(route.split('/')[1]+'-'+width);
  console.log(route+' '+width+'x'+viewport.height+' passed');
  if(!layout&&(width===320||width===1440)&&route.startsWith('/invoices/')){
   for(const name of ['Import','Status','History','Export']){
    await page.getByRole('button',{name,exact:true}).click();
    await page.locator('dialog[open]').last().waitFor();
    await assertFits('Bill '+name+' dialog '+width);
    await closeDialog();
   }
  }
  if(!layout&&(width===320||width===1440)&&route==='/dashboard'){
   await page.getByRole('button',{name:'Trash',exact:true}).click();await assertFits('Trash '+width);await closeDialog();
   if(width===320)await page.getByRole('button',{name:'Open navigation menu'}).click();
   await page.getByRole('link',{name:'Bill backups',exact:true}).locator('visible=true').click();await page.locator('dialog[open]').last().waitFor();await assertFits('Bill backup '+width);await closeDialog();
   if(width===320){await page.getByRole('button',{name:'Open navigation menu'}).click();await page.getByRole('dialog',{name:'Navigation menu'}).waitFor();await assertFits('Mobile navigation');await screenshot('navigation-320');await page.getByRole('button',{name:'My Default Profile',exact:true}).click();}
   else {await page.getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My Default Profile',exact:true}).click();}
   await page.getByRole('dialog',{name:'My Default Profile'}).waitFor();await page.getByRole('button',{name:'Edit profile',exact:true}).click();await assertFits('Default profile '+width);await closeDialog();
  }
  if(!layout&&(width===375||width===1440)&&(route==='/cases'||route==='/recoveries')){
   await page.getByRole('button',{name:'Print register',exact:true}).click();
   await page.getByRole('button',{name:'Preview PDF',exact:true}).click();
   await page.getByRole('dialog',{name:'Final PDF preview'}).waitFor({timeout:45000});
   await waitForPdf('.register-pdf-dialog');
   const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF',exact:true}).click();const file=path.join(output,route.slice(1)+'-register.pdf');await (await downloaded).saveAs(file);
   const {PDFDocument}=require(path.join(root,'../backend/node_modules/pdf-lib'));const document=await PDFDocument.load(fs.readFileSync(file));for(const p of document.getPages())if(Math.abs(p.getWidth()-841.89)>1||Math.abs(p.getHeight()-595.28)>1)throw Error('Register is not A4 landscape');if(process.argv.includes('--pdf')&&document.getPageCount()<2)throw Error('Multi-page register fixture was not paginated');console.log(route+' PDF: '+document.getPageCount()+' A4 landscape pages');
   if(process.argv.includes('--pdf')){const text=await extractedPdf(file),pattern=route==='/cases'?/Example Trading Ltd/g:/25[.]50/g;if((text.match(pattern)||[]).length!==12)throw Error('Register PDF lost a table value');if(route==='/recoveries'&&/Advocate fee|Fee due|Office fee/.test(text))throw Error('Client copy leaked office fees');console.log(route+' PDF retained all 12 table values');}
   await assertFits('Register PDF '+route);await screenshot(route.slice(1)+'-pdf-393');await closeDialog();
   if(process.argv.includes('--pdf')&&route==='/recoveries'){await page.getByLabel('Include 10% Advocate Fee & Balance in Print / CSV').click();await page.getByRole('button',{name:'Yes, include fee details',exact:true}).click();await page.getByRole('button',{name:'Print register',exact:true}).click();await page.getByRole('button',{name:'Preview PDF',exact:true}).click();await waitForPdf('.register-pdf-dialog');const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF',exact:true}).click();const office=path.join(output,'office-register.pdf');await(await downloaded).saveAs(office);const text=await extractedPdf(office);if(!text.includes('Advocate Fee')||!text.includes('Office copy'))throw Error('Office copy lost its confirmed fee columns');console.log('Confirmed office PDF includes fee columns');await closeDialog();}
  }
 }
}
if(layout){if(errors.length)throw Error(errors.join(' | '));console.log('Additional phone, landscape, tablet and laptop layouts passed');return;}

if(process.argv.includes('--dialogs')){
 for(const width of [320,1440]){
  await page.setViewportSize({width,height:900});
  for(const [route,label,more] of [['/cases','New petition','More petition actions'],['/recoveries','New recovery','More recovery actions']]){
   await page.goto(base+route,{waitUntil:'networkidle'});
   await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption(cases.allClients);
   await page.getByRole('button',{name:label,exact:true}).first().click();await page.locator('dialog[open]').waitFor();await assertFits(label+' '+width);
   await screenshot(route.slice(1)+'-form-'+width);await closeDialog();
   const moreButton=page.getByRole('button',{name:more,exact:true});
   if(await moreButton.isVisible()){await moreButton.click();await page.getByRole('button',{name:route==='/cases'?'Petition backups':'Recovery backups',exact:true}).last().click();}
   else await page.getByRole('button',{name:route==='/cases'?'Petition backups':'Recovery backups',exact:true}).first().click();
   await page.locator('dialog[open]').waitFor();await assertFits(route+' backup '+width);await closeDialog();
   await page.getByRole('button',{name:route==='/cases'?/^Edit(?: case \d+)?$/:/^Edit \/ add payment$/}).locator('visible=true').first().click();
   await page.locator('dialog[open]').waitFor();await assertFits(route+' editing '+width);await closeDialog();
  }
  await page.goto(base+'/dashboard?action=clients',{waitUntil:'networkidle'});
  await page.locator('dialog[open]').waitFor();await assertFits('Saved clients '+width);await closeDialog();
 }
 await page.setViewportSize({width:393,height:852});await page.goto(base+'/dashboard',{waitUntil:'networkidle'});
 const toggle=page.getByRole('button',{name:'Open navigation menu'});await toggle.click();
 const navigation=page.getByRole('dialog',{name:'Navigation menu'});await navigation.waitFor();
 await page.keyboard.press('Escape');await navigation.waitFor({state:'detached'});
 if(!await toggle.evaluate(el=>el===document.activeElement))throw Error('Navigation did not restore keyboard focus');
 await toggle.click();await navigation.waitFor();await page.locator('.ant-drawer-mask').click({position:{x:370,y:100}});
 await navigation.waitFor({state:'detached'});
 console.log('Mobile and desktop register forms, backups, clients and keyboard navigation passed');
}

await page.setViewportSize({width:1440,height:1000});await page.goto(base+'/dashboard',{waitUntil:'networkidle'});
await page.getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('combobox',{name:'Theme',exact:true}).selectOption('dark');await page.keyboard.press('Escape');
await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
await assertFits('Dark dashboard');await screenshot('dashboard-dark-1440');
await page.getByRole('button',{name:'My account'}).click();await page.getByRole('dialog',{name:'Account and appearance'}).getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('dialog',{name:'My account'}).waitFor();await assertFits('Account modal');await screenshot('account-dark-1440');await closeDialog();

if(process.argv.includes('--a11y')){
 const AxeBuilder=require('@axe-core/playwright').default,failures=[];
 for(const route of ['/dashboard','/cases','/recoveries','/reports','/invoices/synthetic-bill']){
  await page.goto(base+route,{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'My account',exact:true}).click();await page.getByRole('combobox',{name:'Theme',exact:true}).selectOption('dark');await page.keyboard.press('Escape');
  if(route==='/cases'||route==='/recoveries')await page.locator('select').filter({has:page.getByRole('option',{name:'Select a client...',exact:true})}).selectOption(cases.allClients);
  await page.waitForTimeout(350);
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  for(const violation of result.violations)failures.push({route,id:violation.id,impact:violation.impact,nodes:violation.nodes.slice(0,6).map(n=>({target:n.target,summary:n.failureSummary}))});
 }
 fs.writeFileSync(path.join(output,'accessibility.json'),JSON.stringify(failures,null,2));
 console.log(JSON.stringify(failures));
 if(failures.length)throw Error('Accessibility violations found');
}

const anonymous=await browser.newContext({viewport:{width:393,height:852}});
await anonymous.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
const login=await anonymous.newPage();await login.goto(base,{waitUntil:'networkidle'});
if(await login.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Sign-in page overflows');
await login.screenshot({path:path.join(output,'sign-in-393.png')});
for(const width of [320,1440]){
 await login.setViewportSize({width,height:900});
 for(const label of ['Create account','Forgot password?']){
  await login.goto(base,{waitUntil:'networkidle'});await login.getByRole('button',{name:label,exact:true}).click();
  if(await login.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(label+' page overflows '+width);
  await login.screenshot({path:path.join(output,(label==='Create account'?'create-account':'reset-password')+'-'+width+'.png')});
 }
}
await anonymous.close();
console.log('Authentication pages, dark theme and account dialog passed');
if(errors.length)throw Error(errors.join(' | '));
}finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
