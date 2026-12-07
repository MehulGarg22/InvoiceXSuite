import { useTimedMessage } from './useTimedMessage';
import { useRef, useState } from 'react';
import { Download, FileArchive } from 'lucide-react';
import { id, type Snapshot } from '../../models/invoice';
import { downloadBlob, errorText, pdfName, revisions, uploadExport } from '../../services/api';
import { Dialog, Notice } from './Controls';
import { capturePdf, type Capture } from './preview';
import type { BrandingImages } from './pdf';

type ShareChannel = 'email' | 'whatsapp';
type ExportAction = 'download' | 'archive' | ShareChannel;

export function ExportDialog({ invoiceId, name, snapshot, images, ready, close, beforeExport }: {
  beforeExport: () => Promise<unknown>; invoiceId: string; name: string; snapshot?: Snapshot; images: BrandingImages; ready: boolean; close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [retry, setRetry] = useState(false);
  const [label, setLabel] = useState('');
  const [shareFallback, setShareFallback] = useState<{ channel: ShareChannel; url: string }>();
  const capture = useRef<Capture | undefined>(undefined);
  const exportIdentity = useRef<{ revision: string; file: string; label: string } | undefined>(undefined);
  async function preparePdf() {
    if (!snapshot) throw new Error('Correct the document values before exporting.');
    await beforeExport();
    const result = capture.current?.snapshot === snapshot ? capture.current : await capturePdf(snapshot, images);
    capture.current = result;
    if (result.blankPages.length) throw new Error('Review blank PDF pages before exporting.');
    return { result, filename: pdfName(name) };
  }

  async function sharePdf(channel: ShareChannel, blob: Blob, filename: string) {
    const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
    const title = clean(name) || 'InvoiceLedger document';
    const number = snapshot?.metadata.invoiceNumber || snapshot?.metadata.number;
    const client = snapshot?.recipient.clientName || snapshot?.recipient.name || snapshot?.recipient.organization;
    const summary = [
      'Document: ' + title,
      ...(number ? ['Document number: ' + clean(number)] : []),
      ...(client ? ['Client: ' + clean(client)] : []),
      'PDF: ' + clean(filename),
    ].join('\n');
    const file = new File([blob], filename, { type: 'application/pdf' });
    let canShareFile = false;
    try {
      canShareFile = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    } catch { /* Some browsers expose canShare but reject file checks. Use the attachment flow. */ }
    if (canShareFile) {
      try {
        await navigator.share({ files: [file], title, text: summary });
        setNotice('PDF shared with the selected app.');
        return;
      } catch (error) {
        const reason = error instanceof Error ? error.name : '';
        if (reason === 'AbortError') return;
        // Generating/saving the PDF can outlast the browser's user-activation window.
        if (!['NotAllowedError', 'NotSupportedError', 'TypeError'].includes(reason)) throw error;
      }
    }
    downloadBlob(blob, filename);
    const url = channel === 'email'
      ? 'mailto:?subject=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(summary)
      : 'https://wa.me/?text=' + encodeURIComponent(summary);
    setShareFallback({ channel, url });
    setNotice('Attach the downloaded PDF (' + filename + ') to your ' + (channel === 'email' ? 'email' : 'WhatsApp message') + '. If the app did not open, use the link below.');
    try { window.open(url, '_blank', 'noopener,noreferrer'); }
    catch { /* Keep the user-activated app link available when automatic opening is blocked. */ }
  }

  async function run(action: ExportAction) {
    if (!snapshot || !ready || busy) return;
    const archive = action === 'archive';
    setBusy(true); setFailure(''); setNotice(''); setShareFallback(undefined);
    try {
      const { result, filename } = await preparePdf();
      if (action === 'email' || action === 'whatsapp') {
        await sharePdf(action, result.blob, filename);
        return;
      }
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
      if (action === 'archive' || action === 'download') setRetry(archive && !!exportIdentity.current);
    } finally { setBusy(false); }
  }
  return <Dialog title="Export PDF" close={close} busy={busy}>
    <div className="stack">
      <p>{name}</p>
      {!snapshot && <p className="notice error">Correct the document values before exporting.</p>}
      {snapshot && !ready && <p role="status">Waiting for the selected branding images.</p>}
      <button className="primary" disabled={busy || !snapshot || !ready} onClick={() => void run('download')}>
        <Download size={17} />Download PDF</button>
      <label>Archive label<input maxLength={300} value={label} disabled={busy || retry} onChange={event => setLabel(event.target.value)} /></label>
      <button disabled={busy || !snapshot || !ready} onClick={() => void run('archive')}>
        <FileArchive size={17} />{retry ? 'Retry archive upload' : 'Save exact PDF to archive'}</button>
      <section className="export-share" aria-label="Share PDF">
        <h3>Share your document</h3>
        <p className="export-share-hint" id="export-share-hint">Choose an app in your device's share sheet, or attach the downloaded PDF to your message.</p>
        <div className="export-share-actions">
          <button type="button" className="export-share-button" disabled={busy || !snapshot || !ready}
            aria-describedby="export-share-hint" onClick={() => void run('email')}>
            <span className="export-share-logo export-share-email"><EmailLogo /></span><span>Send via email</span>
          </button>
          <button type="button" className="export-share-button" disabled={busy || !snapshot || !ready}
            aria-describedby="export-share-hint" onClick={() => void run('whatsapp')}>
            <span className="export-share-logo export-share-whatsapp"><WhatsAppLogo /></span><span>Send on WhatsApp</span>
          </button>
        </div>
      </section>
      {busy && <p role="status">Preparing PDF…</p>}
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      <Notice message={notice} onDismiss={() => setNotice('')} />
      {notice && shareFallback && <a className="export-share-app-link" href={shareFallback.url} target="_blank" rel="noopener noreferrer">
        {shareFallback.channel === 'email' ? 'Open email app' : 'Open WhatsApp'}
      </a>}
    </div>
  </Dialog>;
}

function EmailLogo() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="2.5" y="4.5" width="19" height="15" rx="3" /><path d="m3.5 6 8.5 6.5L20.5 6" />
  </svg>;
}

function WhatsAppLogo() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M12.04 2a9.94 9.94 0 0 0-8.6 14.93L2 22l5.2-1.37A9.97 9.97 0 1 0 12.04 2Zm0 18.1a8.1 8.1 0 0 1-4.14-1.14l-.3-.18-3.08.81.82-3-.2-.31A8.12 8.12 0 1 1 12.04 20.1Z" />
    <path d="M16.5 13.85c-.24-.12-1.44-.71-1.66-.79-.22-.08-.38-.12-.54.12-.16.24-.63.79-.77.95-.14.16-.28.18-.52.06a6.63 6.63 0 0 1-1.96-1.21 7.32 7.32 0 0 1-1.36-1.69c-.14-.24-.02-.37.1-.49l.36-.43c.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.31-.74-1.8-.2-.47-.4-.4-.54-.41h-.46c-.16 0-.42.06-.64.3-.22.24-.84.83-.84 2.02s.86 2.34.98 2.5c.12.16 1.69 2.58 4.09 3.62.57.25 1.02.4 1.37.51.58.18 1.1.16 1.51.1.46-.07 1.44-.59 1.64-1.16.2-.57.2-1.06.14-1.16-.06-.1-.22-.16-.46-.28Z" />
  </svg>;
}
