import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Dialog, Notice } from '../invoices/Controls';
import { id, maxUniversalPetitionFields, universalPetitionFieldsSchema, type Settings, type UniversalPetitionField } from '../../models/invoice';
import { errorText } from '../../services/api';

export function UniversalFieldsDialog({ config, save, close, kind = 'petition' }: {
  kind?: 'petition' | 'recovery'; config: Settings; save: (config: Settings) => Promise<void>; close: () => void;
}) {
  const initial = useRef(config);
  const fieldKey = kind === 'recovery' ? 'universalRecoveryFields' : 'universalPetitionFields';
  const example = kind === 'recovery' ? 'e.g. Payment contact' : 'e.g. Judge';
  const [fields, setFields] = useState(config[fieldKey] ?? []);
  const [removing, setRemoving] = useState<UniversalPetitionField>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const move = (index: number, offset: number) => setFields(current => {
    const next = [...current];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    return next;
  });

  return <Dialog title="Manage custom fields" close={close} busy={busy} className="universal-fields-dialog">
    <form className="stack" onSubmit={async event => {
      event.preventDefault();
      if (busy || removing) return;
      if (config.version !== initial.current.version) {
        setFailure('Workspace settings changed. Reopen Manage custom fields to start from the latest list.');
        return;
      }
      const parsed = universalPetitionFieldsSchema.safeParse(fields);
      if (!parsed.success) {
        setFailure(parsed.error.issues[0].message);
        return;
      }
      setBusy(true);
      setFailure('');
      try {
        await save({ ...initial.current, [fieldKey]: parsed.data });
        close();
      } catch (error) {
        setFailure(errorText(error));
      } finally {
        setBusy(false);
      }
    }}>
      <p className="muted">These fields appear on every {kind}. Enter the values in Edit {kind}.</p>
      <fieldset className="stack" disabled={busy || !!removing}>
        <legend>Fields on every {kind}</legend>
        {fields.map((field, index) => <div className="universal-field-row" key={field.id}>
          <label>Field {index + 1}<input autoComplete="off" required maxLength={60} placeholder={example}
            value={field.label} onChange={event => {
              const label = event.target.value;
              setFields(current => current.map(item => item.id === field.id ? { ...item, label } : item));
            }} /></label>
          <div className="actions">
            <button type="button" className="icon" aria-label={'Move field ' + (index + 1) + ' up'} title="Move up" disabled={index === 0}
              onClick={() => move(index, -1)}><ArrowUp size={17} aria-hidden="true" /></button>
            <button type="button" className="icon" aria-label={'Move field ' + (index + 1) + ' down'} title="Move down" disabled={index === fields.length - 1}
              onClick={() => move(index, 1)}><ArrowDown size={17} aria-hidden="true" /></button>
            <button type="button" className="danger" onClick={() => setRemoving(field)}><Trash2 size={16} aria-hidden="true" />Remove</button>
          </div>
        </div>)}
        <button type="button" disabled={fields.length >= maxUniversalPetitionFields}
          onClick={() => setFields(current => [...current, { id: id(), label: '' }])}><Plus size={17} aria-hidden="true" />Add shared field</button>
        {fields.length >= maxUniversalPetitionFields && <p className="muted">Up to {maxUniversalPetitionFields} shared fields.</p>}
      </fieldset>
      {removing && <section className="notice stack" role="group" aria-label="Confirm removal">
        <h3>Remove {removing.label.trim() || 'this field'} from the shared list?</h3>
        <p>Saved values will stay on their records under Previously shared fields. Confirm here, then save the shared list.</p>
        <div className="actions">
          <button type="button" onClick={() => setRemoving(undefined)}>Keep field</button>
          <button type="button" className="danger" onClick={() => {
            setFields(current => current.filter(field => field.id !== removing.id));
            setRemoving(undefined);
          }}>Confirm removal</button>
        </div>
      </section>}
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions">
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="primary" disabled={busy || !!removing}>{busy ? 'Saving…' : 'Save shared fields'}</button>
      </div>
    </form>
  </Dialog>;
}
