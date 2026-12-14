import { useEffect,useState } from 'react';
import { trashApi,type TrashBill } from '../../services/trashApi';
import { errorText } from '../../services/api';
import { DeleteDialog,Dialog,Notice } from './Controls';
import { SectionLoading } from './ContentLoading';
export function TrashDialog({close,restored}:{close:()=>void;restored:()=>void}) {
  const enabled=process.env.REACT_APP_TRASH_ENABLED==='true';
  const [rows,setRows]=useState<TrashBill[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[notice,setNotice]=useState(''),[deleting,setDeleting]=useState<TrashBill>();
  useEffect(()=>{if(!enabled){setLoading(false);return;}let active=true;trashApi.list().then(value=>{if(active)setRows(value);}).catch(error=>{if(active)setFailure(errorText(error));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[enabled]);
  async function restore(row:TrashBill){
    setBusy(true);setFailure('');
    try{await trashApi.restore(row);setRows(items=>items.filter(item=>item.id!==row.id));setNotice('Bill restored.');restored();}
    catch(error){setFailure(errorText(error));}finally{setBusy(false);}
  }
  if (enabled && loading) return <Dialog title="Trash" close={close}><SectionLoading label="Loading Trash…" /></Dialog>;
  return <Dialog title="Trash" close={close} busy={busy}><div className="stack">
    {enabled?<p>Bills remain in Trash for 30 days. Restore a bill before its recovery deadline, or delete it permanently.</p>:<p>Recoverable Trash is being prepared. Bill deletion is paused to keep your bills safe.</p>}
    {enabled && !loading && !rows.length && !failure && <p>Trash is empty.</p>}
    {rows.map(row=><section className="panel stack" key={row.id}><strong>{row.name||'Untitled bill'}</strong><p>Recover before {new Date(row.expiresAt).toLocaleString('en-IN')}</p><div className="actions">
      <button disabled={busy} onClick={()=>void restore(row)}>Restore bill</button><button className="danger" disabled={busy} onClick={()=>setDeleting(row)}>Delete permanently</button>
    </div></section>)}
    <Notice kind="error" message={failure} onDismiss={()=>setFailure('')} /><Notice message={notice} onDismiss={()=>setNotice('')} />
    {deleting && <DeleteDialog title="Delete bill permanently" name={deleting.name} description="This bill will be removed from Trash and cannot be restored. Previously downloaded PDFs and separately saved copies will remain."
      confirmLabel="Delete permanently" busy={busy} error={failure} clearError={()=>setFailure('')} close={()=>setDeleting(undefined)} onConfirm={async()=>{
        setBusy(true);setFailure('');
        try{await trashApi.delete(deleting);setRows(items=>items.filter(item=>item.id!==deleting.id));setDeleting(undefined);setNotice('Bill permanently deleted.');}
        catch(error){setFailure(errorText(error));}finally{setBusy(false);}
      }} />}
  </div></Dialog>;
}
