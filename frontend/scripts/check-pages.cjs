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
const preset=model.presetSchema.parse({id:'synthetic-profile',name:'InvoiceLedger — My Default Profile',issuer:draft.snapshot.issuer,createdAt:'2026-12-13T00:00:00Z'});
const base='http://localhost:3001';
async function extractedPdf(file){const{fork}=require('node:child_process');const worker=fork(path.resolve(root,'../backend/import-file/extract-worker.mjs'),[],{stdio:['ignore','ignore','ignore','ipc'],serialization:'advanced'});return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{worker.kill();reject(Error('PDF extraction timed out'));},10000);worker.once('message',value=>{clearTimeout(timer);worker.kill();value.error?reject(Error(value.error)):resolve(value.text);});worker.send({data:fs.readFileSync(file),mime:'application/pdf'});});}
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const context=await browser.newContext();
await context.addInitScript(({client})=>{
  const username='synthetic-user',prefix='CognitoIdentityServiceProvider.'+client+'.',now=Math.floor(Date.now()/1000);
  const token=kind=>btoa(JSON.stringify({alg:'none'}))+'.'+btoa(JSON.stringify({sub:username,aud:client,token_use:kind,iat:now,exp:now+3600}))+'.synthetic';
  localStorage.setItem(prefix+'LastAuthUser',username);
  for(const [key,value] of Object.entries({idToken:token('id'),accessToken:token('access'),refreshToken:'synthetic',clockDrift:'0'}))localStorage.setItem(prefix+username+'.'+key,value);
  localStorage.setItem('invoice-ledger:session:'+client+':expiresAt',String(Date.now()+3600000));
},{client:env.REACT_APP_ClientId});
await context.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.origin===base)return route.continue();
 const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'};
 if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
 const resource=url.pathname.replace(/^\/prod/,'');
 const page=items=>({items,cursor:null});
 let data;
 if(resource==='/api/session')data={owner:'synthetic-user'};
 else if(resource==='/api/settings')data=route.request().method()==='PUT'?{...route.request().postDataJSON(),version:route.request().postDataJSON().version+1}:model.settingsSchema.parse({});
 else if(resource==='/api/invoices/synthetic-bill')data=invoice;
 else if(resource==='/api/invoices')data=page([invoice]);
 else if(resource==='/api/presets')data=page([preset]);
 else if(resource==='/api/assets'||/^\/api\/invoices\/synthetic-bill\/(revisions|exports|originals)$/.test(resource))data=page([]);
 else if(resource==='/api/msmepetitions/cases')data=page(process.argv.includes('--pdf')?Array.from({length:12},(_,i)=>({...petition,id:'case-'+i,serialNo:i+1,arbitrationNotes:i===0?'Example arbitration note and retained order details. '.repeat(3):''})):[petition]);
 else if(resource==='/api/msmepetitions/recoveries')data=page(process.argv.includes('--pdf')?Array.from({length:12},(_,i)=>({...recovery,id:'recovery-'+i,serialNo:i+1,recoveries:recovery.recoveries.map(p=>({...p,particulars:i===0?'Example payment reference and retained correspondence. '.repeat(2):p.particulars}))})):[recovery]);
 else return route.abort();
 return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
});
const page=await context.newPage();
const errors=[];page.on('pageerror',error=>errors.push(error.message));

