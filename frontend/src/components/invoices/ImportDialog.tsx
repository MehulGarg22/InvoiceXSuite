import { useTimedMessage } from './useTimedMessage';
import { useState } from 'react';
import { errorText, importer, type ImportReview } from '../../services/api';
import { asScaled, snapshotSchema, type Snapshot } from '../../models/invoice';
import { Dialog } from './Controls';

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
  invoiceId: string; snapshot: Snapshot; close: () => void; apply: (snapshot: Snapshot) => void;
}) {
  const [text, setText] = useState('');
  const [review, setReview] = useState<ImportReview>();
  const [attached, setAttached] = useTimedMessage();
  const [failure, setFailure] = useTimedMessage();
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<void>) {
    setBusy(true); setFailure(''); setReview(undefined); setAttached('');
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
        });
        event.target.value = '';
      }} /></label>
      {busy && <p role="status">Reading source…</p>}
      {attached && <p className="notice" role="status">Original attached: {attached}</p>}
      {review && <section className="stack" aria-label="Extracted content">
        <h3>Review extracted content</h3>
        <p>{review.warnings.join(' ')}</p>
        {Object.entries({ Issuer: review.issuer, Recipient: review.recipient, Document: review.metadata }).map(([name, fields]) =>
          Object.keys(fields).length ? <div key={name}><h4>{name}</h4><dl className="review-fields">
            {Object.entries(fields).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}
          </dl></div> : null)}
        {!!review.lineItems.length && <div className="table-scroll"><table className="review-table"><caption>Extracted line items</caption>
          <thead><tr><th scope="col">Party</th><th scope="col">Particular</th><th scope="col">Amount</th></tr></thead>
          <tbody>{review.lineItems.map(row => <tr key={row.id}><td>{row.partyName}</td><td>{row.particular}</td><td className="numeric">{row.amount ?? '—'}</td></tr>)}</tbody>
        </table></div>}
        {review.total && <p className="numeric">Extracted total: {review.total} {review.amountInWords}</p>}
        {review.unclassified.length > 0 && <details open><summary>Unclassified text</summary><pre>{review.unclassified.join('\n')}</pre></details>}
        <button className="primary" onClick={() => {
          try { apply(applyReview(snapshot, review)); close(); }
          catch (error) { setFailure(errorText(error)); }
        }}>Apply reviewed fields</button>
      </section>}
      {failure && <p role="alert" className="notice error">{failure}</p>}
    </div>
  </Dialog>;
}
