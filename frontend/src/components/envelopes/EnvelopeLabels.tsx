import {useEffect,useMemo,useRef,useState,type ChangeEvent} from 'react';
import {Camera,Download,Eye,Plus,Upload} from 'lucide-react';
import {presets} from '../../services/presetsApi';
import {downloadBlob} from '../../services/files';
import {createEnvelopeBackup,mergeEnvelopeBackup,readEnvelopeBackup} from './envelopeBackup';
import {useWorkspace} from '../invoices/Workspace';
import {Dialog} from '../invoices/Controls';
import {useDefaultProfile} from '../invoices/defaultProfile';
import {isUploadedSource,missing,newBatch,newRecipient,review,suspiciousPhones,type Address,type Recipient,type Source} from './model';
import {EnvelopePhotoCrop} from './EnvelopePhotoCrop';
import {isPhotoFile} from './photo';
import {EnvelopePdfPreview} from './EnvelopePdfPreview';
import {DEFAULT_LABEL_LAYOUT} from './labelsPdf';
import {AddressFields,RecipientForm} from './Review';
import {envelopeSenderRequest,hasSender,sameSender,selectEnvelopeSender,senderFromProfile} from './sender';
import {reason,useEnvelopeDrafts} from './useEnvelopeDrafts';
import './envelopes.css';

export function EnvelopeLabels() {
  const {owner}=useWorkspace();
  return <EnvelopeWorkspace key={owner} owner={owner}/>;
}

