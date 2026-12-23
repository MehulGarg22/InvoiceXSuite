import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {Download,Plus,Trash2,Upload} from 'lucide-react';
import {downloadBlob} from '../../services/files';
import {Dialog,Notice} from '../invoices/Controls';
import {createEnvelopeBackup,mergeEnvelopeBackup,readEnvelopeBackup} from './envelopeBackup';
import {newBatch,type Batch} from './model';
import type {Drafts} from './storage';
import {reason} from './useEnvelopeDrafts';

type Action='download'|'restore'|'delete';
type Review={action:'download'|'delete'}|{action:'restore';archive:Drafts;filename:string};

const draftName=(batch:Batch)=>batch.title==='New batch'?'Envelope labels':batch.title;

export function EnvelopeDraftManager({drafts,batch,processing,commit,draftChanged,close}:{
  drafts:Drafts;
  batch:Batch;
  processing:boolean;
  commit:(update:(drafts:Drafts)=>Drafts,rollbackOnFailure?:boolean)=>Promise<void>|undefined;
  draftChanged:()=>void;
  close:()=>void;
}) {
  const [review,setReview]=useState<Review>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  const draftSelect=useRef<HTMLSelectElement>(null);
  const download=useRef<HTMLButtonElement>(null);
  const restore=useRef<HTMLButtonElement>(null);
  const remove=useRef<HTMLButtonElement>(null);
  const returnTo=useRef<Action|undefined>(undefined);
  const restoreCount=review?.action==='restore'
    ? review.archive.batches.filter(item=>!drafts.batches.some(current=>current.id===item.id)).length : 0;
  const title=review?.action==='download'?'Download private backup?'
    : review?.action==='restore'?'Restore envelope backup?'
    : review?.action==='delete'?'Delete envelope draft?' : 'Manage envelope drafts';

  useEffect(()=>{
    if(review){cancel.current?.focus();return;}
    const action=returnTo.current;
    if(action){
      const trigger=({download,restore,delete:remove}[action]).current;
      if(trigger&&!trigger.disabled)trigger.focus();
      else draftSelect.current?.focus();
      returnTo.current=undefined;
    }
  },[review]);

  function show(next:Review) {
    setMessage('');
    setError('');
    returnTo.current=next.action;
    setReview(next);
  }

  async function readBackup(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file||processing||busy)return;
    setBusy(true);
    setError('');
    setMessage('Checking the backup…');
    try {show({action:'restore',archive:await readEnvelopeBackup(file),filename:file.name});}
    catch(error){setError(reason(error));setMessage('');}
    finally {setBusy(false);}
  }

  async function save(update:(drafts:Drafts)=>Drafts) {
    if(processing||busy)return false;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const stored=commit(update,true);
      if(!stored)return false;
      await stored;
      draftChanged();
      return true;
    } catch {
      setError('The draft could not be saved. Free some browser storage and try again.');
      return false;
    } finally {setBusy(false);}
  }

  async function confirm() {
    if(!review||processing||busy)return;
    if(review.action==='download'){
      try {
        downloadBlob(createEnvelopeBackup(drafts),'nyaydesk-envelope-backup.envelopes');
        setMessage('Envelope backup downloaded.');
        setReview(undefined);
      } catch(error) {setError(reason(error));}
    } else if(review.action==='restore'){
      let added=0;
      if(await save(current=>{
        const merged=mergeEnvelopeBackup(current,review.archive);
        added=merged.added;
        return merged.drafts;
      })){
        setReview(undefined);
        setMessage(added?'Restored '+added+(added===1?' draft.':' drafts.'):'These drafts are already in this browser.');
      }
    } else if(await save(current=>{
      const remaining=current.batches.filter(item=>item.id!==batch.id);
      const batches=remaining.length?remaining:[newBatch()];
      return {...current,batches,current:batches[0].id};
    })){
      setReview(undefined);
      setMessage('Draft deleted.');
    }
  }

  return <Dialog title={title} close={close} busy={busy} className="envelope-draft-dialog">
    {review?<div className="stack">
      {review.action==='download'&&<p>The file contains recipient addresses, sender details and original files from this browser. Save it somewhere private.</p>}
      {review.action==='restore'&&<>
        <p><strong>{review.filename}</strong></p>
        <p>{restoreCount===1?'1 new draft':restoreCount+' new drafts'} to restore. Only missing drafts and sender settings will be added.</p>
      </>}
      {review.action==='delete'&&<p>This removes <strong>{draftName(batch)}</strong> and its source files from this browser.</p>}
      <div className="actions envelope-draft-controls">
        <button type="button" ref={cancel} disabled={busy} onClick={()=>{setReview(undefined);setError('');}}>Cancel</button>
        <button type="button" className={review.action==='delete'?'danger':'primary'} disabled={processing||busy} onClick={()=>void confirm()}>
          {review.action==='download'?'Download backup':review.action==='restore'?'Restore backup':'Delete draft'}
        </button>
      </div>
    </div>:<>
      <label>Current draft<select ref={draftSelect} value={batch.id} disabled={processing||busy} onChange={event=>{
        const id=event.target.value;
        void save(current=>({...current,current:id}));
      }}>
        {drafts.batches.map(item=><option key={item.id} value={item.id}>{draftName(item)}</option>)}
      </select></label>
      <div className="actions envelope-draft-controls">
        <button type="button" disabled={processing||busy} onClick={()=>void save(current=>{
          const next={...newBatch(),title:'Envelope labels · '+(current.batches.length+1)};
          return {...current,batches:[next,...current.batches],current:next.id};
        })}><Plus size={17}/>New draft</button>
        <button type="button" ref={remove} disabled={processing||busy||(!batch.sources.length&&drafts.batches.length===1)}
          className="danger" onClick={()=>show({action:'delete'})}><Trash2 size={17}/>Delete draft</button>
      </div>
      <section className="envelope-backup-actions" aria-labelledby="envelope-backups-title">
        <h3 id="envelope-backups-title">Backups</h3>
        <input hidden ref={input} type="file" accept=".envelopes" onChange={event=>void readBackup(event)}/>
        <div className="actions envelope-draft-controls">
          <button type="button" ref={download} disabled={processing||busy} onClick={()=>show({action:'download'})}>
            <Download size={17}/>Download envelope backup
          </button>
          <button type="button" ref={restore} disabled={processing||busy} onClick={()=>input.current?.click()}>
            <Upload size={17}/>Restore envelope backup
          </button>
        </div>
      </section>
    </>}
    {message&&<p className="muted" role="status">{message}</p>}
    {error&&<Notice kind="error" message={error}/>}
  </Dialog>;
}
