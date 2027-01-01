import { pdfLimits } from './pdfFormat.js';
import { PDFDocument } from 'pdf-lib';
import { assemblePdf, embedImagePage, pageRange, preserveCompression, readPdf,
  requireEditable, serializePdf } from './pdf.js';
import { inspectFile, processImage } from './images.js';

const checkSignal = (signal) => () => signal?.throwIfAborted();
export const outputLimit = 20;
const plainPlan = (info, source) => info.overview.map((_, page) => ({ source, page, rotation: 0 }));
export const makePlan = (sources) => sources.flatMap(plainPlan);

function checkedCount(count) {
  if (count > outputLimit) throw new Error('Prepare up to 20 outputs at once. Choose fewer pages or ranges.');
}

export async function splitPdf(info, mode, ranges, chunk, check) {
  let groups;
  if (mode === 'individual' || mode === 'chunks') {
    const size = mode === 'individual' ? 1 : Number(chunk);
    if (!Number.isInteger(size) || size < 1 || size > info.count) throw new Error('Enter a valid number of pages per file.');
    groups = Array.from({ length: Math.ceil(info.count / size) }, (_, index) =>
      plainPlan(info, 0).slice(index * size, (index + 1) * size));
  } else {
    const portions = mode === 'ranges' ? ranges.split(';') : [ranges];
    if (mode === 'ranges' && portions.some((portion) => !portion.trim())) throw new Error('Enter each range or page group.');
    groups = portions.map((part) => pageRange(part, info.count).map((page) => ({ source: 0, page })));
  }
  checkedCount(groups.length);
  const outputs = [];
  for (const [index, pages] of groups.entries()) {
    check();
    const blob = await serializePdf(await assemblePdf([info], pages, check));
    outputs.push({ blob, suffix: '-part-' + (index + 1) });
  }
  return outputs;
}

async function compressPdf(file, info, settings, requirements, signal, progress) {
  const requested = settings.targetKB ? Math.round(Number(settings.targetKB) * 1000) : requirements.maxBytes;
  const max = requested == null ? null : Math.min(requested, requirements.maxBytes ?? Infinity);
  if (settings.mode === 'target' && (!Number.isSafeInteger(max) || max <= 0)) {
    throw new Error('Enter a positive target size in KB or select a field with a confirmed maximum.');
  }
  if (settings.mode !== 'strong' && max != null && file.size <= max) {
    return { blob: file, target: max, note: 'The original already meets the size target.' };
  }
  const allowAggressive = settings.mode !== 'recommended' && settings.raster;
  const preserved = await preserveCompression(file, info);
  let best = preserved;
  const goal = settings.mode === 'target' ? max : requirements.maxBytes;
  if (settings.mode === 'target' && preserved.size <= max) return { blob: preserved, target: max };
  const { optimizePdfImages } = await import('./pdfImageOptimization.js');
  const variants = settings.mode === 'target' ? [[.88, 2400], [.75, 1800], [.60, 1400], ...(allowAggressive ? [[.45, 1100]] : [])]
    : settings.mode === 'strong' ? [[.64, 1600]] : [[.86, 2600]];
  for (const [index, [quality, edge]] of variants.entries()) {
    signal.throwIfAborted();
    progress('Optimizing embedded images…');
    const input = index === 0 ? info : await readPdf(file);
    if (await optimizePdfImages(input.document, quality, edge, signal)) {
      const candidate = await serializePdf(input.document);
      if (candidate.size < best.size && (candidate.size <= (goal ?? 0) || candidate.size <= best.size * 0.95)) best = candidate;
    }
    if (settings.mode === 'target' && best.size <= max) break;
  }
  if (!allowAggressive || settings.mode === 'target' && best.size <= max) return {
    blob: best, target: goal,
    note: settings.mode === 'target' && best.size > max
      ? 'The protected output is above the target. You can allow stronger compression or choose a larger limit.' : undefined
  };
  const { withRenderedPdf, renderPage } = await import('./pdfRender.js');
  const scanVariants = settings.mode === 'strong' ? [[112, .65]] : [[144, .78], [112, .65], [82, .48]];
  if (info.count > 60) throw new Error('Scan compression supports up to 60 pages per operation.');
  return withRenderedPdf(file, signal, async (pdf) => {
    for (let index = 0; index < info.count; index++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(index + 1);
      const content = await page.getTextContent();
      if (content.items.some((entry) => entry.str?.trim())) {
        return { blob: best, target: goal, note: 'Searchable text retained. Full-page compression was skipped.' };
      }
    }
    for (const [dpi, quality] of scanVariants) {
      const document = await PDFDocument.create();
      for (let index = 0; index < info.count; index++) {
        signal.throwIfAborted();
        progress('Compressing page ' + (index + 1) + ' of ' + info.count + '…');
        const image = await renderPage(pdf, index, { dpi, quality, type: 'image/jpeg', signal });
        await embedImagePage(document, image.blob, { points: image.points });
      }
      const candidate = await serializePdf(document);
      if (candidate.size < best.size) best = candidate;
      if (settings.mode !== 'target' || best.size <= max) break;
    }
    return { blob: best, target: goal };
  });
}