function EnvelopeWorkspace({owner}:{owner:string}) {
  const store=useEnvelopeDrafts(owner);
  const {profile,profiles,loading:loadingProfile,failure:profileFailure}=useDefaultProfile(owner);
  const profileSender=useMemo(()=>senderFromProfile(profile),[profile]);
  const {drafts,batch,storageError,inflight,job,commit,patch,removeFiles,changePage,addFiles,addTypedRecipient}=store;
  const cloudSender=useMemo(()=>profiles&&selectEnvelopeSender(profiles),[profiles]);
  const [savedSender,setSavedSender]=useState<Address>();
  const [senderSaving,setSenderSaving]=useState(false);
  const autoSyncStarted=useRef(false);
  const senderWrite=useRef(false);
  const defaultSender=savedSender??cloudSender??drafts?.defaultSender??profileSender;
  const [selectedId,setSelectedId]=useState('');
  const [uploadNotice,setUploadNotice]=useState('');
  const [backupBusy,setBackupBusy]=useState(false);
  const [backupStatus,setBackupStatus]=useState('');
  const [pdfStatus,setPdfStatus]=useState('');
  const [downloadedId,setDownloadedId]=useState('');
  const [previewOpen,setPreviewOpen]=useState(false);
  const [photo,setPhoto]=useState<File>();
  const [deleteOpen,setDeleteOpen]=useState(false);
  const [fileRemoval,setFileRemoval]=useState<Source|'all'>();
  const upload=useRef<HTMLInputElement>(null);
  const backupInput=useRef<HTMLInputElement>(null);
  const camera=useRef<HTMLInputElement>(null);
  const nameInput=useRef<HTMLInputElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const previewButton=useRef<HTMLButtonElement>(null);
  const sources=batch?.sources;
  const result=useMemo(()=>sources&&review({sources}),[sources]);
  const recipients=result?.items??[];
  const pending=recipients.filter(item=>!item.entry.excluded&&(item.page.proposed||(!item.entry.approved&&!item.duplicate)
    ||result?.issues.some(issue=>issue.id===item.entry.id)));
  const pendingIds=new Set(pending.map(item=>item.entry.id));
  const selected=recipients.find(item=>item.entry.id===selectedId)??pending[0];
  const manualPage=selected??recipients.find(item=>item.page.issue&&item.entry.approved);
  const canAddManually=!!manualPage?.page.issue&&manualPage.page.recipients.some(entry=>entry.approved&&!entry.excluded);
  const senderMissing=batch?missing(batch.sender,true):[];
  const senderPhoneIssue=!!batch&&suspiciousPhones(batch.sender.phones);
  const processing=!!inflight||!!job.current||!!batch?.sources.some(source=>!source.excluded&&source.status==='queued');
  const blocked=processing||backupBusy||senderSaving||!!senderMissing.length||senderPhoneIssue||!!result?.issues.length||!result?.printed.length;
  const problemSources=batch?.sources.filter(source=>!source.excluded&&result?.issues.some(issue=>issue.id===source.id)
    &&!source.pages.some(page=>page.proposed))??[];
  const uploadedFiles=batch?.sources.filter(source=>isUploadedSource(source)&&!source.excluded)??[];
  const hasFiles=uploadedFiles.length>0;
  const removingCopies=!!fileRemoval&&fileRemoval!=='all'&&uploadedFiles.some(source=>source.duplicateOf===fileRemoval.id);
  const isDownloaded=!!batch&&downloadedId===batch.id;
  const senderChoice=batch?.senderChoice??(batch&&hasSender(batch.sender)?'custom':'default');
  const showSenderFields=senderChoice==='custom'||(!loadingProfile&&!!senderMissing.length)||senderPhoneIssue;
  const defaultName=(senderChoice==='default'&&batch?.sender.name)||defaultSender?.name;
  const envelopeDefault=!!(savedSender??cloudSender??drafts?.defaultSender);
  const layout=batch?.labelLayout??(batch?.spacious?{rows:2,columns:2}:DEFAULT_LABEL_LAYOUT);

  useEffect(()=>{
    if(batch&&defaultSender&&(batch.senderChoice==='default'||(!batch.senderChoice&&!hasSender(batch.sender)))
      &&(!batch.senderChoice||!sameSender(batch.sender,defaultSender))){
      patch({sender:{...defaultSender},senderChoice:'default',senderConfirmed:false});
    }
  },[batch,defaultSender,patch]);

  useEffect(()=>{
    const local=drafts?.defaultSender;
    if(!local||missing(local,true).length||suspiciousPhones(local.phones)||!profiles||savedSender||cloudSender||autoSyncStarted.current||senderWrite.current)return;
    autoSyncStarted.current=true;
    senderWrite.current=true;
    let active=true;
    void presets.create(envelopeSenderRequest(local)).then(()=>{
      if(active)setSavedSender(local);
    }).catch(()=>{
      if(active)setPdfStatus('The sender is saved on this device. Choose Custom sender to retry syncing it to your account.');
    }).finally(()=>{senderWrite.current=false;});
    return ()=>{active=false;};
  },[drafts?.defaultSender,profiles,savedSender,cloudSender]);

  function pick(files:File[]) {
    if(!files.length||backupBusy)return;
    setUploadNotice(batch&&files.length+uploadedFiles.length>60?'This draft can hold up to 60 files. Extra files were left out.':'');
    setPdfStatus('');
    addFiles(files);
  }
  function chooseFiles(files:File[],capture=false) {
    if(backupBusy||!files.length)return;
    if(files.length===1&&(capture||isPhotoFile(files[0]))){setPhoto(files[0]);return;}
    pick(files);
  }
  function onUpload(event:ChangeEvent<HTMLInputElement>,capture=false) {
    if(event.target.files)chooseFiles(Array.from(event.target.files),capture);
    event.target.value='';
  }
  function editRecipient(update:(entry:Recipient)=>Recipient,finish=false) {
    if(!selected)return;
    changePage(selected.source.id,selected.page.number,page=>({...page,
      recipients:page.recipients.map(entry=>entry.id===selected.entry.id?update(entry):entry),
      ...(finish?{proposed:undefined,proposalPreview:undefined,proposalRotation:undefined}:{})}));
    setPdfStatus('');
    if(finish){
      setSelectedId('');
      requestAnimationFrame(()=>{
        const button=previewButton.current;
        const target=button&&!button.disabled?button:heading.current;
        target?.focus({preventScroll:true});
        target?.scrollIntoView({block:'nearest'});
      });
    }
  }
  function openRecipientEntry(id:string) {
    setSelectedId(id);
    setPdfStatus('');
    requestAnimationFrame(()=>{
      nameInput.current?.focus({preventScroll:true});
      nameInput.current?.scrollIntoView({block:'nearest'});
    });
  }
  function enterAddress() {
    const id=addTypedRecipient();
    if(id)openRecipientEntry(id);
  }
  function addFromSourcePage() {
    if(!manualPage||processing)return;
    const entry=newRecipient();
    changePage(manualPage.source.id,manualPage.page.number,page=>({...page,recipients:[...page.recipients,entry]}));
    openRecipientEntry(entry.id);
  }
  function setSender(sender:Address) {
    patch({sender,senderChoice:'custom',senderConfirmed:false});setPdfStatus('');
  }
  function changeSender(choice:string) {
    if(!batch)return;
    const sender=choice==='default'?defaultSender
      : choice==='profile'?profileSender
      : choice==='custom'?batch.sender
      : drafts?.profiles.find(item=>'saved:'+item.id===choice)?.address;
    if(!sender)return;
    patch({sender:{...sender},senderChoice:choice,senderConfirmed:false});
    setPdfStatus('');
  }
  async function saveDefaultSender() {
    if(!batch||senderMissing.length||senderPhoneIssue||senderWrite.current)return;
    const sender={...batch.sender};
    senderWrite.current=true;
    setSenderSaving(true);
    setPdfStatus('Saving the account sender…');
    try {
      await presets.create(envelopeSenderRequest(sender));
      setSavedSender(sender);
      commit(value=>({...value,defaultSender:sender,batches:value.batches.map(item=>
        item.id===batch.id&&sameSender(item.sender,sender)?{...item,senderChoice:'default'}:item)}));
      setPdfStatus('Default sender saved to your account.');
    } catch {
      setPdfStatus('The default sender could not be synced. Your current draft still has the address. Try saving again.');
    } finally {
      senderWrite.current=false;
      setSenderSaving(false);
    }
  }
  function downloadBackup() {
    if(!drafts||processing||backupBusy)return;
    try {
      downloadBlob(createEnvelopeBackup(drafts),'nyaydesk-envelope-backup.envelopes');
      setBackupStatus('Envelope backup downloaded.');
    } catch(error) {setBackupStatus(reason(error));}
  }
  async function restoreBackup(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file||processing||backupBusy)return;
    setBackupBusy(true);
    setBackupStatus('Reading envelope backup…');
    try {
      const source=await readEnvelopeBackup(file);
      let added=0;
      const stored=commit(current=>{
        const merged=mergeEnvelopeBackup(current,source);
        added=merged.added;
        return merged.drafts;
      },true);
      if(!stored)return;
      setSelectedId('');
      setUploadNotice('');
      setPdfStatus('');
      await stored;
      setBackupStatus(added ? 'Restored '+added+(added===1?' draft.':' drafts.') : 'These drafts are already in this browser.');
    } catch(error) {setBackupStatus(reason(error));}
    finally {setBackupBusy(false);}
  }
  function selectDraft(id:string) {
    commit(value=>({...value,current:id}));setSelectedId('');setUploadNotice('');setPdfStatus('');
  }
  function newDraft() {
    if(!batch||!drafts)return;
    const next={...newBatch(),title:'Envelope labels · '+(drafts.batches.length+1)};
    commit(value=>({...value,batches:[next,...value.batches],current:next.id}));
    setSelectedId('');setUploadNotice('');setPdfStatus('');
  }
  function confirmFileRemoval() {
    if(!fileRemoval||processing)return;
    const sourceId=fileRemoval==='all'?undefined:fileRemoval.id;
    removeFiles(sourceId);
    if(!sourceId||selected?.source.id===sourceId||selected?.source.duplicateOf===sourceId)setSelectedId('');
    setPreviewOpen(false);setFileRemoval(undefined);setUploadNotice('');setPdfStatus('');
  }

  return <main id="main" className="page envelope-page" tabIndex={-1}>
    <header className="heading"><h1>Envelope Labels</h1></header>
    {storageError&&<p role="alert">{storageError}</p>}
    {!drafts&&!storageError&&<p role="status">Opening your draft…</p>}
    {drafts&&batch&&result&&<>
      <section className="panel envelope-panel stack" aria-labelledby="envelope-intake-title"
        onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();chooseFiles(Array.from(event.dataTransfer.files));}}>
        <div className="envelope-row">
          <div><h2 id="envelope-intake-title">Add recipients</h2><p className="muted">PDF or photos · up to 16 MiB per file</p></div>
          <input hidden ref={upload} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf" onChange={onUpload}/>
          <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={event=>onUpload(event,true)}/>
          <div className="envelope-entry-actions">
            <button type="button" className="envelope-camera primary" disabled={backupBusy} onClick={()=>camera.current?.click()}><Camera size={17}/>Take photo</button>
            <button type="button" className="envelope-upload" disabled={backupBusy} onClick={()=>upload.current?.click()}><Upload size={17}/>Add files</button>
            <button type="button" disabled={backupBusy} onClick={enterAddress}><Plus size={17}/>Add manually</button>
          </div>
        </div>
        {uploadNotice&&<p role="status">{uploadNotice}</p>}
        {processing&&<div className="envelope-processing" role="status"><progress aria-label="Document processing"/><span>Reading your files…</span></div>}
        {hasFiles&&<ul className="envelope-sources" aria-label="Uploaded files">
          {uploadedFiles.map(source=>{
            const problem=problemSources.includes(source)&&!processing;
            return <li key={source.id}>
              <div><strong>{source.file.name}</strong>
                {problem&&<p>{source.error||'This file could not be read. Remove it to continue.'}</p>}
                {source.duplicateOf&&!problem&&<p className="muted">Duplicate file</p>}
              </div>
              <button type="button" aria-label={'Remove '+source.file.name} disabled={processing}
                onClick={()=>setFileRemoval(source)}>Remove</button>
            </li>;
          })}
        </ul>}
        {uploadedFiles.length>1&&<div className="actions">
          <button type="button" disabled={processing} onClick={()=>setFileRemoval('all')}>Clear files</button>
        </div>}
      </section>
      {recipients.length>0&&<section className="panel envelope-panel stack" aria-label="Recipient review">
        <div className="envelope-row">
          <div><h2 ref={heading} tabIndex={-1}>Review recipients</h2>
            <p role="status">{result.printed.length} {result.printed.length===1?'label':'labels'} ready · {pending.length} to review</p></div>
          {(recipients.length>1||!pending.length)&&<label>Recipient<select aria-label="Recipient" value={selected?.entry.id??''}
            onChange={event=>setSelectedId(event.target.value)}>
            <option value="">Choose a recipient</option>
            {recipients.map(({entry,duplicate,source})=><option key={entry.id} value={entry.id}>
              {entry.address.name||(source.kind==='manual'?'New recipient':'Unreadable address')} · {entry.excluded?'removed':duplicate?'duplicate':pendingIds.has(entry.id)?'review':'approved'}
            </option>)}
          </select></label>}
        </div>
        {selected&&<RecipientForm key={selected.entry.id} item={selected} nameInput={nameInput}
          similar={recipients.find(item=>selected.similar.includes(item.entry.id))?.entry}
          update={address=>editRecipient(entry=>({...entry,address,approved:false,checked:false,phoneReviewed:false,keepBoth:false}))}
          approve={()=>editRecipient(entry=>({...entry,approved:true,excluded:false,checked:true,phoneReviewed:true}),true)}
          remove={()=>editRecipient(entry=>({...entry,excluded:true,approved:false}),true)}/>}
        {canAddManually&&<div className="actions"><button type="button" disabled={processing} onClick={addFromSourcePage}>
          <Plus size={17}/>Add another recipient from this page
        </button></div>}
      </section>}
      {(hasFiles||recipients.length>0)&&<section className="panel envelope-panel stack" aria-label="Envelope PDF">
        <h2>Envelope PDF</h2>
        <label>Sender<select aria-label="Sender" value={senderChoice} onChange={event=>changeSender(event.target.value)}>
          <option value="default" disabled={!defaultSender&&senderChoice!=='default'}>
            {defaultName ? defaultName+(envelopeDefault?' · Default sender':' · Default profile') : loadingProfile?'Loading default profile…':'My Default Profile'}
          </option>
          {envelopeDefault&&profileSender&&<option value="profile">My Default Profile</option>}
          <option value="custom">Custom sender</option>
          {drafts.profiles.map(item=><option key={item.id} value={'saved:'+item.id}>{item.label}</option>)}
        </select></label>
        {profileFailure&&senderChoice==='default'&&!hasSender(batch.sender)&&<p role="status">Your default profile could not be loaded. Choose Custom sender to enter the address.</p>}
        {!showSenderFields&&hasSender(batch.sender)&&<p className="muted">{[batch.sender.street,batch.sender.city,batch.sender.state,batch.sender.pin,batch.sender.phones].filter(Boolean).join(' · ')}</p>}
        {showSenderFields&&<>
          <AddressFields value={batch.sender} sender highlightMissing update={setSender}/>
          {!!senderMissing.length&&<p className="muted">Sender required · {senderMissing.join(', ')}</p>}
          {senderPhoneIssue&&<p className="muted">Check the sender’s phone number or leave it blank.</p>}
          {senderChoice==='custom'&&<div className="actions"><button type="button" disabled={!!senderMissing.length||senderPhoneIssue||senderSaving} onClick={()=>void saveDefaultSender()}>Save as default sender</button></div>}
        </>}
        <div className="actions">
          <button ref={previewButton} type="button" className="primary" disabled={blocked} onClick={()=>setPreviewOpen(true)}>
            <Eye size={17}/>Preview PDF
          </button>
        </div>
        {!processing&&!!result.issues.length&&<p className="muted">Finish reviewing the remaining addresses and files before creating the PDF.</p>}
        {!processing&&!result.issues.length&&!result.printed.length&&<p className="muted">Approve at least one recipient to preview the PDF.</p>}
        {pdfStatus&&<p role="status">{pdfStatus}</p>}
      </section>}
      <details className="envelope-drafts">
        <summary>Drafts and backups</summary>
        <div className="envelope-row envelope-details">
          {drafts.batches.length>1&&<label>Draft<select value={batch.id} disabled={processing||backupBusy} onChange={event=>selectDraft(event.target.value)}>
            {drafts.batches.map(value=><option key={value.id} value={value.id}>{value.title==='New batch'?'Envelope labels':value.title}</option>)}
          </select></label>}
          {(isDownloaded||drafts.batches.length>1)&&<div className="actions">
            <button type="button" disabled={processing||backupBusy} onClick={newDraft}>New batch</button>
            <button type="button" disabled={processing||backupBusy} className="danger" onClick={()=>setDeleteOpen(true)}>Delete draft</button>
          </div>}
        </div>
        <div className="envelope-backup-actions">
          <input hidden ref={backupInput} type="file" accept=".envelopes" onChange={event=>void restoreBackup(event)}/>
          <div className="actions">
            <button type="button" disabled={processing||backupBusy} onClick={downloadBackup}><Download size={17}/>Download envelope backup</button>
            <button type="button" disabled={processing||backupBusy} onClick={()=>backupInput.current?.click()}><Upload size={17}/>Restore envelope backup</button>
          </div>
          <p className="muted">Store the backup privately. It contains addresses and original files.</p>
          {backupStatus&&<p role="status">{backupStatus}</p>}
        </div>
      </details>
    </>}
    {photo&&<EnvelopePhotoCrop file={photo} close={()=>setPhoto(undefined)} accept={file=>{
      setPhoto(undefined);
      pick([file]);
    }}/>}
    {previewOpen&&batch&&result&&!blocked&&<EnvelopePdfPreview key={batch.id}
      sender={batch.sender} entries={result.printed} layout={layout} changeLayout={labelLayout=>patch({labelLayout})}
      close={()=>setPreviewOpen(false)} downloaded={()=>{
        setDownloadedId(batch.id);
        setPdfStatus('PDF downloaded.');
        if(!batch.senderConfirmed)patch({senderConfirmed:true});
      }}/>}
    {fileRemoval&&<Dialog title={fileRemoval==='all'?'Clear uploaded files?':'Remove uploaded file?'} close={()=>setFileRemoval(undefined)}>
      {fileRemoval!=='all'&&<p><strong>{fileRemoval.file.name}</strong></p>}
      <p>{fileRemoval==='all'?'This clears the uploaded files and their recipients. Manually entered recipients stay in the draft.'
        :removingCopies?'This removes the file, its duplicate copies and its recipients from this draft.'
        :'This removes the file and its recipients from this draft.'}</p>
      <div className="actions">
        <button type="button" onClick={()=>setFileRemoval(undefined)}>Cancel</button>
        <button type="button" className="danger" disabled={processing} onClick={confirmFileRemoval}>
          {fileRemoval==='all'?'Clear files':'Remove file'}
        </button>
      </div>
    </Dialog>}
    {deleteOpen&&batch&&<Dialog title="Delete envelope draft?" close={()=>setDeleteOpen(false)}>
      <p>This removes the draft and its source files from this browser.</p>
      <div className="actions">
        <button type="button" onClick={()=>setDeleteOpen(false)}>Cancel</button>
        <button type="button" className="danger" onClick={()=>{
          commit(value=>{
            const remaining=value.batches.filter(item=>item.id!==batch.id);
            const batches=remaining.length?remaining:[newBatch()];
            return {...value,batches,current:batches[0].id};
          });
          setPreviewOpen(false);setDeleteOpen(false);setSelectedId('');setPdfStatus('');
        }}>Delete draft</button>
      </div>
    </Dialog>}
  </main>;
}