const output=path.join(root,'../.invoice-ledger-artifacts/ui');fs.mkdirSync(output,{recursive:true});
async function assertFits(name){
 const result=await page.evaluate(()=>{
  const width=innerWidth,items=[...document.querySelectorAll('.app-bar .app-tools > button,.editor-heading .actions > button,.floating-editor-actions button,.floating-register-actions button,dialog[open],.ant-modal-content')];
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
if(process.argv.includes('--editor-layout')){
 for(const viewport of [{width:1920,height:1000},{width:1440,height:900},{width:1024,height:768},{width:393,height:852},{width:320,height:852},{width:844,height:390}]){
  await page.setViewportSize(viewport);await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'networkidle'});await page.getByRole('tab',{name:'Content',exact:true}).waitFor();
  if(process.argv.includes('--empty-entry')){
   await page.getByLabel('Particular',{exact:true}).waitFor({state:'attached'});
   await page.getByRole('button',{name:'Sections',exact:true}).click();await page.getByRole('menuitem',{name:'Collapse all',exact:true}).click();
   if(await page.locator('.editor-form-scroll details[open]').count())throw Error('Sections did not collapse');
   await page.getByRole('button',{name:'Sections',exact:true}).click();await page.getByRole('menuitem',{name:'Expand all',exact:true}).click();
   const values=await page.locator('.editor-form-scroll details').evaluateAll(els=>els.every(el=>el.open));if(!values)throw Error('Sections did not expand');
  }
  const form=page.locator('.editor-form-scroll'),preview=page.getByRole('tab',{name:'Preview',exact:true}),split=!(await preview.isVisible());
  if(split)await waitForPdf('.preview-panel');
  const initial=await page.evaluate(()=>{const f=document.querySelector('.editor-fields'),p=document.querySelector('.preview-panel'),a=document.querySelector('.floating-editor-actions'),h=document.querySelector('.editor-heading'),t=h.querySelector('.actions');return{form:f.getBoundingClientRect().top,preview:p.getBoundingClientRect().top,actions:a.getBoundingClientRect().top,right:t.getBoundingClientRect().right,edge:h.getBoundingClientRect().left+h.clientWidth,tabs:document.querySelector('.editor-pane-controls .tabs').getBoundingClientRect().top,height:document.querySelector('.editor-form-scroll').clientHeight,scroll:document.querySelector('.editor-form-scroll').scrollHeight};});
  if(initial.height<80)throw Error('Form has no usable scroll area '+viewport.width);
  if(Math.abs(initial.right-initial.edge)>2)throw Error('Header actions are not aligned right '+viewport.width);
  if(split&&Math.abs(initial.form-initial.preview)>1)throw Error('Panes start at different heights');
  await form.evaluate(el=>el.scrollTop=el.scrollHeight);
  const after=await page.evaluate(()=>({preview:document.querySelector('.preview-panel').getBoundingClientRect().top,actions:document.querySelector('.floating-editor-actions').getBoundingClientRect().top,page:document.querySelector('.page.editor').scrollTop,scroll:document.querySelector('.editor-form-scroll').scrollTop}));
  if(after.scroll<=0||Math.abs(after.actions-initial.actions)>1||after.page!==0||(split&&Math.abs(after.preview-initial.preview)>1))throw Error('Pane scrolling moved fixed controls '+viewport.width);
  const pinned=await page.locator('.editor-fields').evaluate(el=>{const tabs=el.querySelector('.editor-pane-controls > .tabs').getBoundingClientRect(),form=el.getBoundingClientRect();return {top:tabs.top,form:form.top,bottom:tabs.bottom,edge:form.bottom,padding:parseFloat(getComputedStyle(el).paddingTop)};});if(Math.abs(pinned.top-initial.tabs)>1||pinned.bottom>=pinned.edge)throw Error('Editor tabs did not stay pinned '+viewport.width+' '+JSON.stringify(pinned));await screenshot('editor-scrolled-'+viewport.width);
  await form.evaluate(el=>el.scrollTop=0);
  if(!split){await preview.click();await waitForPdf('.preview-panel');}
  await assertFits('Independent editor '+viewport.width);await screenshot('editor-layout-'+viewport.width);
  console.log('Independent panes and fixed right-aligned actions passed '+viewport.width+'x'+viewport.height);
 }
 return;
}

if(process.argv.includes('--preview')){for(const width of [320,1440]){await page.setViewportSize({width,height:900});await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'networkidle'});await page.getByRole('tab',{name:'Content',exact:true}).waitFor();const tab=page.getByRole('tab',{name:'Preview',exact:true});if(await tab.isVisible())await tab.click();await waitForPdf('.preview-panel');await assertFits('Final preview toolbar '+width);if(await page.locator('.viewer-bar .complete-field-value').count())throw Error('Zoom value duplicated');const fits=await page.locator('.viewer-controls').evaluateAll(nodes=>nodes.every(el=>{const p=el.closest('.viewer'),r=el.getBoundingClientRect(),b=p.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1;}));if(!fits)throw Error('Preview controls overflow');}console.log('Final PDF preview controls fit at 320 and 1440');return;}
if(process.argv.includes('--fields')){for(const width of [320,1440]){await page.setViewportSize({width,height:900});await page.goto(base+'/invoices/synthetic-bill',{waitUntil:'networkidle'});const name=page.getByRole('textbox',{name:'Document name',exact:true});await name.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('.complete-field-value')].some(el=>el.textContent.startsWith('Monthly professional services')));const field=page.getByRole('textbox',{name:'Particular',exact:true}).first();await field.fill('Long professional services description and retained correspondence. '.repeat(8));await page.waitForFunction(()=>[...document.querySelectorAll('textarea')].some(el=>el.value.startsWith('Long professional')&&el.clientHeight>=el.scrollHeight-2));await assertFits('Full field values '+width);await screenshot('readable-fields-'+width);}if(await page.locator('.viewer-bar .complete-field-value').count())throw Error('Preview toolbar duplicated a readable zoom value');console.log('Full long input and textarea values remain visible at 320 and 1440');return;}
if(process.argv.includes('--badge-fixed')){
 for(const viewport of [{width:320,height:852},{width:393,height:852},{width:768,height:1024},{width:1024,height:768},{width:1920,height:1000},{width:844,height:390}]){
  await page.setViewportSize(viewport);
  for(const route of ['/invoices/synthetic-bill','/cases','/recoveries']){
   await page.goto(base+route,{waitUntil:'networkidle'});await page.locator('.workspace-content').waitFor();
   await page.evaluate(()=>{const marker=document.createElement('script');marker.dataset.nfVariant='public';document.head.append(marker);});
   await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--hosting-badge-clearance')==='96px');
   const actions=page.locator('.floating-editor-actions,.floating-register-actions');await actions.waitFor();
   const verify=async()=>{await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const result=await actions.evaluate(el=>{const r=el.getBoundingClientRect(),frame=document.getElementById('nl-badge-frame'),top=frame?frame.getBoundingClientRect().top:innerHeight-96;return {fixed:getComputedStyle(el).position==='fixed',clear:r.bottom<=top-8,left:r.left>=0,right:r.right<=innerWidth,top:r.top>=0,clickable:[...el.querySelectorAll('button')].filter(b=>!b.disabled).every(b=>{const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit&&b.contains(hit);})};});if(Object.values(result).some(v=>!v))throw Error('Badge action protection failed '+route+' '+JSON.stringify(viewport)+' '+JSON.stringify(result));};
   await verify();
   await page.evaluate(()=>{const f=document.createElement('iframe');f.id='nl-badge-frame';f.title='Powered by Netlify';f.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(f);});await verify();
   await page.evaluate(()=>document.getElementById('nl-badge-frame').style.height='160px');await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--hosting-badge-clearance')==='160px');await verify();
   await page.evaluate(()=>document.getElementById('nl-badge-frame').remove());await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--hosting-badge-clearance')==='96px');await verify();
   if(route.startsWith('/invoices'))await screenshot('fixed-above-netlify-'+viewport.width);
  }
  console.log('Fixed clickable actions above badge passed '+viewport.width+'x'+viewport.height);
 }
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
   await page.getByRole('tab',{name:'Content',exact:true}).waitFor();
   const previewTab=page.getByRole('tab',{name:'Preview',exact:true});
   if(await previewTab.isVisible())await previewTab.click();
   await waitForPdf('.preview-panel');await assertFits('Rendered bill preview '+width);
   const editorTab=page.getByRole('tab',{name:'Editor',exact:true});
   if(await editorTab.isVisible())await editorTab.click();
   if(width===320||width===1440)for(const tab of ['Design','Fields & columns','Branding','Checks','Content']){await page.getByRole('tab',{name:tab,exact:true}).click();await assertFits('Editor '+tab+' '+width);}
  }
  await assertFits(route+' '+width);
  if(process.argv.includes('--badge')){
    await page.locator('.workspace-content').waitFor();
    await page.evaluate(()=>{const frame=document.createElement('iframe');frame.id='nl-badge-frame';frame.title='Powered by Netlify';frame.style.cssText='position:fixed;right:0;bottom:0;width:216px;height:92px;border:0;z-index:2147483645';document.body.append(frame);});
    await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--hosting-badge-clearance')==='96px');
    const safe=await page.evaluate(()=>{const top=document.getElementById('nl-badge-frame').getBoundingClientRect().top;return document.querySelector('.workspace-content').getBoundingClientRect().bottom<=top+1&&[...document.querySelectorAll('.floating-editor-actions,.floating-register-actions')].every(el=>el.getBoundingClientRect().bottom<=top-8);});
    if(!safe)throw Error('Netlify badge overlaps application '+route+' '+JSON.stringify(await page.evaluate(()=>({workspace:document.querySelector('.workspace-content').getBoundingClientRect().toJSON(),badge:document.getElementById('nl-badge-frame').getBoundingClientRect().toJSON(),actions:[...document.querySelectorAll('.floating-editor-actions,.floating-register-actions')].map(el=>el.getBoundingClientRect().toJSON())}))));
    await page.evaluate(()=>document.getElementById('nl-badge-frame').style.height='64px');
    await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--hosting-badge-clearance')==='96px');
    await page.evaluate(()=>document.getElementById('nl-badge-frame').remove());
    await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--hosting-badge-clearance')==='96px');
    console.log('Hosting badge insertion, resize and removal passed '+route+' '+viewport.width);
  }
  if(process.argv.includes('--actions')){const bad=await page.locator('.heading > .actions').evaluateAll(groups=>groups.filter(el=>el.getClientRects().length).filter(el=>Math.abs(el.getBoundingClientRect().right-el.parentElement.getBoundingClientRect().right)>2).map(el=>el.className));if(bad.length)throw Error('Toolbar not right aligned '+route+' '+bad.join(','));const edges=await page.locator('.heading > .actions').evaluateAll(groups=>groups.filter(el=>el.getClientRects().length).filter(el=>{const buttons=[...el.querySelectorAll('button,a,select')].filter(x=>x.getClientRects().length);return buttons.length&&Math.abs(Math.max(...buttons.map(x=>x.getBoundingClientRect().right))-el.parentElement.getBoundingClientRect().right)>2;}).map(el=>el.className));if(edges.length)throw Error('Visible buttons not right aligned '+route);const docked=await page.locator('.floating-editor-actions,.floating-register-actions').evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).position==='fixed'&&Math.abs(innerWidth-el.getBoundingClientRect().right-16)<=2&&Math.abs(innerHeight-el.getBoundingClientRect().bottom-16-parseFloat(document.documentElement.style.getPropertyValue('--hosting-badge-clearance')||'0'))<=2));if(!docked)throw Error('Primary actions not fixed to bottom right '+route);}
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
