import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = worker;
const asset = (path) => chrome.runtime.getURL('pdf-assets/' + path + '/');

export async function withRenderedPdf(file, signal, work) {
  signal?.throwIfAborted();
  const data = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const task = getDocument({ data, isEvalSupported: false, useWasm: false, stopAtErrors: true, enableXfa: false,
    useSystemFonts: false, isOffscreenCanvasSupported: false, isImageDecoderSupported: false,
    maxImageSize: 24_000_000, cMapUrl: asset('cmaps'), cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts'), iccUrl: asset('iccs') });
  let destroy;
  const cleanup = () => destroy ||= task.destroy().catch(() => {});
  signal?.addEventListener('abort', cleanup, { once: true });
  try {
    return await work(await task.promise);
  } finally {
    signal?.removeEventListener('abort', cleanup);
    await cleanup();
  }
}

export async function renderPage(pdf, index, { dpi = 144, type = 'image/png', quality = 0.9, signal } = {}) {
  signal?.throwIfAborted();
  const page = await pdf.getPage(index + 1);
  const viewport = page.getViewport({ scale: dpi / 72 });
  const width = Math.ceil(viewport.width), height = Math.ceil(viewport.height);
  if (width > 8192 || height > 8192 || width * height > 24_000_000) {
    throw new Error('This page is too large at that resolution. Choose a smaller DPI.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const render = page.render({ canvasContext: canvas.getContext('2d'), viewport, annotationMode: 0 });
    const cancel = () => render.cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      await render.promise;
      signal?.throwIfAborted();
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob || blob.type !== type) throw new Error('Chrome could not encode the page image.');
    return { blob, width, height, points: [viewport.width * 72 / dpi, viewport.height * 72 / dpi] };
  } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}
