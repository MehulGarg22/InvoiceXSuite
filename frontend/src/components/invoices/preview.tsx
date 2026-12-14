import { useTimedMessage } from './useTimedMessage';
import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Minus, Plus } from 'lucide-react';
import { errorText } from '../../services/api';
import { safeUrl, type Snapshot } from '../../models/invoice';
import { Notice } from './Controls';
import { SectionLoading } from './ContentLoading';
import { renderInvoice, type BrandingImages } from './pdf';

GlobalWorkerOptions.workerSrc = (process.env.PUBLIC_URL || '') + '/pdf.worker.min.mjs';

export type Capture = { snapshot: Snapshot; blob: Blob; pageCount: number; blankPages: number[] };
export async function parsePdf(blob: Blob) {
  return getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, useSystemFonts: true }).promise;
}
export async function capturePdf(snapshot: Snapshot, images: BrandingImages = {}): Promise<Capture> {
  const blob = await renderInvoice(snapshot, images);
  const pdf = await parsePdf(blob);
  try {
    const blankPages: number[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      if (!content.items.some(item => 'str' in item && item.str.trim() && !/^\d+\s*\/\s*\d+$/.test(item.str))) blankPages.push(i);
      page.cleanup();
    }
    return { snapshot, blob, pageCount: pdf.numPages, blankPages };
  } finally { await pdf.destroy(); }
}
export function usePreview(snapshot: Snapshot | undefined, images: BrandingImages, ready: boolean) {
  const [shown, setShown] = useState<Capture>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let active = true;
    setError('');
    if (!snapshot || !ready) { setPending(!ready); return; }
    setPending(true);
    const timeout = setTimeout(() => {
      const task = queue.current.catch(() => undefined).then(() => active ? capturePdf(snapshot, images) : undefined);
      queue.current = task;
      void task.then(result => { if (active && result) setShown(result); })
        .catch(reason => { if (active) setError(errorText(reason)); })
        .finally(() => { if (active) setPending(false); });
    }, 250);
    return () => { active = false; clearTimeout(timeout); };
  }, [snapshot, images, ready]);
  return { shown, pending, error };
}

