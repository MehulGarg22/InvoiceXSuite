import { Document, Image, Link, Page, Text, View, pdf } from '@react-pdf/renderer';
import { asScaled, safeUrl, type AssetKind, type Snapshot } from '../../models/invoice';
import { amountToWords, decimalAmount, lineAmount, totals } from '../../models/amounts';
import './fonts';

export type BrandingImages = Partial<Record<AssetKind, string>>;
const profiles = {
  'advocate-expense-bill': { accent: '#171717', shade: '#ffffff', size: 10, title: 'Expense Bill' },
  'classic-tax': { accent: '#214268', shade: '#eaf0f8', size: 10, title: 'Tax Invoice' },
  'modern-saas': { accent: '#116656', shade: '#e5f5ef', size: 10, title: 'Invoice' },
  minimalist: { accent: '#252525', shade: '#f4f4f3', size: 10, title: 'Invoice' },
  'compact-freelance': { accent: '#864323', shade: '#faecda', size: 9, title: 'Invoice' },
  'detailed-ledger': { accent: '#49326e', shade: '#f0ecf7', size: 9, title: 'Itemized Invoice' },
} as const;
const advocate = (s: Snapshot) => s.template === 'advocate-expense-bill';
const issuerName = (s: Snapshot) => s.issuer.businessName || s.issuer.name;
const recipientName = (s: Snapshot) => s.recipient.clientName.trim() || s.recipient.name.trim() || s.recipient.organization.trim();
const normalizedName = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const separateOrganization = (s: Snapshot) => s.recipient.organization.trim()
  && normalizedName(s.recipient.organization) !== normalizedName(recipientName(s));
const role = (value: string) => value ? '(' + value + ')' : '';
const bold = { fontWeight: 700 as const };
const adjustedSize = (s: Snapshot, size: number) => size * s.design.fontScale / 100;
const align = (value: Snapshot['design']['logoPlacement'], fallback: 'left' | 'center' | 'right') =>
  ({ left: 'flex-start', center: 'center', right: 'flex-end' } as const)[value === 'auto' ? fallback : value];
const frame = (s: Snapshot) => s.design.pageSize === 'LETTER' ? { width: 612, height: 792 } : { width: 595.28, height: 841.89 };
const number = (s: Snapshot) => s.metadata.invoiceNumber || s.metadata.number;
const addresses = (s: Snapshot) => (s.recipient.addressLines.length ? s.recipient.addressLines : [s.recipient.address]).filter(Boolean);
const emailLink = (value: string) => value && /^[^\s@]+@[^\s@]+$/.test(value) ? 'mailto:' + value : undefined;
const phoneLink = (value: string) => value && /^[+\d(). -]+$/.test(value) ? 'tel:' + value.replace(/[(). -]/g, '') : undefined;

function LocalLink({ value, href }: { value: string; href?: string }) {
  return href ? <Link src={href} style={{ color: '#1f3851', textDecoration: 'none' }}>{value}</Link> : value;
}

function Logo({ s, images }: { s: Snapshot; images: BrandingImages }) {
  if (!s.fields.logo || !images.logo) return null;
  const size = s.logoSize ?? { width: 48, height: 48 };
  const diameter = Math.min(size.width, size.height, 104);
  return <Image src={images.logo} style={{ objectFit: 'contain', marginBottom: 6,
    width: advocate(s) ? diameter : Math.min(size.width, 180), height: advocate(s) ? diameter : Math.min(size.height, 104),
    alignSelf: align(s.design.logoPlacement, advocate(s) ? 'center' : 'left'), borderRadius: advocate(s) ? diameter / 2 : 0 }} />;
}

