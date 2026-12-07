import { useEffect, useRef, useState } from 'react';
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import { errorText } from '../../services/api';
import type { ExtractedImage } from './pdfImages';
import { Notice } from './Controls';

type Region = { left: number; top: number; width: number; height: number };
const clamp = (value: number, max = 100) => Math.max(0, Math.min(max, value));

export function PdfRegionPicker({ file, disabled, capture }: { file: File; disabled: boolean; capture: (image: ExtractedImage) => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [region, setRegion] = useState<Region>({ left: 10, top: 10, width: 35, height: 20 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const task = file.arrayBuffer().then(data => getDocument({ data: new Uint8Array(data), isEvalSupported: false, useSystemFonts: true }));
    void task.then(async loader => {
      const document = await loader.promise;
      if (document.numPages > 35) throw new Error('Select a PDF with 35 pages or fewer.');
      if (active) setPdf(document);
    }).catch(error => { if (active) setFailure(errorText(error)); });
    return () => { active = false; void task.then(loader => loader.destroy()); };
  }, [file]);
  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let cancel: (() => void) | undefined;
    setReady(false); setFailure('');
    void pdf.getPage(page).then(async value => {
      if (!active || !canvas.current) return;
      const base = value.getViewport({ scale: 1 });
      const viewport = value.getViewport({ scale: Math.min(2, 1000 / base.width, Math.sqrt(6_000_000 / (base.width * base.height))) });
      const element = canvas.current, context = element.getContext('2d');
      if (!context) throw new Error('PDF capture is unavailable in this browser.');
      element.width = Math.ceil(viewport.width); element.height = Math.ceil(viewport.height);
      const render = value.render({ canvasContext: context, viewport });
      cancel = () => render.cancel();
      await render.promise;
      if (active) setReady(true);
    }).catch(error => { if (active) setFailure(errorText(error)); });
    return () => { active = false; cancel?.(); };
  }, [pdf, page]);

  return <div className="stack">
    <p>Drag around the logo or signature, or adjust the percentage fields. The selected region is captured as an image.</p>
    {pdf && <label>Capture page<select value={page} disabled={disabled || capturing} onChange={event => setPage(Number(event.target.value))}>
      {Array.from({ length: pdf.numPages }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
    </select></label>}
    {!ready && !failure && <p role="status">Preparing page capture…</p>}
    <div className="pdf-capture" onPointerDown={event => {
      if (!ready || disabled || capturing) return;
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      const bounds = event.currentTarget.getBoundingClientRect();
      drag.current = { x: clamp((event.clientX - bounds.left) * 100 / bounds.width), y: clamp((event.clientY - bounds.top) * 100 / bounds.height) };
    }} onPointerMove={event => {
      if (!drag.current) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const x = clamp((event.clientX - bounds.left) * 100 / bounds.width), y = clamp((event.clientY - bounds.top) * 100 / bounds.height);
      setRegion({ left: Math.min(x, drag.current.x), top: Math.min(y, drag.current.y), width: Math.abs(x - drag.current.x), height: Math.abs(y - drag.current.y) });
    }} onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}>
      <canvas ref={canvas} aria-label={'PDF source page ' + page} />
      {ready && <span className="pdf-capture-selection" aria-hidden="true" style={{ left: region.left + '%', top: region.top + '%', width: region.width + '%', height: region.height + '%' }} />}
    </div>
    <div className="field-grid">{(['left', 'top', 'width', 'height'] as const).map(key => <label key={key}>Capture {key} %
      <input type="number" min={0} max={100} step="0.1" disabled={disabled || capturing} value={Math.round(region[key] * 10) / 10}
        onChange={event => setRegion(value => ({ ...value, [key]: clamp(Number(event.target.value)) }))} />
    </label>)}</div>
    <button type="button" disabled={!ready || disabled || capturing || region.width < 1 || region.height < 1 || region.left >= 100 || region.top >= 100}
      onClick={() => {
        const source = canvas.current; if (!source) return;
        setCapturing(true); setFailure('');
        const output = document.createElement('canvas');
        const x = Math.floor(region.left * source.width / 100), y = Math.floor(region.top * source.height / 100);
        output.width = Math.max(1, Math.floor(clamp(region.width, 100 - region.left) * source.width / 100));
        output.height = Math.max(1, Math.floor(clamp(region.height, 100 - region.top) * source.height / 100));
        output.getContext('2d')?.drawImage(source, x, y, output.width, output.height, 0, 0, output.width, output.height);
        output.toBlob(blob => {
          if (!blob || blob.size > 2 * 1024 * 1024) setFailure('Select a smaller region, up to 2 MiB.');
          else capture({ id: crypto.randomUUID(), page, file: new File([blob], 'pdf-page-' + page + '-capture.png', { type: 'image/png' }) });
          output.width = output.height = 0; setCapturing(false);
        }, 'image/png');
      }}>{capturing ? 'Capturing…' : 'Add selected region'}</button>
    <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
  </div>;
}
