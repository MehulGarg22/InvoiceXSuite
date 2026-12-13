import { PdfRegionPicker } from './PdfRegionPicker';
import { extractPdfImages, type ExtractedImage } from './pdfImages';
import { useTimedMessage } from './useTimedMessage';
import { useEffect, useRef, useState } from 'react';
import { createAsset, errorText, importer, type ImportReview } from '../../services/api';
import { asScaled, assetFields, snapshotSchema, type Asset, type AssetKind, type Snapshot } from '../../models/invoice';
import { Dialog, Notice } from './Controls';

function applyReview(snapshot: Snapshot, review: ImportReview) {
  const pick = <T extends object>(target: T, fields: Record<string, string>): T =>
    Object.assign({}, target, Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(target, key))));
  return snapshotSchema.parse({
    ...snapshot,
    issuer: { ...pick(snapshot.issuer, review.issuer), businessName: review.issuer.name ?? snapshot.issuer.businessName },
    recipient: { ...pick(snapshot.recipient, review.recipient), clientName: review.recipient.name ?? snapshot.recipient.clientName },
    metadata: { ...pick(snapshot.metadata, review.metadata),
      amountInWords: review.amountInWords ?? snapshot.metadata.amountInWords },
    total: review.total && asScaled(review.total, 2) !== null ? review.total : snapshot.total,
    amountInWords: review.amountInWords ?? snapshot.amountInWords,
    lineItems: review.lineItems.length ? review.lineItems : snapshot.lineItems,
  });
}

export function ImportDialog({ invoiceId, snapshot, close, apply }: {
  invoiceId: string; snapshot: Snapshot; close: () => void; apply: (snapshot: Snapshot, assets: Asset[]) => void;
}) {
  const [text, setText] = useState('');
  const [review, setReview] = useState<ImportReview>();
  const [attached, setAttached] = useTimedMessage();
  const [failure, setFailure] = useTimedMessage();
  const [busy, setBusy] = useState(false);
  const [sourcePdf, setSourcePdf] = useState<File>();
  const [captureOpen, setCaptureOpen] = useState(false);
  const [images, setImages] = useState<ExtractedImage[]>([]);
  const [imageWarnings, setImageWarnings] = useState<string[]>([]);
  const [roles, setRoles] = useState<Record<string, AssetKind | ''>>({});
  const uploaded = useRef(new Map<string, Asset>());
  const duplicateRoles = Object.values(roles).filter(Boolean).some((role, index, values) => values.indexOf(role) !== index);
  async function run(work: () => Promise<void>) {
    setBusy(true); setFailure(''); setReview(undefined); setAttached(''); setImages([]); setSourcePdf(undefined); setCaptureOpen(false); setRoles({}); setImageWarnings([]); uploaded.current.clear();
    try { await work(); } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
  }
  return <Dialog title="Import document content" close={close} busy={busy}>
    <div className="stack">
      <label>Paste source text<textarea maxLength={70_000} value={text} disabled={busy} onChange={event => setText(event.target.value)} /></label>
      <button disabled={busy || !text.trim()} onClick={() => void run(async () => setReview(await importer.text(text)))}>Review text</button>
      <label>Attach a PDF, DOCX or text file<input type="file" accept=".pdf,.docx,.txt" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        if (file) void run(async () => {
          const result = await importer.attach(invoiceId, file);
          setReview(result.review); setAttached(result.original.filename);
          if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
            setSourcePdf(file);
            try { const extracted = await extractPdfImages(file); setImages(extracted.images); setImageWarnings(extracted.warnings); }
            catch (error) { setImageWarnings(['Text was extracted, but image extraction failed: ' + errorText(error)]); }
          }
        });
        event.target.value = '';
      }} /></label>
      {busy && <p role="status">Reading source…</p>}
      {attached && <Notice message={'Original attached: ' + attached} onDismiss={() => setAttached('')} />}
      {review && <section className="stack" aria-label="Extracted content">
        <h3>Review extracted content</h3>
        <p>{review.warnings.join(' ')}</p>
        {Object.entries({ Issuer: review.issuer, Recipient: review.recipient, Document: review.metadata }).map(([name, fields]) =>
          Object.keys(fields).length ? <div key={name}><h4>{name}</h4><dl className="review-fields">
            {Object.entries(fields).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}
          </dl></div> : null)}
        {!!review.lineItems.length && <div className="table-scroll"><table className="review-table"><caption>Extracted bill entries</caption>
          <thead><tr><th scope="col">Party</th><th scope="col">Particular</th><th scope="col">Amount</th></tr></thead>
          <tbody>{review.lineItems.map(row => <tr key={row.id}><td>{row.partyName}</td><td>{row.particular}</td><td className="numeric">{row.amount ?? '—'}</td></tr>)}</tbody>
        </table></div>}
        {review.total && <p className="numeric">Extracted total: {review.total} {review.amountInWords}</p>}
        {review.unclassified.length > 0 && <details open><summary>Unclassified text</summary><pre>{review.unclassified.join('\n')}</pre></details>}
        {imageWarnings.map(warning => <p className="muted" key={warning}>{warning}</p>)}
        {sourcePdf && <details onToggle={event => setCaptureOpen(event.currentTarget.open)}><summary>Capture a logo or signature from the PDF</summary>
          {captureOpen && <PdfRegionPicker file={sourcePdf} disabled={busy || images.length >= 12} capture={image => setImages(values => [...values, image])} />}
        </details>}
        {images.length > 0 && <section className="stack" aria-label="Extracted images"><h3>Extracted images</h3>
          <p>Choose the logo, signature, or stamp to keep. Existing branding stays in place unless you select a replacement.</p>
          {images.map((image, index) => <div className="panel stack" key={image.id}>
            <ImagePreview file={image.file} alt={'Extracted image ' + (index + 1) + ' from page ' + image.page} />
            <label>Use image {index + 1} as<select disabled={busy} value={roles[image.id] ?? ''}
              onChange={event => setRoles(values => ({ ...values, [image.id]: event.target.value as AssetKind | '' }))}>
              <option value="">Do not use</option><option value="logo">Logo</option><option value="signature">Signature</option><option value="stamp">Stamp</option>
            </select></label>
          </div>)}
          {duplicateRoles && <p className="notice error" role="alert">Choose only one image for each branding role.</p>}
        </section>}
        <button className="primary" disabled={busy || duplicateRoles} onClick={() => {
          setBusy(true); setFailure('');
          void (async () => {
            let next = applyReview(snapshot, review);
            const assets: Asset[] = [];
            for (const image of images) {
              const kind = roles[image.id]; if (!kind) continue;
              const key = image.id + ':' + kind;
              const asset = uploaded.current.get(key) ?? await createAsset(image.file, kind);
              uploaded.current.set(key, asset); assets.push(asset);
              const field = assetFields[kind];
              next = { ...next, [field]: asset.id, issuer: { ...next.issuer, [field]: asset.id }, fields: { ...next.fields, [kind]: true } };
            }
            apply(snapshotSchema.parse(next), assets); close();
          })().catch(error => setFailure(errorText(error))).finally(() => setBusy(false));
        }}>{busy ? 'Applying…' : 'Apply reviewed fields'}</button>
      </section>}
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
    </div>
  </Dialog>;
}

function ImagePreview({ file, alt }: { file: File; alt: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const value = URL.createObjectURL(file); setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return <img className="asset-preview" src={url || undefined} alt={alt} />;
}