function AdvocateHeader({ s, images }: { s: Snapshot; images: BrandingImages }) {
  const { issuer, recipient, metadata, fields } = s;
  const rule = { borderBottomWidth: 1, borderBottomColor: '#171717', paddingBottom: 6, marginBottom: Math.max(4, s.design.sectionGap - 2) };
  const cover = metadata.coverNote || 'Please find enclosed the ' +
    (metadata.documentKind === 'invoice' ? 'invoice' : 'expense bill') + (metadata.issueDate ? ', dated ' + metadata.issueDate : '') + '.';
  return <>
    <View style={{ alignItems: 'center', marginBottom: s.design.sectionGap }}>
      <Logo s={s} images={images} />
      <Text style={{ ...bold, fontSize: adjustedSize(s, 18), lineHeight: 1.18, marginBottom: 4, textAlign: 'center' }}>{issuerName(s) || 'Issuer Name'}</Text>
      {issuer.designation && <Text style={{ marginTop: 3, textAlign: 'center' }}>{role(issuer.designation)}</Text>}
    </View>
    {fields.issuerContact && <View style={{ ...rule, flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ width: '49%' }}><Text style={bold}>Mobile: </Text><LocalLink value={issuer.mobile} href={phoneLink(issuer.mobile)} /></Text>
      <Text style={{ width: '49%', textAlign: 'right' }}><Text style={bold}>Email: </Text><LocalLink value={issuer.email} href={emailLink(issuer.email)} /></Text>
    </View>}
    {fields.issuerAddress && <View style={rule}>
      <Text><Text style={bold}>Office: </Text>{issuer.officeAddress || issuer.address}</Text>
      <Text style={{ marginTop: 3 }}><Text style={bold}>Residence: </Text>{issuer.residenceAddress}</Text>
    </View>}
    <Text style={{ marginBottom: 3 }}>To,</Text>
    <View style={{ marginLeft: 24, marginBottom: s.design.sectionGap }}>
      <Text style={bold}>{recipientName(s) || 'Recipient Name'}</Text>
      {separateOrganization(s) && <Text>{recipient.organization.trim()}</Text>}
      {addresses(s).map((value, index) => <Text key={index}>{value}</Text>)}
      {fields.recipientContact && recipient.email && <Text><LocalLink value={recipient.email} href={emailLink(recipient.email)} /></Text>}
    </View>
    <Text style={{ marginLeft: 24, marginBottom: 10 }}>{cover}</Text>
    <Text style={{ ...bold, textDecoration: 'underline', textAlign: 'center', fontSize: adjustedSize(s, 13), marginBottom: 7 }}>
      {metadata.sectionHeading || 'Expenses'}
    </Text>
  </>;
}

