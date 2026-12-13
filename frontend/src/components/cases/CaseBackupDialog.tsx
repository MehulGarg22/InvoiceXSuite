import { useState } from 'react';
import { Dialog, Notice } from '../invoices/Controls';
import { downloadBlob, errorText } from '../../services/api';
import { caseApi } from '../../services/caseApi';
import { exportCaseArchive, inspectCaseArchive, restoreBatches, restoreCaseArchive } from './caseArchive';
import type { CaseBackup } from './model';
export function CaseBackupDialog({ close, restored }: { close: () => void; restored: () => Promise<void> }) {
  const [backup, setBackup] = useState<CaseBackup>(), [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [failure, setFailure] = useState(''), [notice, setNotice] = useState('');
  async function run(work: () => Promise<void>) { setBusy(true); setFailure(''); setNotice(''); try { await work(); } catch (e) { setFailure(errorText(e)); } finally { setBusy(false); } }
  return <Dialog title="Case backup & restore" close={close} busy={busy}>
    <div className="stack"><p>Keep a private backup before moving to a new account. Your cases will be saved in the account you are signed in to.</p>
      <button disabled={busy} onClick={() => void run(async () => { downloadBlob(await exportCaseArchive(await caseApi.backup()), 'msmepetitions-backup.zip'); setNotice('Backup downloaded. Store it privately.'); })}>Download Backup File (ZIP)</button>
      <label>Restore from Backup File<input type="file" accept=".zip,application/zip" disabled={busy} onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ''; setBackup(undefined); setConfirmed(false);
        if (file) void run(async () => { const value = await inspectCaseArchive(file); restoreBatches(value); setBackup(value); });
      }} /></label>
      {backup && <><p>{backup.cases.length} cases · Created {new Date(backup.createdAt).toLocaleString()}</p>
        <label>What should happen to existing cases?<select disabled={busy} value={mode} onChange={e => { setMode(e.target.value as typeof mode); setConfirmed(false); }}><option value="merge">Add missing cases only</option><option value="replace">Overwrite matching cases</option></select></label>
        <p className="muted">Add missing cases only keeps your saved cases unchanged. Overwrite matching cases replaces their saved information. Other cases stay as they are. Large backups are restored in parts; if interrupted, some cases may already be saved. Choose Add missing cases only when retrying.</p>
        <label className="check"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I want to restore these cases to my current account.</label>
        <button className={mode === 'replace' ? 'danger' : 'primary'} disabled={busy || !confirmed || !backup.cases.length} onClick={() => void run(async () => {
          const result = await restoreCaseArchive(backup, mode, count => setNotice('Saved or checked ' + count + ' cases…'));
          await restored(); setNotice('Cases added or updated: ' + result.restored + '. Existing cases left unchanged: ' + result.skipped + '.'); setConfirmed(false);
        })}>Restore from Backup File</button>
      </>}
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} /><Notice message={notice} onDismiss={() => setNotice('')} />
      <div className="actions dialog-actions"><button disabled={busy} onClick={close}>Close</button></div>
    </div>
  </Dialog>;
}
