import { PDFDocument, PrintScaling, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { normalize, phoneList, PRINT_TEXT_SIZES, type Address, type LabelLayout, type LabelPaperSize, type Recipient } from './model';

const mm = (value: number) => value * 72 / 25.4;
const paperSizes = {
  a4: { width: mm(297), height: mm(210) },
  'envelope-4x9': { width: 9 * 72, height: 4 * 72 },
} satisfies Record<LabelPaperSize, {width: number; height: number}>;
type Line = { text: string; x: number; y: number; size: number; bold: boolean };

export const LABEL_ROWS = [1, 2, 3, 4];
export const LABEL_COLUMNS = [1, 2, 3];
export const DEFAULT_PRINT_TEXT_SIZE=12;
export const DEFAULT_LABEL_LAYOUT: LabelLayout = {rows:3,columns:2};
export const DEFAULT_ENVELOPE_LAYOUT: LabelLayout = {...DEFAULT_LABEL_LAYOUT,paperSize:'envelope-4x9'};

export function sheetCount(copies: number, {rows,columns,paperSize} = DEFAULT_LABEL_LAYOUT) {
  return paperSize==='envelope-4x9' ? copies : Math.ceil(copies / (rows * columns));
}

function layoutLines(parts: {text: string; bold?: boolean; size: number; tokens?: string[]}[], regular: PDFFont, bold: PDFFont, width: number) {
  return parts.flatMap(part => {
    const text = part.text.trim();
    if (!text) return [];
    const font = part.bold ? bold : regular;
    const lines: string[] = [];
    let line = '';
    const tokens = part.tokens ?? text.split(/\s+/);
    for (const token of tokens) {
      if (font.widthOfTextAtSize(token, part.size) > width) throw new Error('A word or number is wider than the label.');
      const next = line ? line + ' ' + token : token;
      if (font.widthOfTextAtSize(next, part.size) <= width) line = next;
      else { lines.push(line); line = token; }
    }
    if (line) lines.push(line);
    return lines.map(text => ({text, bold:!!part.bold, size:part.size}));
  });
}

function addPhoneParts(phones: string, size: number) {
  const values = phoneList(phones);
  const tokens = values.map((phone,index) => (index===0?'Ph. ':'') + phone + (index<values.length-1?',':''));
  return values.length ? [{text:tokens.join(' '),tokens,size}] : [];
}
function cityLine(address: Address) {
  const district = address.district.trim();
  const city = address.city.trim();
  const place = city && district ? city + ' (' + district + ')' : city || district;
  return [place, address.pin.trim()].filter(Boolean).join(' - ');
}
function streetLines(address: Address) {
  const structured = [address.city, address.district, address.state, cityLine(address)].filter(Boolean).map(normalize);
  return address.street.split(/\n/).filter(line => !structured.includes(normalize(line)));
}
export async function makeLabels(sender: Address, entries: Recipient[], {rows:sheetRows,columns:sheetColumns,fontSize=DEFAULT_PRINT_TEXT_SIZE,paperSize='a4'} = DEFAULT_LABEL_LAYOUT) {
  if (!entries.length) throw new Error('Approve at least one recipient.');
  const direct = paperSize==='envelope-4x9';
  const paper = paperSizes[paperSize];
  const rows = direct ? 1 : sheetRows;
  const columns = direct ? 1 : sheetColumns;
  if (!LABEL_ROWS.includes(rows) || !LABEL_COLUMNS.includes(columns)) throw new Error('Choose a valid number of rows and columns.');
  if(!PRINT_TEXT_SIZES.includes(fontSize))throw new Error('Choose a valid print text size.');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Envelope Labels');
  if (direct) pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const perPage = rows * columns;
  const margin = mm(8);
  const labelWidth = (paper.width - 2 * margin) / columns;
  const labelHeight = (paper.height - 2 * margin) / rows;
  const senderWidth = direct ? labelWidth*.37 : Math.min(mm(56), labelWidth*.39);
  const recipientOffset = senderWidth + mm(9);
  const expected: Line[][] = [];
  const senderLeading=fontSize*1.23;
  const recipientLeading=(fontSize+1)*1.23;
  const senderParts = [{text:'From,',size:fontSize,bold:true},{text:sender.name,size:fontSize,bold:true},
    ...streetLines(sender).map(text=>({text,size:fontSize})),
    {text:sender.city.trim() + ' (' + sender.state.trim() + ')',size:fontSize},
    {text:'PIN Code: ' + sender.pin.trim(),size:fontSize}, ...addPhoneParts(sender.phones,fontSize)];
  const widthHelp = direct ? 'Choose a smaller print text size or check the address.' : 'Choose fewer columns, a smaller text size, or check the address.';
  const heightHelp = direct ? 'Reduce the print text size or shorten the address.' : 'Choose fewer rows or columns, or reduce the print text size.';
  let senderLines;
  try { senderLines = layoutLines(senderParts, regular, bold, senderWidth); }
  catch { throw new Error('Sender text contains an unsupported character or a word or number wider than the sender area. ' + widthHelp); }
  if (mm(6) + (senderLines.length - 1) * senderLeading + bold.heightAtSize(fontSize) > labelHeight - mm(4)) {
    throw new Error('The sender address is too tall for this layout. ' + heightHelp);
  }
  for (let offset = 0; offset < entries.length; offset += perPage) {
    const page = pdf.addPage([paper.width,paper.height]);
    const rendered: Line[] = [];
    if (!direct) {
      const guide = { color:rgb(.78,.78,.78), thickness:.5, dashArray:[2,2] };
      for (let column = 0; column <= columns; column++) {
        const x = margin + column * labelWidth;
        page.drawLine({...guide,start:{x,y:margin},end:{x,y:paper.height-margin}});
      }
      for (let row = 0; row <= rows; row++) {
        const y = paper.height - margin - row * labelHeight;
        page.drawLine({...guide,start:{x:margin,y},end:{x:paper.width-margin,y}});
      }
    }
    entries.slice(offset, offset + perPage).forEach((entry,index) => {
      const address = entry.address;
      const left = margin + (index % columns) * labelWidth;
      const top = paper.height - margin - Math.floor(index / columns) * labelHeight;
      const parts = [{text:'To,',size:fontSize,bold:true},{text:address.name,size:fontSize+1,bold:true},
        ...streetLines(address).map(text=>({text,size:fontSize})),{text:cityLine(address),size:fontSize,bold:true},
        {text:address.state,size:fontSize},...addPhoneParts(address.phones,fontSize)];
      let lines;
      try { lines = layoutLines(parts,regular,bold,labelWidth - recipientOffset - mm(5)); }
      catch { throw new Error(address.name + ' has an unsupported character or a word or number wider than the recipient area. ' + widthHelp); }
      if (mm(9) + (lines.length - 1) * recipientLeading + mm(4) > labelHeight) {
        throw new Error(address.name + ' is too tall for this layout. ' + heightHelp);
      }
      const senderTop = direct ? top - mm(6) : top - labelHeight + mm(6) + (senderLines.length - 1) * senderLeading;
      const recipientTop = direct
        ? Math.max(top - labelHeight*.42, top - labelHeight + mm(4) + (lines.length - 1) * recipientLeading)
        : top - mm(9);
      const label = [...lines.map((line,i)=>({...line,x:left+recipientOffset,y:recipientTop-i*recipientLeading})),
        ...senderLines.map((line,i)=>({...line,x:left+mm(5),y:senderTop-i*senderLeading}))];
      for (const line of label) {
        page.drawText(line.text, {x:line.x,y:line.y,size:line.size,font:line.bold ? bold : regular,color:rgb(0,0,0)});
        rendered.push(line);
      }
    });
    expected.push(rendered);
  }
  return { bytes:await pdf.save(), expected };
}

export async function verifyLabels(bytes: Uint8Array, expected: Line[][], paperSize: LabelPaperSize = 'a4') {
  const paper = paperSizes[paperSize];
  const { openPdf } = await import('./pdfSource');
  const document = await openPdf(bytes.slice());
  try {
    if (document.numPages !== expected.length) throw new Error('PDF sheet count did not match the approved batch.');
    for (let index = 0; index < expected.length; index++) {
      const page = await document.getPage(index + 1);
      if (Math.abs(page.view[2] - paper.width) > .1 || Math.abs(page.view[3] - paper.height) > .1) {
        throw new Error('PDF page size did not match the selected print format.');
      }
      const text = await page.getTextContent({disableNormalization:true});
      const actual = text.items.flatMap(item => 'str' in item && item.str.trim() ? [item] : []);
      const lines = expected[index];
      if (actual.length !== lines.length || lines.some(line => !actual.some(item =>
        Math.abs(item.transform[4] - line.x) < .25 && Math.abs(item.transform[5] - line.y) < .25
        && item.str.replace(/\s+/g,' ').trim() === line.text.replace(/\s+/g,' ').trim()
        && item.transform[4] + item.width <= paper.width - mm(8) + .25))) {
        throw new Error('PDF text or positioning did not match the approved labels on sheet ' + (index + 1) + '.');
      }
    }
  } finally { await document.destroy(); }
}
