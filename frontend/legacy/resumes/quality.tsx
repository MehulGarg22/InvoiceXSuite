import { fieldProblem } from './content';
import { entryFields, hasSection, personalFields } from './fields';
import { type Snapshot } from '../../models/resume';
import { type Capture } from './preview';

function luminance(hex: string) {
  const channels = (hex.slice(1).match(/.{2}/g) ?? []).map(pair => parseInt(pair, 16) / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
export function checks(snapshot: Snapshot, preview?: Capture, renderError?: string) {
  const { content, design } = snapshot;
  const problems: string[] = [];
  const personal = (key: string) => content.hiddenFields.includes(key) ? '' : content.personal[key] ?? '';
  if (!personal('name').trim()) problems.push('Add or show your full name in Personal information.');
  if (!personal('email').trim() && !personal('phone').trim()) problems.push('Add a visible email address or phone number.');
  for (const [key, label, type] of personalFields) {
    const problem = fieldProblem(personal(key), type);
    if (problem) problems.push(label + ' — ' + problem);
  }
  for (const link of content.links) {
    if (!link.hidden && fieldProblem(link.url, 'url')) problems.push('Correct the HTTPS or HTTP address for ' + (link.label || 'the custom link') + '.');
  }
  for (const section of content.sections) {
    if (section.hidden) continue;
    if (!hasSection(section)) problems.push(section.title + ' is empty. Add content or hide the section.');
    for (const entry of section.entries.filter(entry => !entry.hidden)) {
      const keys = entryFields(section.kind);
      const value = (key: string) => entry.hiddenFields.includes(key) ? '' : entry.fields[key] ?? '';
      if (value('start') && value('end') && value('start') > value('end')) problems.push(section.title + ' — move the end date after the start date.');
      if (value('end') && (value('current') === 'true' || value('noExpiry') === 'true')) problems.push(section.title + ' — clear the end date or uncheck the current or no-expiry option.');
      for (const [key, label, type] of keys) {
        const problem = fieldProblem(value(key), type);
        if (problem) problems.push(section.title + ', ' + label + ' — ' + problem);
      }
      for (const paragraph of entry.paragraphs) {
        if (paragraph.spans.some(span => fieldProblem(span.href, 'url'))) problems.push(section.title + ' contains an invalid formatted link.');
      }
    }
  }
  if (design.columns === 2) problems.push('Two-column reading order can vary between applicant tracking systems. Review extracted text or choose Classic ATS when single-column output is requested.');
  if (Object.values(design.type).some(type => type.size < 8)) problems.push('Increase text that is below 8 pt to improve readability.');
  if (design.spacing.section > 27 || design.spacing.header > 33 || Math.max(...Object.values(design.margins)) > 85) problems.push('Review large margins or gaps. Reducing spacing may avoid unused space or extra pages.');
  const background = luminance(design.colors.background);
  for (const key of ['name', 'headline', 'heading', 'body', 'secondary', 'link'] as const) {
    const color = luminance(design.colors[key]);
    const contrast = (Math.max(color, background) + 0.05) / (Math.min(color, background) + 0.05);
    if (contrast < 4.5) problems.push('Increase ' + key + ' contrast against the page background.');
  }
  const characters = [
    ...Object.values(content.personal), ...content.links.filter(link => !link.hidden).map(link => link.label),
    ...content.sections.filter(section => !section.hidden).flatMap(section => [
      section.title, ...section.entries.filter(entry => !entry.hidden).flatMap(entry => [
        ...Object.entries(entry.fields).filter(([key]) => !entry.hiddenFields.includes(key)).map(([, value]) => value),
        ...entry.paragraphs.flatMap(paragraph => paragraph.spans.map(span => span.text)),
      ]),
    ]),
  ].join('');
  if (/[^\u0009\u000a\u000d\u0020-\u00ff\u0131\u0152\u0153\u2000-\u206f\u20ac\u2122\u2212]/u.test(characters)) problems.push('Some characters may fall outside the bundled Latin font subsets. Confirm the characters appear in the PDF before submitting it.');
  if (renderError) problems.push(renderError);
  if (preview?.snapshot === snapshot && preview.blankPages.length) problems.push('Review pages with no extractable text (' + preview.blankPages.join(', ') + '). Check whether content is hidden or a manual break can be removed.');
  return [...new Set(problems)];
}
