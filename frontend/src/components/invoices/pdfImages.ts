import { getDocument, GlobalWorkerOptions, ImageKind, OPS } from 'pdfjs-dist';

GlobalWorkerOptions.workerSrc = (process.env.PUBLIC_URL || '') + '/pdf.worker.min.mjs';
export type ExtractedImage = { id: string; file: File; page: number };
type PdfImage = { width: number; height: number; bitmap?: ImageBitmap; data?: Uint8Array | Uint8ClampedArray; kind?: number; mask?: boolean };
const maxPixels = 6_000_000;

async function imageFile(image: PdfImage, page: number, index: number): Promise<File> {
  if (!(image.width > 0 && image.height > 0) || image.width * image.height > maxPixels) {
    throw new Error('An embedded image exceeds the supported size. Upload a smaller branding image separately.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = image.height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image extraction is unavailable in this browser.');
    if (image.bitmap) context.drawImage(image.bitmap, 0, 0);
    else if (image.data) {
      const rgba = context.createImageData(image.width, image.height);
      const data = image.data;
      for (let pixel = 0; pixel < image.width * image.height; pixel++) {
        const offset = pixel * 4;
        if (image.kind === ImageKind.RGBA_32BPP) {
          rgba.data.set(data.subarray(offset, offset + 4), offset);
        } else if (image.kind === ImageKind.RGB_24BPP) {
          rgba.data[offset] = data[pixel * 3]; rgba.data[offset + 1] = data[pixel * 3 + 1]; rgba.data[offset + 2] = data[pixel * 3 + 2]; rgba.data[offset + 3] = 255;
        } else if (image.kind === ImageKind.GRAYSCALE_1BPP) {
          const row = Math.floor(pixel / image.width), column = pixel % image.width;
          const value = data[row * Math.ceil(image.width / 8) + (column >> 3)] & (128 >> (column % 8)) ? 255 : 0;
          rgba.data[offset] = rgba.data[offset + 1] = rgba.data[offset + 2] = image.mask ? 0 : value; rgba.data[offset + 3] = image.mask ? 255 - value : 255;
        } else throw new Error('This embedded image format is unsupported. Upload it as a PNG or JPEG.');
      }
      context.putImageData(rgba, 0, 0);
    } else throw new Error('The embedded image could not be decoded.');
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not prepare the extracted image.')), 'image/png'));
    if (blob.size > 2 * 1024 * 1024) throw new Error('An extracted image exceeds 2 MiB. Upload a smaller branding image separately.');
    return new File([blob], `pdf-page-${page}-image-${index}.png`, { type: 'image/png' });
  } finally { canvas.width = canvas.height = 0; }
}

export async function extractPdfImages(file: File): Promise<{ images: ExtractedImage[]; warnings: string[] }> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: true, maxImageSize: maxPixels });
  const images: ExtractedImage[] = [], warnings: string[] = [];
  const hashes = new Set<string>();
  let totalBytes = 0;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 35) throw new Error('Image extraction supports up to 35 PDF pages.');
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      try {
        const operators = await page.getOperatorList();
        const seen = new Set<unknown>();
        for (let index = 0; index < operators.fnArray.length; index++) {
          const operation = operators.fnArray[index], args = operators.argsArray[index];
          const external = operation === OPS.paintImageXObject || operation === OPS.paintImageXObjectRepeat;
          const mask = operation === OPS.paintImageMaskXObject || operation === OPS.paintImageMaskXObjectRepeat;
          const inline = operation === OPS.paintInlineImageXObject || operation === OPS.paintInlineImageXObjectGroup;
          if ((!external && !inline && !mask) || seen.has(args[0])) continue;
          seen.add(args[0]);
          if (images.length >= 12) { warnings.push('Showing the first 12 unique embedded images.'); return { images, warnings }; }
          try {
            const image = external ? await new Promise<PdfImage>((resolve, reject) => {
              const timer = window.setTimeout(() => reject(new Error('An embedded image took too long to decode.')), 5000);
              const objects = String(args[0]).startsWith('g_') ? page.commonObjs : page.objs;
              objects.get(args[0], (value: PdfImage) => { window.clearTimeout(timer); resolve(value); });
            }) : args[0] as PdfImage;
            const extracted = await imageFile(mask ? { ...image, mask: true, kind: ImageKind.GRAYSCALE_1BPP } : image, number, index + 1);
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await extracted.arrayBuffer()));
            const hash = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
            if (hashes.has(hash)) continue;
            if (totalBytes + extracted.size > 8 * 1024 * 1024) { warnings.push('Additional images exceed the combined image review limit.'); return { images, warnings }; }
            hashes.add(hash); totalBytes += extracted.size;
            images.push({ id: hash, file: extracted, page: number });
          } catch (error) { warnings.push(error instanceof Error ? error.message : 'An embedded image could not be extracted.'); }
        }
      } finally { page.cleanup(); }
    }
    if (!images.length) warnings.push('No separate embedded images were found. Vector artwork and images merged into a page need to be captured from the PDF or uploaded separately.');
    return { images, warnings: [...new Set(warnings)] };
  } finally { await task.destroy(); }
}
