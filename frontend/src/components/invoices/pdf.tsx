import { Document, Image, Link, Page, Text, View, pdf } from '@react-pdf/renderer';
import { Fragment, type ReactElement } from 'react';
import { asScaled, safeUrl, type AssetKind, type LayoutAlignment, type LayoutBlock, type LayoutGroup, type Snapshot } from '../../models/invoice';
import { decimalAmount, lineAmount, totals } from '../../models/amounts';
import { adjustedSize, advocate, billAddresses as addresses, billDate, billNumber as number, billTotal, blockAlignment, columnsFor, coverText, footerCopy, frame, issuerName, layoutBlocks, layoutOrder, profiles, recipientName, role, separateOrganization, stackedLayout, stampLines, type Column } from './documentLayout';
import { isExtendedFont } from '../../services/fontWire';
import './fonts';

export type BrandingImages = Partial<Record<AssetKind, string>>;
const bold = { fontWeight: 700 as const };
const bodyLineHeight = 1.2;
const bodyLine = (s: Snapshot) => adjustedSize(s,profiles[s.template].size) * bodyLineHeight;
const align = (value: LayoutAlignment) => ({left:'flex-start',center:'center',right:'flex-end'} as const)[value];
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
    alignSelf: align(blockAlignment(s,'logo') ?? (advocate(s)?'center':'left')), borderRadius: advocate(s) ? diameter / 2 : 0 }} />;
}

function blocks(s: Snapshot, group: LayoutGroup, items: Partial<Record<LayoutBlock, ReactElement | false>>) {
  return layoutBlocks(s,group,items).map(({block,content})=><Fragment key={block}>{content}</Fragment>);
}

