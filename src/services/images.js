import { supportsExtension, splitName } from './filenames.js';
import { hasPdfHeader, isPdf } from './pdfFormat.js';
import { drawOrientation, preparationSize } from './imagePreparation.js';
import { imageType } from './preflight.js';
import { normalizeMime } from './validation.js';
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
  if (!file.size) return { ...metadata, issue: 'The selected file is empty.' };
  if (file.size > maxBytes) return { ...metadata, issue: 'File inspection is limited to 32 MiB.' };
  if (isPdf(file) || await hasPdfHeader(file)) {
    try { return await (await import('./pdf.js')).inspectPdf(file); }
    catch (error) { return { ...metadata, issue: error.message }; }
  }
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
    const actualType = await imageType(file);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    let transparent = false;
    if ((actualType || normalizeMime(file.type)) !== 'image/jpeg' && width * height <= maxPixels && width <= maxEdge && height <= maxEdge) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      const strip = 32;
      canvas.height = strip;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) {
        // Scan strips without allocating a second full-size image buffer.
        for (let y = 0; y < height && !transparent; y += strip) {
          const rows = Math.min(strip, height - y);
          context.clearRect(0, 0, width, rows);
          context.drawImage(image, 0, y, width, rows, 0, 0, width, rows);
          const alpha = context.getImageData(0, 0, width, rows).data;
          for (let x = 3; x < alpha.length; x += 4) {
            if (alpha[x] < 255) { transparent = true; break; }
          }
        }
      }
      canvas.width = 0;
    }
    return { ...metadata, type: actualType || metadata.type, width, height, transparent,
      issue: actualType && file.type && normalizeMime(file.type) !== actualType
        ? 'The actual image format differs from the reported type.' : undefined };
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

async function encode(canvas, type, { minBytes, maxBytes }, checkCurrent, minimumQuality) {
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
  let low = minimumQuality;
  let high = 1;
  const samples = [...new Set([minimumQuality, 0.25, 0.5, 0.75, 0.9])].filter((quality) => quality >= minimumQuality);
  for (let step = 0; step < 11; step++) {
    const quality = samples[step] ?? (low + high) / 2;
    const blob = await sample(quality);
    const gap = distance(blob.size);
    if (gap < distance(best.blob.size) || (gap === distance(best.blob.size) && quality > best.quality)) {
      best = { blob, quality };
    }
    if (blob.size <= upper) low = Math.max(low, quality);
    else if (quality > low) high = Math.min(high, quality);
  }
  return { ...best, reached: !distance(best.blob.size) };
}

export function canReuseImage(file, original, { type, dimensions, preparation, background, limits = {} }) {
  return !original.issue && original.type === type && normalizeMime(file.type) === type &&
    supportsExtension(type, splitName(file.name).extension) &&
    !preparation?.crop && !preparation?.rotation &&
    dimensions.width === original.width && dimensions.height === original.height &&
    !(original.transparent && background === 'white') &&
    file.size >= (limits.minBytes ?? 0) && file.size <= (limits.maxBytes ?? Infinity);
}

export async function processImage(file, original, { type, width, height, method = 'fit', background = 'transparent', forbidPadding = false, limits = {}, checkCurrent, preparation, decoded, allowQualityLoss = false }) {
  if (!Object.hasOwn(outputFormats, type)) throw new Error('Select a supported output format.');
  if (file.size > maxBytes || !original.width || !original.height) throw new Error('Choose a readable image within 32 MiB.');
  assertDimensions(original.width, original.height);
  const crop = preparationSize(original, preparation);
  const dimensions = outputDimensions(crop, width, height);
  checkCurrent?.();
  if (canReuseImage(file, original, { type, dimensions, preparation, background, limits })) {
    return { ...original, blob: file, quality: 1, reached: true, preserved: true };
  }
  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext('2d', { alpha: type !== 'image/jpeg' });
  if (!context) throw new Error('Chrome could not allocate the image canvas.');
  try {
    const bitmap = decoded || await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const layout = resizeLayout(crop, dimensions, method);
      if (forbidPadding && (layout.x > 0.001 || layout.y > 0.001)) {
        throw new Error('The field instructions prohibit padding. Review the resize options.');
      }
      if (type === 'image/jpeg' || background === 'white') {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.imageSmoothingQuality = 'high';
      context.beginPath();
      context.rect(layout.x, layout.y, layout.width, layout.height);
      context.clip();
      if (preparation?.crop && (layout.width !== crop.width || layout.height !== crop.height)) {
        // Isolate the selected pixels before interpolation so adjacent source
        // pixels cannot bleed into the resized crop.
        const cropped = document.createElement('canvas');
        cropped.width = crop.width;
        cropped.height = crop.height;
        try {
          const cropContext = cropped.getContext('2d');
          if (!cropContext) throw new Error('Chrome could not allocate the crop canvas.');
          cropContext.translate(-crop.x, -crop.y);
          drawOrientation(cropContext, bitmap, preparation.rotation);
          cropContext.drawImage(bitmap, 0, 0);
          context.drawImage(cropped, layout.x, layout.y, layout.width, layout.height);
        } finally {
          cropped.width = 0;
          cropped.height = 0;
        }
      } else {
        context.translate(layout.x, layout.y);
        context.scale(layout.width / crop.width, layout.height / crop.height);
        context.translate(-crop.x, -crop.y);
        drawOrientation(context, bitmap, preparation?.rotation);
        context.drawImage(bitmap, 0, 0);
      }
    } finally {
      if (!decoded) bitmap.close();
    }
    const { blob, quality, reached } = await encode(canvas, type, limits, checkCurrent, allowQualityLoss ? 0 : 0.55);
    const originalExtension = /\.[^.]+$/.exec(file.name)?.[0] || '';
    const compatible = type === 'image/jpeg' ? /^\.(?:jpe?g|jfif|jpe)$/i.test(originalExtension)
      : originalExtension.toLowerCase() === '.' + outputFormats[type];
    const name = compatible ? file.name : (file.name.replace(/(?<=.)\.[^.]+$/, '') || 'image') + '.' + outputFormats[type];
    const padded = method !== 'stretch' && crop.width * dimensions.height !== crop.height * dimensions.width;
    return { ...dimensions, name, type, size: blob.size, blob, quality, reached,
      flattened: type === 'image/jpeg' && Boolean(original.transparent || padded && background === 'transparent') };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
