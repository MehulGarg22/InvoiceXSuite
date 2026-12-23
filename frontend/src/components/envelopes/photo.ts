import type {Region} from './model';

const fullPhoto:Region={x:0,y:0,width:1,height:1};

export function isPhotoFile(file:File) {
  return file.type.startsWith('image/') || /\.(?:jpe?g|png|webp|hei[cf])$/i.test(file.name);
}

export async function fileKind(file: Blob) {
  if (!file.size || file.size > 16 * 1024 * 1024) throw new Error('Choose a file between 1 byte and 16 MiB.');
  const bytes = new Uint8Array(await file.slice(0,1024).arrayBuffer());
  const header = new TextDecoder('latin1').decode(bytes);
  if (header.startsWith('%PDF-')) return 'pdf';
  if ((bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (bytes[0] === 137 && header.slice(1,8) === 'PNG\r\n\x1a\n')
    || (header.startsWith('RIFF') && header.slice(8,12) === 'WEBP')) return 'image';
  if(header.slice(4,8)==='ftyp') {
    const boxSize=Math.min(bytes.length,new DataView(bytes.buffer).getUint32(0));
    const brands=[header.slice(8,12),...(header.slice(16,boxSize).match(/.{4}/g)??[])];
    if(brands.some(brand=>/^(?:heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)))return 'heif';
  }
  throw new Error('Choose a JPG, PNG, WebP, HEIC or PDF file.');
}

export function imageCanvas(width: number, height: number) {
  const image = document.createElement('canvas');
  image.width = width; image.height = height;
  const context = image.getContext('2d', {willReadFrequently:true});
  if (!context) throw new Error('This browser could not open a drawing surface.');
  context.fillStyle = '#fff'; context.fillRect(0,0,width,height);
  return {image,context};
}

export function assertPhotoDimensions(width:number,height:number) {
  if(!width||!height||width*height>60_000_000)throw new Error('Choose a photo up to 60 megapixels.');
}

function drawPhoto(source:CanvasImageSource,width:number,height:number,region:Region=fullPhoto) {
  assertPhotoDimensions(width,height);
  const left=Math.ceil(width*region.x), top=Math.ceil(height*region.y);
  const cropWidth=Math.min(width,Math.floor(width*(region.x+region.width)))-left;
  const cropHeight=Math.min(height,Math.floor(height*(region.y+region.height)))-top;
  if(cropWidth<1||cropHeight<1)throw new Error('Select a larger area of the photo.');
  const scale=Math.min(1,2400/Math.max(cropWidth,cropHeight));
  const {image,context}=imageCanvas(Math.max(1,Math.round(cropWidth*scale)),Math.max(1,Math.round(cropHeight*scale)));
  context.drawImage(source,left,top,cropWidth,cropHeight,0,0,image.width,image.height);
  return image;
}

export async function cropEnvelopePhoto(file:File,source:HTMLImageElement,crop:Region) {
  const image=drawPhoto(source,source.naturalWidth,source.naturalHeight,crop);
  const jpeg=await new Promise<Blob>((resolve,reject)=>image.toBlob(blob=>{
    if(blob)resolve(blob);
    else reject(new Error('The cropped photo could not be prepared.'));
  },'image/jpeg',.95));
  return new File([jpeg],file.name.replace(/\.[^.]+$/,'')+'-cropped.jpg',{type:'image/jpeg',lastModified:file.lastModified});
}

export async function decodePhoto(file:File,heif:boolean) {
  let bitmap:ImageBitmap|undefined;
  try {bitmap=await window.createImageBitmap?.(file,{imageOrientation:'from-image'});}
  catch { /* Some mobile browsers can decode a camera file through Image only. */ }
  if(bitmap){
    try {return drawPhoto(bitmap,bitmap.width,bitmap.height);}
    finally {bitmap.close();}
  }
  const url=URL.createObjectURL(file);
  try {
    const source=new Image();
    await new Promise<void>((resolve,reject)=>{
      source.onload=()=>resolve();
      source.onerror=()=>reject(new Error(heif?'This browser could not open the HEIC photo. Take the photo again as a JPG or enter the address manually.'
        :'The photo could not be opened. Take another photo or enter the address manually.'));
      source.src=url;
    });
    return drawPhoto(source,source.naturalWidth,source.naturalHeight);
  } finally {URL.revokeObjectURL(url);}
}
