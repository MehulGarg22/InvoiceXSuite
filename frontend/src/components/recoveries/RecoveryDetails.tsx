import { Banknote, CalendarDays, FileText, Flag, NotebookText, ShieldCheck } from 'lucide-react';
import {Dialog} from '../invoices/Controls';
import {asScaled, type UniversalPetitionField} from '../../models/invoice';
import {totalsFor,inr,statusNames,recoveryFields,type RecoveryRecord} from './model';
const day=(s:string|null)=>s?s.split('-').reverse().join('.'):'—';
export function PaymentHistory({ row, chronological = false }: { row: RecoveryRecord; chronological?: boolean }) {
  const payments = chronological ? [...row.recoveries].sort((a, b) =>
    (a.recoveryDate ?? '9999-99-99').localeCompare(b.recoveryDate ?? '9999-99-99')) : row.recoveries;
  return payments.length ? <ol className="recovery-history" aria-label="Payment history">{payments.map(p => <li key={p.id}>
    <time dateTime={p.recoveryDate ?? undefined}>{day(p.recoveryDate)}</time><span><strong>{p.mode}</strong>{p.particulars && <span className="recovery-particulars">{p.particulars}</span>}{!p.countsTowardRecovery && <span className="recovery-excluded">Not included in total</span>}</span>
    <span className="numeric">INR {inr(asScaled(p.amount, 2)!)}</span>
  </li>)}</ol> : <p className="muted">No payments recorded</p>;
}
export function Remaining({ value }: { value: bigint }) { return <span>{value < 0n ? 'Overpaid by ' : ''}INR {inr(value < 0n ? -value : value)}</span>; }

export function LastPayment({row}:{row:RecoveryRecord}) {
 let latest:RecoveryRecord['recoveries'][number]|undefined;
 for(const payment of row.recoveries)if(payment.recoveryDate&&(!latest?.recoveryDate||payment.recoveryDate>=latest.recoveryDate))latest=payment;
 latest??=row.recoveries.at(-1);
 return latest?<div className="register-last-payment"><strong>{latest.recoveryDate?day(latest.recoveryDate):'Undated payment'}</strong><span>{latest.mode} · INR {inr(asScaled(latest.amount,2)!)}</span>{!latest.countsTowardRecovery&&<small>Not included in total</small>}<span className="muted">{row.recoveries.length} payment {row.recoveries.length===1?'entry':'entries'}</span></div>:<p className="muted">No payments recorded</p>;
}
export function RecoveryDetails({ row, number, close, definitions = [] }: {
  row: RecoveryRecord; number: number; close: () => void; definitions?: readonly UniversalPetitionField[];
}) {
  const totals = totalsFor(row);
  const fields = recoveryFields(row, definitions);
  const displayed = [
    ...[...fields.active.filter(field => field.value), ...fields.retired].map(field => ({ ...field, key: 'shared-' + field.id })),
    ...fields.local.map(field => ({ ...field, key: 'local-' + field.id })),
  ];
  const facts = [
    ['District', row.district || '—'], ['Petition date', day(row.petitionDate)],
    ['Linked to a petition', row.linkedCaseId ? 'Yes' : 'No'],
  ];
  const amounts = [
    ['Due amount', asScaled(row.dueAmount, 2)!], ['Total recovered', totals.totalRecovered],
    ['Client remaining balance', totals.remainingDue > 0n ? totals.remainingDue : 0n],
    ...(totals.remainingDue < 0n ? [['Overpaid', -totals.remainingDue] as const] : []),
  ] as const;
  const feeDetails = [
    ['Fee rate', row.feePercent + '%'], ['Fee override', row.feeOverride === null ? '—' : 'INR ' + inr(asScaled(row.feeOverride, 2)!)],
    ['Advocate fee', 'INR ' + inr(totals.feeAmount)], ['Part payment at petition time', 'INR ' + inr(asScaled(row.lessPartPayment, 2)!)],
    ['Fee balance', 'INR ' + inr(totals.feeBalance)], ['Fee status', row.feeSettled ? 'Settled' : 'Open'],
  ];
  return <Dialog title={'Recovery details · ' + number} close={close} className="register-details-dialog petition-detail recovery-detail">
    <div className="petition-detail-content">
      <header className="petition-detail-hero">
        <div className="petition-detail-status">
          <span className="recovery-status" data-status={row.status}>{statusNames[row.status]}</span>
          {row.highlighted && <span className="petition-detail-priority"><Flag size={14} aria-hidden="true" />Priority</span>}
        </div>
        <div className="petition-party"><p>Client</p><strong>{row.clientName}</strong></div>
        <div className="petition-party"><p>Party</p><h3>{row.partyName}</h3></div>
      </header>
      <section className="petition-detail-section" aria-label="Recovery information">
        <div className="petition-section-heading"><FileText size={18} aria-hidden="true" /><h3>Recovery information</h3></div>
        <dl className="petition-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>
      <section className="petition-detail-section" aria-label="Amounts in INR">
        <div className="petition-section-heading"><Banknote size={18} aria-hidden="true" /><h3>Amounts · INR</h3></div>
        <dl className="recovery-amount-cards">
          {amounts.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{inr(amount)}</dd></div>)}
        </dl>
      </section>
      <section className="petition-detail-section" aria-label="Payments">
        <div className="petition-section-heading"><CalendarDays size={18} aria-hidden="true" /><h3>Payment history ({row.recoveries.length})</h3></div>
        <PaymentHistory row={row} chronological />
      </section>
      {displayed.length > 0 && <section className="petition-detail-section" aria-label="Custom fields">
        <div className="petition-section-heading"><h3>Custom fields</h3></div>
        <dl className="petition-facts">{displayed.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{field.value || '—'}</dd></div>)}</dl>
      </section>}
      <details className="register-office-details">
        <summary><ShieldCheck size={18} aria-hidden="true" />Advocate fee · Office only</summary>
        <dl className="petition-facts">{feeDetails.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </details>
      <section className="petition-detail-section" aria-label="Notes">
        <div className="petition-section-heading"><NotebookText size={18} aria-hidden="true" /><h3>Notes</h3></div>
        {row.notes ? <div className="petition-notes"><div><p className="register-note">{row.notes}</p></div></div> : <p className="petition-empty-state">No notes.</p>}
      </section>
    </div>
  </Dialog>;
}
