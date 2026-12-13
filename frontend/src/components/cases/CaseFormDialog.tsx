import {numberByClient, nextClientOrder} from '../registers/numbering';
import { useState } from 'react';
import { id } from '../../models/invoice';
import { Dialog, Notice } from '../invoices/Controls';
import { useSavedClients } from '../invoices/clientDirectory';
import { errorText } from '../../services/api';
import { caseInputSchema, freshCase, inputFor, inr, stages, totalFor, type CaseInput, type CaseRecord } from './model';
import { caseApi } from '../../services/caseApi';

export function CaseFormDialog({ owner, rows, record, quick = false, close, saved }: {
  owner: string; rows: CaseRecord[]; record?: CaseRecord; quick?: boolean; close: () => void; saved: (row: CaseRecord) => void;
}) {
  const [value, setValue] = useState<CaseInput>(() => record ? inputFor(record) : { ...freshCase(nextClientOrder(rows, '')), clientName: '', oppositeParty: '' });
  const [failure, setFailure] = useState(''), [busy, setBusy] = useState(false);
  const { clients } = useSavedClients(owner, undefined, true);
  const names = [...new Set([...clients.map(c => c.name), ...rows.map(r => r.clientName)])].sort();
  const patch = (update: Partial<CaseInput>) => setValue(v => ({ ...v, ...update,
    ...(!record && update.clientName !== undefined ? {serialNo:nextClientOrder(rows,update.clientName)} : {}) }));
  const displayRows = [...rows.filter(row=>row.id!==value.id), value].sort((a,b)=>a.serialNo-b.serialNo || a.id.localeCompare(b.id));
  const displayNumber = numberByClient(displayRows).get(value.id);
  const moneyValid = caseInputSchema.shape.principal.safeParse(value.principal).success
    && caseInputSchema.shape.interest.safeParse(value.interest).success
    && caseInputSchema.shape.totalOverride.safeParse(value.totalOverride).success;
  return <Dialog title={quick ? 'Log hearing / stage' : record ? 'Edit petition' : 'New petition'} close={close} busy={busy}>
    <form className="stack case-form" onSubmit={event => {
      event.preventDefault(); if (busy) return;
      setFailure(''); setBusy(true);
      void (async () => {
        try {
          const input = caseInputSchema.parse(value);
          const row = record ? await caseApi.update(input, record.version) : await caseApi.create(input);
          saved(row); close();
        } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
      })();
    }}>
      <p className="case-caption">{value.clientName || 'Client'} <span>V/S</span> {value.oppositeParty || 'Opposite Party'}</p>
      <fieldset disabled={busy} className="stack"><legend className="sr-only">Petition details</legend>
        {!quick && <>
          <label>Saved Client<select value={names.includes(value.clientName) ? value.clientName : ''} onChange={e => { if (e.target.value) patch({ clientName: e.target.value }); else patch({ clientName: '' }); }}>
            <option value="">+ New Client / enter manually</option>{names.map(name => <option key={name}>{name}</option>)}</select></label>
          <p className="muted">S. No. {displayNumber} · Assigned automatically for each client.</p><div className="field-grid">
            <label>Client<input required maxLength={150} value={value.clientName} onChange={e => patch({ clientName: e.target.value })} /></label>
            <label>Opposite Party<input required maxLength={150} value={value.oppositeParty} onChange={e => patch({ oppositeParty: e.target.value })} /></label>
            <label>Order within client<input type="number" min={1} max={1000000} required value={value.serialNo} onChange={e => patch({ serialNo: Number(e.target.value) })} /></label>
            <label>Court<input required list="case-courts" maxLength={150} value={value.courtName} onChange={e => patch({ courtName: e.target.value })} /><datalist id="case-courts"><option value="MSME" /></datalist></label>
            <label>District<input maxLength={300} value={value.district} onChange={e => patch({ district: e.target.value })} /></label>
            <label>Filing Date<input type="date" value={value.filingDate ?? ''} onChange={e => patch({ filingDate: e.target.value || null })} /></label>
            <label>File No.<input maxLength={300} value={value.noticeNumber} onChange={e => patch({ noticeNumber: e.target.value })} /></label>
            <label>Notice Date<input type="date" value={value.noticeDate ?? ''} onChange={e => patch({ noticeDate: e.target.value || null })} /></label>
          </div>
        </>}
        <div className="field-grid"><label>Stage<select value={value.stage} onChange={e => patch({ stage: e.target.value as CaseInput['stage'] })}>{stages.map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={value.highlighted} onChange={e => patch({ highlighted: e.target.checked })} />Priority</label></div>
        <section className="stack"><h3>Hearings &amp; orders</h3>
          <p className="muted">Keep dates and order remarks in their original sequence.</p>
          {value.hearings.map((hearing, index) => <fieldset className="case-hearing" key={hearing.id}><legend>Hearing {index + 1}</legend>
            <label>Date<input required type="date" value={hearing.date} onChange={e => patch({ hearings: value.hearings.map(h => h.id === hearing.id ? { ...h, date: e.target.value } : h) })} /></label>
            <label>Order / remarks<textarea maxLength={4000} value={hearing.note} onChange={e => patch({ hearings: value.hearings.map(h => h.id === hearing.id ? { ...h, note: e.target.value } : h) })} /></label>
            <button type="button" onClick={() => patch({ hearings: value.hearings.filter(h => h.id !== hearing.id) })}>Remove hearing {index + 1}</button>
          </fieldset>)}
          <button type="button" disabled={value.hearings.length >= 100} onClick={() => patch({ hearings: [...value.hearings, { id: id(), date: '', note: '' }] })}>+ Add hearing</button>
        </section>
        <label>Arbitration notes<textarea maxLength={4000} value={value.arbitrationNotes} onChange={e => patch({ arbitrationNotes: e.target.value })} /></label>
        {!quick && <>
          <div className="field-grid">{([['Amt.', 'principal'], ['Int.', 'interest'], ['Custom total (optional)', 'totalOverride'], ['Recovered', 'recoveredAmount']] as const).map(([label, key]) => <label key={key}>{label}
            <input inputMode="decimal" value={value[key] ?? ''} onChange={e => {
              const amount = e.target.value.replace(/^INR\s*/i, '').replace(/[,\s₹]/g, '');
              patch({ [key]: key === 'totalOverride' ? amount || null : amount });
            }} onBlur={() => { if (key !== 'totalOverride' && value[key] === '') patch({ [key]: '0' }); }} /></label>)}</div>
          <p className="muted">Amounts are in Indian rupees. The amount owed and interest are added automatically. Leave Custom total blank unless you need a different total.</p>
          <p className="case-total">Total <strong>INR {moneyValid ? inr(totalFor(value)) : '—'}</strong></p>
        </>}
        <label>Notes<textarea maxLength={4000} value={value.notes} onChange={e => patch({ notes: e.target.value })} /></label>
      </fieldset>
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save petition'}</button></div>
    </form>
  </Dialog>;
}
