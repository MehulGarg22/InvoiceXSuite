import { CalendarDays, ChevronDown, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Snapshot } from '../../models/invoice';
import { Dialog } from './Controls';
import { advocate, billDate, billNumber } from './documentLayout';
import { InlineText } from './InlineText';

export function BillDetails({value:s, change, busy}: {value:Snapshot;change:(value:Snapshot)=>void;busy:boolean}) {
  const {metadata,issuer,fields}=s;
  const [compact,setCompact]=useState(()=>window.matchMedia?.('(max-width:600px), (max-height:570px)').matches ?? false);
  const [preference,setPreference]=useState<boolean>();
  const expanded=preference ?? !compact;
  useEffect(()=>{
    const media=window.matchMedia?.('(max-width:600px), (max-height:570px)');
    if(!media) return;
    const update=()=>setCompact(media.matches);
    media.addEventListener('change',update);
    return ()=>media.removeEventListener('change',update);
  },[]);
  const [extra,setExtra]=useState(false);
  const update=(patch:Partial<Snapshot['metadata']>)=>change({...s,metadata:{...metadata,...patch}});
  const issuerField=(label:string,key:'registrationNo'|'website'|'mobile'|'email'|'officeAddress'|'residenceAddress')=>{
    const multiline=key==='officeAddress'||key==='residenceAddress';
    return <InlineText label={label} value={issuer[key] || (key==='officeAddress'?issuer.address:'')||''}
      multiline={multiline} maxLength={multiline?4000:300}
      change={value=>change({...s,issuer:{...issuer,[key]:value,...(key==='officeAddress'?{address:value}:{})}})} />;
  };
  return <section className="bill-details-bar" aria-label="Bill details" data-due={fields.dueDate}>
    <button type="button" className="bill-details-toggle" aria-expanded={expanded} aria-controls="bill-details-fields"
      onClick={()=>setPreference(!expanded)}>{expanded?'Hide details':'Bill details'} <ChevronDown size={16} aria-hidden="true" /></button>
    <fieldset className="bill-tracking-fields" id="bill-details-fields" disabled={busy} hidden={!expanded}>
      <label className="bill-tracking-field"><span>Bill #</span><input type="text" aria-label="Document number" value={billNumber(s)}
        maxLength={300} onChange={event=>update({invoiceNumber:event.target.value,number:event.target.value})} /></label>
      <BillDate label="Issue date" caption="Issue" value={metadata.issueDate} change={value=>update({issueDate:value})} />
      {fields.dueDate && <BillDate label="Due date" caption="Due" value={metadata.dueDate} minimum={metadata.issueDate} change={value=>update({dueDate:value})} />}
      <label className="bill-tracking-field"><span>Ref</span><input type="text" aria-label="Reference" value={metadata.reference}
        maxLength={300} onChange={event=>update({reference:event.target.value})} /></label>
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

function BillDate({label,caption,value,minimum,change}: {label:string;caption:string;value:string|null;minimum?:string|null;change:(v:string|null)=>void}) {
  return <label className="bill-tracking-field">
    <span>{caption}</span>
    <span className="bill-date-control" data-empty={!value}>
      {!value && <span className="bill-date-placeholder" aria-hidden="true">Select</span>}
      <input type="date" aria-label={label} value={value ?? ''} min={minimum ?? undefined} onChange={event=>change(event.target.value||null)} />
      <span className="bill-date-display" aria-hidden="true">{billDate(value)}</span>
      <CalendarDays className="bill-date-icon" aria-hidden="true" size={16} />
    </span>
  </label>;
}
