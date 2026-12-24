import { z } from 'zod';

export const templateIds = [
  'advocate-expense-bill', 'classic-tax', 'modern-saas', 'minimalist', 'compact-freelance', 'detailed-ledger',
] as const;
export const defaultTemplate = templateIds[0];
export const templateIdSchema = z.enum(templateIds);
export const assetKindSchema = z.enum(['logo', 'signature', 'stamp']);
export const imageMimeSchema = z.enum(['image/png', 'image/jpeg']);
export const originalMimeSchema = z.enum([
  'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain',
]);
export const copySections = ['issuer', 'recipient', 'lineItems', 'branding', 'visibility', 'notes', 'terms'] as const;

export const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const bounded = (limit: number) => z.string().refine(value => Array.from(value).length <= limit, 'Text is too long.');
const short = bounded(300);
const text = bounded(4000);
const name = z.string().trim().min(1).pipe(bounded(150));
const currency = z.string().regex(/^[A-Z]{3}$/);
const schemaVersion = z.literal(1).default(1);
const version = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const timestamp = z.string().datetime({ offset: true });
const checksum = z.string().regex(/^[0-9a-f]{64}$/);
// Date inputs and persisted values use ISO strings in the CRA browser bundle.
const isoDate = z.string().date({ error: "Enter a valid calendar date." }).nullable().default(null);

// Convert financial inputs to scaled integers without binary floating point.
export function asScaled(value: string | number, places: number): bigint | null {
  const source = String(value).trim();
  if (source.length > 80) return null;
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(source);
  if (!match) return null;
  const [, sign, integer = '0', decimals = '', fractional, exponent = '0'] = match;
  const fraction = fractional ?? decimals;
  const digits = BigInt(integer + fraction);
  if (digits === 0n) return 0n;
  const shift = Number(exponent) - fraction.length + places;
  if (!Number.isSafeInteger(shift) || Math.abs(shift) > 80) return null;
  if (shift < 0 && digits % (10n ** BigInt(-shift)) !== 0n) return null;
  const scaled = shift < 0 ? digits / (10n ** BigInt(-shift)) : digits * (10n ** BigInt(shift));
  return sign === '-' ? -scaled : scaled;
}

function decimal(places: number, largest: bigint, smallest = 0n) {
  return z.union([z.string(), z.number()]).refine(value => {
    const scaled = asScaled(value, places);
    return scaled !== null && scaled >= smallest && scaled <= largest * 10n ** BigInt(places);
  }, 'Enter a decimal within the supported range.').transform(value => String(value).trim());
}
const money = decimal(2, 999_999_999_999n).nullable().default(null);
const idOrNone = identifier.nullable().default(null);
const imageSizeSchema = z.strictObject({
  width: z.number().int().min(1).max(600), height: z.number().int().min(1).max(600),
});
const assetRefs = { logoAssetId: idOrNone, signatureAssetId: idOrNone, stampAssetId: idOrNone };
const branding = {
  ...assetRefs, logoSize: imageSizeSchema.nullable().default(null),
  signatureSize: imageSizeSchema.nullable().default(null), stampSize: imageSizeSchema.nullable().default(null),
};
export const assetFields = { logo: 'logoAssetId', signature: 'signatureAssetId', stamp: 'stampAssetId' } as const;
export const assetSizeFields = { logo: 'logoSize', signature: 'signatureSize', stamp: 'stampSize' } as const;
const party = {
  name: short.default(''), email: short.default(''), mobile: short.default(''), address: text.default(''), taxId: short.default(''),
};
export const issuerProfileSchema = z.strictObject({
  ...party, businessName: short.default(''), designation: short.default(''), registrationNo: short.default(''),
  officeAddress: text.default(''), residenceAddress: text.default(''), website: short.default(''),
  bankDetails: text.default(''), ...assetRefs, signOffText: short.default('Thank you.'), stampLines: short.array().max(8).default([]),
});
export const recipientSchema = z.strictObject({
  ...party, clientName: short.default(''), organization: short.default(''),
  addressLines: short.array().max(10).default([]), referenceCode: short.default(''),
});
export const lineItemSchema = z.strictObject({
  id: identifier, serialLabel: short.default(''), partyName: short.default(''), particular: text.default(''),
  quantity: decimal(4, 1_000_000n, 1n).nullable().default(null), unitPrice: money,
  taxRate: decimal(4, 100n).nullable().default(null), discount: money, amount: money,
  customValues: z.record(identifier, text).refine(value => Object.keys(value).length <= 6).optional(),
  pageBreakBefore: z.boolean().default(false),
});
const documentKind = z.enum(['invoice', 'expense-bill']).default('expense-bill');
const rawMetadataSchema = z.strictObject({
  documentType: documentKind, documentKind, number: short.default(''), invoiceNumber: short.default(''),
  issueDate: isoDate, dueDate: isoDate, reference: short.default(''), currency: currency.default('INR'),
  status: z.enum(['draft', 'issued', 'paid', 'void']).default('draft'), coverNote: text.default(''),
  sectionHeading: short.default('Expenses'), notes: text.default(''), terms: text.default(''),
  amountInWords: short.default(''),
}).refine(value => !value.issueDate || !value.dueDate || value.dueDate >= value.issueDate, {
  path: ['dueDate'], message: 'Due date must be on or after the issue date.',
});
export const metadataSchema = z.preprocess(value => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  const kind = Object.hasOwn(input, 'documentKind') ? input.documentKind : input.documentType;
  const number = Object.hasOwn(input, 'invoiceNumber') ? input.invoiceNumber : input.number;
  return { ...input, documentType: kind, documentKind: kind, number, invoiceNumber: number };
}, rawMetadataSchema);
const shown = z.boolean().default(true);
export const columnsSchema = z.strictObject({
  serialNumber: shown, partyName: shown, particular: shown, quantity: shown, unitPrice: shown, taxRate: shown, amount: shown,
});

