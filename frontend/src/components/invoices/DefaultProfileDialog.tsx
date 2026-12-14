import { DeleteSavedImage } from './DeleteSavedImage';
import { useEffect, useState } from 'react';
import { LockKeyhole, Pencil } from 'lucide-react';
import { assetFields, assetSizeFields, newDraft, snapshotSchema, templateIds, type Asset, type AssetKind, type Snapshot, type TemplateId } from '../../models/invoice';
import { assets, createAsset, errorText } from '../../services/api';
import { Dialog, Notice } from './Controls';
import { SectionLoading } from './ContentLoading';
import { applyDefaultProfile, saveDefaultProfile, useDefaultProfile } from './defaultProfile';
import { useTimedMessage } from './useTimedMessage';

const kinds: AssetKind[] = ['logo', 'signature', 'stamp'];
export function DefaultProfileDialog({ owner, templates, close }: { owner: string; templates: Record<TemplateId, string>; close: () => void }) {
  const profile = useDefaultProfile(owner);
  const [value, setValue] = useState(newDraft().snapshot);
  const [catalogueLoading, setCatalogueLoading] = useState(typeof assets?.list === 'function');
  const [catalogue, setCatalogue] = useState<Asset[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  useEffect(() => { if (!profile.loading && !profile.failure) setValue(applyDefaultProfile(newDraft(), profile.profile).snapshot); }, [profile.loading, profile.failure, profile.profile]);
  useEffect(() => {
    if (typeof assets?.list !== 'function') return;
    let active = true;
    assets.list().then(rows => { if (active) setCatalogue(rows); }).catch(() => { if (active) setFailure('Saved branding images could not be loaded. You can still upload a new image.'); }).finally(() => { if (active) setCatalogueLoading(false); });
    return () => { active = false; };
  }, [owner, setFailure]);
  const issuer = value.issuer;
  function updateIssuer(key: keyof typeof issuer, text: string) {
    setValue(current => ({ ...current, issuer: { ...current.issuer, [key]: text,
      ...(key === 'businessName' ? { name: text } : {}), ...(key === 'officeAddress' ? { address: text } : {}),
    } }));
  }
  function branding(current: Snapshot, kind: AssetKind, assetId: string | null): Snapshot {
    const field = assetFields[kind];
    return { ...current, [field]: assetId, issuer: { ...current.issuer, [field]: assetId }, fields: { ...current.fields, [kind]: true } };
  }
  return <Dialog title="My Default Profile" close={close} busy={busy}>
    {profile.loading || catalogueLoading ? <SectionLoading label="Loading your default profile…" /> : <form className="stack profile-form" onSubmit={event => {
      event.preventDefault(); if (!editing || busy || profile.loading || profile.failure) return;
      setBusy(true); setFailure(''); setNotice('');
      void (async () => saveDefaultProfile(owner, snapshotSchema.parse(value)))().then(() => { setEditing(false); setNotice('Default profile saved. It will apply to newly created bills on your signed-in devices.'); })
        .catch(error => setFailure(errorText(error))).finally(() => setBusy(false));
    }}>
      <p className="muted">Your letterhead is applied to new bills. Existing documents keep their saved details.</p>
      {profile.failure && <div className="stack"><Notice kind="error" message={profile.failure} /><button type="button" onClick={profile.retry}>Retry profile</button></div>}
      <div className="profile-edit-controls">
        <p className="muted" role="status"><LockKeyhole size={16} aria-hidden="true" />{editing ? 'Editing enabled. Save when you are finished.' : 'Fields are locked to prevent accidental changes.'}</p>
        <button type="button" aria-controls="default-profile-fields" disabled={editing || busy || profile.loading || Boolean(profile.failure)} onClick={() => { setFailure(''); setNotice(''); setEditing(true); }}><Pencil size={16} aria-hidden="true" />Edit profile</button>
      </div>
      <fieldset id="default-profile-fields" className="profile-fields stack" disabled={!editing || busy || profile.loading || Boolean(profile.failure)}>
        <legend>Letterhead details</legend>
        <div className="field-grid">
          {([
            ['Advocate / business name', 'businessName'], ['Designation', 'designation'], ['Registration number', 'registrationNo'],
            ['Tax ID', 'taxId'], ['Mobile', 'mobile'], ['Email', 'email'], ['Website', 'website'], ['Sign-off', 'signOffText'],
          ] as const).map(([label, key]) => <label key={key}>{label}<input maxLength={300} type={key === 'email' ? 'email' : key === 'mobile' ? 'tel' : 'text'}
            value={key === 'businessName' ? issuer.businessName || issuer.name : issuer[key]} onChange={event => updateIssuer(key, event.target.value)} /></label>)}
          <label>Default template<select value={value.template} onChange={event => setValue(current => ({ ...current, template: event.target.value as TemplateId }))}>
            {templateIds.map(template => <option key={template} value={template}>{templates[template]}</option>)}
          </select></label>
        </div>
        {([['Office address', 'officeAddress'], ['Residence address', 'residenceAddress'], ['Bank details', 'bankDetails']] as const).map(([label, key]) => <label key={key}>{label}
          <textarea maxLength={4000} value={key === 'officeAddress' ? issuer.officeAddress || issuer.address : issuer[key]} onChange={event => updateIssuer(key, event.target.value)} /></label>)}
        <label>Stamp lines (up to 8, one per line)<textarea maxLength={2400} value={issuer.stampLines.join('\n')} onChange={event => {
          const stampLines = event.target.value.split('\n').slice(0, 8);
          setValue(current => ({ ...current, issuer: { ...current.issuer, stampLines } }));
        }} /></label>
        {kinds.map(kind => {
          const field = assetFields[kind], sizeField = assetSizeFields[kind], currentId = value[field], size = value[sizeField];
          const options = catalogue.filter(asset => asset.status === 'complete' && (!asset.kind || asset.kind === kind));
          return <fieldset key={kind} className="stack"><legend>{kind}</legend>
            <div className="field-grid"><label>Saved {kind}<select value={currentId ?? ''} onChange={event => setValue(current => branding(current, kind, event.target.value || null))}>
              <option value="">None</option>{currentId && !options.some(asset => asset.id === currentId) && <option value={currentId}>Saved image</option>}
              {options.map(asset => <option key={asset.id} value={asset.id}>{asset.name || 'Saved ' + kind}</option>)}
            </select></label>
            <label>Upload {kind}<input type="file" accept="image/png,image/jpeg" onChange={event => {
              const file = event.target.files?.[0]; event.target.value = ''; if (!file || !editing || busy || profile.loading || profile.failure) return;
              setBusy(true); setFailure('');
              void createAsset(file, kind).then(asset => {
                setCatalogue(rows => [...rows, asset]); setValue(current => branding(current, kind, asset.id));
              }).catch(error => setFailure(errorText(error))).finally(() => setBusy(false));
            }} /></label>
            {(['width', 'height'] as const).map(dimension => <label key={dimension}>{kind} {dimension} (pt)<input type="number" min={1} max={600}
              value={size?.[dimension] ?? ''} placeholder="Auto" onChange={event => {
                const number = event.target.value ? Number(event.target.value) : null;
                setValue(current => ({ ...current, [sizeField]: number === null ? null : { ...(current[sizeField] ?? { width: 48, height: 48 }), [dimension]: number } }));
              }} /></label>)}
            </div>
            {currentId && options.find(asset => asset.id === currentId) && <DeleteSavedImage asset={options.find(asset => asset.id === currentId)!} disabled={!editing || busy} removed={id => { setCatalogue(items => items.filter(item => item.id !== id)); setValue(current => branding(current, kind, null)); setNotice('Saved image deleted. Save your default profile to apply the change to new bills.'); }} />}
            {currentId && <BrandPreview assetId={currentId} kind={kind} />}
          </fieldset>;
        })}
      </fieldset>
      <Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
      <Notice message={notice} onDismiss={() => setNotice('')} />
      <div className="actions dialog-actions"><button type="button" disabled={busy} onClick={close}>Close</button>
        <button className="primary" disabled={!editing || busy || profile.loading || Boolean(profile.failure)}>{busy ? 'Saving…' : 'Save default profile'}</button></div>
    </form>}
  </Dialog>;
}

function BrandPreview({ assetId, kind }: { assetId: string; kind: AssetKind }) {
  const [preview, setPreview] = useState<{ assetId: string; url?: string }>();
  useEffect(() => {
    if (typeof assets?.download !== 'function') return;
    let active = true, objectUrl = '';
    assets.download(assetId).then(blob => { if (active) { objectUrl = URL.createObjectURL(blob); setPreview({ assetId, url: objectUrl }); } }).catch(() => { if (active) setPreview({ assetId }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [assetId]);
  if (typeof assets?.download !== 'function') return null;
  if (preview?.assetId !== assetId) return <SectionLoading label={'Loading ' + kind + '…'} rows={1} />;
  return preview.url ? <img className="asset-preview" src={preview.url} alt={'Default ' + kind} /> : null;
}
