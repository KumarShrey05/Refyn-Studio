import { imageLimits } from './constraints.js';

export const outputFormats = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};
const { bytes: maxBytes, pixels: maxPixels, edge: maxEdge } = imageLimits;

function assertDimensions(width, height) {
  if (width < 1 || height < 1 || width > maxEdge || height > maxEdge || width * height > maxPixels) {
    throw new Error('Images must be within 8,192 pixels per side and 24 megapixels.');
  }
}

export async function inspectFile(file) {
  const metadata = { name: file.name, size: file.size, type: file.type };
  if (file.size > maxBytes) return { ...metadata, issue: 'Image inspection is limited to 32 MiB.' };
  if (!file.type.startsWith('image/') && !/\.(jpe?g|jfif|png|webp|gif|bmp|avif|ico|svg)$/i.test(file.name)) {
    return metadata;
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    return { ...metadata, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    return { ...metadata, issue: 'Chrome could not read this image.' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function outputDimensions(original, widthText, heightText) {
  const { width, height } = original;
  const targetWidth = widthText === '' ? null : Number(widthText);
  const targetHeight = heightText === '' ? null : Number(heightText);
  const finalWidth = targetWidth ?? (targetHeight === null ? width : Math.max(1, Math.round(width * targetHeight / height)));
  const finalHeight = targetHeight ?? (targetWidth === null ? height : Math.max(1, Math.round(height * targetWidth / width)));
  if (![finalWidth, finalHeight].every(Number.isInteger)) throw new Error('Enter whole-pixel dimensions.');
  assertDimensions(finalWidth, finalHeight);
  return { width: finalWidth, height: finalHeight };
}

export function resizeLayout(source, target, method = 'fit') {
  if (method === 'stretch') return { x: 0, y: 0, width: target.width, height: target.height };
  const scale = Math.min(target.width / source.width, target.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;
  return { x: (target.width - width) / 2, y: (target.height - height) / 2, width, height };
}

async function encode(canvas, type, { minBytes, maxBytes }, checkCurrent) {
  const sample = async (quality) => {
    checkCurrent?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob || blob.type !== type) throw new Error('Chrome could not encode the selected format.');
    return blob;
  };
  const lower = minBytes ?? 0;
  const upper = maxBytes ?? Infinity;
  let best = { blob: await sample(1), quality: 1 };
  const distance = (size) => Math.max(lower - size, size - upper, 0);
  if (!distance(best.blob.size) || type === 'image/png' || (best.blob.size < lower && !checkCurrent)) {
    return { ...best, reached: !distance(best.blob.size) };
  }

  // Encoder sizes can be non-monotonic. Sample coarse points and then
  // refine the upper byte boundary with a fixed number of encodes.
  let low = 0;
  let high = 1;
  const samples = checkCurrent ? [0, 0.25, 0.5, 0.75, 0.9] : [0];
  for (let step = 0; step < 11; step++) {
    const quality = samples[step] ?? (low + high) / 2;
    const blob = await sample(quality);
    const gap = distance(blob.size);
    if (gap < distance(best.blob.size) || (gap === distance(best.blob.size) && quality > best.quality)) {
      best = { blob, quality };
    }
    if (blob.size <= upper) low = Math.max(low, quality);
    else if (quality > low) high = Math.min(high, quality);
    if (!checkCurrent && quality === 0 && blob.size > upper) break;
  }
  return { ...best, reached: !distance(best.blob.size) };
}

export async function processImage(file, original, { type, width, height, method = 'fit', background = 'transparent', forbidPadding = false, limits, checkCurrent }) {
  if (!Object.hasOwn(outputFormats, type)) throw new Error('Select a supported output format.');
  if (file.size > maxBytes || !original.width || !original.height) throw new Error('Choose a readable image within 32 MiB.');
  assertDimensions(original.width, original.height);
  const dimensions = outputDimensions(original, width, height);
  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext('2d', { alpha: type !== 'image/jpeg' });
  if (!context) throw new Error('Chrome could not allocate the image canvas.');
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const layout = resizeLayout(bitmap, dimensions, method);
      if (forbidPadding && (layout.x > 0.001 || layout.y > 0.001)) {
        throw new Error('The field instructions prohibit padding. Review the resize options.');
      }
      if (type === 'image/jpeg' || background === 'white') {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, layout.x, layout.y, layout.width, layout.height);
    } finally {
      bitmap.close();
    }
    const { blob, quality, reached } = await encode(canvas, type, limits, checkCurrent);
    const name = (file.name.replace(/\.[^.]+$/, '') || 'image') + '-refyn-studio.' + outputFormats[type];
    return { ...dimensions, name, type, size: blob.size, blob, quality, reached };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
