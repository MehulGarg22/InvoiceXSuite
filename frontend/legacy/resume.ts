import { z } from 'zod';

export const id = (): string => crypto.randomUUID();
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const field = z.string().max(4000);
const short = z.string().max(300);
export const safeUrl = (value: string) => {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
};
const fields = z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,40}$/), field);
const hiddenFields = z.array(z.string().max(80)).max(40);
const instant = z.iso.datetime({ offset: true });
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const length = (limit: number) => z.number().min(0).max(limit);
export const kinds = [
  'summary', 'experience', 'education', 'projects', 'skills', 'certifications', 'awards',
  'publications', 'achievements', 'languages', 'courses', 'internships', 'volunteering',
  'memberships', 'interests', 'references', 'custom',
] as const;
export const fonts = ['Inter', 'Lato', 'Source Sans 3', 'Noto Sans', 'Noto Serif', 'Roboto'] as const;
export const templateId = z.enum(['classic', 'modern', 'minimalist', 'software', 'two-column', 'compact-professional']);
export const alignments = ['left', 'center', 'right', 'justify'] as const;
export const typography = z.object({
  family: z.enum(fonts), size: z.number().min(5).max(48),
  weight: z.union([z.literal(400), z.literal(700)]), italic: z.boolean(), line: z.number().min(0.9).max(2),
  tracking: z.number().min(-1).max(3), align: z.enum(alignments), caps: z.boolean(),
});
export const roles = ['name', 'headline', 'heading', 'title', 'body', 'secondary'] as const;
export const bulletStyles = ['dot', 'dash', 'square', 'none'] as const;
export const datePositions = ['inline', 'below', 'right'] as const;
export const dateFormats = ['short', 'long', 'numeric', 'year'] as const;
export const entryLayouts = ['stacked', 'inline'] as const;
export const designSchema = z.object({
  size: z.enum(['A4', 'LETTER']), unit: z.enum(['pt', 'mm']),
  margins: z.object({ top: length(110), right: length(110), bottom: length(110), left: length(110) }),
  columns: z.union([z.literal(1), z.literal(2)]), sidebar: z.enum(['left', 'right']),
  ratio: z.number().min(0.22).max(0.48), pageNumbers: z.boolean(), repeatingHeader: z.boolean(),
  type: z.object(Object.fromEntries(roles.map(role => [role, typography])) as Record<typeof roles[number], typeof typography>),
  colors: z.object({ name: color, headline: color, heading: color, body: color, secondary: color, link: color, divider: color, accent: color, background: color }),
  spacing: z.object({ header: length(40), section: length(36), heading: length(20), entry: length(24), paragraph: length(16), bullet: length(14), line: length(8), column: length(48) }),
  header: z.object({ align: z.enum(['left', 'center']), contact: z.enum(['single', 'multiple', 'grouped']), icons: z.boolean(), photo: z.enum(['left', 'right', 'none']) }),
  dateFormat: z.enum(dateFormats),
  divider: z.boolean(), bullets: z.enum(bulletStyles), datePosition: z.enum(datePositions), entryLayout: z.enum(entryLayouts),
});
export const sectionDesignSchema = typography.pick({ align: true, size: true, weight: true, italic: true, caps: true })
  .extend({ spacing: length(36), divider: z.boolean(), bullets: z.enum(bulletStyles), datePosition: z.enum(datePositions), dateFormat: z.enum(dateFormats), entryLayout: z.enum(entryLayouts) }).partial();
