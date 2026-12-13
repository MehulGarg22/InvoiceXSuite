import { useState } from 'react';
import type { Asset } from '../../models/invoice';
import { assets, errorText } from '../../services/api';
import { DeleteDialog } from './Controls';
export function DeleteSavedImage({ asset, removed, disabled }: { asset: Asset; removed: (id: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <><button type="button" className="danger" disabled={disabled || busy} onClick={() => { setError(''); setOpen(true); }}>Delete saved {asset.kind || 'image'}</button>
    {open && <DeleteDialog title="Delete saved image" name={asset.name || 'Saved image'} confirmLabel="Delete saved image"
      description="This image will disappear from your saved choices. Bills and earlier versions that already use it will keep their image."
      close={() => setOpen(false)} busy={busy} error={error} clearError={() => setError('')} onConfirm={async () => {
        setBusy(true); setError('');
        try { await assets.delete(asset.id); removed(asset.id); setOpen(false); }
        catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
      }} />}
  </>;
}
