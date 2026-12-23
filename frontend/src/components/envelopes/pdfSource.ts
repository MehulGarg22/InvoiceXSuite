import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';

export function openPdf(data: Uint8Array) {
  GlobalWorkerOptions.workerSrc = (process.env.PUBLIC_URL || '') + '/pdf.worker.min.mjs';
  return getDocument({data, isEvalSupported:false, useSystemFonts:true}).promise;
}
