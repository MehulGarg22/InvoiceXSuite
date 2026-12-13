import {CalendarDays,FileText,Flag,NotebookText} from 'lucide-react';
import {Dialog} from '../invoices/Controls';
import {asScaled, type UniversalPetitionField} from '../../models/invoice';
import {localDay} from '../registers/period';
import {activeCase,inr,petitionFields,totalFor,type CaseRecord} from './model';
const day=(date:string|null)=>date?date.split('-').reverse().join('.'):'—';
export function Hearings({row,start,end}:{row:CaseRecord;start:number;end?:number}) {
 const today=localDay(),hearings=row.hearings.slice(start,end);
 return hearings.length?<>{hearings.map(h=><p key={h.id} className={activeCase(row)&&h.date>=today?'case-upcoming':''}><time dateTime={h.date}>{day(h.date)}</time>{h.note&&<span className="case-order">{h.note}</span>}</p>)}</>:<>—</>;
}
export function CaseDates({row}:{row:CaseRecord}) {
 const today=localDay();let next:string|null=null,latest:string|null=null;
 for(const hearing of row.hearings){if(!latest||hearing.date>latest)latest=hearing.date;if(hearing.date>=today&&(!next||hearing.date<next))next=hearing.date;}
 return <dl className="register-key-values"><div><dt>Filed</dt><dd>{day(row.filingDate)}</dd></div><div><dt>{next?'Next hearing':'Latest hearing'}</dt><dd>{day(next??latest)}</dd></div><div><dt>File No.</dt><dd>{row.noticeNumber||'—'}</dd></div></dl>;
}
export function CaseDetails({ row, number, close, definitions = [] }: { row: CaseRecord; number: number; close: () => void; definitions?: readonly UniversalPetitionField[] }) {
  const today = localDay();
  const fields = petitionFields(row, definitions);
  const displayedFields = [
    ...[...fields.active.filter(field => field.value), ...fields.retired].map(field => ({ ...field, key: 'shared-' + field.id })),
    ...fields.local.map(field => ({ ...field, key: 'local-' + field.id })),
  ];
  const facts = [
    ['File No.', row.noticeNumber || '—'],
    ['Court', row.courtName],
    ['District', row.district || '—'],
    ['Filing date', day(row.filingDate)],
    ['Notice date', day(row.noticeDate)],
  ];
  const amounts = [
    ['Principal', inr(asScaled(row.principal, 2)!)],
    ['Interest', inr(asScaled(row.interest, 2)!)],
    ['Recovered', inr(asScaled(row.recoveredAmount, 2)!)],
  ];
  const notes = [
    { label: 'Arbitration', value: row.arbitrationNotes },
    { label: 'Notes', value: row.notes },
  ].filter(note => note.value.trim());

  return <Dialog title={'Petition details · ' + number} close={close} className="register-details-dialog petition-detail">
    <div className="petition-detail-content">
      <header className="petition-detail-hero">
        <div className="petition-detail-status">
          <span className="petition-detail-stage" data-stage={row.stage}>{row.stage}</span>
          {row.highlighted && <span className="petition-detail-priority"><Flag size={14} aria-hidden="true" />Priority</span>}
        </div>
        <div className="petition-party">
          <p>Client</p>
          <strong>{row.clientName}</strong>
        </div>
        <div className="petition-party">
          <p>Opposite party</p>
          <h3>{row.oppositeParty}</h3>
        </div>
      </header>

      <div className="petition-overview">
        <section className="petition-detail-section" aria-label="Case information">
          <div className="petition-section-heading"><FileText size={18} aria-hidden="true" /><h3>Case information</h3></div>
          <dl className="petition-facts">
            {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>
        <section className="petition-claim" aria-label="Claim amounts">
          <dl>
            <div className="petition-claim-total">
              <dt>Total claim</dt><dd><span aria-hidden="true">₹</span><span className="sr-only">INR </span><span>{inr(totalFor(row))}</span></dd>
            </div>
            {amounts.map(([label, value]) => <div className="petition-claim-line" key={label}>
              <dt>{label}</dt><dd>{value}</dd>
            </div>)}
          </dl>
          {row.totalOverride !== null && <p className="petition-amount-note">Total uses the saved amount override.</p>}
        </section>
      </div>

      {displayedFields.length > 0 && <section className="petition-detail-section" aria-label="Custom fields">
        <div className="petition-section-heading"><h3>Custom fields</h3></div>
        <dl className="petition-facts">
          {displayedFields.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{field.value || '—'}</dd></div>)}
        </dl>
      </section>}

      <section className="petition-detail-section" aria-label="Hearings and orders">
        <div className="petition-section-heading"><CalendarDays size={18} aria-hidden="true" /><h3>Hearings &amp; orders</h3></div>
        {row.hearings.length ? <ol className="petition-hearing-timeline" aria-label="Hearing history">
          {row.hearings.map(hearing => <li key={hearing.id}>
            <div className="petition-hearing-date">
              <time dateTime={hearing.date}>{day(hearing.date)}</time>
              {activeCase(row) && hearing.date >= today && <span>Upcoming</span>}
            </div>
            <p className="register-note">{hearing.note || 'No order remarks.'}</p>
          </li>)}
        </ol> : <p className="petition-empty-state">No hearings added yet.</p>}
      </section>

      <section className="petition-detail-section" aria-label="Arbitration and notes">
        <div className="petition-section-heading"><NotebookText size={18} aria-hidden="true" /><h3>Arbitration &amp; notes</h3></div>
        {notes.length ? <div className="petition-notes">
          {notes.map(note => <div key={note.label}><h4>{note.label}</h4><p className="register-note">{note.value}</p></div>)}
        </div> : <p className="petition-empty-state">No notes.</p>}
      </section>
    </div>
  </Dialog>;
}
