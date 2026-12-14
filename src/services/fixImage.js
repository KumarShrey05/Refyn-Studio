import { inspectFile, processImage, outputFormats } from './images.js';
import { validate } from './validation.js';

const alternatives = { 'image/jpeg': ['jpeg', 'jfif'] };

function encoders(file, requirements) {
  const types = [...new Set([file.type, ...Object.keys(outputFormats)])].filter((type) => Object.hasOwn(outputFormats, type));
  return types.flatMap((type) => {
    const extension = [outputFormats[type], ...(alternatives[type] || [])].find((ext) =>
      !requirements.formats.length || validate({ name: 'image.' + ext, type, size: 0 }, requirements)[0].state === 'Passed'
    );
    return extension ? [{ type, extension }] : [];
  });
}

export async function fixImage(file, requirements, checkCurrent) {
  const metadata = await inspectFile(file);
  if (!metadata.width || !metadata.height) throw new Error(metadata.issue || 'Choose an image Chrome or Brave can decode.');

  const formats = encoders(file, requirements);
  if (!formats.length) throw new Error('The allowed formats cannot be produced by Refyn Studio. Supported outputs are JPEG, PNG, and WebP.');
  const { width, height, minBytes, maxBytes } = requirements;
  const fixedSize = Boolean(width || height);
  const configured = [requirements.formats.length, minBytes !== null || maxBytes !== null, fixedSize];
  let best;
  let closest = Infinity;
  let failure;

  // With no required dimensions, try a few smaller or larger sizes only when
  // encoding at the current dimensions cannot meet the byte requirement.
  const scales = fixedSize ? [1] : [1, 0.8, 0.6, 0.4, 0.25, 1.25, 1.6];
  for (const scale of scales) {
    if (scale < 1 && (maxBytes === null || best && minBytes !== null && best.size < minBytes)) continue;
    if (scale > 1 && (minBytes === null || best && maxBytes !== null && best.size > maxBytes)) continue;
    for (const { type, extension } of formats) {
      checkCurrent();
      const scaledWidth = scale === 1 ? '' : String(Math.max(1, Math.round(metadata.width * scale)));
      let result;
      try {
        result = await processImage(file, metadata, {
          type,
          width: width ? String(width) : scaledWidth,
          height: String(height || ''),
          preserve: !(width && height),
          crop: Boolean(width && height),
          limits: { minBytes, maxBytes }
        });
      } catch (error) {
        failure = error;
        continue;
      }
      result.name = result.name.replace(/\.[^.]+$/, '.' + extension);
      const checks = validate(result, requirements);
      if (checks.every((check, index) => !configured[index] || check.state === 'Passed')) return { result, checks };
      const distance = Math.max((minBytes ?? 0) - result.size, result.size - (maxBytes ?? Infinity), 0);
      if (!best || distance < closest) {
        best = result;
        closest = distance;
      }
    }
  }
  if (!best) throw failure || new Error('Refyn Studio could not prepare this image.');
  return { result: best, checks: validate(best, requirements), blocked: true };
}