const columnLabel=z.string().trim().max(60);
export const columnLabelsSchema=z.strictObject({
 serialNumber:columnLabel.optional(),partyName:columnLabel.optional(),particular:columnLabel.optional(),
 quantity:columnLabel.optional(),unitPrice:columnLabel.optional(),taxRate:columnLabel.optional(),amount:columnLabel.optional(),
});

export const fieldsSchema = z.strictObject({
  issuerContact: shown, issuerAddress: shown, recipientContact: shown, taxIds: shown, dueDate: shown,
  amountInWords: shown, notes: shown, terms: shown, logo: shown, signature: shown, stamp: shown,
});
const placement = z.enum(['auto', 'left', 'center', 'right']).default('auto');
const margin = (value: number) => z.number().int().min(16).max(80).default(value);
export const layoutGroups = {
  header: ['letterhead', 'contacts', 'addresses', 'addressee', 'cover', 'section'],
  letterhead: ['logo', 'issuer', 'title'],
  contacts: ['mobile', 'email'],
  addresses: ['office', 'residence'],
  addressee: ['recipient', 'metadata'],
  footer: ['notes', 'terms', 'bank', 'closing'],
  closing: ['signOff', 'signatory', 'designation', 'signature', 'stamp'],
} as const;
export type LayoutGroup = keyof typeof layoutGroups;
export type LayoutBlock = (typeof layoutGroups)[LayoutGroup][number];
const layoutAlignment = z.enum(['left', 'center', 'right']);
const layoutBlock = z.enum(Object.values(layoutGroups).flat());
const blockOrder = <T extends readonly [string, ...string[]]>(keys: T) => z.array(z.enum(keys)).max(keys.length)
  .refine(order => new Set(order).size === order.length, 'Each layout block may appear only once.').optional();