export const spanSchema = z.object({ text: field, bold: z.boolean(), italic: z.boolean(), underline: z.boolean(), href: short });
export const paragraphSchema = z.object({ id: identifier, kind: z.enum(['paragraph', 'bullet']), spans: z.array(spanSchema).max(20) });
export const entrySchema = z.object({ id: identifier, hidden: z.boolean(), hiddenFields, fields, paragraphs: z.array(paragraphSchema).max(100) });
export const sectionSchema = z.object({
  id: identifier, kind: z.enum(kinds), title: short, hidden: z.boolean(), column: z.enum(['main', 'sidebar']),
  breakBefore: z.boolean(), mode: z.enum(['inline', 'list', 'grouped']), design: sectionDesignSchema, entries: z.array(entrySchema).max(75),
});
export const contentSchema = z.object({
  personal: fields, hiddenFields, photoId: identifier.nullable(),
  links: z.array(z.object({ id: identifier, label: short, url: short, hidden: z.boolean() })).max(20),
  sections: z.array(sectionSchema).max(40),
});
export const snapshotSchema = z.object({ schemaVersion: z.literal(1), templateVersion: z.literal(1), rendererVersion: z.literal(1), content: contentSchema, design: designSchema, template: templateId });
export const draftSchema = z.object({
  name: short.min(1), masterId: identifier.nullable(), archived: z.boolean(), targetRole: short,
  targetCompany: short, jobDescription: field, notes: field, filename: short, snapshot: snapshotSchema,
});
export const resumeSchema = draftSchema.extend({ id: identifier, createdAt: instant, updatedAt: instant, version: z.number().int().positive() });
export const revisionSchema = z.object({ id: identifier, resumeId: identifier, name: short, notes: field, snapshot: snapshotSchema, createdAt: instant });
export const fileInfoSchema = z.object({
  id: identifier, size: z.number().int().positive().max(8 * 1024 * 1024),
  checksum: z.string().regex(/^[a-f0-9]{64}$/), mime: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
});
const storedFileSchema = fileInfoSchema.extend({ status: z.enum(['pending', 'complete']), createdAt: instant, storageKey: short.optional() });
export const assetSchema = storedFileSchema.extend({ mime: z.enum(['image/png', 'image/jpeg']) });
export const exportSchema = storedFileSchema.extend({
  mime: z.literal('application/pdf'),
  resumeId: identifier, revisionId: identifier, filename: short, label: short,
  pageCount: z.number().int().positive(), templateVersion: z.literal(1), rendererVersion: z.literal(1),
});
export const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const originalSchema = storedFileSchema.extend({
  kind: z.literal('original'), resumeId: identifier, filename: short.min(1),
  mime: z.enum(['application/pdf', docxMime]), size: z.number().int().positive().max(2 * 1024 * 1024),
});
export const sectionRuleSchema = z.object({
  id: identifier, kind: z.enum(kinds), column: z.enum(['main', 'sidebar']),
  breakBefore: z.boolean(), design: sectionDesignSchema,
});
export const presetSchema = z.object({
  id: identifier, name: short.min(1), template: templateId, design: designSchema,
  sectionRules: z.array(sectionRuleSchema).max(40).default([]), createdAt: instant,
});
export const settingsSchema = z.object({ theme: z.enum(['system', 'light', 'dark']), layout: z.enum(['grid', 'list']) });
export const backupSchema = z.object({
  version: z.literal(1), createdAt: instant, resumes: z.array(resumeSchema).max(500), revisions: z.array(revisionSchema).max(3000),
  exports: z.array(exportSchema).max(3000), assets: z.array(assetSchema).max(1000), presets: z.array(presetSchema).max(500), settings: settingsSchema,
  originals: z.array(originalSchema).max(3000).default([]),
});
export type SectionKind = typeof kinds[number];
export type TemplateId = z.infer<typeof templateId>;
export type Design = z.infer<typeof designSchema>;
export type Role = typeof roles[number];
export type Span = z.infer<typeof spanSchema>;
export type Paragraph = z.infer<typeof paragraphSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Section = z.infer<typeof sectionSchema>;
export type SectionRule = z.infer<typeof sectionRuleSchema>;
export type Content = z.infer<typeof contentSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Draft = z.infer<typeof draftSchema>;
export type Resume = z.infer<typeof resumeSchema>;
export type Revision = z.infer<typeof revisionSchema>;
export type Asset = z.infer<typeof assetSchema>;
export type Export = z.infer<typeof exportSchema>;
export type Original = z.infer<typeof originalSchema>;
export type Preset = z.infer<typeof presetSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Backup = z.infer<typeof backupSchema>;

export const newSpan = (text = ''): Span => ({ text, bold: false, italic: false, underline: false, href: '' });
export const newParagraph = (kind: Paragraph['kind'] = 'paragraph', text = ''): Paragraph => ({ id: id(), kind, spans: [newSpan(text)] });
export const newEntry = (): Entry => ({ id: id(), hidden: false, hiddenFields: [], fields: {}, paragraphs: [] });
export const sectionTitle = (kind: string) => kind.slice(0, 1).toUpperCase() + kind.slice(1);
export const newSection = (kind: SectionKind): Section => ({
  id: id(), kind, title: kind === 'custom' ? 'Custom section' : sectionTitle(kind), hidden: false,
  column: ['skills', 'languages', 'certifications', 'interests'].includes(kind) ? 'sidebar' : 'main',
  breakBefore: false, mode: 'grouped', design: {}, entries: [newEntry()],
});
export function draftOf(resume: Resume): Draft {
  const { id: _id, version: _version, createdAt: _created, updatedAt: _updated, ...draft } = resume;
  return draft;
}
export function order<T>(items: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}
