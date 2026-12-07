import { useTimedMessage } from './useTimedMessage';
import { useState } from 'react';
import { Download, FolderArchive } from 'lucide-react';
import { collections, exportPrivateArchive, inspectPrivateArchive, recordCount, restorePrivateArchive, type PrivateArchive } from '../../services/archive';
import { downloadBlob, errorText, maintenance } from '../../services/api';
import { Dialog, formatDate, Notice } from './Controls';

export function BackupDialog({ close, restored }: { close: () => void; restored: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [archive, setArchive] = useState<PrivateArchive>();
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmed, setConfirmed] = useState(false);
  async function run(action: () => Promise<void>) {
    setBusy(true); setFailure(''); setNotice('');
    try { await action(); } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
  }
  return <Dialog title="Backup & restore" close={close} busy={busy}>
    <div className="stack">
      <section className="stack"><h3>Download a private backup</h3>
        <p className="muted">The ZIP contains your saved workspace and exact file bytes. Store it privately.</p>
        <button disabled={busy} onClick={() => void run(async () => {
          const zip = await exportPrivateArchive();
          downloadBlob(zip, 'invoice-ledger-backup-' + new Date().toISOString().slice(0, 10) + '.zip');
          setNotice('Backup ready.');
        })}><Download size={16} />Download backup ZIP</button>
      </section>
      <section className="stack"><h3>Restore a backup</h3>
        <label>Backup ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          setArchive(undefined); setConfirmed(false);
          if (file) void run(async () => setArchive(await inspectPrivateArchive(file)));
          event.target.value = '';
        }} /></label>
        {archive && <>
          <p>Created <span className="numeric">{formatDate(archive.backup.createdAt)}</span>. {recordCount(archive.backup)} records.</p>
          <dl className="backup-inventory">{collections.map(key => <div key={key}><dt>{key}</dt><dd className="numeric">{archive.backup[key].length}</dd></div>)}</dl>
          <label>Restore mode<select value={mode} disabled={busy} onChange={event => {
            setMode(event.target.value as typeof mode); setConfirmed(false);
          }}><option value="merge">Merge</option><option value="replace">Replace matching records</option></select></label>
          <p className="muted">{mode === 'merge' ? 'Existing records keep their current values.' : 'Matching mutable records take the backup values. Other records stay in the workspace.'}</p>
          <label className="check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />Apply to this workspace</label>
          <button className="primary" disabled={!confirmed || busy} onClick={() => void run(async () => {
            const result = await restorePrivateArchive(archive, mode);
            setNotice('Restore complete. ' + result.restored + ' records written.');
            setConfirmed(false);
            restored();
          })}><FolderArchive size={16} />Restore backup</button>
        </>}
      </section>
      <details><summary>Storage maintenance</summary>
        <div className="stack"><p className="muted">Remove expired pending uploads for this account. Completed attachments and branding are retained.</p>
          <button disabled={busy} onClick={() => void run(async () => {
            let removed = 0;
            for (const collection of ['assets', 'originals', 'exports'] as const) {
              let cursor: string | null = null;
              const seen = new Set<string>();
              do {
                const page: { removed: number; cursor: string | null } = await maintenance.abandoned(collection, cursor ?? undefined);
                removed += page.removed;
                cursor = page.cursor;
                if (cursor && seen.has(cursor)) throw new Error('Repeated maintenance cursor.');
                if (cursor) seen.add(cursor);
              } while (cursor);
            }
            setNotice('Removed ' + removed + ' expired uploads.');
          })}>Clean abandoned uploads</button>
        </div>
      </details>
      {busy && <p role="status">Working with your archive…</p>}
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      <Notice message={notice} onDismiss={() => setNotice('')} />
    </div>
  </Dialog>;
}
