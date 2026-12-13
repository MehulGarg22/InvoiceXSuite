import {numberByClient, nextClientOrder} from '../registers/numbering';
import { useEffect, useState } from 'react';
import { id } from '../../models/invoice';
import { errorText } from '../../services/api';
import { Dialog, Notice } from '../invoices/Controls';
import { useSavedClients } from '../invoices/clientDirectory';
import { caseApi } from '../../services/caseApi';
import type { CaseRecord } from '../cases/model';
import { freshRecovery, inputFor, inr, modes, recoveryInputSchema, statuses, statusNames, totalsFor, type RecoveryInput, type RecoveryRecord } from './model';
import { recoveryApi } from '../../services/recoveryApi';

export function RecoveryFormDialog({ owner, rows, record, close, saved }: {
  owner: string; rows: RecoveryRecord[]; record?: RecoveryRecord; close: () => void; saved: (row: RecoveryRecord) => void;
}) {
  const [value, setValue] = useState<RecoveryInput>(() => record ? inputFor(record) : { ...freshRecovery(nextClientOrder(rows, '')), clientName: '', partyName: '' });
  const [failure, setFailure] = useState(''), [busy, setBusy] = useState(false);
  const [petitions, setPetitions] = useState<CaseRecord[]>([]), [petitionError, setPetitionError] = useState(''), [pickerOpen, setPickerOpen] = useState(false), [selected, setSelected] = useState('');
  const { clients } = useSavedClients(owner, undefined, true);
  useEffect(() => { let active = true; caseApi.list().then(result => { if (active) setPetitions(result); }).catch(() => { if (active) setPetitionError('Petitions could not be loaded. You can still enter recovery details below.'); }); return () => { active = false; }; }, []);
  const names = [...new Set([...clients.map(c => c.name), ...rows.map(r => r.clientName), ...petitions.map(r => r.clientName)])].sort();
  const patch = (update: Partial<RecoveryInput>) => setValue(v => ({ ...v, ...update,
    ...(!record && update.clientName !== undefined ? {serialNo:nextClientOrder(rows,update.clientName)} : {}) }));
  const displayRows = [...rows.filter(row=>row.id!==value.id), value].sort((a,b)=>a.serialNo-b.serialNo || a.id.localeCompare(b.id));
  const displayNumber = numberByClient(displayRows).get(value.id);
  const petitionNumbers = numberByClient([...petitions].sort((a,b)=>a.serialNo-b.serialNo || a.id.localeCompare(b.id)));
  const paymentPatch = (paymentId: string, update: Partial<RecoveryInput['recoveries'][number]>) => patch({ recoveries: value.recoveries.map(p => p.id === paymentId ? { ...p, ...update } : p) });
  const validAmounts = recoveryInputSchema.safeParse({ ...value, clientName: value.clientName || 'Client', partyName: value.partyName || 'Party' });
  const totals = validAmounts.success ? totalsFor(validAmounts.data) : undefined;
  const amountInput = (label: string, key: 'dueAmount' | 'feePercent' | 'feeOverride' | 'lessPartPayment') => <label>{label}<input inputMode="decimal" value={value[key] ?? ''}
    onChange={e => patch({ [key]: key === 'feeOverride' ? e.target.value.replace(/^INR\s*/i, '').replace(/[,\s₹]/g, '') || null : e.target.value.replace(/^INR\s*/i, '').replace(/[,\s₹]/g, '') })}
    onBlur={() => { if (key !== 'feeOverride' && value[key] === '') patch({ [key]: key === 'feePercent' ? '10' : '0' }); }} /></label>;
  return <Dialog title={record ? 'Edit recovery' : 'New recovery'} className="recovery-form-dialog" busy={busy} close={close}>
    <form className="stack recovery-form" onSubmit={event => {
      event.preventDefault(); if (busy) return; setFailure('');
      const result = recoveryInputSchema.safeParse(value);
      if (!result.success) { setFailure('Please check the names, dates and amounts. Amounts must be positive or zero, with up to two decimal places. Fee percentage must be between 0 and 100.'); return; }
      setBusy(true); void (async () => { try { saved(record ? await recoveryApi.update(result.data, record.version) : await recoveryApi.create(result.data)); close(); }
        catch (error) { setFailure(errorText(error)); } finally { setBusy(false); } })();
    }}>
      <p className="muted">Track payments from the party and your advocate fee separately. Linking a petition copies its details once; it does not change the petition.</p>
      <fieldset className="stack" disabled={busy}><legend className="sr-only">Recovery details</legend>
        <button type="button" aria-expanded={pickerOpen} onClick={() => setPickerOpen(open => !open)}>Pre-fill from MSME Petition</button>
        {pickerOpen && <section className="recovery-petition-picker stack"><label>Choose a petition<select value={selected} onChange={e => setSelected(e.target.value)}><option value="">Select a petition...</option>
          {petitions.map(p => <option key={p.id} value={p.id}>{p.clientName} — {p.oppositeParty} (#{petitionNumbers.get(p.id)})</option>)}</select></label>
          <p className="muted">This fills the client, party, district, petition date and due amount. Existing payment entries and fee settings are kept.</p>
          <button type="button" disabled={!selected} onClick={() => { const p = petitions.find(row => row.id === selected); if (p) { patch({ linkedCaseId: p.id, clientName: p.clientName, partyName: p.oppositeParty, district: p.district, petitionDate: p.filingDate, dueAmount: p.principal }); setPickerOpen(false); } }}>Use petition details</button>
          {!petitions.length && <p>No petitions are available. You can enter this recovery manually.</p>}
        </section>}
        <Notice kind="error" message={petitionError} onDismiss={() => setPetitionError('')} />
        {value.linkedCaseId && <p className="recovery-linked">Linked to a petition <button type="button" onClick={() => patch({ linkedCaseId: null })}>Remove link</button></p>}
        <label>Saved client<select value={names.includes(value.clientName) ? value.clientName : ''} onChange={e => patch({ clientName: e.target.value })}><option value="">Enter a new client below</option>{names.map(name => <option key={name}>{name}</option>)}</select></label>
        <p className="muted">S. No. {displayNumber} · Assigned automatically for each client.</p><div className="field-grid">
          <label>Client / Organisation Name<input required maxLength={150} value={value.clientName} onChange={e => patch({ clientName: e.target.value })} /></label>
          <label>Party Name<input required maxLength={150} value={value.partyName} onChange={e => patch({ partyName: e.target.value })} /></label>
          <label>Order within client<input required type="number" min={1} max={1000000} value={value.serialNo} onChange={e => patch({ serialNo: Number(e.target.value) })} /></label>
          <label>District<input maxLength={300} value={value.district} onChange={e => patch({ district: e.target.value })} /></label>
          <label>Date Of Petition Submitted<input type="date" value={value.petitionDate ?? ''} onChange={e => patch({ petitionDate: e.target.value || null })} /></label>
          {amountInput('Due Amount · INR', 'dueAmount')}
        </div>
        <section className="stack"><h3>Payments received</h3><p className="muted">Dates can be left blank. For a returned cheque that was not credited, clear Include in total. Keep it selected for a return or adjustment that was credited.</p>
          {value.recoveries.map((payment, index) => <fieldset key={payment.id} className="recovery-payment"><legend>Payment {index + 1}</legend><div className="field-grid">
            <label>Recovery Date<input type="date" value={payment.recoveryDate ?? ''} onChange={e => paymentPatch(payment.id, { recoveryDate: e.target.value || null })} /></label>
            <label>Mode<select value={payment.mode} onChange={e => paymentPatch(payment.id, { mode: e.target.value as typeof payment.mode })}>{modes.map(mode => <option key={mode}>{mode}</option>)}</select></label>
            <label>Mode / Particulars<input maxLength={300} value={payment.particulars} onChange={e => paymentPatch(payment.id, { particulars: e.target.value })} /></label>
            <label>Recover Amount · INR<input inputMode="decimal" value={payment.amount} onChange={e => paymentPatch(payment.id, { amount: e.target.value.replace(/^INR\s*/i, '').replace(/[,\s₹]/g, '') })} onBlur={() => { if (!payment.amount) paymentPatch(payment.id, { amount: '0' }); }} /></label>
            <label className="check"><input type="checkbox" checked={payment.countsTowardRecovery} onChange={e => paymentPatch(payment.id, { countsTowardRecovery: e.target.checked })} />Include in total</label>
            <button type="button" onClick={() => patch({ recoveries: value.recoveries.filter(p => p.id !== payment.id) })}>Remove payment {index + 1}</button>
          </div></fieldset>)}
          {!value.recoveries.length && <p className="muted">No payments added yet. Add the first payment when money is received, or record a returned cheque.</p>}
          <button type="button" disabled={value.recoveries.length >= 1000} onClick={() => patch({ recoveries: [...value.recoveries, { id: id(), recoveryDate: null, mode: 'NEFT', particulars: '', amount: '0', countsTowardRecovery: true }] })}>Add payment</button>
        </section>
        <div className="recovery-form-totals"><p>Total Recovery Till Date<strong>INR {totals ? inr(totals.totalRecovered) : '—'}</strong></p><p>{totals && totals.remainingDue < 0n ? 'Overpaid by' : 'Client Remaining Balance'}<strong>INR {totals ? inr(totals.remainingDue < 0n ? -totals.remainingDue : totals.remainingDue) : '—'}</strong></p></div>
        <section className="recovery-fee-section stack"><h3>Advocate fee</h3><p className="muted">These amounts are for your office. They stay out of client printouts and spreadsheets unless you choose to include them.</p><div className="field-grid">
          {amountInput('Fee percentage', 'feePercent')}{amountInput('Fee override · INR (optional)', 'feeOverride')}{amountInput('Less Part Payment Petition Time · INR', 'lessPartPayment')}
          <label className="check"><input type="checkbox" checked={value.feeSettled} onChange={e => patch({ feeSettled: e.target.checked })} />Advocate fee settled</label>
        </div><p>Advocate fee: INR {totals ? inr(totals.feeAmount) : '—'} · Fee balance: {value.feeSettled ? 'Settled' : 'INR ' + (totals ? inr(totals.feeBalance) : '—')}</p></section>
        <div className="field-grid"><label>Status<select value={value.status} onChange={e => patch({ status: e.target.value as RecoveryInput['status'] })}>{statuses.map(status => <option key={status} value={status}>{statusNames[status]}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={value.highlighted} onChange={e => patch({ highlighted: e.target.checked })} />Priority</label></div>
        <label>Notes<textarea maxLength={4000} value={value.notes} onChange={e => patch({ notes: e.target.value })} /></label>
      </fieldset>
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save recovery'}</button></div>
    </form>
  </Dialog>;
}
