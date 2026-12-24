import { CalendarDays, ChevronDown, Settings2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { Snapshot } from '../../models/invoice';
import { Dialog } from './Controls';
import { advocate, billClientName, billDate, billNumber } from './documentLayout';
import { InlineText } from './InlineText';

type BillDetailsProps = {value:Snapshot;change:(value:Snapshot)=>void;busy:boolean};
const compactMedia = '(max-width:600px), (max-height:570px)';

export function useCompactBillHeader() {
  const [compact,setCompact] = useState(() => window.matchMedia?.(compactMedia).matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.(compactMedia);
    if (!media) return;
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change',update);
    return () => media.removeEventListener('change',update);
  },[]);
  return compact;
}

export function BillNumberField({value:s, change, busy}:BillDetailsProps) {
  const client = billClientName(s);
  const label = client ? 'Bill number of this client - ' + client : 'Bill number';
  return <label className="bill-tracking-field bill-number-field">
    <span title={label}>{label}</span>
    <input type="text" aria-label="Document number" value={billNumber(s)} disabled={busy} maxLength={300}
      onChange={event=>change({...s,metadata:{...s.metadata,invoiceNumber:event.target.value,number:event.target.value}})} />
  </label>;
}

export function BillDetails({value:s, change, busy, compact}:BillDetailsProps & {compact:boolean}) {
  const {metadata,issuer,fields}=s;
  const [expanded,setExpanded]=useState(false);
  const fieldsId=useId();
  const [extra,setExtra]=useState(false);
  const update=(patch:Partial<Snapshot['metadata']>)=>change({...s,metadata:{...metadata,...patch}});
  const issuerField=(label:string,key:'registrationNo'|'website'|'mobile'|'email'|'officeAddress'|'residenceAddress')=>{
    const multiline=key==='officeAddress'||key==='residenceAddress';
    return <InlineText label={label} value={issuer[key] || (key==='officeAddress'?issuer.address:'')||''}
      multiline={multiline} maxLength={multiline?4000:300}
      change={value=>change({...s,issuer:{...issuer,[key]:value,...(key==='officeAddress'?{address:value}:{})}})} />;
  };
  return <section className="bill-details-bar" aria-label="Bill details" data-compact={compact}>
    {compact && <button type="button" className="bill-details-toggle" aria-expanded={expanded} aria-controls={fieldsId}
      onClick={()=>setExpanded(!expanded)}>Bill details <ChevronDown size={16} aria-hidden="true" /></button>}
    <fieldset className="bill-tracking-fields" id={fieldsId} data-due={fields.dueDate} disabled={busy} hidden={compact&&!expanded}>
      {compact && <BillNumberField value={s} change={change} busy={busy} />}
      <BillDate label="Issue date" value={metadata.issueDate} change={value=>update({issueDate:value})} />
      {fields.dueDate && <BillDate label="Due date" value={metadata.dueDate} minimum={metadata.issueDate} change={value=>update({dueDate:value})} />}
      <label className="bill-tracking-field bill-reference-field"><span>Reference</span><input type="text" aria-label="Reference" value={metadata.reference}
        maxLength={300} onChange={event=>update({reference:event.target.value})} /></label>
      <button type="button" className="bill-details-options" aria-haspopup="dialog" onClick={()=>setExtra(true)}>
        <Settings2 size={16} aria-hidden="true" />Other details
      </button>
    </fieldset>
    {extra && <Dialog title="Other bill details" close={()=>setExtra(false)} className="bill-inspector">
      <div className="field-grid">
        {issuerField('Registration number','registrationNo')}
        {(advocate(s)||!fields.issuerContact)&&issuerField('Website','website')}
        {(!advocate(s)||!fields.issuerContact)&&issuerField('Issuer mobile','mobile')}
        {!fields.issuerContact&&issuerField('Issuer email','email')}
        {!fields.issuerAddress&&issuerField('Office address','officeAddress')}
        {(!advocate(s)||!fields.issuerAddress)&&issuerField('Residence address','residenceAddress')}
      </div>
    </Dialog>}
  </section>;
}

function BillDate({label,value,minimum,change}: {label:string;value:string|null;minimum?:string|null;change:(v:string|null)=>void}) {
  return <label className="bill-tracking-field">
    <span>{label}</span>
    <span className="bill-date-control" data-empty={!value}>
      {!value && <span className="bill-date-placeholder" aria-hidden="true">Select date</span>}
      <input type="date" aria-label={label} value={value ?? ''} min={minimum ?? undefined} onChange={event=>change(event.target.value||null)} />
      <span className="bill-date-display" aria-hidden="true">{billDate(value)}</span>
      <CalendarDays className="bill-date-icon" aria-hidden="true" size={16} />
    </span>
  </label>;
}
