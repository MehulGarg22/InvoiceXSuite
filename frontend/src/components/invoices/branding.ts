import { useEffect, useState } from 'react';
import type { AssetKind, Snapshot } from '../../models/invoice';
import { assets, errorText } from '../../services/api';
import { kinds } from './Fields';
import type { BrandingImages } from './pdf';
const noImages: BrandingImages = {};
function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function useBranding(owner: string, snapshot: Snapshot | undefined) {
  const logo = snapshot?.fields.logo ? snapshot.logoAssetId : null;
  const signature = snapshot?.fields.signature ? snapshot.signatureAssetId : null;
  const stamp = snapshot?.fields.stamp ? snapshot.stampAssetId : null;
  const key = JSON.stringify([owner, logo, signature, stamp]);
  const [state, setState] = useState<{ key: string; images: BrandingImages; error?: string }>();
  useEffect(() => {
    if (!logo && !signature && !stamp) return;
    let active = true;
    const abort = new AbortController();
    const references = { logo, signature, stamp };
    const load = async (kind: AssetKind) => {
      const assetId = references[kind];
      return [kind, assetId ? await dataUrl(await assets.download(assetId, abort.signal)) : undefined] as const;
    };
    void Promise.all(kinds.map(load)).then(values => {
      if (active) setState({ key, images: Object.fromEntries(values) });
    }).catch(reason => { if (active) setState({ key, images: noImages, error: errorText(reason) }); });
    return () => { active = false; abort.abort(); };
  }, [key, logo, signature, stamp]);
  if (!logo && !signature && !stamp) return { images: noImages, ready: true };
  return { images: state?.key === key ? state.images : noImages, ready: state?.key === key && !state.error,
    error: state?.key === key ? state.error : undefined };
}


