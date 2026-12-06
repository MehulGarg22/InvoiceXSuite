import { type Design, type Draft, type SectionKind, type Snapshot, type TemplateId, newSection } from '../../models/resume';

const type = (size: number, weight: 400 | 700 = 400): Design['type']['body'] => ({
  family: 'Inter', size, weight, italic: false, line: 1.3, tracking: 0, align: 'left', caps: false,
});
export const palettes = {
  Ink: { name: '#172627', headline: '#334849', heading: '#1b3937', body: '#18252b', secondary: '#465b60', link: '#175d54', divider: '#bdcecb', accent: '#23665c', background: '#ffffff' },
  Slate: { name: '#192a44', headline: '#294260', heading: '#233b63', body: '#1b2637', secondary: '#43546e', link: '#234b73', divider: '#b7c4d8', accent: '#345e84', background: '#ffffff' },
  Clay: { name: '#3a2625', headline: '#5b3830', heading: '#603c31', body: '#271f1e', secondary: '#65534c', link: '#793f37', divider: '#cebbb2', accent: '#904e3e', background: '#fffdfa' },
  Mono: { name: '#171717', headline: '#333333', heading: '#171717', body: '#252525', secondary: '#4a4a4a', link: '#292929', divider: '#c6c6c6', accent: '#343434', background: '#ffffff' },
} satisfies Record<string, Design['colors']>;
export const spacingPresets = {
  Compact: { header: 10, section: 10, heading: 4, entry: 5, paragraph: 2, bullet: 1, line: 0, column: 16 },
  Balanced: { header: 16, section: 14, heading: 6, entry: 8, paragraph: 3, bullet: 2, line: 0, column: 20 },
  Spacious: { header: 22, section: 20, heading: 8, entry: 12, paragraph: 5, bullet: 4, line: 1, column: 26 },
} satisfies Record<string, Design['spacing']>;
const base: Design = {
  size: 'A4', unit: 'pt', margins: { top: 40, right: 40, bottom: 40, left: 40 },
  columns: 1, sidebar: 'left', ratio: 0.33, pageNumbers: false, repeatingHeader: false,
  type: { name: type(25, 700), headline: type(12), heading: type(12, 700), title: type(10, 700), body: type(10), secondary: type(9) },
  colors: palettes.Mono, spacing: spacingPresets.Balanced, header: { align: 'left', contact: 'single', icons: false, photo: 'none' },
  dateFormat: 'short', divider: true, bullets: 'dot', datePosition: 'below', entryLayout: 'stacked',
};
export type Template = {
  id: TemplateId; name: string; description: string; twoColumns: boolean; design: Design;
  order: SectionKind[]; sectionTitles?: Partial<Record<SectionKind, string>>;
};
const standard: SectionKind[] = ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'];
const compactType = (size: number, weight: 400 | 700 = 400): Design['type']['body'] => ({
  ...type(size, weight), family: 'Source Sans 3', line: 1.13,
});
const black = '#000000';
const compactProfessional: Design = {
  ...base,
  margins: { top: 28.3, right: 28.3, bottom: 28.3, left: 28.3 },
  type: { name: compactType(19.5, 700), headline: compactType(10), heading: compactType(13, 700), title: compactType(10, 700), body: compactType(10), secondary: compactType(10) },
  colors: { name: black, headline: black, heading: black, body: black, secondary: black, link: black, divider: black, accent: black, background: '#ffffff' },
  spacing: { header: 7, section: 8, heading: 1, entry: 4, paragraph: 2, bullet: 0, line: 0, column: 16 },
  header: { align: 'center', contact: 'grouped', icons: true, photo: 'none' },
  dateFormat: 'numeric',
  datePosition: 'right',
  entryLayout: 'inline',
};
export const templates: Template[] = [
  { id: 'classic', name: 'Classic ATS', description: 'Single-column layout with conventional headings and reading order.', twoColumns: false, design: base, order: standard },
  { id: 'modern', name: 'Modern Professional', description: 'Clear hierarchy with a restrained accent and open spacing.', twoColumns: true, design: { ...base, colors: palettes.Ink, type: { ...base.type, name: { ...type(29, 700), family: 'Lato' } }, datePosition: 'right' }, order: standard },
  { id: 'minimalist', name: 'Minimalist', description: 'Compact monochrome type and a centered contact header.', twoColumns: false, design: { ...base, spacing: spacingPresets.Compact, divider: false, header: { ...base.header, align: 'center' }, type: { ...base.type, name: { ...type(24, 700), family: 'Noto Serif' } } }, order: standard },
  { id: 'software', name: 'Software Engineer', description: 'Technical skills, projects and engineering experience take priority.', twoColumns: true, design: { ...base, colors: palettes.Slate, type: { ...base.type, title: { ...type(11, 700), family: 'Source Sans 3' } } }, order: ['summary', 'skills', 'experience', 'projects', 'certifications', 'education'] },
  { id: 'two-column', name: 'Two-Column Professional', description: 'An adjustable sidebar for skills, credentials and other supporting sections.', twoColumns: true, design: { ...base, columns: 2, colors: palettes.Clay, spacing: spacingPresets.Compact, pageNumbers: true }, order: standard },
  {
    id: 'compact-professional', name: 'Compact Professional',
    description: 'A centered two-row header, black section rules, and tightly spaced entries.',
    twoColumns: false, design: compactProfessional,
    order: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications'],
    sectionTitles: { summary: 'Professional Summary', experience: 'Work Experience', projects: 'Personal Project' },
  },
];
export const templateFor = (value: TemplateId) => templates.find(template => template.id === value)!;
export function createSnapshot(template: TemplateId = 'classic'): Snapshot {
  const preset = templateFor(template);
  return {
    schemaVersion: 1, templateVersion: 1, rendererVersion: 1, template, design: structuredClone(preset.design),
    content: {
      personal: {}, hiddenFields: [], links: [], photoId: null,
      sections: preset.order.map(kind => {
        const section = newSection(kind);
        return { ...section, title: preset.sectionTitles?.[kind] ?? section.title };
      }),
    },
  };
}
export const newDraft = (template: TemplateId = 'classic'): Draft => ({
  name: 'Untitled resume', snapshot: createSnapshot(template), masterId: null, archived: false,
  targetRole: '', targetCompany: '', jobDescription: '', notes: '', filename: '',
});
