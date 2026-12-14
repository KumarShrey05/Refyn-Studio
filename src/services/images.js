export const outputFormats = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};
const maxBytes = 32 * 1024 ** 2;
const maxPixels = 24_000_000;
const maxEdge = 8192;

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

export function outputDimensions(original, widthText, heightText, preserve) {
  const { width, height } = original;
  const targetWidth = widthText === '' ? null : Number(widthText);
  const targetHeight = heightText === '' ? null : Number(heightText);
  for (const target of [targetWidth, targetHeight]) {
    if (target !== null && (!Number.isInteger(target) || target < 1 || target > maxEdge)) {
      throw new Error('Enter whole dimensions between 1 and 8,192 pixels.');
    }
  }
  let finalWidth = targetWidth ?? width;
  let finalHeight = targetHeight ?? height;
  if (preserve && (targetWidth || targetHeight)) {
    // With two values, fit inside the box. With one, derive the other edge.
    const scale = Math.min(targetWidth ? targetWidth / width : Infinity, targetHeight ? targetHeight / height : Infinity);
    finalWidth = Math.max(1, Math.round(width * scale));
    finalHeight = Math.max(1, Math.round(height * scale));
  }
  assertDimensions(finalWidth, finalHeight);
  return { width: finalWidth, height: finalHeight };
}

async function encode(canvas, type, { minBytes, maxBytes }) {
  const sample = async (quality) => {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob || blob.type !== type) throw new Error('Chrome could not encode the selected format.');
    return blob;
  };
  const lower = minBytes ?? 0;
  const upper = maxBytes ?? Infinity;
  let best = await sample(1);
  if (best.size <= upper || type === 'image/png') {
    return { blob: best, reached: best.size >= lower && best.size <= upper };
  }

  // Search a fixed number of times. Keep the highest measured quality in range
  // and the closest measured size for feedback when no candidate fits.
  let low = 0;
  let high = 1;
  let match = null;
  const distance = (size) => Math.max(lower - size, size - upper, 0);
  for (let step = 0; step < 11; step++) {
    const quality = step === 0 ? 0 : (low + high) / 2;
    const blob = await sample(quality);
    if (distance(blob.size) < distance(best.size)) best = blob;
    if (blob.size <= upper) {
      if (blob.size >= lower) match = blob;
      low = quality;
    } else {
      high = quality;
      if (step === 0) break;
    }
  }
  return { blob: match || best, reached: Boolean(match) };
}

export async function processImage(file, original, { type, width, height, preserve, limits, crop = false }) {
  if (!Object.hasOwn(outputFormats, type)) throw new Error('Select a supported output format.');
  if (file.size > maxBytes || !original.width || !original.height) throw new Error('Choose a readable image within 32 MiB.');
  assertDimensions(original.width, original.height);
  const dimensions = outputDimensions(original, width, height, preserve);
  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext('2d', { alpha: type !== 'image/jpeg' });
  if (!context) throw new Error('Chrome could not allocate the image canvas.');
  try {
    const bitmap = await createImageBitmap(file);
    try {
      if (type === 'image/jpeg') {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.imageSmoothingQuality = 'high';
      if (crop) {
        const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
        const sourceWidth = canvas.width / scale;
        const sourceHeight = canvas.height / scale;
        context.drawImage(bitmap, (bitmap.width - sourceWidth) / 2, (bitmap.height - sourceHeight) / 2,
          sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      } else {
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      }
    } finally {
      bitmap.close();
    }
    const { blob, reached } = await encode(canvas, type, limits);
    const name = (file.name.replace(/\.[^.]+$/, '') || 'image') + '-refyn-studio.' + outputFormats[type];
    return { ...dimensions, name, type, size: blob.size, blob, reached };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