const templateLayoutSchema = z.strictObject({
  align: z.partialRecord(layoutBlock, layoutAlignment).optional(),
  order: z.strictObject({
    header: blockOrder(layoutGroups.header), letterhead: blockOrder(layoutGroups.letterhead),
    contacts: blockOrder(layoutGroups.contacts), addresses: blockOrder(layoutGroups.addresses),
    addressee: blockOrder(layoutGroups.addressee), footer: blockOrder(layoutGroups.footer),
    closing: blockOrder(layoutGroups.closing),
  }).optional(),
});
export const blockLayoutsSchema = z.partialRecord(templateIdSchema, templateLayoutSchema);
export type LayoutAlignment = z.infer<typeof layoutAlignment>;
export type TemplateLayout = z.infer<typeof templateLayoutSchema>;
export const designSchema = z.strictObject({
  blockLayouts: blockLayoutsSchema.optional(),
  pageSize: z.enum(['A4', 'LETTER']).default('A4'),
  font: z.enum(['Inter', 'Lato', 'Source Sans 3', 'Noto Sans', 'Noto Serif', 'Roboto', 'EB Garamond', 'Libre Baskerville']).default('Noto Serif'),
  accent: z.string().regex(/^#[a-fA-F0-9]{6}$/).default('#18344c'),
  ink: z.string().regex(/^#[a-fA-F0-9]{6}$/).default('#191919'),
  margins: z.strictObject({ top: margin(33), right: margin(36), bottom: margin(31), left: margin(36) }).prefault({}),
  fontScale: z.number().int().min(85).max(120).default(100),
  rowPadding: z.number().int().min(3).max(12).default(5),
  sectionGap: z.number().int().min(4).max(24).default(10),
  logoPlacement: placement, signaturePlacement: placement, stampPlacement: placement,
  pageNumbers: shown, repeatTableHeader: shown,
  numbering: z.enum(['indian', 'international']).default('indian'),
});
export const customColumnSchema = z.strictObject({ id: identifier, label: name, visible: z.boolean().default(true) });
export const snapshotSchema = z.strictObject({
  schemaVersion, ...branding, template: templateIdSchema.default(defaultTemplate),
  templateVersion: z.literal(1).default(1), rendererVersion: z.literal(1).default(1),
  issuer: issuerProfileSchema.prefault({}), recipient: recipientSchema.prefault({}),
  metadata: metadataSchema.prefault({}), lineItems: lineItemSchema.array().max(250).default([]),
  customColumns: customColumnSchema.array().max(6).optional(),
  design: designSchema.prefault({}), columns: columnsSchema.prefault({}), columnLabels: columnLabelsSchema.optional(), fields: fieldsSchema.prefault({}),
  total: money, amountInWords: short.default(''), notes: text.default(''), terms: text.default(''),
}).superRefine((value, context) => {
  if (new Set(value.lineItems.map(item => item.id)).size !== value.lineItems.length) {
    context.addIssue({ code: 'custom', path: ['lineItems'], message: 'Line item IDs must be unique.' });
  }
  if (new Set(value.customColumns?.map(column => column.id)).size !== (value.customColumns?.length ?? 0)) {
    context.addIssue({ code: 'custom', path: ['customColumns'], message: 'Column IDs must be unique.' });
  }
  for (const field of Object.values(assetFields)) {
    if (value[field] && value.issuer[field] && value[field] !== value.issuer[field]) {
      context.addIssue({ code: 'custom', path: [field], message: 'Conflicting branding references.' });
    }
  }
}).transform(value => {
  const refs = {
    logoAssetId: value.logoAssetId ?? value.issuer.logoAssetId,
    signatureAssetId: value.signatureAssetId ?? value.issuer.signatureAssetId,
    stampAssetId: value.stampAssetId ?? value.issuer.stampAssetId,
  };
  return { ...value, ...refs, issuer: { ...value.issuer, ...refs } };
});
export const draftSchema = z.strictObject({ schemaVersion, name, archived: z.boolean().default(false), snapshot: snapshotSchema });
export const invoiceSchema = draftSchema.extend({ id: identifier, createdAt: timestamp, updatedAt: timestamp, version });
export const revisionRequestSchema = z.strictObject({
  schemaVersion, id: identifier, name, notes: text.default(''), snapshot: snapshotSchema,
});
export const revisionSchema = revisionRequestSchema.extend({ invoiceId: identifier, createdAt: timestamp });

const fileBase = { schemaVersion, id: identifier, size: z.number().int().min(1).max(8 * 1024 * 1024), checksum };
const attachmentSize = z.number().int().min(1).max(2 * 1024 * 1024);
const fileState = { status: z.enum(['pending', 'complete']), createdAt: timestamp, storageKey: short };
export const assetRequestSchema = z.strictObject({
  ...fileBase, size: attachmentSize, mime: imageMimeSchema, kind: assetKindSchema.nullable().default(null), name: short.default(''),
});
export const assetSchema = assetRequestSchema.extend({ ...fileState, archived: z.boolean().default(false) });
export const exportRequestSchema = z.strictObject({
  ...fileBase, mime: z.literal('application/pdf'), revisionId: identifier, filename: name, pageCount: z.number().int().min(1).max(1000),
  label: short.default(''), templateVersion: z.literal(1).default(1), rendererVersion: z.literal(1).default(1),
});
export const exportSchema = exportRequestSchema.extend({ ...fileState, invoiceId: identifier });
export const originalRequestSchema = z.strictObject({ ...fileBase, size: attachmentSize, mime: originalMimeSchema, filename: name });
export const originalSchema = originalRequestSchema.extend({ ...fileState, invoiceId: identifier, kind: z.literal('original').default('original') });

export const envelopeSenderPresetName = 'NyayDesk — Envelope Sender';
const rawPreset = z.strictObject({
  schemaVersion, ...branding, name, template: templateIdSchema.default(defaultTemplate),
  design: designSchema.prefault({}), issuer: issuerProfileSchema.nullable().default(null),
  columns: columnsSchema.prefault({}), columnLabels: columnLabelsSchema.optional(), fields: fieldsSchema.prefault({}),
});
function normalizePreset<T extends z.infer<typeof rawPreset>>(value: T, context: z.RefinementCtx): T {
  if (!value.issuer) return value;
  const reference = (field: keyof typeof assetRefs) => {
    const outer = value[field], inner = value.issuer?.[field];
    if (outer && inner && outer !== inner) context.addIssue({ code: 'custom', path: [field], message: 'Conflicting branding references.' });
    return outer ?? inner ?? null;
  };
  const refs = {
    logoAssetId: reference('logoAssetId'), signatureAssetId: reference('signatureAssetId'), stampAssetId: reference('stampAssetId'),
  };
  return { ...value, ...refs, issuer: { ...value.issuer, ...refs } };
}
export const presetRequestSchema = rawPreset.transform(normalizePreset);
export const presetSchema = rawPreset.extend({ id: identifier, createdAt: timestamp }).transform(normalizePreset);
export const maxUniversalPetitionFields = 12;
export const universalPetitionFieldsSchema = z.array(z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  label: z.string().trim().min(1, 'Enter a field name.').max(60),
})).max(maxUniversalPetitionFields).superRefine((fields, ctx) => {
  if (new Set(fields.map(field => field.id)).size !== fields.length ||
      new Set(fields.map(field => field.label.normalize('NFKC').toLowerCase())).size !== fields.length) {
    ctx.addIssue({ code: 'custom', message: 'Each shared field needs a unique name and ID.' });
  }
});
export type UniversalPetitionField = z.infer<typeof universalPetitionFieldsSchema>[number];
export const settingsSchema = z.strictObject({
  schemaVersion, theme: z.enum(['system', 'light', 'dark']).default('system'),
  layout: z.enum(['grid', 'list']).default('grid'), defaultCurrency: currency.default('INR'),
  universalPetitionFields: universalPetitionFieldsSchema.optional(),
  universalRecoveryFields: universalPetitionFieldsSchema.optional(),
  version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
});
export const backupSchema = z.strictObject({
  schemaVersion, createdAt: timestamp, invoices: invoiceSchema.array().max(500),
  revisions: revisionSchema.array().max(3000).default([]), exports: exportSchema.array().max(3000).default([]),
  originals: originalSchema.array().max(3000).default([]), assets: assetSchema.array().max(1000).default([]),
  presets: presetSchema.array().max(500).default([]), settings: settingsSchema.prefault({}),
});
export const pageSchema = <S extends z.ZodType>(items: S) =>
  z.strictObject({ items: items.array().max(100), cursor: z.string().max(260).nullable() });

