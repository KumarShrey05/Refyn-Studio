import { PDFName, PDFNumber, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

const key = (name) => PDFName.of(name);
const allowed = new Set(['/Type', '/Subtype', '/Width', '/Height', '/ColorSpace', '/BitsPerComponent', '/Filter', '/Length', '/Interpolate']);

export function eligibleJpeg(stream) {
  if (!(stream instanceof PDFRawStream)) return null;
  const { dict } = stream;
  const get = (name) => dict.get(key(name));
  if (String(get('Subtype')) !== '/Image' || String(get('ColorSpace')) !== '/DeviceRGB' ||
      String(get('BitsPerComponent')) !== '8' || dict.keys().some((name) => !allowed.has(String(name)))) return null;
  const filters = String(get('Filter')).replace(/[\[\]]/g, '').trim().split(/\s+/);
  if (filters.at(-1) !== '/DCTDecode' || filters.length > 2 ||
      filters.length === 2 && filters[0] !== '/ASCII85Decode') return null;
  const width = Number(get('Width')), height = Number(get('Height'));
  if (![width, height].every((size) => Number.isInteger(size) && size > 0 && size <= 8192) ||
      width * height > 12_000_000 || stream.contents.length < 16384) return null;
  return { width, height, wrapped: filters.length === 2 };
}

async function encode(stream, { width, height, wrapped }, quality, maximumEdge, signal) {
  let bytes = stream.contents;
  if (wrapped) {
    const wrapper = stream.dict.clone();
    wrapper.set(key('Filter'), key('ASCII85Decode'));
    bytes = decodePDFRawStream(PDFRawStream.of(wrapper, bytes)).decode();
  }
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'none' });
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    if (bitmap.width !== width || bitmap.height !== height) return null;
    const scale = Math.min(1, maximumEdge / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!result || result.type !== 'image/jpeg' || result.size >= stream.contents.length) return null;
    const dict = stream.dict.clone();
    dict.set(key('Width'), PDFNumber.of(canvas.width));
    dict.set(key('Height'), PDFNumber.of(canvas.height));
    dict.set(key('Filter'), key('DCTDecode'));
    return PDFRawStream.of(dict, new Uint8Array(await result.arrayBuffer()));
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function optimizePdfImages(document, quality, maximumEdge, signal) {
  let count = 0, pixels = 0;
  for (const [ref, stream] of document.context.enumerateIndirectObjects()) {
    signal.throwIfAborted();
    const geometry = eligibleJpeg(stream);
    if (!geometry || pixels + geometry.width * geometry.height > 40_000_000) continue;
    pixels += geometry.width * geometry.height;
    try {
      const optimized = await encode(stream, geometry, quality, maximumEdge, signal);
      signal.throwIfAborted();
      if (optimized) { document.context.assign(ref, optimized); count++; }
    } catch {
      signal.throwIfAborted();
      // The original stream remains available for unsupported JPEG data.
    }
    if (count >= 24) break;
  }
  return count;
}
