import { useEffect, useRef, useState } from 'react';

export function PdfPreview({ file, count, label = 'Preview PDF' }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [image, setImage] = useState(null);
  const [status, setStatus] = useState('');
  const controller = useRef(null);

  useEffect(() => {
    setPage(0);
    setZoom(1);
  }, [file]);

  useEffect(() => {
    if (!open || page >= count) return;
    const request = new AbortController();
    controller.current = request;
    let url;
    setImage(null);
    setStatus('Loading page…');
    async function render() {
      try {
        const { withRenderedPdf, renderPage } = await import('../services/pdfRender.js');
        const result = await withRenderedPdf(file, request.signal, (document) =>
          renderPage(document, page, { dpi: 84 * zoom, signal: request.signal }));
        if (request.signal.aborted) return;
        url = URL.createObjectURL(result.blob);
        setImage({ url, file, page, zoom });
        setStatus('');
      } catch (error) {
        if (!request.signal.aborted) setStatus(error.message);
      }
    }
    render();
    return () => { request.abort(); if (url) URL.revokeObjectURL(url); };
  }, [open, file, page, count, zoom]);

  const displayed = image?.file === file && image.page === page && image.zoom === zoom;
  return <div className="min-w-0 space-y-2">
    <button type="button" className="secondary w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? 'Close preview' : label}
    </button>
    {open && <>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className="secondary" disabled={page <= 0} onClick={() => setPage(page - 1)} aria-label="Previous page">←</button>
        <span className="muted" aria-live="polite">{page + 1} of {count}</span>
        <button type="button" className="secondary" disabled={page >= count - 1} onClick={() => setPage(page + 1)} aria-label="Next page">→</button>
        <button type="button" className="secondary" disabled={zoom <= 1} onClick={() => setZoom(zoom - .5)} aria-label="Zoom out">−</button>
        <button type="button" className="secondary" disabled={zoom >= 2.5} onClick={() => setZoom(zoom + .5)} aria-label="Zoom in">+</button>
        {zoom > 1 && <button type="button" className="secondary" onClick={() => setZoom(1)}>Fit to width</button>}
      </div>
      {status && <p className="muted" role="status">{status}</p>}
      {displayed && <>
        <div className="max-h-[65vh] overflow-auto rounded-md bg-slate-100">
          <img src={image.url} alt={'PDF page ' + (page + 1)} className="block max-w-none"
            style={{ width: (zoom * 100) + '%' }} />
        </div>
        <a className="secondary w-full" href={image.url} target="_blank" rel="noreferrer">Open page in a new tab</a>
      </>}
    </>}
  </div>;
}

export function ImageThumbnail({ file }) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImage({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return image?.file === file && <img className="h-14 max-w-full object-contain" loading="lazy" alt="" src={image.url} />;
}

let thumbnailQueue = Promise.resolve();
export function PdfThumbnail({ file, page, rotation }) {
  const box = useRef(null);
  const [image, setImage] = useState(null);
  useEffect(() => {
    if (!file) return;
    const request = new AbortController();
    let url;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      thumbnailQueue = thumbnailQueue.catch(() => {}).then(async () => {
        if (request.signal.aborted) return;
        const { withRenderedPdf, renderPage } = await import('../services/pdfRender.js');
        const result = await withRenderedPdf(file, request.signal, (document) =>
          renderPage(document, page, { dpi: 20, signal: request.signal }));
        if (request.signal.aborted) return;
        url = URL.createObjectURL(result.blob);
        setImage({ file, page, url });
      }).catch(() => {});
    });
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      request.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, page]);
  return <div ref={box} className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-md bg-white">
    {image?.file === file && image.page === page && <img src={image.url} alt="" className="max-h-14 max-w-14 object-contain"
      style={{ transform: 'rotate(' + (rotation || 0) + 'deg)' }} />}
  </div>;
}
