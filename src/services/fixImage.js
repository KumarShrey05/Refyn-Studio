import { preparationSize } from './imagePreparation.js';
import { filenameExtension, filenameIssue, resolvedFilename, splitName, supportsExtension } from './filenames.js';
import { inspectFile, processImage, canReuseImage, outputFormats, outputDimensions } from './images.js';
import { blockingChecks, formatGroups, validate } from './validation.js';
import { imageLimits, processingBounds, requirementConflict } from './constraints.js';

const alternatives = { 'image/jpeg': ['jpeg', 'jfif', 'jpe'] };

export function encoders(requirements, name = '') {
  return Object.entries(outputFormats).flatMap(([type, defaultExtension]) => {
    const original = /\.([^.]+)$/.exec(name)?.[1];
    const choices = [defaultExtension, ...(alternatives[type] || [])];
    if (original && choices.includes(original.toLowerCase())) choices.unshift(original);
    const literal = filenameExtension(requirements.filename);
    const extension = choices.find((ext) => (!literal || ext.toLowerCase() === literal) &&
      (!formatGroups(requirements).length ||
        validate({ name: 'image.' + ext, type, size: 1 }, requirements)[0].state === 'Passed')
    );
    const exactSuffix = requirements.filename?.exact && splitName(requirements.filename.exact).extension;
    return extension ? [{ type, extension: exactSuffix || extension }] : [];
  });
}

