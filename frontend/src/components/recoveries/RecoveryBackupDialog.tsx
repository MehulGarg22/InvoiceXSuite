import { useState } from 'react';
import { Dialog, Notice } from '../invoices/Controls';
import { downloadBlob, errorText } from '../../services/api';
import { recoveryApi } from '../../services/recoveryApi';
import { exportRecoveryArchive, inspectRecoveryArchive, restoreBatches, restoreRecoveryArchive } from './recoveryArchive';
import type { RecoveryBackup } from './model';
export function RecoveryBackupDialog({ close, restored }: { close: () => void; restored: () => Promise<void> }) {
  const [backup, setBackup] = useState<RecoveryBackup>(), [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [failure, setFailure] = useState(''), [notice, setNotice] = useState('');
  async function run(work: () => Promise<void>) { setBusy(true); setFailure(''); setNotice(''); try { await work(); } catch (e) { setFailure(errorText(e)); } finally { setBusy(false); } }
  return <Dialog title="Recovery backup & restore" close={close} busy={busy}>
    <div className="stack"><p>Keep a private backup before moving to a new account. Your recoveries will be saved in the account you are signed in to.</p>
      <button disabled={busy} onClick={() => void run(async () => { downloadBlob(await exportRecoveryArchive(await recoveryApi.backup()), 'msmepetitions-recovery-backup.zip'); setNotice('Backup downloaded. Store it privately.'); })}>Download Recovery Backup (ZIP)</button>
      <label>Restore Backup from ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ''; setBackup(undefined); setConfirmed(false);
        if (file) void run(async () => { const value = await inspectRecoveryArchive(file); restoreBatches(value); setBackup(value); });
      }} /></label>
      {backup && <><p>{backup.recoveries.length} recoveries · Created {new Date(backup.createdAt).toLocaleString()}</p>
        <label>What should happen to existing recoveries?<select disabled={busy} value={mode} onChange={e => { setMode(e.target.value as typeof mode); setConfirmed(false); }}><option value="merge">Add New Only (Merge)</option><option value="replace">Replace Existing</option></select></label>
        <p className="muted">Add New Only (Merge) keeps your saved recoveries unchanged. Overwrite matching recoveries replaces their saved information. Other recoveries stay as they are. Large backups are restored in parts; if interrupted, some recoveries may already be saved. Choose Add New Only (Merge) when retrying.</p>
        <label className="check"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I want to restore these recoveries to my current account.</label>
        <button className={mode === 'replace' ? 'danger' : 'primary'} disabled={busy || !confirmed || !backup.recoveries.length} onClick={() => void run(async () => {
          const result = await restoreRecoveryArchive(backup, mode, count => setNotice('Saved or checked ' + count + ' recoveries…'));
          await restored(); setNotice('Records added or updated: ' + result.restored + '. Existing recoveries left unchanged: ' + result.skipped + '.'); setConfirmed(false);
        })}>Restore Backup from ZIP</button>
      </>}
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} /><Notice message={notice} onDismiss={() => setNotice('')} />
      <div className="actions dialog-actions"><button disabled={busy} onClick={close}>Close</button></div>
    </div>
  </Dialog>;
}