export function PdfViewer({ blob, pending = false, error }: { blob?: Blob; pending?: boolean; error?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [index, setIndex] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<'width' | 'page' | 'manual'>('width');
  const [viewport, setViewport] = useState({ width: 520, height: 680 });
  const [failure, setFailure] = useTimedMessage();
  useEffect(() => {
    setDocument(undefined);
    setFailure('');
    if (!blob) return;
    let cancelled = false;
    let loaded: PDFDocumentProxy | undefined;
    parsePdf(blob).then(pdf => {
      loaded = pdf;
      if (cancelled) { void pdf.destroy(); return; }
      setDocument(pdf);
      setIndex(value => Math.min(value, pdf.numPages));
    }).catch(error => { if (!cancelled) setFailure(errorText(error)); });
    return () => { cancelled = true; if (loaded) void loaded.destroy(); };
  }, [blob]);
  useEffect(() => {
    const element = workspace.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewport({ width: Math.max(100, entry.contentRect.width - 48), height: Math.max(150, entry.contentRect.height - 40) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const surface = canvas.current;
    const layer = textLayer.current;
    const linkLayer = links.current;
    if (!document || !surface || !layer || !linkLayer) return;
    let cancelled = false;
    let draw: RenderTask | undefined;
    let text: TextLayer | undefined;
    document.getPage(index).then(page => {
      if (cancelled) return;
      const original = page.getViewport({ scale: 1 });
      const base = viewport.width / original.width;
      const scale = fit === 'page' ? Math.min(base, viewport.height / original.height) : fit === 'manual' ? zoom : base;
      const pixels = Math.min(devicePixelRatio || 1, 2);
      const pageView = page.getViewport({ scale });
      const context = surface.getContext('2d');
      if (!context) throw new Error('The browser could not create a PDF preview canvas.');
      surface.width = Math.ceil(pageView.width * pixels);
      surface.height = Math.ceil(pageView.height * pixels);
      surface.style.width = pageView.width + 'px';
      surface.style.height = pageView.height + 'px';
      layer.style.setProperty('--scale-factor', String(scale));
      layer.replaceChildren();
      linkLayer.replaceChildren();
      draw = page.render({ canvasContext: context, viewport: pageView, transform: pixels === 1 ? undefined : [pixels, 0, 0, pixels, 0, 0] });
      text = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport: pageView });
      const annotations = page.getAnnotations().then(items => {
        if (cancelled) return;
        for (const item of items) {
          const url: string | undefined = item.url;
          if (!url || (!safeUrl(url) && !/^(?:mailto:|tel:)/.test(url)) || !item.rect) continue;
          const [x, y, right, bottom] = pageView.convertToViewportRectangle(item.rect);
          const anchor = window.document.createElement('a');
          anchor.href = url;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          anchor.setAttribute('aria-label', url);
          Object.assign(anchor.style, {
            left: Math.min(x, right) + 'px', top: Math.min(y, bottom) + 'px',
            width: Math.abs(right - x) + 'px', height: Math.abs(bottom - y) + 'px',
          });
          linkLayer.append(anchor);
        }
      });
      return Promise.all([draw.promise, text.render(), annotations]);
    }).catch(error => {
      if (!cancelled) setFailure(errorText(error));
    });
    return () => { cancelled = true; draw?.cancel(); text?.cancel(); };
  }, [document, index, viewport, fit, zoom]);
  const setScale = (by: number) => {
    setZoom(Math.min(2.5, Math.max(0.35, (fit === 'manual' ? zoom : Math.min(1, viewport.width / 595)) + by)));
    setFit('manual');
  };
  return <section className="viewer" ref={container} aria-label="PDF preview">
    <div className="viewer-bar">
      <div className="viewer-controls">
        <button className="icon" title="Previous page" aria-label="Previous page" disabled={index <= 1} onClick={() => setIndex(index - 1)}><ChevronLeft /></button>
        <span className="page-count" aria-live="polite">{document ? index + ' / ' + document.numPages : '—'}</span>
        <button className="icon" title="Next page" aria-label="Next page" disabled={!document || index >= document.numPages} onClick={() => setIndex(index + 1)}><ChevronRight /></button>
      </div>
      <span className="preview-status" role="status">{pending ? 'Updating preview…' : blob ? 'PDF preview' : 'Preview'}</span>
      <div className="viewer-controls">
        <button className="icon" aria-label="Zoom out" title="Zoom out" onClick={() => setScale(-0.15)}><Minus /></button>
        <select aria-label="Preview zoom" value={fit} onChange={event => setFit(event.target.value as typeof fit)}>
          <option value="width">Fit width</option><option value="page">Fit page</option><option value="manual">{Math.round(zoom * 100)}%</option>
        </select>
        <button className="icon" aria-label="Zoom in" title="Zoom in" onClick={() => setScale(0.15)}><Plus /></button>
        <button className="icon" aria-label="Full screen" title="Full screen" onClick={() => {
          const task = window.document.fullscreenElement ? window.document.exitFullscreen() : container.current?.requestFullscreen();
          void task?.catch(error => setFailure(errorText(error)));
        }}><Expand /></button>
      </div>
    </div>
    {(error || failure) && (
      <Notice message={error || failure} kind="error" onDismiss={failure && !error ? () => setFailure('') : undefined} />
    )}
    <div className="viewer-workspace" ref={workspace} role="region" aria-label="PDF document pages" tabIndex={0}>
      {blob ? <div className="pdf-page"><canvas ref={canvas} aria-label={'Document page ' + index} /><div ref={textLayer} className="textLayer" /><div ref={links} className="pdf-links" /></div>
        : <div className="preview-empty">{error ? 'Correct the design or content to retry.' : <SectionLoading label="Preparing the document…" />}</div>}
    </div>
  </section>;
}
