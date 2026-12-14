import { Trash2 } from 'lucide-react';
import {numberByClient, nextClientOrder} from '../registers/numbering';
import { useEffect, useRef, useState } from 'react';
import { id, type UniversalPetitionField } from '../../models/invoice';
import { Dialog, Notice } from '../invoices/Controls';
import { SectionLoading } from '../invoices/ContentLoading';
import { useSavedClients } from '../invoices/clientDirectory';
import { errorText } from '../../services/api';
import { caseInputSchema, maxCaseCustomFields, maxSavedUniversalFields, petitionFields, freshCase, inputFor, inr, stages, totalFor, type CaseInput, type CaseRecord } from './model';
import { caseApi } from '../../services/caseApi';

export type CaseEditMode = 'petition' | 'hearings' | 'stage';
const stageLabel = (stage: CaseInput['stage']) => stage[0].toUpperCase() + stage.slice(1);

export function CaseFormDialog({ owner, rows, record, mode = 'petition', definitions = [], close, saved }: {
  owner: string; rows: CaseRecord[]; record?: CaseRecord; mode?: CaseEditMode; definitions?: readonly UniversalPetitionField[]; close: () => void; saved: (row: CaseRecord) => void;
}) {
  const [value, setValue] = useState<CaseInput>(() => record ? inputFor(record) : { ...freshCase(nextClientOrder(rows, '')), clientName: '', oppositeParty: '' });
  const [failure, setFailure] = useState(''), [busy, setBusy] = useState(false);
  const [confirmStage, setConfirmStage] = useState(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const stageSelect = useRef<HTMLSelectElement>(null);
  const stageOnly = mode === 'stage';
  const petitionForm = mode === 'petition';
  const title = stageOnly ? 'Change stage' : mode === 'hearings' ? 'Hearings' : record ? 'Edit petition' : 'New petition';
  const saveLabel = stageOnly ? (confirmStage ? 'Confirm stage change' : 'Review stage change') : mode === 'hearings' ? 'Save hearings' : 'Save petition';
  useEffect(() => {
    if (confirmStage) confirmationHeading.current?.focus();
    else if (stageOnly) stageSelect.current?.focus();
  }, [confirmStage, stageOnly]);
  const { clients, loading: clientsLoading, failure: clientFailure } = useSavedClients(owner, undefined, petitionForm);
  const names = [...new Set([...clients.map(c => c.name), ...rows.map(r => r.clientName)])].sort();
  const patch = (update: Partial<CaseInput>) => setValue(v => ({ ...v, ...update,
    ...(!record && update.clientName !== undefined ? {serialNo:nextClientOrder(rows,update.clientName)} : {}) }));
  const { active, retired, local: customFields } = petitionFields(value, definitions);
  const editUniversalValue = (field: UniversalPetitionField, text: string) => {
    setValue(current => {
      const otherValues = (current.universalFieldValues ?? []).filter(item => item.id !== field.id);
      return { ...current, universalFieldValues: text ? [...otherValues, { id: field.id, label: field.label, value: text }] : otherValues };
    });
  };
  const editCustomField = (id: string, changes: { label?: string; value?: string }) => {
    patch({ customFields: customFields.map(field => field.id === id ? { ...field, ...changes } : field) });
  };
  const displayRows = [...rows.filter(row=>row.id!==value.id), value].sort((a,b)=>a.serialNo-b.serialNo || a.id.localeCompare(b.id));
  const displayNumber = numberByClient(displayRows).get(value.id);
  const moneyValid = caseInputSchema.shape.principal.safeParse(value.principal).success
    && caseInputSchema.shape.interest.safeParse(value.interest).success
    && caseInputSchema.shape.totalOverride.safeParse(value.totalOverride).success;
  return <Dialog title={title} close={close} busy={busy}>
    {clientsLoading ? <SectionLoading label="Loading saved clients…" /> : <form className="stack case-form" onSubmit={event => {
      event.preventDefault(); if (busy) return;
      setFailure('');
      if (stageOnly) {
        if (!record || record.stage === value.stage) return;
        if (!confirmStage) { setConfirmStage(true); return; }
      }
      setBusy(true);
      void (async () => {
        try {
          const { customFields, universalFieldValues, ...base } = value;
          const sharedValues = universalFieldValues?.filter(field => field.value.trim()) ?? [];
          if (sharedValues.length > maxSavedUniversalFields) {
            setFailure('This petition has reached its shared field limit. Clear an unused previously shared value before saving.');
            return;
          }
          if (customFields?.some(field => !field.label.trim())) {
            setFailure('Enter a name for each custom field, or remove any unused fields.');
            return;
          }
          const input = caseInputSchema.parse({
            ...base,
            ...(customFields?.length ? { customFields } : {}),
            ...(sharedValues.length ? { universalFieldValues: sharedValues } : {}),
          });
          const row = record ? await caseApi.update(input, record.version) : await caseApi.create(input);
          saved(row); close();
        } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
      })();
    }}>
      <p className="case-caption">{value.clientName || 'Client'} <span>V/S</span> {value.oppositeParty || 'Opposite Party'}</p>
      <fieldset disabled={busy} className="stack"><legend className="sr-only">Petition details</legend>
        {petitionForm && <>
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
        {(stageOnly || (petitionForm && !record)) && (confirmStage && record ? (
          <section className="case-stage-review">
            <h3 ref={confirmationHeading} tabIndex={-1}>Confirm stage change</h3>
            <p>Change this petition from <strong>{stageLabel(record.stage)}</strong> to <strong>{stageLabel(value.stage)}</strong>?</p>
          </section>
        ) : (
          <label>{stageOnly ? 'New stage' : 'Stage'}
            <select ref={stageSelect} value={value.stage} onChange={e => patch({ stage: e.target.value as CaseInput['stage'] })}>
              {stages.map(stage => <option key={stage} value={stage}>{stageLabel(stage)}</option>)}
            </select>
          </label>
        ))}
        {petitionForm && <label className="check"><input type="checkbox" checked={value.highlighted}
          onChange={e => patch({ highlighted: e.target.checked })} />Priority</label>}
        {(mode === 'hearings' || (petitionForm && !record)) && <section className="stack"><h3>Hearings &amp; orders</h3>
          <p className="muted">Keep dates and order remarks in their original sequence.</p>
          {value.hearings.map((hearing, index) => <fieldset className="case-hearing" key={hearing.id}><legend>Hearing {index + 1}</legend>
            <label>Date<input required type="date" value={hearing.date} onChange={e => patch({ hearings: value.hearings.map(h => h.id === hearing.id ? { ...h, date: e.target.value } : h) })} /></label>
            <label>Order / remarks<textarea maxLength={4000} value={hearing.note} onChange={e => patch({ hearings: value.hearings.map(h => h.id === hearing.id ? { ...h, note: e.target.value } : h) })} /></label>
            <button type="button" className="danger hearing-remove" onClick={() => patch({ hearings: value.hearings.filter(h => h.id !== hearing.id) })}><Trash2 size={17} aria-hidden="true" />Remove hearing {index + 1}</button>
          </fieldset>)}
          <button type="button" className="hearing-add" disabled={value.hearings.length >= 100} onClick={() => patch({ hearings: [...value.hearings, { id: id(), date: '', note: '' }] })}>+ Add hearing</button>
        </section>}
        {petitionForm && <>
        <label>Arbitration notes<textarea maxLength={4000} value={value.arbitrationNotes} onChange={e => patch({ arbitrationNotes: e.target.value })} /></label>
          <div className="field-grid">{([['Amt.', 'principal'], ['Int.', 'interest'], ['Custom total (optional)', 'totalOverride'], ['Recovered', 'recoveredAmount']] as const).map(([label, key]) => <label key={key}>{label}
            <input inputMode="decimal" value={value[key] ?? ''} onChange={e => {
              const amount = e.target.value.replace(/^INR\s*/i, '').replace(/[,\s₹]/g, '');
              patch({ [key]: key === 'totalOverride' ? amount || null : amount });
            }} onBlur={() => { if (key !== 'totalOverride' && value[key] === '') patch({ [key]: '0' }); }} /></label>)}</div>
          <p className="muted">Amounts are in Indian rupees. The amount owed and interest are added automatically. Leave Custom total blank unless you need a different total.</p>
          <p className="case-total">Total <strong>INR {moneyValid ? inr(totalFor(value)) : '—'}</strong></p>
        </>}
        {petitionForm && <section className="stack" aria-label="Custom fields">
          <h3>Custom fields</h3>
          {active.length > 0 && <fieldset className="field-grid">
            <legend>Fields on every petition</legend>
            {active.map(field => <label key={field.id}>{field.label}<input maxLength={500} value={field.value}
              onChange={e => editUniversalValue(field, e.target.value)} /></label>)}
          </fieldset>}
          {retired.length > 0 && <fieldset className="field-grid">
            <legend>Previously shared fields</legend>
            {retired.map(field => <label key={field.id}>{field.label}<input maxLength={500} value={field.value}
              onChange={e => editUniversalValue(field, e.target.value)} /></label>)}
          </fieldset>}
          <h4>Only this petition</h4>
          {customFields.map((field, index) => <fieldset className="case-hearing" key={field.id}>
            <legend>Custom field {index + 1}</legend>
            <div className="field-grid">
              <label>Field name<input autoComplete="off" required maxLength={60} placeholder="e.g. Judge" value={field.label}
                onChange={e => editCustomField(field.id, { label: e.target.value })} /></label>
              <label>Value<input maxLength={500} value={field.value}
                onChange={e => editCustomField(field.id, { value: e.target.value })} /></label>
            </div>
            <button type="button" className="danger" onClick={() => patch({ customFields: customFields.filter(item => item.id !== field.id) })}>
              <Trash2 size={17} aria-hidden="true" />Remove custom field {index + 1}
            </button>
          </fieldset>)}
          <button type="button" disabled={customFields.length >= maxCaseCustomFields}
            onClick={() => patch({ customFields: [...customFields, { id: id(), label: '', value: '' }] })}>+ Add custom field</button>
          {customFields.length >= maxCaseCustomFields && <p className="muted">You can add up to {maxCaseCustomFields} custom fields per petition.</p>}
        </section>}
        {petitionForm && <label>Notes<textarea maxLength={4000} value={value.notes} onChange={e => patch({ notes: e.target.value })} /></label>}
      </fieldset>
      {petitionForm && clientFailure && <p className="muted">{clientFailure}</p>}
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions">
        <button type="button" disabled={busy} onClick={confirmStage ? () => { setFailure(''); setConfirmStage(false); } : close}>
          {confirmStage ? 'Go back' : 'Cancel'}
        </button>
        <button className="primary" disabled={busy || (stageOnly && value.stage === record?.stage)}>
          {busy ? 'Saving…' : saveLabel}
        </button>
      </div>
    </form>}
  </Dialog>;
}
