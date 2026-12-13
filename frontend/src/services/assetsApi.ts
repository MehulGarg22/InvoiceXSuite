import {api,all,record,pathId} from './apiClient';
import {assetSchema,imageMimeSchema,type AssetKind} from '../models/invoice';
import {pending,uploadInfo,sendFile,fileDownload} from './files';

export async function createAsset(file: File, kind: AssetKind) {
  const mime = imageMimeSchema.parse(file.type);
  if (!file.size || file.size > 2 * 1024 * 1024) throw new Error('Select a PNG or JPEG up to 2 MiB.');
  const { upload, record: asset } = await record(pending(assetSchema), '/assets', 'POST', {
    ...await uploadInfo(file), mime, name: file.name.slice(0, 300), kind,
  });
  await sendFile(upload, file);
  return record(assetSchema, '/assets/' + asset.id + '/complete', 'POST');
}
export const assets = {
  list: () => all(assetSchema, '/assets'), download: (assetId: string, signal?: AbortSignal) =>
    fileDownload('/assets/' + pathId(assetId) + '/download', signal),
  delete: (assetId: string) => api<void>('/assets/' + pathId(assetId), 'DELETE'),
};
