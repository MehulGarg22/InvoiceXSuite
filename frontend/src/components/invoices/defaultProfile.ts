import { useEffect, useState } from 'react';
import { assetFields, type Draft, type Preset, type Snapshot } from '../../models/invoice';
import { presets } from '../../services/api';

// A stable name makes the default discoverable on other devices without extending the API contract.
export const defaultProfileName = 'InvoiceLedger — My Default Profile';
const storageKey = (owner: string) => 'invoice-ledger:default-profile:' + owner;
const changedEvent = 'invoice-ledger-default-profile-changed';
export function selectDefaultProfile(rows: Preset[], preferred?: string | null) {
  return rows.filter(row => row.name === defaultProfileName).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id))[0]
    ?? rows.find(row => row.id === preferred);
}
export async function loadDefaultProfile(owner: string): Promise<Preset | undefined> {
  if (!owner || typeof presets?.list !== 'function') return undefined;
  let preferred: string | null = null;
  try { preferred = localStorage.getItem(storageKey(owner)); } catch { /* The API still provides cross-device discovery. */ }
  return selectDefaultProfile(await presets.list(), preferred);
}
export function applyDefaultProfile(draft: Draft, profile?: Preset): Draft {
  if (!profile) return draft;
  const refs = Object.fromEntries(Object.values(assetFields).map(field => [field, profile[field] ?? profile.issuer?.[field] ?? null])) as Pick<Snapshot, 'logoAssetId' | 'signatureAssetId' | 'stampAssetId'>;
  return { ...draft, snapshot: { ...draft.snapshot, template: profile.template, design: { ...profile.design, margins: { ...profile.design.margins } },
    columns: { ...profile.columns }, columnLabels:profile.columnLabels?{...profile.columnLabels}:undefined, fields: { ...profile.fields }, ...refs,
    issuer: { ...(profile.issuer ?? draft.snapshot.issuer), stampLines: [...(profile.issuer?.stampLines ?? [])], ...refs },
    logoSize: profile.logoSize, signatureSize: profile.signatureSize, stampSize: profile.stampSize,
  } };
}
export async function saveDefaultProfile(owner: string, snapshot: Snapshot) {
  if (!owner || typeof presets?.create !== 'function') throw new Error('Saving a default profile is unavailable. Please sign in and try again.');
  const profile = await presets.create({ name: defaultProfileName, issuer: snapshot.issuer, template: snapshot.template,
    design: snapshot.design, columns: snapshot.columns, columnLabels:snapshot.columnLabels, fields: snapshot.fields,
    logoAssetId: snapshot.logoAssetId, signatureAssetId: snapshot.signatureAssetId, stampAssetId: snapshot.stampAssetId,
    logoSize: snapshot.logoSize, signatureSize: snapshot.signatureSize, stampSize: snapshot.stampSize,
  });
  try { localStorage.setItem(storageKey(owner), profile.id); } catch { /* The named API preset remains discoverable on every device. */ }
  window.dispatchEvent(new CustomEvent(changedEvent, { detail: { owner, profile } }));
  return profile;
}
export function useDefaultProfile(owner: string) {
  const [state, setState] = useState<{ owner: string; profile?: Preset; loading: boolean; failure: string }>({ owner, loading: true, failure: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const refresh = (event: Event) => {
      if (event instanceof CustomEvent && event.detail?.owner === owner) setState({ owner, profile: event.detail.profile, loading: false, failure: '' });
    };
    window.addEventListener(changedEvent, refresh);
    return () => window.removeEventListener(changedEvent, refresh);
  }, [owner]);
  useEffect(() => {
    let active = true; setState({ owner, loading: true, failure: '' });
    loadDefaultProfile(owner).then(profile => { if (active) setState({ owner, profile, loading: false, failure: '' }); })
      .catch(() => { if (active) setState({ owner, loading: false, failure: 'Your default profile could not be loaded. Retry before creating a bill to include your letterhead.' }); });
    return () => { active = false; };
  }, [owner, version]);
  return state.owner === owner ? { ...state, retry: () => setVersion(value => value + 1) } : { owner, loading: true, failure: '', profile: undefined, retry: () => setVersion(value => value + 1) };
}
