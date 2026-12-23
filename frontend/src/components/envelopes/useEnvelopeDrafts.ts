import {useEffect,useRef,useState} from 'react';
import {isUploadedSource,newBatch,newRecipient,type Batch,type Source,type SourcePage} from './model';
import {readDrafts,saveDrafts,type Drafts} from './storage';
import type {EnvelopeReader} from './extract';
import {isPdfSource,PDF_READER_VERSION,unreadablePdfPages} from './draftRecovery';

export const reason = (error:unknown) => error instanceof Error ? error.message : 'Please try again.';
export function useBlobUrl(blob?: Blob) {
  const [result,setResult]=useState<{blob:Blob;url:string}>();
  useEffect(()=>{
    if (!blob) return;
    const next=URL.createObjectURL(blob);
    setResult({blob,url:next});
    return ()=>URL.revokeObjectURL(next);
  },[blob]);
  return result?.blob===blob ? result?.url ?? '' : '';
}
function reviewablePage(page:SourcePage):SourcePage {
  return page.recipients.length||page.excluded?page:{...page,recipients:[newRecipient()]};
}

export function useEnvelopeDrafts(owner:string) {
  const [drafts,setDrafts]=useState<Drafts>();
  const [storageError,setStorageError]=useState('');
  const [inflight,setInflight]=useState(0);
  const current=useRef<Drafts | undefined>(undefined);
  const writes=useRef(Promise.resolve());
  const intake=useRef(Promise.resolve());
  const active=useRef(false);
  const job=useRef<{source:string;controller:AbortController} | undefined>(undefined);

  useEffect(()=>{
    active.current=true;
    let mounted=true;
    void readDrafts(owner).then(saved=>{
      if (!mounted) return;
      const batches=saved.batches.map(batch=>({...batch,sources:batch.sources.map(source=>({
        ...source,
        ...(source.status==='ready'&&unreadablePdfPages(source).length ? {status:'queued' as const}
          : source.status==='reading' ? {status:'cancelled' as const,error:'Processing was interrupted. Remove this file and add it again to reread it.'} : {}),
        pages:source.pages.map(reviewablePage),
      }))}));
      if(!batches.length)batches.push(newBatch());
      const currentId=batches.some(batch=>batch.id===saved.current)?saved.current:batches[0].id;
      const restored={...saved,batches,current:currentId};
      current.current=restored;setDrafts(restored);
    }).catch(()=>{if(mounted)setStorageError('Private browser storage is unavailable. Drafts cannot be opened here.');});
    return ()=>{mounted=false;active.current=false;job.current?.controller.abort();};
  },[owner]);

  function commit(update:(value:Drafts)=>Drafts,rollbackOnFailure=false) {
    if (!active.current || !current.current) return;
    const previous=current.current;
    const next=update(previous);
    current.current=next;setDrafts(next);
    writes.current=writes.current.catch(()=>undefined).then(()=>saveDrafts(owner,next));
    void writes.current.then(()=>{if(active.current&&current.current===next)setStorageError('');},
      ()=>{
        if(!active.current||current.current!==next)return;
        if(rollbackOnFailure){current.current=previous;setDrafts(previous);}
        setStorageError('The draft could not be saved. Free browser storage before leaving this page.');
      });
    return writes.current;
  }
  const batch=drafts?.batches.find(item=>item.id===drafts.current);
  function updateBatch(id:string,update:(value:Batch)=>Batch) {
    commit(value=>({...value,batches:value.batches.map(item=>item.id===id ? update(item) : item)}));
  }
  function updateSource(batchId:string,sourceId:string,update:(source:Source)=>Source) {
    updateBatch(batchId,value=>({...value,sources:value.sources.map(source=>source.id===sourceId ? update(source) : source)}));
  }
  function patch(change:Partial<Batch>) {
    if(batch)updateBatch(batch.id,value=>({...value,...change}));
  }
  function removeFiles(sourceId?:string) {
    if(!batch||job.current)return;
    updateBatch(batch.id,value=>({...value,sources:sourceId
      ? value.sources.filter(source=>source.id!==sourceId&&source.duplicateOf!==sourceId)
      : value.sources.filter(source=>!isUploadedSource(source))}));
  }
  function changePage(sourceId:string,number:number,update:(page:SourcePage)=>SourcePage) {
    if(batch)updateSource(batch.id,sourceId,source=>({...source,pages:source.pages.map(page=>page.number===number ? update(page) : page)}));
  }

  function addTypedRecipient() {
    if(!batch)return;
    const latest=current.current?.batches.find(item=>item.id===batch.id);
    if(!latest)return;
    const manual=latest.sources.find(source=>source.kind==='manual');
    const existing=manual?.pages[0].recipients.find(entry=>!entry.excluded&&!entry.approved
      &&Object.values(entry.address).every(field=>!field.trim()));
    if(existing)return existing.id;
    const entry=newRecipient();
    if(manual)changePage(manual.id,1,page=>({...page,recipients:[...page.recipients,entry]}));
    else updateBatch(batch.id,value=>({...value,sources:[...value.sources,{
      id:crypto.randomUUID(),kind:'manual',file:new File([],'Manual recipients'),hash:'',status:'ready',excluded:false,
      pages:[{number:1,recipients:[entry],excluded:false}],
    }]}));
    return entry.id;
  }

  useEffect(()=>{
    if (!batch||job.current) return;
    const next=batch.sources.find(source=>source.status==='queued'&&!source.excluded);
    if(next)void process(batch.id,next);
    // One reader owns the queue. Files retain their position in the draft.
  },[batch]);

  async function process(batchId:string,source:Source) {
    if(job.current)return;
    const pagesToRecover=unreadablePdfPages(source);
    const version=isPdfSource(source)?{pdfReaderVersion:PDF_READER_VERSION}:{};
    const controller=new AbortController();
    job.current={source:source.id,controller};
    updateSource(batchId,source.id,value=>({...value,status:'reading',error:undefined}));
    let reader:EnvelopeReader | undefined;
    try {
      const {EnvelopeReader}=await import('./extract');
      controller.signal.throwIfAborted();
      reader=new EnvelopeReader(controller.signal);
      const acceptPage=(page:SourcePage)=>{

        controller.signal.throwIfAborted();
        updateSource(batchId,source.id,value=>{
          const previous=value.pages.find(item=>item.number===page.number);
          const recovering=pagesToRecover.some(item=>item.number===page.number);
          if (recovering&&!unreadablePdfPages(value).some(item=>item.number===page.number)) return value;
          const next=previous?.recipients.some(entry=>entry.raw||entry.second||entry.approved||entry.excluded||entry.checked
            ||Object.values(entry.address).some(field=>field.trim()))
            ? {...previous,issue:page.issue,proposed:page.recipients,proposalPreview:page.preview,proposalRotation:page.rotation}
            : reviewablePage({...page,excluded:previous?.excluded??false});
          const pages=[...value.pages.filter(item=>item.number!==next.number),next].sort((a,b)=>a.number-b.number);
          return {...value,pages};
        });
      };
      if(pagesToRecover.length){
        for(const page of pagesToRecover)await reader.read(source.file,acceptPage,{...page,rotation:0,selection:undefined});
      } else await reader.read(source.file,acceptPage);
      controller.signal.throwIfAborted();
      updateSource(batchId,source.id,value=>({...value,...version,status:'ready'}));
    } catch(error) {
      updateSource(batchId,source.id,value=>({...value,...version,status:pagesToRecover.length?'ready':controller.signal.aborted?'cancelled':'failed',
        error:controller.signal.aborted?'Processing cancelled. Remove the file and add it again to reread it.':reason(error)}));
    } finally {
      try {await reader?.close();}
      finally {
        job.current=undefined;
        if(active.current)updateBatch(batchId,value=>({...value}));
      }
    }
  }
  function addFiles(files:File[]) {
    if(!batch||!files.length)return;
    const id=batch.id;
    setInflight(count=>count+1);
    intake.current=intake.current.catch(()=>undefined).then(async()=>{
      const present=current.current?.batches.find(item=>item.id===id);
      if(!present)return;
      const list=files.slice(0,Math.max(0,60-present.sources.filter(source=>isUploadedSource(source)&&!source.excluded).length));
      const added:Source[]=[];
      for(const file of list) {
        const source:Source={id:crypto.randomUUID(),file,hash:'',status:'queued',pages:[],excluded:false};
        try {
          if(!file.size||file.size>16*1024*1024)throw new Error('Choose a file between 1 byte and 16 MiB.');
          const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
          source.hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
        } catch(error) {source.status='failed';source.error=reason(error);source.file=new File([],file.name);}
        added.push(source);
      }
      updateBatch(id,value=>{
        const sources=[...value.sources];
        for(const source of added) {
          const index=source.hash?sources.findIndex(other=>other.hash===source.hash&&!other.excluded&&!other.duplicateOf):-1;
          const same=sources[index];
          if(same?.status==='ready'&&unreadablePdfPages(same).length){
            sources[index]={...same,status:'queued'};
          }else{
            sources.push(same?{...source,duplicateOf:same.id,status:'ready'}:source);
          }
        }
        return {...value,sources};
      });
    }).finally(()=>{if(active.current)setInflight(count=>count-1);});
  }
  return {drafts,batch,storageError,inflight,current,active,job,commit,patch,removeFiles,changePage,addFiles,addTypedRecipient};
}
