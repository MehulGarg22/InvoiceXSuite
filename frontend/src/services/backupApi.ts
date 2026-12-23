import {z} from 'zod';
import {all,record,pathId} from './apiClient';
import {invoiceSchema,revisionSchema,exportSchema,originalSchema,assetSchema,presetSchema,settingsSchema,backupSchema,originalRequestSchema,exportRequestSchema,type Backup} from '../models/invoice';
import {uploadSchema,sendFileForVerification} from './files';

import {cloudLayoutEnabled,wireLayout} from './layoutWire';

function wireBackup(backup: Backup): Backup {
  if (cloudLayoutEnabled) return backup;
  return {...backup,
    invoices:backup.invoices.map(invoice=>({...invoice,snapshot:wireLayout(invoice.snapshot)})),
    revisions:backup.revisions.map(revision=>({...revision,snapshot:wireLayout(revision.snapshot)})),
    presets:backup.presets.map(wireLayout),
  };
}

const backupCollections = {
  invoices: invoiceSchema, revisions: revisionSchema, exports: exportSchema,
  originals: originalSchema, assets: assetSchema, presets: presetSchema,
};
const manifest = z.strictObject({ schemaVersion: z.literal(1), createdAt: z.string().datetime({ offset: true }), settings: settingsSchema });
type Stage =
  | { asset: Pick<AssetForStage, 'id' | 'mime' | 'size' | 'checksum' | 'kind'> }
  | { original: z.input<typeof originalRequestSchema>; invoiceId: string }
  | { export: z.input<typeof exportRequestSchema>; invoiceId: string };
type AssetForStage = z.output<typeof assetSchema>;
export const backups = {
  manifest: () => record(manifest, '/backup/manifest'),
  collection: <K extends keyof typeof backupCollections>(name: K) =>
    all(backupCollections[name] as z.ZodType<Backup[K][number]>, '/backup/' + name),
  stage: async (data: Stage, blob: Blob) => {
    const { upload } = await record(z.strictObject({ upload: uploadSchema }), '/backup/stage', 'POST', data);
    await sendFileForVerification(upload, blob);
  },
  restore: (data: Backup, mode: 'merge' | 'replace') =>
    record(z.strictObject({ restored: z.number().int() }), '/backup/restore', 'POST', {
      backup: wireBackup(backupSchema.parse(data)), confirmed: true, mode,
    }),
};
const maintenanceResult = z.strictObject({ removed: z.number().int(), cursor: z.string().nullable() });
const cursorParam = (cursor?: string) => cursor ? '&cursor=' + encodeURIComponent(cursor) : '';
export const maintenance = {
  abandoned: (collection: 'assets' | 'exports' | 'originals', cursor?: string) =>
    record(maintenanceResult, '/maintenance/abandoned-uploads?collection=' + collection + cursorParam(cursor), 'POST'),
  invoice: (invoiceId: string, collection: 'revisions' | 'exports' | 'originals', cursor?: string) =>
    record(maintenanceResult, '/maintenance/invoices/' + pathId(invoiceId) + '?collection=' + collection + cursorParam(cursor), 'POST'),
};