function DocumentHeader({ s, images }: { s: Snapshot; images: BrandingImages }) {
  const { issuer, recipient, metadata, fields, template } = s;
  const grid = advocate(s), profile = profiles[template];
  const accent = s.design.accent === '#18344c' ? profile.accent : s.design.accent;
  const banner = template === 'modern-saas', minimal = template === 'minimalist', compact = template === 'compact-freelance';
  const gap = s.design.sectionGap;
  const rule = { borderBottomWidth: 1, borderBottomColor: '#171717', paddingBottom: 6, marginBottom: Math.max(4,gap-2) };
  const textAlign = (block: LayoutBlock, fallback: LayoutAlignment = 'left') => blockAlignment(s,block) ?? fallback;

  const logo = <Logo s={s} images={images} />;
  const issuerText = <View>
    <Text style={{ ...bold, fontSize: adjustedSize(s,grid?18:compact?14:17), lineHeight:grid?1.18:1.22,
      marginBottom:4,textAlign:textAlign('issuer',grid?'center':'left') }}>{issuerName(s)||'Issuer Name'}</Text>
    {issuer.designation&&<Text style={{marginTop:grid?3:0,textAlign:textAlign('issuer',grid?'center':'left')}}>
      {grid?role(issuer.designation):issuer.designation}
    </Text>}
  </View>;
  const title = <View style={{ width:'100%',textAlign:textAlign('title',minimal?'left':'right') }}>
    <Text style={{...bold,fontSize:adjustedSize(s,compact?19:24),lineHeight:1.19,marginBottom:4}}>
      {metadata.documentKind==='expense-bill'?'Expense Bill':profile.title}
    </Text>
    <Text>{number(s)||metadata.currency}</Text>
    {template==='detailed-ledger'&&<Text>{metadata.status.toUpperCase()} / {metadata.currency}</Text>}
  </View>;
  const stacked = grid || minimal || stackedLayout(s,'letterhead');
  const letterhead = <View style={grid ? {marginBottom:gap} : {
    flexDirection:stacked?'column':'row',justifyContent:'space-between',backgroundColor:banner?accent:profile.shade,
    color:banner?'#ffffff':accent,borderRadius:banner?8:0,borderTopWidth:template==='classic-tax'?3:0,borderTopColor:accent,
    padding:compact?7:12,marginBottom:gap,
  }}>
    {stacked ? blocks(s,'letterhead',{logo,issuer:issuerText,title:!grid&&title}) : <>
      <View style={{width:'55%'}}>{logo}{issuerText}</View><View style={{width:'45%'}}>{title}</View>
    </>}
  </View>;

  const contactStack = stackedLayout(s,'contacts');
  const contacts = grid&&fields.issuerContact&&<View style={{...rule,flexDirection:contactStack?'column':'row',justifyContent:'space-between'}}>
    {blocks(s,'contacts',{
      mobile:<Text style={{width:contactStack?'100%':'49%',textAlign:textAlign('mobile')}}><Text style={bold}>Mobile: </Text><LocalLink value={issuer.mobile} href={phoneLink(issuer.mobile)} /></Text>,
      email:<Text style={{width:contactStack?'100%':'49%',textAlign:textAlign('email','right')}}><Text style={bold}>Email: </Text><LocalLink value={issuer.email} href={emailLink(issuer.email)} /></Text>,
    })}
  </View>;
  const officeAddress = grid&&fields.issuerAddress&&<View style={rule}>{blocks(s,'addresses',{
    office:<Text style={{textAlign:textAlign('office')}}><Text style={bold}>Office: </Text>{issuer.officeAddress||issuer.address}</Text>,
    residence:<Text style={{marginTop:3,textAlign:textAlign('residence')}}><Text style={bold}>Residence: </Text>{issuer.residenceAddress}</Text>,
  })}</View>;

  const addressStack = grid || stackedLayout(s,'addressee');
  const recipientBlock = <View style={{width:addressStack?'100%':'47%', textAlign:textAlign('recipient')}}>
    <Text style={grid?{marginBottom:3,textAlign:'left'}:{...bold,color:accent}}>{grid?'To,':'Bill to'}</Text>
    <View style={{marginLeft:grid&&!blockAlignment(s,'recipient')?24:0}}>
      <Text style={grid?bold:{}}>{recipientName(s)||'Recipient Name'}</Text>
      {separateOrganization(s)&&<Text>{recipient.organization.trim()}</Text>}
      {addresses(s).map((value,index)=><Text key={index}>{value}</Text>)}
      {fields.recipientContact&&recipient.email&&<Text><LocalLink value={recipient.email} href={emailLink(recipient.email)} /></Text>}
      {!grid&&fields.taxIds&&recipient.taxId&&<Text>Tax ID: {recipient.taxId}</Text>}
    </View>
  </View>;
  const metaBlock = !grid&&<View style={{width:addressStack?'100%':'47%',textAlign:textAlign('metadata','right')}}>
    {metadata.issueDate&&<Text>Issued: {billDate(metadata.issueDate)}</Text>}
    {fields.dueDate&&metadata.dueDate&&<Text>Due: {billDate(metadata.dueDate)}</Text>}
    {(metadata.reference||recipient.referenceCode)&&<Text>Reference: {metadata.reference||recipient.referenceCode}</Text>}
    {fields.issuerAddress&&<Text>{issuer.officeAddress||issuer.address}</Text>}
    {fields.issuerContact&&issuer.website&&<Text><LocalLink value={issuer.website} href={safeUrl(issuer.website)} /></Text>}
    {fields.issuerContact&&issuer.email&&<Text><LocalLink value={issuer.email} href={emailLink(issuer.email)} /></Text>}
    {fields.taxIds&&issuer.taxId&&<Text>Tax ID: {issuer.taxId}</Text>}
  </View>;
  const addressee = <View style={{flexDirection:addressStack?'column':'row',justifyContent:'space-between',marginBottom:grid?0:11}}>
    {blocks(s,'addressee',{recipient:recipientBlock,metadata:metaBlock})}
  </View>;
  const cover = coverText(s);
  return <>{blocks(s,'header',{
    letterhead,contacts,addresses:officeAddress,addressee,
    cover:!!cover&&<Text style={{marginTop:grid?bodyLine(s):0,marginBottom:grid?10:8,textAlign:textAlign('cover')}}>{cover}</Text>,
    section:(grid||!!metadata.sectionHeading)&&<Text style={grid?
      {...bold,textDecoration:'underline',textAlign:textAlign('section','center'),fontSize:adjustedSize(s,13),marginBottom:7}:
      {...bold,color:accent,textAlign:textAlign('section'),marginBottom:6}}>{metadata.sectionHeading||(grid?'Expenses':'')}</Text>,
  })}</>;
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
  const {fields,issuer} = s;
  const {notes,terms,bankDetails} = footerCopy(s);
  const headers = [fields.issuerAddress && (issuer.officeAddress || issuer.address),
    advocate(s) && fields.issuerAddress && issuer.residenceAddress, ...addresses(s),coverText(s)];
  const stackExtra = (stackedLayout(s,'contacts') && fields.issuerContact ? 14 : 0)
    + (!advocate(s) && stackedLayout(s,'letterhead') ? 45 : 0)
    + (!advocate(s) && stackedLayout(s,'addressee') ? 52 : 0);
  const headerHeight = (150 + stackExtra) * s.design.fontScale / 100 + s.design.sectionGap + (advocate(s) ? bodyLine(s) : s.design.sectionGap) + (images.logo && s.fields.logo ? Math.min(s.logoSize?.height ?? 48, 104) : 0)
    + headers.reduce((sum, value) => sum + (value ? wrapLines(value, 70).length * 14 : 0), 0);
  const footerHeight = 90 * s.design.fontScale / 100 + s.design.sectionGap + (fields.signature && images.signature ? Math.min(s.signatureSize?.height ?? 35, 96) : 0)
    + (fields.stamp && images.stamp ? Math.min(s.stampSize?.height ?? 53, 96) : 0)
    + (terms ? 14 : 0) + (bankDetails ? 14 : 0)
    + (advocate(s) && issuer.signOffText ? bodyLine(s) : 0)
    + (issuer.signOffText ? Math.max(0,wrapLines(issuer.signOffText,65).length-1)*14 : 0)
    + (fields.stamp && !images.stamp ? stampLines(s).reduce((sum,line)=>sum+wrapLines(line,45).length*10,0) : 0)
    + [notes, terms, bankDetails]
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
  const {total,words} = billTotal(s);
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
  const stampText = stampLines(s);
  const {notes,terms,bankDetails} = footerCopy(s);
  const summary = totals(s.lineItems);
  const showStamp = fields.stamp && !!(images.stamp || stampText.length);
  const visibleClosing = {signOff:!!issuer.signOffText,signatory:!!issuerName(s),designation:!!issuer.designation,
    signature:!!(fields.signature&&images.signature),stamp:showStamp};
  const closingStartsWithText = layoutOrder(s,'closing').find(key=>visibleClosing[key as keyof typeof visibleClosing])==='signOff';
  const visibleFooter = {notes:!!notes,terms:!!terms,bank:!!bankDetails,closing:true};
  const footerOrder = layoutOrder(s,'footer').filter(key=>visibleFooter[key as keyof typeof visibleFooter]);
  const closingIndex = footerOrder.indexOf('closing');
  const useLineGap = advocate(s) && closingStartsWithText;
  const sectionEnd = (block: 'notes' | 'terms' | 'bank') => useLineGap && footerOrder[closingIndex-1]===block ? 0 : 5;
  const closing = <View>{blocks(s,'closing',{
    signOff:!!issuer.signOffText&&<Text style={{marginTop:advocate(s)?bodyLine(s):0,marginBottom:7,textAlign:blockAlignment(s,'signOff')}}>{issuer.signOffText}</Text>,
    signatory:!!issuerName(s)&&<Text style={{...bold,textAlign:blockAlignment(s,'signatory')}}>{issuerName(s)}</Text>,
    designation:!!issuer.designation&&<Text style={{textAlign:blockAlignment(s,'designation')}}>{role(issuer.designation)}</Text>,
    signature:!!(fields.signature&&images.signature)&&<Image src={images.signature!} style={{objectFit:'contain',
      alignSelf:align(blockAlignment(s,'signature')??'left'),width:Math.min(signature.width,220),height:Math.min(signature.height,96),marginTop:4}} />,
    stamp:fields.stamp&&(images.stamp?<Image src={images.stamp} style={{objectFit:'contain',
      alignSelf:align(blockAlignment(s,'stamp')??'left'),width:Math.min(stamp.width,220),height:Math.min(stamp.height,96),marginTop:5}} />
      :stampText.length>0&&<View style={{alignSelf:align(blockAlignment(s,'stamp')??'left'),maxWidth:248,borderWidth:1,padding:6,fontSize:8,marginTop:5}}>
        {stampText.map((line,i)=><Text key={i}>{line}</Text>)}
      </View>),
  })}</View>;
  return <View style={{marginTop:useLineGap&&closingIndex===0?0:s.design.sectionGap}}>
    {!advocate(s)&&!summary.missing&&s.lineItems.length>0&&(summary.tax||summary.discount||s.template==='detailed-ledger')?
      <Text style={{textAlign:'right',marginBottom:8}}>
        {metadata.currency} / Subtotal {decimalAmount(summary.subtotal)} / Discount {decimalAmount(summary.discount)} / Tax {decimalAmount(summary.tax)}
      </Text>:null}
    {blocks(s,'footer',{
      notes:!!notes&&<Text style={{marginBottom:sectionEnd('notes'),textAlign:blockAlignment(s,'notes')}}>{notes}</Text>,
      terms:!!terms&&<View style={{marginBottom:sectionEnd('terms'),textAlign:blockAlignment(s,'terms')}}>
        <Text style={bold} minPresenceAhead={14}>Terms:</Text><Text>{terms}</Text>
      </View>,
      bank:!!bankDetails&&<View style={{marginBottom:sectionEnd('bank'),textAlign:blockAlignment(s,'bank')}}>
        <Text style={bold} minPresenceAhead={14}>Bank Details:</Text><Text>{bankDetails}</Text>
      </View>,
      closing,
    })}
  </View>;
}

export function InvoicePdf({ snapshot: s, images }: { snapshot: Snapshot; images: BrandingImages }) {
  const profile = profiles[s.template], columns = columnsFor(s), pages = paginate(s, rowFragments(s, columns), images);
  return <Document title={number(s) || profile.title} author={issuerName(s) || 'NyayDesk'}>
    {pages.map((rows, i) => <Page key={i} size={s.design.pageSize} style={{
      paddingTop: s.design.margins.top, paddingBottom: s.design.margins.bottom,
      paddingLeft: s.design.margins.left, paddingRight: s.design.margins.right, color: s.design.ink,
      fontFamily: isExtendedFont(s.design.font) ? [s.design.font,'Noto Sans Extended'] : s.design.font, fontSize: adjustedSize(s, profile.size), lineHeight: bodyLineHeight,
    }}>
      {i === 0 ? <DocumentHeader s={s} images={images} />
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