function ModernHeader({ s, images }: { s: Snapshot; images: BrandingImages }) {
  const { issuer, recipient, metadata, fields, template } = s;
  const profile = profiles[template];
  const accent = s.design.accent === '#18344c' ? profile.accent : s.design.accent;
  const banner = template === 'modern-saas', minimal = template === 'minimalist', compact = template === 'compact-freelance';
  return <>
    <View style={{ flexDirection: minimal ? 'column' : 'row', justifyContent: 'space-between',
      backgroundColor: banner ? accent : profile.shade, color: banner ? '#ffffff' : accent,
      borderRadius: banner ? 8 : 0, borderTopWidth: template === 'classic-tax' ? 3 : 0, borderTopColor: accent,
      padding: compact ? 7 : 12, marginBottom: s.design.sectionGap }}>
      <View style={{ width: minimal ? '100%' : '55%' }}>
        <Logo s={s} images={images} />
        <Text style={{ ...bold, fontSize: adjustedSize(s, compact ? 14 : 17), lineHeight: 1.22, marginBottom: 4 }}>{issuerName(s) || 'Issuer Name'}</Text>
        {issuer.designation && <Text>{issuer.designation}</Text>}
      </View>
      <View style={{ textAlign: minimal ? 'left' : 'right' }}>
        <Text style={{ ...bold, fontSize: adjustedSize(s, compact ? 19 : 24), lineHeight: 1.19, marginBottom: 4 }}>
          {metadata.documentKind === 'expense-bill' ? 'Expense Bill' : profile.title}
        </Text>
        <Text>{number(s) || metadata.currency}</Text>
        {template === 'detailed-ledger' && <Text>{metadata.status.toUpperCase()} / {metadata.currency}</Text>}
      </View>
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 11 }}>
      <View style={{ width: '47%' }}>
        <Text style={{ ...bold, color: accent }}>Bill to</Text>
        <Text>{recipientName(s) || 'Recipient Name'}</Text>
        {separateOrganization(s) && <Text>{recipient.organization.trim()}</Text>}
        {addresses(s).map((value, index) => <Text key={index}>{value}</Text>)}
        {fields.recipientContact && recipient.email && <Text><LocalLink value={recipient.email} href={emailLink(recipient.email)} /></Text>}
        {fields.taxIds && recipient.taxId && <Text>Tax ID: {recipient.taxId}</Text>}
      </View>
      <View style={{ width: '47%', textAlign: 'right' }}>
        {metadata.issueDate && <Text>Issued: {metadata.issueDate}</Text>}
        {fields.dueDate && metadata.dueDate && <Text>Due: {metadata.dueDate}</Text>}
        {(metadata.reference || recipient.referenceCode) && <Text>Reference: {metadata.reference || recipient.referenceCode}</Text>}
        {fields.issuerAddress && <Text>{issuer.officeAddress || issuer.address}</Text>}
        {fields.issuerContact && issuer.website && <Text><LocalLink value={issuer.website} href={safeUrl(issuer.website)} /></Text>}
        {fields.issuerContact && issuer.email && <Text><LocalLink value={issuer.email} href={emailLink(issuer.email)} /></Text>}
        {fields.taxIds && issuer.taxId && <Text>Tax ID: {issuer.taxId}</Text>}
      </View>
    </View>
    {metadata.coverNote && <Text style={{ marginBottom: 8 }}>{metadata.coverNote}</Text>}
    {metadata.sectionHeading && <Text style={{ ...bold, color: accent, marginBottom: 6 }}>{metadata.sectionHeading}</Text>}
  </>;
}

type Column = { key: string; customId?: string; title: string; width: number; right?: boolean };
function columnsFor(s: Snapshot): Column[] {
  const serial: Column = { key: 'serialNumber', title: 'S.No', width: 8 };
  const party: Column = { key: 'partyName', title: 'Party Name', width: advocate(s) ? 30 : 18 };
  const particular: Column = { key: 'particular', title: advocate(s) ? 'Particular' : 'Description', width: advocate(s) ? 47 : 33 };
  const amount: Column = { key: 'amount', title: 'Amount', width: 15, right: true };
  const options: Column[] = [
    serial, party, particular, ...(!advocate(s) ? [
      { key: 'quantity', title: 'Qty', width: 7, right: true } as const,
      { key: 'unitPrice', title: 'Unit Price', width: 12, right: true } as const,
      { key: 'taxRate', title: 'Tax %', width: 9, right: true } as const,
    ] : []), amount,
  ];
  const label=(column:Column)=>({...column,title:s.columnLabels?.[column.key as keyof Snapshot['columns']]?.trim()||column.title});
  const visible = options.filter(column => s.columns[column.key as keyof Snapshot['columns']]).map(label);
  const extra = (s.customColumns ?? []).filter(column => column.visible).map(column => ({
    key: 'custom:' + column.id, customId: column.id, title: column.label, width: 22,
  }));
  const amountIndex = visible.findIndex(column => column.key === 'amount');
  visible.splice(amountIndex < 0 ? visible.length : amountIndex, 0, ...extra);
  return visible.length ? visible : [label(particular)];
}

function wrapLines(text: string, limit: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let current = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const chars = Array.from(word);
      if (current && current.length + 1 + chars.length > limit) { lines.push(current); current = ''; }
      while (chars.length > limit) lines.push(chars.splice(0, limit).join(''));
      current = current ? current + ' ' + chars.join('') : chars.join('');
    }
    lines.push(current);
  }
  return lines;
}

