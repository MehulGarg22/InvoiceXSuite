import { CalendarDays, ChevronDown, Settings2 } from 'lucide-react';
import { useState } from 'react';
import type { Snapshot } from '../../models/invoice';
import { Dialog } from './Controls';
import { advocate, billDate, billNumber } from './documentLayout';
import { InlineText } from './InlineText';

export function BillDetails({value:s, change, busy}: {value:Snapshot;change:(value:Snapshot)=>void;busy:boolean}) {
  const {metadata,issuer,fields}=s;
  const [expanded,setExpanded]=useState(false);
  const [extra,setExtra]=useState(false);
  const update=(patch:Partial<Snapshot['metadata']>)=>change({...s,metadata:{...metadata,...patch}});
  const issuerField=(label:string,key:'registrationNo'|'website'|'mobile'|'email'|'officeAddress'|'residenceAddress')=>{
    const multiline=key==='officeAddress'||key==='residenceAddress';
    return <InlineText label={label} value={issuer[key] || (key==='officeAddress'?issuer.address:'')||''}
      multiline={multiline} maxLength={multiline?4000:300}
      change={value=>change({...s,issuer:{...issuer,[key]:value,...(key==='officeAddress'?{address:value}:{})}})} />;
  };
  return <section className="bill-details-bar" aria-label="Bill details" data-expanded={expanded}>
    <h2>Bill details</h2>
    <button type="button" className="bill-details-toggle" aria-expanded={expanded} aria-controls="bill-details-fields"
      onClick={()=>setExpanded(value=>!value)}>Bill details <ChevronDown size={16} aria-hidden="true" /></button>
    <fieldset className="bill-tracking-fields" id="bill-details-fields" disabled={busy}>
      <div className="bill-labeled-field"><span>Bill number</span><InlineText label="Document number" value={billNumber(s)}
        placeholder="Bill number" change={value=>update({invoiceNumber:value,number:value})} /></div>
      <BillDate label="Issue date" value={metadata.issueDate} change={value=>update({issueDate:value})} />
      {fields.dueDate && <BillDate label="Due date" value={metadata.dueDate} minimum={metadata.issueDate} change={value=>update({dueDate:value})} />}
      <div className="bill-labeled-field"><span>Reference</span><InlineText label="Reference" value={metadata.reference}
        change={value=>update({reference:value})} /></div>
      <button type="button" className="bill-chip" aria-haspopup="dialog" onClick={()=>setExtra(true)}>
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
  return <label className="bill-date-field">
    <span>{label}</span>
    <span className="bill-date-control" data-empty={!value}>
      {!value && <span className="bill-date-placeholder" aria-hidden="true">Choose date</span>}
      <input type="date" aria-label={label} value={value ?? ''} min={minimum ?? undefined} onChange={event=>change(event.target.value||null)} />
      <span className="bill-date-display" aria-hidden="true">{billDate(value)}</span>
      <CalendarDays className="bill-date-icon" aria-hidden="true" size={16} />
    </span>
  </label>;
}
