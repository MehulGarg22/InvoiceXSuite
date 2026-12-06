import type { Design, Entry, Section, SectionKind, TemplateId } from '../../models/resume';

export type Field = [key: string, label: string, type?: 'url' | 'email' | 'tel' | 'month' | 'textarea' | 'flag'];
export const personalFields: Field[] = [
  ['name', 'Full name'], ['headline', 'Professional headline'], ['email', 'Email', 'email'],
  ['phone', 'Phone', 'tel'], ['city', 'City'], ['state', 'State or province'],
  ['country', 'Country'], ['address', 'Street address'], ['relocation', 'Relocation preference'], ['linkedin', 'LinkedIn', 'url'],
  ['github', 'GitHub', 'url'], ['portfolio', 'Portfolio', 'url'],
];
const dates: Field[] = [['start', 'Start date', 'month'], ['end', 'End date', 'month'], ['current', 'Current', 'flag']];
const descriptions: Field[] = [['description', 'Description', 'textarea']];
const roles: Field[] = [['title', 'Title'], ['organization', 'Organization'], ['location', 'Location'], ...dates, ...descriptions, ['website', 'Website', 'url']];
const fields: Partial<Record<SectionKind, Field[]>> = {
  summary: [],
  experience: [['title', 'Job title'], ['organization', 'Employer'], ['employmentType', 'Employment type'], ['location', 'Location'], ...dates, ...descriptions, ['responsibilities', 'Responsibilities', 'textarea'], ['achievements', 'Achievements', 'textarea'], ['technologies', 'Technologies']],
  education: [['organization', 'Institution'], ['title', 'Degree'], ['specialization', 'Specialization'], ['location', 'Location'], ...dates, ['grades', 'Grades'], ...descriptions, ['achievements', 'Achievements', 'textarea']],
  projects: [['title', 'Project name'], ['organization', 'Role'], ['technologies', 'Tech stack'], ...dates, ['repository', 'Repository', 'url'], ['website', 'Project link', 'url'], ...descriptions, ['responsibilities', 'Responsibilities', 'textarea'], ['results', 'Technical results', 'textarea'], ['impact', 'Business impact', 'textarea']],
  skills: [['title', 'Group name'], ['items', 'Skills (one per line)', 'textarea']],
  certifications: [['title', 'Certification'], ['organization', 'Issuer'], ['start', 'Issue date', 'month'], ['end', 'Expiry date', 'month'], ['noExpiry', 'No expiry', 'flag'], ['credential', 'Credential ID'], ['website', 'Verification URL', 'url'], ...descriptions],
  languages: [['title', 'Language'], ['organization', 'Proficiency'], ...descriptions],
  references: [['title', 'Name'], ['organization', 'Relationship or organization'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ...descriptions],
};
export const entryFields = (kind: SectionKind) => fields[kind] ?? roles;
export const displayField = (entry: Entry, key: string) => entry.hiddenFields.includes(key) ? '' : (entry.fields[key] ?? '').trim();
export const hasEntry = (entry: Entry) => !entry.hidden && (
  Object.keys(entry.fields).some(key => !['current', 'noExpiry'].includes(key) && displayField(entry, key)) ||
  entry.paragraphs.some(paragraph => paragraph.spans.some(span => span.text.trim()))
);
export const hasSection = (section: Section) => !section.hidden && section.entries.some(hasEntry);
export const defaultDateFormat = (section: Section, design: Design, template: TemplateId): Design['dateFormat'] =>
  template === 'compact-professional' && section.kind === 'education' ? 'year' : design.dateFormat;

export function dateLabel(value: string, format: string) {
  if (!/^\d{4}-\d{2}$/.test(value)) return value;
  const [year, month] = value.split('-').map(Number);
  if (month < 1 || month > 12) return value;
  if (format === 'year') return String(year);
  if (format === 'numeric') return String(month).padStart(2, '0') + '/' + year;
  const date = new Date(Date.UTC(year, month - 1));
  return new Intl.DateTimeFormat('en', { month: format === 'long' ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}