type Row = { key: string; cells: string[]; height: number; forcePage: boolean };
function rowFragments(s: Snapshot, columns: Column[]) {
  const size = adjustedSize(s, profiles[s.template].size);
  const width = frame(s).width - s.design.margins.left - s.design.margins.right;
  const total = columns.reduce((sum, column) => sum + column.width, 0);
  return s.lineItems.flatMap((item, index): Row[] => {
    const amount = lineAmount(item);
    const values: Record<Column['key'], string> = {
      serialNumber: item.serialLabel || String(index + 1), partyName: item.partyName, particular: item.particular,
      quantity: item.quantity ?? '', unitPrice: item.unitPrice === null ? '' : decimalAmount(asScaled(item.unitPrice, 2) ?? 0n),
      taxRate: item.taxRate ?? '', amount: amount ? decimalAmount(amount.total) : '',
    };
    for (const column of columns) if (column.customId) values[column.key] = item.customValues?.[column.customId] ?? '';
    const cells = columns.map(column => column.right ? [values[column.key]] : wrapLines(values[column.key], Math.max(1, Math.floor(
      (width * column.width / total - 12) / (size * .68)
    ))));
    const count = Math.max(...cells.map(lines => lines.length));
    const fragments: Row[] = [];
    for (let offset = 0; offset < count; offset += 8) {
      fragments.push({ key: item.id + ':' + offset, cells: cells.map(lines => lines.slice(offset, offset + 8).join('\n')),
        height: Math.min(8, count - offset) * size * 1.26 + 2 * s.design.rowPadding + 2, forcePage: offset === 0 && item.pageBreakBefore });
    }
    return fragments;
  });
}

function paginate(s: Snapshot, rows: Row[], images: BrandingImages) {
  const limit = frame(s).height - s.design.margins.top - s.design.margins.bottom - 20;
  const headers = [s.issuer.officeAddress || s.issuer.address, s.issuer.residenceAddress, ...addresses(s), s.metadata.coverNote];
  const headerHeight = 150 * s.design.fontScale / 100 + 2 * s.design.sectionGap + (images.logo && s.fields.logo ? Math.min(s.logoSize?.height ?? 48, 104) : 0)
    + headers.reduce((sum, value) => sum + (value ? wrapLines(value, 70).length * 14 : 0), 0);
  const footerHeight = 90 * s.design.fontScale / 100 + s.design.sectionGap + (images.signature ? Math.min(s.signatureSize?.height ?? 35, 96) : 0)
    + (images.stamp ? Math.min(s.stampSize?.height ?? 53, 96) : 0)
    + [s.metadata.notes || s.notes, s.metadata.terms || s.terms, s.issuer.bankDetails]
      .reduce((sum, value) => sum + (value ? wrapLines(value, 65).length * 14 : 0), 0);
  const columns = columnsFor(s), widths = columns.reduce((sum, column) => sum + column.width, 0);
  const contentWidth = frame(s).width - s.design.margins.left - s.design.margins.right;
  const fontSize = adjustedSize(s, profiles[s.template].size);
  const headerLines = Math.max(...columns.map(column => wrapLines(column.title,
    Math.max(1, Math.floor((contentWidth * column.width / widths - 12) / (fontSize * .68)))).length));
  const tableHeaderExtra = Math.max(0, headerLines * fontSize * 1.26 + s.design.rowPadding * 2 + 2 - 24);
  const pages: Row[][] = [[]];
  let available = limit - headerHeight - tableHeaderExtra;
  for (const row of rows) {
    const page = pages[pages.length - 1];
    if (row.height > available || (row.forcePage && (page.length || pages.length === 1))) {
      pages.push([]);
      available = limit - 50 - tableHeaderExtra;
    }
    pages[pages.length - 1].push(row);
    available -= row.height;
  }
  if (rows.length && available < footerHeight + 30) {
    const last = pages[pages.length - 1];
    // Keep table context with the total when a separate closing page is needed.
    const closingRows = last.length > 1 && footerHeight < limit - 250 ? last.splice(-Math.min(2, last.length - 1)) : [];
    pages.push(closingRows);
  }
  return pages;
}