export type TemplateId = z.infer<typeof templateIdSchema>;
export type AssetKind = z.infer<typeof assetKindSchema>;
export type IssuerProfile = z.infer<typeof issuerProfileSchema>;
export type Recipient = z.infer<typeof recipientSchema>;
export type DocumentMetadata = z.infer<typeof metadataSchema>;
export type LineItem = z.infer<typeof lineItemSchema>;
export type Design = z.infer<typeof designSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Draft = z.infer<typeof draftSchema>;
export type Invoice = z.infer<typeof invoiceSchema>;
export type Revision = z.infer<typeof revisionSchema>;
export type Asset = z.infer<typeof assetSchema>;
export type Preset = z.infer<typeof presetSchema>;
export type Export = z.infer<typeof exportSchema>;
export type Original = z.infer<typeof originalSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Backup = z.infer<typeof backupSchema>;

export const id = () => crypto.randomUUID().replace(/-/g, '');
export function newDraft(template: TemplateId = defaultTemplate): Draft {
  return draftSchema.parse({
    name: template === defaultTemplate ? 'Untitled expense bill' : 'Untitled invoice',
    snapshot: {
      template,
      fields: { stamp: false },
      metadata: template === defaultTemplate ? {} : { documentKind: 'invoice', sectionHeading: 'Items' },
    },
  });
}
export function safeUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
