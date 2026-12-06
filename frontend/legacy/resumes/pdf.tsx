import { Document, Font, Image, Link, Page, Path, Svg, Text, View, pdf } from '@react-pdf/renderer';
import { Children, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { type Design, type Entry, type Role, type Section, type Snapshot, type Span, type TemplateId, safeUrl } from '../../models/resume';
import { dateLabel, defaultDateFormat, displayField, entryFields, hasEntry, hasSection, personalFields } from './fields';

import inter400Normal from '../../fonts/inter/inter-latin-400-normal.woff';
import inter400Italic from '../../fonts/inter/inter-latin-400-italic.woff';
import inter700Normal from '../../fonts/inter/inter-latin-700-normal.woff';
import inter700Italic from '../../fonts/inter/inter-latin-700-italic.woff';
import lato400Normal from '../../fonts/lato/lato-latin-400-normal.woff';
import lato400Italic from '../../fonts/lato/lato-latin-400-italic.woff';
import lato700Normal from '../../fonts/lato/lato-latin-700-normal.woff';
import lato700Italic from '../../fonts/lato/lato-latin-700-italic.woff';
import sourceSans3400Normal from '../../fonts/source-sans-3/source-sans-3-latin-400-normal.woff';
import sourceSans3400Italic from '../../fonts/source-sans-3/source-sans-3-latin-400-italic.woff';
import sourceSans3700Normal from '../../fonts/source-sans-3/source-sans-3-latin-700-normal.woff';
import sourceSans3700Italic from '../../fonts/source-sans-3/source-sans-3-latin-700-italic.woff';
import notoSans400Normal from '../../fonts/noto-sans/noto-sans-latin-400-normal.woff';
import notoSans400Italic from '../../fonts/noto-sans/noto-sans-latin-400-italic.woff';
import notoSans700Normal from '../../fonts/noto-sans/noto-sans-latin-700-normal.woff';
import notoSans700Italic from '../../fonts/noto-sans/noto-sans-latin-700-italic.woff';
import notoSerif400Normal from '../../fonts/noto-serif/noto-serif-latin-400-normal.woff';
import notoSerif400Italic from '../../fonts/noto-serif/noto-serif-latin-400-italic.woff';
import notoSerif700Normal from '../../fonts/noto-serif/noto-serif-latin-700-normal.woff';
import notoSerif700Italic from '../../fonts/noto-serif/noto-serif-latin-700-italic.woff';
import roboto400Normal from '../../fonts/roboto/roboto-latin-400-normal.woff';
import roboto400Italic from '../../fonts/roboto/roboto-latin-400-italic.woff';
import roboto700Normal from '../../fonts/roboto/roboto-latin-700-normal.woff';
import roboto700Italic from '../../fonts/roboto/roboto-latin-700-italic.woff';

Font.register({ family: 'Inter', fonts: [
  { src: inter400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: inter400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: inter700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: inter700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Lato', fonts: [
  { src: lato400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: lato400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: lato700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: lato700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Source Sans 3', fonts: [
  { src: sourceSans3400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: sourceSans3400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: sourceSans3700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: sourceSans3700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Noto Sans', fonts: [
  { src: notoSans400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: notoSans400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: notoSans700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: notoSans700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Noto Serif', fonts: [
  { src: notoSerif400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: notoSerif400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: notoSerif700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: notoSerif700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Roboto', fonts: [
  { src: roboto400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: roboto400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: roboto700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: roboto700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.registerHyphenationCallback(word => word.length > 22 ? (word.match(/.{1,8}/gu) ?? [word]) : [word]);
type BoxStyle = ComponentProps<typeof View>['style'];
const bullet = { dot: '•', dash: '–', square: '▪', none: '' };
const points = { A4: [595.28, 841.89], LETTER: [612, 792] } as const;

function textStyle(design: Design, role: Role, changes?: Section['design']) {
  const type = { ...design.type[role], ...changes };
  return {
    fontFamily: type.family, fontSize: type.size, fontWeight: type.weight,
    fontStyle: type.italic ? 'italic' : 'normal', lineHeight: type.line + design.spacing.line / type.size,
    letterSpacing: type.tracking, textAlign: type.align, color: design.colors[role === 'title' ? 'body' : role],
  } as const;
}
function Styled({ role, design, children, style, heading, follow }: {
  role: Role; design: Design; children: ReactNode; style?: BoxStyle; heading?: Section['design']; follow?: number;
}) {
  const main = textStyle(design, role, heading);
  const shown = (heading?.caps ?? design.type[role].caps)
    ? Children.map(children, child => typeof child === 'string' ? child.toUpperCase() : child) : children;
  return <Text minPresenceAhead={follow} style={[main, ...(!style ? [] : Array.isArray(style) ? style : [style])]}>{shown}</Text>;
}
function Rich({ spans, design, marker = '', style }: { spans: Span[]; design: Design; marker?: string; style?: BoxStyle }) {
  const caps = design.type.body.caps;
  return <Styled design={design} role="body" style={style}>{marker && marker + ' '}{spans.map((span, index) => {
    const style = { fontWeight: span.bold ? 700 : design.type.body.weight, fontStyle: span.italic || design.type.body.italic ? 'italic' : 'normal', textDecoration: span.underline ? 'underline' : 'none' } as const;
    const value = caps ? span.text.toUpperCase() : span.text;
    return safeUrl(span.href)
      ? <Link key={index} src={span.href} style={{ ...style, color: design.colors.link }}>{value}</Link>
      : <Text key={index} style={style}>{value}</Text>;
  })}</Styled>;
}

const contactIcon = {
  location: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z M15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0z',
  relocation: 'M4 7h16v13H4z M8 7V4h8v3 M8 13l3 3 5-5',
  phone: 'M22 17v3a2 2 0 0 1-2 2A19 19 0 0 1 2 4a2 2 0 0 1 2-2h3l2 5-3 2c1.5 4 4 6.5 8 8l2-3z',
  email: 'M3 5h18v14H3z M3 6l9 7 9-7',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2 M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
} as const;
type Contact = { label: string; href: string; icon: keyof typeof contactIcon };
function contactLink(item: Contact, design: Design, label: string) {
  return safeUrl(item.href) || /^(mailto:|tel:)/.test(item.href)
    ? <Link src={item.href} style={{ color: design.colors.link, textDecoration: 'none' }}>{label}</Link>
    : label;
}
function ContactRow({ items, design }: { items: Contact[]; design: Design }) {
  if (!items.length) return null;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: design.header.align === 'center' ? 'center' : 'flex-start', columnGap: 10, rowGap: 3 }}>
    {items.map((item, index) => <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
      {design.header.icons && <Svg width={9} height={9} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
        <Path d={contactIcon[item.icon]} fill="none" stroke={design.colors.secondary} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>}
      <Styled design={design} role="secondary" style={{ flexShrink: 1 }}>{contactLink(item, design, item.label)}</Styled>
    </View>)}
  </View>;
}
function Header({ snapshot, photo, repeat }: { snapshot: Snapshot; photo?: string; repeat?: boolean }) {
  const { design, content } = snapshot;
  const value = (key: string) => content.hiddenFields.includes(key) ? '' : content.personal[key]?.trim() ?? '';
  const email: Contact = { label: value('email'), icon: 'email', href: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value('email')) ? 'mailto:' + value('email') : '' };
  const phone: Contact = { label: value('phone'), icon: 'phone', href: /^\+?[0-9() .-]+$/.test(value('phone')) ? 'tel:' + value('phone').replace(/[^+\d]/g, '') : '' };
  const location: Contact = { label: [value('city'), value('state'), value('country')].filter(Boolean).join(', '), icon: 'location', href: '' };
  const relocation: Contact = { label: value('relocation'), icon: 'relocation', href: '' };
  const address: Contact = { label: value('address'), icon: 'location', href: '' };
  const link = (key: string, label: string): Contact => ({ label: value(key) ? label : '', href: value(key), icon: 'link' });
  const linkedin = link('linkedin', 'LinkedIn');
  const github = link('github', 'GitHub');
  const customLinks: Contact[] = content.links.filter(link => !link.hidden && (link.label.trim() || link.url.trim()))
    .map(link => ({ label: link.label.trim() || link.url.trim(), href: link.url.trim(), icon: 'link' }));
  const grouped = design.header.contact === 'grouped';
  const contact = [email, phone, location, address, relocation, linkedin, github, link('portfolio', 'Portfolio'), ...customLinks].filter(item => item.label);
  if (repeat) return <Styled design={design} role="secondary" style={{ marginBottom: design.spacing.heading }}>{value('name')}</Styled>;
  const showPhoto = photo && !content.hiddenFields.includes('photo') && design.header.photo !== 'none';
  const align = design.header.align === 'center' ? { textAlign: 'center' as const } : undefined;
  const contactText = (item: typeof contact[number]) => {
    const label = (design.header.icons ? (item.icon === 'email' ? '@ ' : '· ') : '') + item.label;
    return safeUrl(item.href) || /^(mailto:|tel:)/.test(item.href)
      ? <Link src={item.href} style={{ color: design.colors.link }}>{label}</Link> : label;
  };
  if (!showPhoto && !value('name') && !value('headline') && !contact.length) return null;
  return <View style={{ flexDirection: design.header.photo === 'left' ? 'row-reverse' : 'row', gap: 12, marginBottom: design.spacing.header }}>
    <View style={{ flex: 1 }}>
      {value('name') && <Styled design={design} role="name" style={align}>{value('name')}</Styled>}
      {value('headline') && <Styled design={design} role="headline" style={align}>{value('headline')}</Styled>}
      {contact.length > 0 && (grouped ? <View style={{ marginTop: 4, gap: 7 }}>
        <ContactRow items={[location, relocation, phone, email, address].filter(item => item.label)} design={design} />
        <ContactRow items={[link('portfolio', value('portfolio')), linkedin, ...customLinks, github].filter(item => item.label)} design={design} />
      </View> : design.header.contact === 'multiple'
        ? contact.map((item, index) => <Styled key={index} design={design} role="secondary" style={align}>{contactText(item)}</Styled>)
        : <Styled design={design} role="secondary" style={align}>{contact.map((item, index) => <Text key={index}>{index > 0 && '  ·  '}{contactText(item)}</Text>)}</Styled>)}
    </View>
    {showPhoto && <Image src={{ uri: photo, method: 'GET', headers: {}, body: undefined }} style={{ width: 56, height: 56, objectFit: 'cover' }} />}
  </View>;
}

type Block = { content: ReactNode; keep?: boolean; margin?: number; split?: () => Block[] };

function midpoint(value: string) {
  const middle = Math.floor(value.length / 2);
  const nextSpace = value.slice(middle).search(/\s/);
  if (nextSpace >= 0 && nextSpace < middle / 2) return middle + nextSpace + 1;
  if (middle && /[\uDC00-\uDFFF]/.test(value.charAt(middle))) return middle - 1;
  return middle;
}
function textBlock(design: Design, value: string, margin: number): Block {
  return {
    margin, content: <Styled role="body" design={design}>{value}</Styled>,
    split: value.length > 4 ? () => {
      const mid = midpoint(value);
      return [textBlock(design, value.slice(0, mid), margin), textBlock(design, value.slice(mid), 0)];
    } : undefined,
  };
}
function richBlock(design: Design, spans: Span[], marker: string, margin: number, hanging = false): Block {
  const value = spans.map(span => span.text).join('');
  return {
    margin, content: hanging && marker ? <View style={{ flexDirection: 'row' }}>
      <Styled design={design} role="body" style={{ width: 9, flexShrink: 0 }}>{marker}</Styled>
      <Rich design={design} spans={spans} style={{ flex: 1 }} />
    </View> : <Rich design={design} spans={spans} marker={marker} />,
    split: value.length > 4 ? () => {
      let remaining = midpoint(value);
      const left: Span[] = [];
      const right: Span[] = [];
      for (const part of spans) {
        if (remaining > 0) left.push({ ...part, text: part.text.slice(0, remaining) });
        if (part.text.length > remaining) right.push({ ...part, text: part.text.slice(remaining) });
        remaining = Math.max(0, remaining - part.text.length);
      }
      return [richBlock(design, left, marker, margin, hanging), richBlock(design, right, '', 0, hanging)];
    } : undefined,
  };
}
function entryBlocks(entry: Entry, section: Section, design: Design, template: TemplateId): Block[] {
  const compact = template === 'compact-professional';
  const get = (key: string) => displayField(entry, key);
  const title = get('title');
  const organization = get('organization');
  const dateFormat = section.design.dateFormat ?? defaultDateFormat(section, design, template);
  const end = get('current') === 'true' ? 'Present' : get('noExpiry') === 'true' ? 'No expiry' : dateLabel(get('end'), dateFormat);
  const grade = compact && section.kind === 'education' ? get('grades') : '';
  const details = [
    [dateLabel(get('start'), dateFormat), end].filter(Boolean).join(compact ? ' - ' : ' – '),
    get('location'), grade,
  ].filter(Boolean).join(compact ? '  |  ' : ' · ');
  const position = section.design.datePosition ?? design.datePosition;
  const layout = section.design.entryLayout ?? design.entryLayout;
  const mark = bullet[section.design.bullets ?? design.bullets];
  const blocks: Block[] = [];
  const groupedSkill = compact && section.kind === 'skills' && section.mode !== 'list' && title && get('items');
  const projectLink = compact && section.kind === 'projects' && title ? ['website', 'repository'].find(key => safeUrl(get(key))) : undefined;
  const organizationFirst = compact && (section.kind === 'experience' || section.kind === 'education');
  const [primary, secondary] = organizationFirst ? [organization, title] : [title, organization];
  const entryTitle = layout === 'inline' ? [primary, secondary].filter(Boolean).join(' · ') : primary || secondary;
  if (groupedSkill) {
    blocks.push({ content: <Styled role="body" design={design}>
      <Text style={{ fontWeight: 700 }}>{title}</Text>
      {' - '}{get('items').split(/\n|,/).map(item => item.trim()).filter(Boolean).join(', ')}
    </Styled> });
  } else if (title || organization || details) {
    blocks.push({ keep: true, content: <View style={{ flexDirection: position === 'right' ? 'row' : 'column', gap: 3 }}>
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        {(title || organization) && <Styled role="title" design={design}>
          {organizationFirst && layout === 'inline' && primary && secondary
            ? <>{primary}<Text style={{ fontWeight: design.type.body.weight }}>, {secondary}</Text></>
            : projectLink ? <Link src={get(projectLink)} style={{ color: design.colors.link, textDecoration: 'none' }}>{entryTitle}</Link> : entryTitle}
          {position === 'inline' && details && <Text style={textStyle(design, 'secondary')}>  {details}</Text>}
        </Styled>}
        {layout === 'stacked' && primary && secondary && <Styled role="secondary" design={design}>{secondary}</Styled>}
        {(position === 'below' || (position === 'inline' && !title && !organization)) && details && <Styled role="secondary" design={design}>{details}</Styled>}
      </View>
      {position === 'right' && details && <Styled role="secondary" design={design} style={{ maxWidth: '42%', textAlign: 'right' }}>{details}</Styled>}
    </View> });
  }
  for (const [key, label, type] of entryFields(section.kind)) {
    const value = get(key);
    if (!value || ['title', 'organization', 'start', 'end', 'location', 'current', 'noExpiry'].includes(key)
      || (key === 'items' && groupedSkill) || (key === 'grades' && grade) || key === projectLink) continue;
    if (key === 'items') {
      const items = value.split(/\n|,/).map(item => item.trim()).filter(Boolean);
      (section.mode === 'list' ? items : [items.join(section.mode === 'grouped' ? '  ·  ' : ', ')]).forEach(item => blocks.push(
        textBlock(design, section.mode === 'list' && mark ? mark + ' ' + item : item, design.spacing.paragraph),
      ));
    } else if (type === 'url' && safeUrl(value)) {
      blocks.push({ margin: design.spacing.paragraph, content: <Styled role="body" design={design}><Link src={value} style={{ color: design.colors.link }}>{label}</Link></Styled> });
    } else {
      const text = key === 'description' ? value : label + ': ' + value;
      blocks.push(textBlock(design, text, design.spacing.paragraph));
    }
  }
  for (const paragraph of entry.paragraphs) {
    if (!paragraph.spans.some(span => span.text.trim())) continue;
    const isBullet = paragraph.kind === 'bullet';
    blocks.push(richBlock(design, paragraph.spans, isBullet ? mark : '', isBullet ? design.spacing.bullet : design.spacing.paragraph, compact));
  }
  if (blocks.length) {
    blocks[0].margin = design.spacing.entry;
    blocks[blocks.length - 1].keep = false;
  }
  return blocks;
}
function sectionBlocks(section: Section, design: Design, template: TemplateId): Block[] {
  const compact = template === 'compact-professional';
  const accent = section.design.divider ?? design.divider;
  const entries = section.entries.filter(hasEntry);
  const inlineCertifications = compact && section.kind === 'certifications' && entries.every(entry =>
    displayField(entry, 'title') && !Object.keys(entry.fields).some(key => !['title', 'website'].includes(key) && displayField(entry, key)) &&
    !entry.paragraphs.some(paragraph => paragraph.spans.some(span => span.text.trim())));
  return [{
    margin: section.design.spacing ?? design.spacing.section, keep: true,
    content: <View style={accent ? { borderBottomWidth: compact ? 1.2 : 0.75, borderBottomColor: design.colors.divider } : {}}>
      <Styled role="heading" design={design} heading={section.design} style={{ paddingBottom: design.spacing.heading, borderLeftColor: design.colors.accent, borderLeftWidth: accent && !compact ? 1.5 : 0, paddingLeft: accent && !compact ? 4 : 0 }}>{section.title}</Styled>
    </View>,
  }, ...(inlineCertifications ? [{
    margin: design.spacing.entry, content: <Styled role="body" design={design}>
      {entries.map((entry, index) => <Text key={entry.id}>
        {index > 0 && '   •   '}
        {contactLink({ label: displayField(entry, 'title'), href: displayField(entry, 'website'), icon: 'link' }, design, displayField(entry, 'title'))}
      </Text>)}
    </Styled>,
  }] : entries.flatMap(entry => entryBlocks(entry, section, design, template)))];
}
const blockView = (block: Block, index: number) => <View key={index} minPresenceAhead={block.keep ? 16 : 0} style={{ paddingTop: block.margin ?? 0 }}>{block.content}</View>;
function pageStyle(design: Design) {
  return {
    backgroundColor: design.colors.background, paddingTop: design.margins.top,
    paddingRight: design.margins.right, paddingBottom: Math.max(design.pageNumbers ? 22 : 0, design.margins.bottom), paddingLeft: design.margins.left,
  };
}
function PageNumber({ design }: { design: Design }) {
  return design.pageNumbers ? <Text fixed style={{ ...textStyle(design, 'secondary'), position: 'absolute', bottom: 6, left: design.margins.left, right: design.margins.right, textAlign: 'center' }} render={({ pageNumber, totalPages }) => pageNumber + ' / ' + totalPages} /> : null;
}
function groups(sections: Section[], hasHeader: boolean) {
  const batches: Section[][] = [[]];
  sections.filter(hasSection).forEach(section => {
    if (section.breakBefore && (batches.at(-1)!.length || (hasHeader && batches.length === 1))) batches.push([]);
    batches.at(-1)!.push(section);
  });
  return batches;
}

type LayoutNode = { props?: { id?: string }; box?: { height?: number }; children?: LayoutNode[] };
async function measure(blocks: Block[], width: number): Promise<number[]> {
  if (!blocks.length) return [];
  const heights: number[] = [];
  // The pinned renderer provides its final Yoga layout in the onRender payload.
  const onRender = (data: { _INTERNAL__LAYOUT__DATA_?: LayoutNode }) => {
    const visit = (node: LayoutNode) => {
      const key = node.props?.id;
      if (key?.startsWith('measure-')) heights[Number(key.slice(8))] = node.box?.height ?? 0;
      node.children?.forEach(visit);
    };
    if (data._INTERNAL__LAYOUT__DATA_) visit(data._INTERNAL__LAYOUT__DATA_);
  };
  await pdf(<Document onRender={onRender as never}>
    <Page size={[width, 200000]} wrap={false}>
      {blocks.map((block, index) => <View id={'measure-' + index} key={index} style={{ paddingTop: block.margin ?? 0 }}>{block.content}</View>)}
    </Page>
  </Document>).toBlob();
  if (heights.filter(height => height > 0).length !== blocks.length) throw new Error('Unable to measure PDF columns.');
  return heights;
}
function place(blocks: Block[], heights: number[], capacity: (page: number) => number) {
  const pages: Block[][] = [[]];
  let used = 0;
  blocks.forEach((block, index) => {
    const height = heights[index];
    const next = block.keep ? (heights[index + 1] ?? 0) : 0;
    const available = capacity(pages.length - 1);
    if (used + height + (height + next <= available ? next : 0) > available &&
      (pages.at(-1)!.length || height <= capacity(pages.length))) {
      pages.push([]);
      used = 0;
    }
    if (height > capacity(pages.length - 1)) throw new Error('A two-column text block is taller than one page. Split it into shorter paragraphs or widen its column.');
    pages.at(-1)!.push(block);
    used += height;
  });
  return pages;
}
async function fitBlocks(original: Block[], width: number, maxHeight: number) {
  let blocks = original;
  while (true) {
    const heights = await measure(blocks, width);
    if (!blocks.some((block, index) => block.split && heights[index] > maxHeight)) return { blocks, heights };
    blocks = blocks.flatMap((block, index) => {
      if (!block.split || heights[index] <= maxHeight) return [block];
      const [first, ...remaining] = block.split();
      return [{ ...first, margin: block.margin }, ...remaining];
    });
  }
}
export async function renderResume(snapshot: Snapshot, photo?: string) {
  const { design, content } = snapshot;
  const header = <Header snapshot={snapshot} photo={photo} />;
  const hasName = !content.hiddenFields.includes('name') && Boolean(content.personal.name?.trim());
  const hasHeader = personalFields.some(([key]) => !content.hiddenFields.includes(key) && content.personal[key]?.trim())
    || content.links.some(link => !link.hidden && (link.label.trim() || link.url.trim()))
    || Boolean(photo && !content.hiddenFields.includes('photo') && design.header.photo !== 'none');
  const batches = groups(content.sections, hasHeader);
  const page = pageStyle(design);
  const metadata = { title: content.hiddenFields.includes('name') ? 'Resume' : content.personal.name || 'Resume' };
  if (design.columns === 1) {
    return pdf(<Document {...metadata}>{batches.map((batch, index) => <Page key={index} size={design.size} style={page}>
      {index === 0 && header}
      {design.repeatingHeader && hasName && <View fixed render={({ pageNumber }) => pageNumber === 1 ? null : <Header snapshot={snapshot} repeat />} />}
      {batch.flatMap(section => sectionBlocks(section, design, snapshot.template)).map(blockView)}
      <PageNumber design={design} />
    </Page>)}</Document>).toBlob();
  }
  const width = points[design.size][0] - page.paddingLeft - page.paddingRight;
  const height = points[design.size][1] - page.paddingTop - page.paddingBottom;
  const columnSpace = width - design.spacing.column;
  const sidebarWidth = columnSpace * design.ratio;
  const mainWidth = columnSpace - sidebarWidth;
  const repeatHeader = <Header snapshot={snapshot} repeat />;
  const headerHeight = hasHeader ? (await measure([{ content: <View>{header}</View> }], width))[0] : 0;
  const repeatHeight = design.repeatingHeader && hasName ? (await measure([{ content: repeatHeader }], width))[0] + design.spacing.heading : 0;
  const pages: ReactNode[] = [];
  for (const batch of batches) {
    const main = batch.filter(section => section.column === 'main').flatMap(section => sectionBlocks(section, design, snapshot.template));
    const sidebar = batch.filter(section => section.column === 'sidebar').flatMap(section => sectionBlocks(section, design, snapshot.template));
    const first = pages.length === 0;
    const capacity = (index: number) => height - (first && index === 0 ? headerHeight : repeatHeight) - 2;
    if (capacity(0) < 0 || capacity(1) < 0) throw new Error('The PDF header is taller than the page. Reduce the text size or margins.');
    const [mainLayout, sideLayout] = await Promise.all([
      fitBlocks(main, mainWidth, capacity(1)), fitBlocks(sidebar, sidebarWidth, capacity(1)),
    ]);
    const mainPages = place(mainLayout.blocks, mainLayout.heights, capacity);
    const sidePages = place(sideLayout.blocks, sideLayout.heights, capacity);
    for (let index = 0; index < Math.max(mainPages.length, sidePages.length); index += 1) {
      const pageHeight = points[design.size][1];
      pages.push(<Page key={pages.length} size={design.size} style={{ ...page, minHeight: pageHeight, maxHeight: pageHeight }} wrap={false}>
        {pages.length === 0 ? header : design.repeatingHeader && hasName ? repeatHeader : null}
        <View style={{ flexDirection: design.sidebar === 'left' ? 'row-reverse' : 'row', gap: design.spacing.column }}>
          <View style={{ width: mainWidth }}>{mainPages[index]?.map(blockView)}</View>
          <View style={{ width: sidebarWidth }}>{sidePages[index]?.map(blockView)}</View>
        </View>
        <PageNumber design={design} />
      </Page>);
    }
  }
  return pdf(<Document {...metadata}>{pages}</Document>).toBlob();
}

export const previewStyle = (width: number): CSSProperties => ({ width, maxWidth: 'none' });