function BillTable({ s, columns, rows, header, last }: { s: Snapshot; columns: Column[]; rows: Row[]; header: boolean; last: boolean }) {
  const profile = profiles[s.template], grid = advocate(s), color = grid ? '#000000' : '#bcc9d3';
  const widths = columns.reduce((sum, column) => sum + column.width, 0);
  const summary = totals(s.lineItems);
  const total = s.total !== null ? asScaled(s.total, 2) : s.lineItems.length && !summary.missing ? summary.total : null;
  const words = s.metadata.amountInWords || s.amountInWords || (total === null ? '' : amountToWords(total, s.design.numbering, s.metadata.currency));
  const amountColumn = columns.length > 1 && columns[columns.length - 1].key === 'amount';
  const amountWidth = amountColumn ? columns[columns.length - 1].width * 100 / widths : 0;
  const line = { borderBottomWidth: 1, borderBottomColor: color, flexDirection: 'row' as const };
  const cell = (width: number, right: boolean, edge: boolean) => ({
    width: width + '%', paddingHorizontal: 5, paddingVertical: s.design.rowPadding,
    textAlign: right ? 'right' as const : 'left' as const, borderRightWidth: grid && !edge ? 1 : 0, borderRightColor: color,
  });
  return <View style={{ borderTopWidth: 1, borderLeftWidth: grid ? 1 : 0, borderRightWidth: grid ? 1 : 0, borderColor: color }}>
    {header && <View wrap={false} style={{ ...line, backgroundColor: profile.shade }}>
      {columns.map((column, i) => <Text key={column.key} style={{ ...cell(column.width * 100 / widths, !!column.right, i === columns.length - 1),
        ...bold, textAlign: column.right ? 'right' : grid ? 'center' : 'left' }}>{column.title}</Text>)}
    </View>}
    {rows.map((row, i) => <View key={row.key} wrap={false} style={{ ...line, backgroundColor: !grid && i % 2 ? '#fafbfc' : '#ffffff' }}>
      {row.cells.map((value, j) => <Text key={columns[j].key} style={{ ...cell(columns[j].width * 100 / widths, !!columns[j].right, j === columns.length - 1), fontSize: adjustedSize(s, columns[j].right && value.length > 10 ? 8 : profile.size) }}>
        {value || ' '}
      </Text>)}
    </View>)}
    {last && <View wrap={false} style={{ ...line, backgroundColor: profile.shade }}>
      <Text style={{ ...cell(100 - amountWidth, false, !amountColumn), ...bold }}>
        {'Total' + (s.fields.amountInWords && words ? ' ( ' + words + ' )' : '')}
        {!amountColumn && s.columns.amount && total !== null ? '  ' + decimalAmount(total) : ''}
      </Text>
      {amountColumn && <Text style={{ ...cell(amountWidth, true, true), ...bold }}>{total === null ? '' : decimalAmount(total)}</Text>}
    </View>}
  </View>;
}

