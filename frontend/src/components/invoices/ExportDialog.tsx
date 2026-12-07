import { useTimedMessage } from './useTimedMessage';
import { useRef, useState } from 'react';
import { Download, FileArchive } from 'lucide-react';
import { id, type Snapshot } from '../../models/invoice';
import { downloadBlob, errorText, pdfName, revisions, uploadExport } from '../../services/api';
import { Dialog, Notice } from './Controls';
import { capturePdf, type Capture } from './preview';
import type { BrandingImages } from './pdf';

export function ExportDialog({ invoiceId, name, snapshot, images, ready, close, beforeExport }: {
  beforeExport: () => Promise<unknown>; invoiceId: string; name: string; snapshot?: Snapshot; images: BrandingImages; ready: boolean; close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [retry, setRetry] = useState(false);
  const [label, setLabel] = useState('');
  const capture = useRef<Capture | undefined>(undefined);
  const exportIdentity = useRef<{ revision: string; file: string; label: string } | undefined>(undefined);
  async function run(archive: boolean) {
    if (!snapshot || !ready || busy) return;
    setBusy(true); setFailure(''); setNotice('');
    try {
      await beforeExport();
      const result = capture.current?.snapshot === snapshot ? capture.current : await capturePdf(snapshot, images);
      capture.current = result;
      if (result.blankPages.length) throw new Error('Review blank PDF pages before exporting.');
      const filename = pdfName(name);
      if (!archive) {
        downloadBlob(result.blob, filename);
        setNotice('PDF downloaded.');
        return;
      }
      const identity = exportIdentity.current ??= { revision: id(), file: id(), label };
      const revision = await revisions.create(invoiceId, { id: identity.revision, name: 'PDF export', snapshot });
      await uploadExport(invoiceId, { id: identity.file, revisionId: revision.id, filename, pageCount: result.pageCount,
        label: identity.label, templateVersion: snapshot.templateVersion, rendererVersion: snapshot.rendererVersion,
      }, result.blob);
      exportIdentity.current = undefined;
      setRetry(false);
      setNotice('PDF archived.');
    } catch (error) {
      setFailure(errorText(error));
      setRetry(archive && !!exportIdentity.current);
    } finally { setBusy(false); }
  }
  return <Dialog title="Export PDF" close={close} busy={busy}>
    <div className="stack">
      <p>{name}</p>
      {!snapshot && <p className="notice error">Correct the document values before exporting.</p>}
      {snapshot && !ready && <p role="status">Waiting for the selected branding images.</p>}
      <button className="primary" disabled={busy || !snapshot || !ready} onClick={() => void run(false)}>
        <Download size={17} />Download PDF</button>
      <label>Archive label<input maxLength={300} value={label} disabled={busy || retry} onChange={event => setLabel(event.target.value)} /></label>
      <button disabled={busy || !snapshot || !ready} onClick={() => void run(true)}>
        <FileArchive size={17} />{retry ? 'Retry archive upload' : 'Save exact PDF to archive'}</button>
      {busy && <p role="status">Preparing PDF…</p>}
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      <Notice message={notice} onDismiss={() => setNotice('')} />
    </div>
  </Dialog>;
}