export function preparationIssue(requirements) {
  if (requirements.filename?.unsupported) return {
    title: 'Unsupported filename rule', detail: 'Review the website’s filename instructions and upload manually.'
  };
  const conflict = requirementConflict(requirements);
  if (conflict) return { title: 'Conflicting requirements', detail: conflict };
  const formats = encoders(requirements);
  if (!formats.length) return {
    title: 'Unsupported processing', detail: 'Refyn Studio can produce JPEG, PNG and WebP. None matches all allowed formats.'
  };
  // JPEG requires SOI, a SOF segment (at least one component), an
  // SOS segment and EOI. PNG and WebP likewise require their headers/chunks.
  const minimum = { 'image/jpeg': 12, 'image/png': 45, 'image/webp': 20 };
  if (requirements.maxBytes != null && formats.every(({ type }) => requirements.maxBytes < minimum[type])) {
    return { title: 'Impossible file size', detail: 'The maximum is smaller than the required structure of every permitted image format.' };
  }
  if (!processingBounds(requirements) || requirements.minBytes > imageLimits.bytes) return {
    title: 'Unsupported processing', detail: 'Fix & Apply supports up to 8,192 pixels per edge, 24 megapixels and 32 MiB.'
  };
  return null;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const scales = [1, 0.85, 0.65, 0.45, 0.27, 0.12, 1.25, 1.6, 2.2];

function candidateDimensions(original, requirements) {
  const { bounds: [[minW, maxW], [minH, maxH]], steps } = processingBounds(requirements);
  const { ratio } = requirements;
  const { width: w, height: h } = original;
  let candidates;
  if (ratio) {
    const [rw, rh] = ratio;
    const [min, max] = steps;
    const preferred = clamp(Math.round(Math.min(w / rw, h / rh)), min, max);
    candidates = [...scales.map((scale) => clamp(Math.round(preferred * scale), min, max)), min, max]
      .map((step) => [step * rw, step * rh]);
  } else {
    const lower = Math.max(minW / w, minH / h);
    const upper = Math.min(maxW / w, maxH / h, Math.sqrt(imageLimits.pixels / (w * h)));
    const preferred = Math.min(upper, Math.max(lower, 1));
    candidates = [...scales.map((scale) => preferred * scale), lower, upper].map((scale) => {
      const width = clamp(Math.round(w * scale), minW, Math.min(maxW, Math.floor(imageLimits.pixels / minH)));
      const height = clamp(Math.round(h * scale), minH, Math.min(maxH, Math.floor(imageLimits.pixels / width)));
      return [width, height];
    });
    // A narrow byte range may require varying the free axis independently.
    const [width, height] = candidates[0];
    candidates.push([minW, height], [width, minH], [minW, minH]);
  }
  return [...new Map(candidates.map((pair) => [pair.join('x'), pair])).values()];
}

function resolutionScore(result, original) {
  // Prefer retaining detail and avoiding needless upscaling. Preserve
  // transparency on sources that can have it, then compare encoder quality.
  return Math.min(result.width / original.width, original.width / result.width,
    result.height / original.height, original.height / result.height);
}

function fidelity(result, original) {
  const transparency = result.type !== 'image/jpeg' || original.type === 'image/jpeg' ? 1 : 0.85;
  return resolutionScore(result, original) * transparency * (0.45 + 0.55 * result.quality);
}

export async function fixImage(file, requirements, checkCurrent, { method = 'fit', background = 'transparent', customBase = null, preparation, editor, allowQualityLoss = false } = {}) {
  const issue = preparationIssue(requirements);
  if (issue) throw new Error(issue.title + '. ' + issue.detail);
  const metadata = await inspectFile(file);
  checkCurrent();
  if (!metadata.width || !metadata.height) throw new Error(metadata.issue || 'Choose an image the browser can decode.');
  if (metadata.width > imageLimits.edge || metadata.height > imageLimits.edge ||
      metadata.width * metadata.height > imageLimits.pixels) {
    throw new Error('Unsupported processing. The source image exceeds 8,192 pixels per edge or 24 megapixels.');
  }

  const geometry = preparationSize(metadata, preparation);
  const formats = encoders(requirements, file.name).sort((a, b) => Number(b.type === (editor?.type || file.type)) - Number(a.type === (editor?.type || file.type)));
  let validFormats = formats.filter(({ extension }) =>
    !filenameIssue(resolvedFilename(file.name, extension, customBase, requirements.filename), requirements.filename));
  if (!validFormats.length) {
    const name = resolvedFilename(file.name, formats[0].extension, customBase, requirements.filename);
    throw new Error(filenameIssue(name, requirements.filename));
  }
  const minBytes = requirements.minBytes ?? null;
  const maxBytes = Math.min(requirements.maxBytes ?? imageLimits.bytes, imageLimits.bytes);
  const compatible = validFormats.find(({ type, extension }) => type === metadata.type && supportsExtension(type, extension));
  if (compatible && (!editor?.type || editor.type === metadata.type)) {
    const name = resolvedFilename(file.name, compatible.extension, customBase, requirements.filename);
    const unchanged = { ...metadata, name, type: compatible.type };
    const dimensions = outputDimensions(geometry, editor?.width || '', editor?.height || '');
    const original = name === file.name ? file : new File([file], name, { type: metadata.type });
    if (canReuseImage(original, metadata, { type: metadata.type, dimensions, preparation, background, limits: { minBytes, maxBytes } }) &&
        !blockingChecks(unchanged, requirements).length) {
      return { result: { ...unchanged, blob: file, reached: true, quality: 1, preserved: true } };
    }
  }
  if (!allowQualityLoss && metadata.transparent && !editor?.type && validFormats.some(({ type }) => type !== 'image/jpeg')) {
    validFormats = validFormats.filter(({ type }) => type !== 'image/jpeg');
  }
  let deferred = false;
  let decoded;
  try {
    let best;
    let bestScore = -Infinity;
    let nearest;
    let closest = Infinity;
    const measurements = new Map(validFormats.map(({ type }) => [type, new Map()]));

    async function measure(width, height, { type, extension }) {
      checkCurrent();
      const samples = measurements.get(type);
      const key = width + 'x' + height;
      if (samples.has(key)) return;
      const hasGeometry = requirements.width != null || requirements.height != null ||
        requirements.maxWidth != null || requirements.maxHeight != null || Boolean(editor?.width || editor?.height);
      if (!allowQualityLoss && !hasGeometry && Math.min(width / geometry.width, height / geometry.height) < 0.5) {
        deferred = true;
        return;
      }
      samples.set(key, null);
      let result;
      try {
        decoded ||= await createImageBitmap(file, { imageOrientation: 'from-image' });
        checkCurrent();
        result = await processImage(file, metadata, {
          type, width: String(width), height: String(height), method, background,
          preparation, forbidPadding: requirements.forbidPadding, limits: { minBytes, maxBytes }, checkCurrent, decoded, allowQualityLoss
        });
      } catch {
        checkCurrent();
        return;
      }
      checkCurrent();
      samples.set(key, { width, height, size: result.size });
      result.name = resolvedFilename(file.name, extension, customBase, requirements.filename);
      const score = fidelity(result, geometry);
      if (result.reached && !blockingChecks(result, requirements).length) {
        if (score > bestScore) {
          best = result;
          bestScore = score;
        }
      } else {
        const distance = Math.max((minBytes ?? 0) - result.size, result.size - maxBytes, 0);
        if (distance < closest) {
          closest = distance;
          nearest = result;
        }
      }
    }

    if (editor?.width || editor?.height || editor?.type) {
      try {
        const { width, height } = outputDimensions(geometry, editor.width || '', editor.height || '');
        await measure(width, height, validFormats[0]);
        if (best) return { result: best };
      } catch (error) {
        checkCurrent();
        if (!(error instanceof Error)) throw error;
      }
    }

    for (const [width, height] of candidateDimensions(geometry, requirements)) {
      if (resolutionScore({ width, height }, geometry) <= bestScore) continue;
      for (const format of validFormats) {
        await measure(width, height, format);
        if (bestScore === 1 && best.type === file.type) return { result: best };
      }
    }

    // Revisit measured sizes that straddle the byte window. This helps narrow
    // size ranges, especially with PNG where an encoder quality slider cannot.
    if (!best && minBytes !== null) {
      for (const format of validFormats) {
        const samples = measurements.get(format.type);
        for (let attempt = 0; attempt < 4 && !best; attempt++) {
          const measured = [...samples.values()].filter(Boolean);
          let candidate;
          let gap = Infinity;
          for (const small of measured.filter(({ size }) => size < minBytes)) {
            for (const large of measured.filter(({ size }) => size > maxBytes)) {
              if (small.width > large.width || small.height > large.height) continue;
              const [rw, rh] = requirements.ratio || [1, 1];
              const width = Math.floor((small.width + large.width) / (2 * rw)) * rw;
              const height = Math.floor((small.height + large.height) / (2 * rh)) * rh;
              const distance = large.width * large.height - small.width * small.height;
              if (distance < gap && !samples.has(width + 'x' + height)) {
                candidate = [width, height];
                gap = distance;
              }
            }
          }
          if (!candidate) break;
          await measure(...candidate, format);
        }
      }
    }
    if (best) return { result: best };
    const needsApproval = !allowQualityLoss && (deferred || requirements.maxBytes != null);
    if (!nearest && needsApproval) return { blocked: true, needsApproval };
    if (!nearest) throw new Error(requirements.forbidPadding && method === 'fit'
      ? 'No output was found without padding. Review the field instructions and resize options.'
      : 'Refyn Studio could not encode this image in an allowed format.');
    return { result: nearest, blocked: true, needsApproval };
  } finally {
    decoded?.close();
  }
}