function SignOff({ s, images }: { s: Snapshot; images: BrandingImages }) {
  const { issuer, fields, metadata } = s;
  const signature = s.signatureSize ?? { width: 90, height: 35 };
  const stamp = s.stampSize ?? { width: 88, height: 53 };
  const stampText = issuer.stampLines.length ? issuer.stampLines : [
    issuerName(s), issuer.designation, issuer.registrationNo && 'Reg. No. ' + issuer.registrationNo,
    (issuer.officeAddress || issuer.address) && 'Address: ' + (issuer.officeAddress || issuer.address),
    issuer.mobile && 'Mob. ' + issuer.mobile,
  ].filter(Boolean);
  const summary = totals(s.lineItems);
  return <View style={{ marginTop: s.design.sectionGap }}>
    {!advocate(s) && !summary.missing && s.lineItems.length > 0 && (summary.tax || summary.discount || s.template === 'detailed-ledger') ?
      <Text style={{ textAlign: 'right', marginBottom: 8 }}>
        {metadata.currency} / Subtotal {decimalAmount(summary.subtotal)} / Discount {decimalAmount(summary.discount)} / Tax {decimalAmount(summary.tax)}
      </Text> : null}
    {fields.notes && (metadata.notes || s.notes) && <Text style={{ marginBottom: 5 }}>{metadata.notes || s.notes}</Text>}
    {fields.terms && (metadata.terms || s.terms) && <Text style={{ marginBottom: 5 }}>{metadata.terms || s.terms}</Text>}
    {issuer.bankDetails && <Text style={{ marginBottom: 5 }}>{issuer.bankDetails}</Text>}
    <View wrap={false} style={{ alignItems: 'flex-start' }}>
      {!!issuer.signOffText && <Text style={{ marginBottom: 7 }}>{issuer.signOffText}</Text>}
      {!!issuerName(s) && <Text style={bold}>{issuerName(s)}</Text>}
      {!!issuer.designation && <Text>{role(issuer.designation)}</Text>}
      {fields.signature && images.signature && <Image src={images.signature} style={{ objectFit: 'contain',
        alignSelf: align(s.design.signaturePlacement, 'left'), width: Math.min(signature.width, 220), height: Math.min(signature.height, 96), marginTop: 4 }} />}
      {fields.stamp && images.stamp ? <Image src={images.stamp} style={{ objectFit: 'contain',
        alignSelf: align(s.design.stampPlacement, 'left'), width: Math.min(stamp.width, 220), height: Math.min(stamp.height, 96), marginTop: 5 }} />
        : fields.stamp && stampText.length > 0 && <View style={{ alignSelf: align(s.design.stampPlacement, 'left'), maxWidth: 248, borderWidth: 1, padding: 6, fontSize: 8, marginTop: 5 }}>
          {stampText.map((line, i) => <Text key={i}>{line}</Text>)}
        </View>}
    </View>
  </View>;
}

export function InvoicePdf({ snapshot: s, images }: { snapshot: Snapshot; images: BrandingImages }) {
  const profile = profiles[s.template], columns = columnsFor(s), pages = paginate(s, rowFragments(s, columns), images);
  return <Document title={number(s) || profile.title} author={issuerName(s) || 'NyayDesk'}>
    {pages.map((rows, i) => <Page key={i} size={s.design.pageSize} style={{
      paddingTop: s.design.margins.top, paddingBottom: s.design.margins.bottom,
      paddingLeft: s.design.margins.left, paddingRight: s.design.margins.right, color: s.design.ink,
      fontFamily: s.design.font, fontSize: adjustedSize(s, profile.size), lineHeight: 1.2,
    }}>
      {i === 0 ? advocate(s) ? <AdvocateHeader s={s} images={images} /> : <ModernHeader s={s} images={images} />
        : <Text style={{ ...bold, marginBottom: 9 }}>{s.metadata.sectionHeading || profile.title} - Continued</Text>}
      <BillTable s={s} columns={columns} rows={rows} header={i === 0 || s.design.repeatTableHeader} last={i === pages.length - 1} />
      {i === pages.length - 1 && <SignOff s={s} images={images} />}
      {s.design.pageNumbers && <Text fixed style={{ position: 'absolute', bottom: Math.max(6, s.design.margins.bottom / 2), right: s.design.margins.right, fontSize: 8 }}
        render={({ pageNumber, totalPages }) => pageNumber + ' / ' + totalPages} />}
    </Page>)}
  </Document>;
}

export const renderInvoice = (snapshot: Snapshot, images: BrandingImages = {}) =>
  pdf(<InvoicePdf snapshot={snapshot} images={images} />).toBlob();
