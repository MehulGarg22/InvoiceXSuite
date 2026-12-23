import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import { newRecipient, missing, parseAddress, tableHeading, toMarker, type Recipient, type Region, type SourcePage } from './model';
import { openPdf } from './pdfSource';
import { directoryText, readDirectory, type DirectoryCells, type PositionedText } from './directory';

type Positioned = PositionedText;
type Candidate = { raw: string; region: Region; cells?: DirectoryCells };
type PageReading = { candidates:Candidate[]; directory:boolean };
const fullPage: Region = {x:0,y:0,width:1,height:1};

export async function fileKind(file: Blob) {
  if (!file.size || file.size > 16 * 1024 * 1024) throw new Error('Choose a file between 1 byte and 16 MiB.');
  const bytes = new Uint8Array(await file.slice(0,1024).arrayBuffer());
  const header = new TextDecoder('latin1').decode(bytes);
  if (header.startsWith('%PDF-')) return 'pdf';
  if ((bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (bytes[0] === 137 && header.slice(1,8) === 'PNG\r\n\x1a\n')
    || (header.startsWith('RIFF') && header.slice(8,12) === 'WEBP')) return 'image';
  throw new Error('Choose a genuine JPG, PNG, WebP or PDF.');
}

function canvas(width: number, height: number) {
  const image = document.createElement('canvas');
  image.width = width; image.height = height;
  const context = image.getContext('2d', {willReadFrequently:true});
  if (!context) throw new Error('This browser could not open a drawing surface.');
  context.fillStyle = '#fff'; context.fillRect(0,0,width,height);
  return {image,context};
}
function resize(original: HTMLCanvasElement, limit: number) {
  const scale = Math.min(1,limit / Math.max(original.width,original.height));
  const {image,context} = canvas(Math.round(original.width*scale),Math.round(original.height*scale));
  context.drawImage(original,0,0,image.width,image.height);
  return image;
}
function rotate(original: HTMLCanvasElement, degrees: number) {
  if (!degrees) return original;
  const swap = degrees % 180 !== 0;
  const {image,context} = canvas(swap ? original.height : original.width, swap ? original.width : original.height);
  context.translate(image.width/2,image.height/2); context.rotate(degrees*Math.PI/180);
  context.drawImage(original,-original.width/2,-original.height/2);
  return image;
}
function crop(original: HTMLCanvasElement, region: Region, padding = 0) {
  const width = Math.max(1,Math.round(region.width*original.width));
  const height = Math.max(1,Math.round(region.height*original.height));
  const {image,context} = canvas(width+2*padding,height+2*padding);
  context.drawImage(original,region.x*original.width,region.y*original.height,width,height,padding,padding,width,height);
  return image;
}
function threshold(original: HTMLCanvasElement) {
  const {image,context} = canvas(original.width,original.height);
  context.drawImage(original,0,0);
  const pixels = context.getImageData(0,0,image.width,image.height);
  const luminance = (index: number) => pixels.data[index]*.299 + pixels.data[index+1]*.587 + pixels.data[index+2]*.114;
  let total = 0;
  for (let index=0; index<pixels.data.length; index+=4) total += luminance(index);
  const cutoff = Math.min(210,Math.max(95,total / (pixels.data.length / 4) * .8));
  for (let index=0; index<pixels.data.length; index+=4) {
    const value = luminance(index) < cutoff ? 0 : 255;
    pixels.data[index] = value; pixels.data[index+1] = value; pixels.data[index+2] = value;
  }
  context.putImageData(pixels,0,0);
  return image;
}
function preview(source: HTMLCanvasElement) {
  return new Promise<Blob>((resolve,reject)=>resize(source,1500).toBlob(blob => blob ? resolve(blob) : reject(new Error('Source preview could not be prepared.')), 'image/jpeg',.88));
}
function mapBox(left: number, top: number, right: number, bottom: number, width: number, height: number): Region {
  const x = Math.max(0,left/width), y = Math.max(0,top/height);
  return {x,y,width:Math.max(0,Math.min(1,right/width)-x),height:Math.max(0,Math.min(1,bottom/height)-y)};
}
const topLeft = (a: Positioned,b: Positioned) => a.region.y-b.region.y || a.region.x-b.region.x;
const senderMarker = /^\s*(?:from\s*(?:[:,]|$)|sender\s*[:,]|issuer\b)/i;
const documentHeading = (text:string) => tableHeading.test(text) || /\b(?:document\s*(?:no|type)|posting date|narration)\b.*\b(?:posting date|narration|debit|credit)\b/i.test(text);

function candidateFor(block:Positioned[]):Candidate {
  const x=Math.max(0,Math.min(...block.map(line=>line.region.x))-.008);
  const y=Math.max(0,Math.min(...block.map(line=>line.region.y))-.003);
  const right=Math.min(1,Math.max(...block.map(line=>line.region.x+line.region.width))+.008);
  const bottom=Math.min(1,Math.max(...block.map(line=>line.region.y+line.region.height))+.004);
  return {raw:block.map(line=>line.text).join('\n'),region:{x,y,width:right-x,height:bottom-y}};
}

export function recipientBlocks(lines: Positioned[]): Candidate[] {
  const candidates: Candidate[] = [];
  const ordered = [...lines].sort(topLeft);
  const markers = ordered.filter(line=>toMarker.test(line.text));
  if (markers.some((line,index)=>markers.slice(index+1).some(next=>Math.abs(line.region.y-next.region.y)<.02))) return [];
  let block: Positioned[] | undefined;
  let marker: Positioned | undefined;
  function finish() {
    if (!block?.length || !marker) return;
    candidates.push(candidateFor(block));
  }
  for (const line of ordered) {
    const match = toMarker.exec(line.text);
    if (match) {
      finish(); marker = line; block = [];
      const name = line.text.slice(match[0].length).trim();
      if (name) block.push({...line,text:name});
      continue;
    }
    if (senderMarker.test(line.text) || documentHeading(line.text)) { finish(); block=undefined; continue; }
    if (!block || !marker || /^(?:PAN|GSTIN|Page)\s*[:#.-]?\s*[A-Z0-9]+/i.test(line.text) || /^\d{1,4}$/.test(line.text)) continue;
    const previous = block[block.length-1] ?? marker;
    if (block.length && line.region.y - previous.region.y > Math.max(.04,previous.region.height*3.4)) {
      finish(); block=undefined; continue;
    }
    block.push(line);
  }
  finish();
  return candidates;
}
function pageReading(fragments:Positioned[],lines:Positioned[]):PageReading {
  const rows=readDirectory(fragments);
  if(rows!==undefined)return {candidates:rows,directory:true};
  const blocks=recipientBlocks(lines);
  if(blocks.length)return {candidates:blocks,directory:false};
  const ordered=[...lines].filter(line=>line.text.trim()).sort(topLeft);
  const first=ordered[0];
  if(ordered.length<3||ordered.length>9||ordered.some(line=>Math.abs(line.region.x-first.region.x)>.04
    ||senderMarker.test(line.text)||toMarker.test(line.text)||documentHeading(line.text)||/^(?:gstin|pan|invoice|statement)\b/i.test(line.text))) {
    return {candidates:[],directory:false};
  }
  const plain=candidateFor(ordered);
  const address=parseAddress(plain.raw);
  const pins=plain.raw.match(/\b[1-9]\d{5}\s*$/gm);
  const complete=!missing(address).length&&!!address.city&&!!address.street&&pins?.length===1;
  return {candidates:complete?[plain]:[],directory:false};
}
function cleanCropText(value: string) {
  return value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
    .map((line,index)=>index === 0 ? line.replace(toMarker,'') : line).filter(Boolean).join('\n');
}
export class EnvelopeReader {
  private worker?: Promise<Worker>;
  constructor(private signal: AbortSignal) {}
  async close() {
    if (this.worker) await this.worker.then(worker=>worker.terminate(),()=>undefined);
  }
  private async recognize(image: HTMLCanvasElement, mode: PSM) {
    this.signal.throwIfAborted();
    const root = (process.env.PUBLIC_URL || '') + '/envelope-ocr';
    this.worker ??= createWorker('eng', OEM.LSTM_ONLY, {
      workerPath:root+'/worker.min.js', corePath:root, langPath:root,
      workerBlobURL:false, cacheMethod:'none',
    }, {load_system_dawg:'0',load_freq_dawg:'0',load_punc_dawg:'0'});
    const worker = await this.worker;
    this.signal.throwIfAborted();
    await worker.setParameters({tessedit_pageseg_mode:mode});
    const abort = this.signal;
    abort.throwIfAborted();
    const result = await new Promise<Awaited<ReturnType<Worker['recognize']>>>((resolve,reject)=>{
      const cancel = () => reject(abort.reason);
      abort.addEventListener('abort',cancel,{once:true});
      void worker.recognize(image, {}, {blocks:true,text:true}).then(resolve,reject)
        .finally(()=>abort.removeEventListener('abort',cancel));
    });
    return result.data;
  }
  private async scanned(image: HTMLCanvasElement,mode:PSM) {
    const read = await this.recognize(image,mode);
    const lines=(read.blocks ?? []).flatMap(block=>block.paragraphs.flatMap(para=>para.lines));
    const position=({text,bbox}: {text:string;bbox:{x0:number;y0:number;x1:number;y1:number}}):Positioned=>({
      text:text.trim(),region:mapBox(bbox.x0,bbox.y0,bbox.x1,bbox.y1,image.width,image.height),
    });
    return pageReading(lines.flatMap(line=>line.words.map(position)),lines.map(position));
  }
  private async readPage(original: HTMLCanvasElement, number: number, positioned:PageReading, retry?: SourcePage): Promise<SourcePage> {
    const rotations = retry ? [retry.rotation ?? 0] : [0,90,180,270];
    let image = original, rotation = rotations[0], {candidates,directory} = positioned;
    if (retry?.selection) {
      image=rotate(original,rotation);
      const region=retry.selection;
      const primary=await this.recognize(crop(image,region),PSM.SINGLE_BLOCK);
      candidates=[{raw:cleanCropText(primary.text),region}];
    } else if (!candidates.length || rotation) {
      let best=directory?1:-1;
      for (const degrees of rotations) {
        const oriented=rotate(original,degrees);
        const first=await this.scanned(oriented,PSM.AUTO);
        const reading=!first.candidates.length&&(first.directory||positioned.directory)
          ? await this.scanned(oriented,PSM.SPARSE_TEXT) : first;
        const found=reading.candidates;
        if(positioned.directory&&!reading.directory)continue;
        const score=found.reduce((sum,item)=>sum+1+(4-missing(parseAddress(item.raw)).length)*2,(first.directory||reading.directory)?1:0);
        if(score>best){best=score; image=oriented; rotation=degrees; candidates=found; directory=first.directory||reading.directory;}
        if(found.length&&(reading.directory||found.every(item=>!missing(parseAddress(item.raw)).length)))break;
      }
    }
    const recipients: Recipient[] = [];
    for (const candidate of candidates) {
      const reread = async (region?:Region) => region
        ? (await this.recognize(threshold(crop(image,region,12)),PSM.SINGLE_BLOCK)).text.trim()
        : '';
      const cells = candidate.cells;
      const second = cells ? directoryText(await reread(cells.name),await reread(cells.address),await reread(cells.phones),{
        city:await reread(cells.city),district:await reread(cells.district),state:await reread(cells.state),pin:await reread(cells.pin),
      }) : cleanCropText(await reread(candidate.region));
      recipients.push(newRecipient(candidate.raw,second,candidate.region));
    }
    return {number,rotation,selection:retry?.selection,preview:await preview(image),recipients,excluded:false,
      issue:!recipients.length ? directory
        ? 'The directory headings were found, but the rows could not be separated safely. Enter the recipients manually.'
        : 'No clear address block or directory table. Enter the address manually.' : undefined};
  }
  async read(file: File, acceptPage: (page: SourcePage,total: number)=>void, retry?: SourcePage) {
    const kind = await fileKind(file);
    if (kind === 'image') {
      this.signal.throwIfAborted();
      const bitmap = await createImageBitmap(file,{imageOrientation:'from-image'});
      try {
        if (bitmap.width*bitmap.height > 60_000_000) throw new Error('This image exceeds 60 megapixels.');
        const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
        const {image,context}=canvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
        context.drawImage(bitmap,0,0,image.width,image.height);
        acceptPage(await this.readPage(image,1,{candidates:[],directory:false},retry),1);
      } finally { bitmap.close(); }
      return;
    }
    const pdf=await openPdf(new Uint8Array(await file.arrayBuffer()));
    try {
      if (pdf.numPages > 40) throw new Error('Split PDFs longer than 40 pages into smaller files.');
      for (let number=retry?.number ?? 1; number <= (retry?.number ?? pdf.numPages); number++) {
        this.signal.throwIfAborted();
        const page=await pdf.getPage(number);
        const base=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:2400/Math.max(base.width,base.height)});
        const {image,context}=canvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
        await page.render({canvasContext:context,viewport}).promise;
        const groups: Positioned[] = [], fragments: Positioned[] = [];
        if (!retry?.selection && !retry?.rotation) {
          const content=await page.getTextContent({disableNormalization:true});
          for (const item of content.items) {
            if (!('str' in item) || !item.str.trim()) continue;
            const [x,y]=viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
            const height=item.height*viewport.scale;
            const region=mapBox(x,y-height,x+item.width*viewport.scale,y+height*.2,image.width,image.height);
            fragments.push({text:item.str.trim(),region:{...region}});
            const previous=groups.find(group=>Math.abs(group.region.y+group.region.height-(region.y+region.height)) < .003
              && region.x>=group.region.x && region.x-(group.region.x+group.region.width)<.02);
            if (previous) { previous.text += ' '+item.str; previous.region.width=region.x+region.width-previous.region.x; }
            else groups.push({text:item.str.trim(),region});
          }
        }
        acceptPage(await this.readPage(image,number,pageReading(fragments,groups),retry),pdf.numPages);
        page.cleanup();
      }
    } finally { await pdf.destroy(); }
  }
}

export { fullPage };