async function imagesToPdf(files, settings, editor, requirements, check, progress) {
  const document = await PDFDocument.create();
  const target = requirements.maxBytes ?? null;
  for (const [index, file] of files.entries()) {
    check();
    progress('Preparing image ' + (index + 1) + ' of ' + files.length + '…');
    const metadata = await inspectFile(file);
    const draft = index === 0 ? editor : null;
    const type = metadata.transparent || metadata.type === 'image/png' && target == null ? 'image/png' : 'image/jpeg';
    const { blob } = await processImage(file, metadata, {
      type, width: draft?.width || '', height: draft?.height || '', ...draft?.resize,
      preparation: draft?.preparation?.present,
      limits: { maxBytes: target == null ? null : Math.max(1, Math.floor((target - 1024) / files.length)) }, checkCurrent: check
    });
    await embedImagePage(document, blob, settings);
  }
  return [{ blob: await serializePdf(document), suffix: '', target }];
}

export async function preparePdf(files, settings, requirements, editor, signal, progress) {
  const check = checkSignal(signal);
  check();
  const operation = settings.operation;
  if (operation === 'images') return imagesToPdf(files, settings, editor, requirements, check, progress);
  const inputs = operation === 'merge' || operation === 'manage' ? files : files.slice(0, 1);
  const sources = [];
  for (const file of inputs) {
    check();
    sources.push(await readPdf(file));
  }
  const [original] = sources;
  if ((operation === 'render' || operation === 'split' && ['extract','ranges'].includes(settings.split)) &&
      settings.noPages && !settings.range.trim()) throw new Error('Select at least one page.');
  if (operation === 'compress') {
    return [{ ...await compressPdf(files[0], original, settings, requirements, signal, progress), suffix: '' }];
  }
  if (operation === 'split') return splitPdf(original, settings.split, settings.range, settings.chunk, check);
  if (operation === 'render') {
    const { withRenderedPdf, renderPage } = await import('./pdfRender.js');
    const pages = pageRange(settings.range, original.count);
    checkedCount(pages.length);
    return withRenderedPdf(files[0], signal, async (pdf) => {
      const outputs = [];
      for (const index of pages) {
        check();
        progress('Rendering page ' + (index + 1) + '…');
        const image = await renderPage(pdf, index, { dpi: Number(settings.dpi), type: settings.imageType, signal });
        outputs.push({ ...image, suffix: '-page-' + (index + 1) });
      }
      return outputs;
    });
  }
  const plan = operation === 'merge' ? makePlan(sources) : settings.history?.present || plainPlan(original, 0);
  const merged = await assemblePdf(sources, plan, check);
  return [{ blob: await serializePdf(merged), suffix: '' }];
}
