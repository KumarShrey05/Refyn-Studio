import { PDFDocument, PDFArray, PDFDict, PDFName, PDFRawStream, degrees } from 'pdf-lib';

import { hasPdfHeader, pdfLimits, pdfType } from './pdfFormat.js';

const key = (value) => PDFName.of(value);

function restrictions(document) {
  const flags = new Set();
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFRawStream ? object.dict : object;
    if (!(dict instanceof PDFDict)) continue;
    const value = (name) => dict.get(key(name))?.toString();
    if (value('Type') === '/Sig' || value('FT') === '/Sig' || dict.has(key('ByteRange'))) flags.add('digital signatures');
    if (dict.has(key('AcroForm')) || dict.has(key('XFA'))) flags.add('interactive forms');
    if (dict.has(key('EmbeddedFiles')) || dict.has(key('EF'))) flags.add('embedded attachments');
    const annotations = dict.lookup(key('Annots'));
    if (annotations && (!(annotations instanceof PDFArray) || annotations.size() > 0)) flags.add('annotations or links');
    if (dict.has(key('OpenAction')) || dict.has(key('AA')) || dict.has(key('JS')) || dict.has(key('JavaScript'))) {
      flags.add('document actions');
    }
    if (dict.has(key('StructTreeRoot')) || dict.has(key('OCProperties')) || dict.has(key('Outlines'))) {
      flags.add('tags, layers or bookmarks');
    }
  }
  return [...flags];
}

export async function readPdf(file) {
  if (!file.size || file.size > pdfLimits.bytes) throw new Error('Choose a nonempty PDF within 32 MiB.');
  if (!await hasPdfHeader(file)) throw new Error('The file does not have a PDF header.');
  if (!/%%EOF[\u0000\s]*$/.test(await file.slice(-2048).text())) throw new Error('The PDF is truncated or has an invalid ending.');
  let document, pages;
  try {
    document = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true });
    pages = document.getPages();
  } catch (error) {
    throw new Error(/encrypted|password/i.test(error.message) ? 'Encrypted or password-protected PDFs are unsupported.'
      : 'The PDF structure could not be parsed safely.');
  }
  if (!pages.length || pages.length > pdfLimits.pages) throw new Error('Use a PDF containing 1 to 150 pages.');
  const overview = pages.map((page) => {
    const { width, height } = page.getSize();
    if (![width, height].every((value) => Number.isFinite(value) && value > 0 && value <= 14400)) {
      throw new Error('The PDF has an unsupported page size.');
    }
    return { width, height, rotation: page.getRotation().angle };
  });
  const version = /^%PDF-(\d\.\d)/.exec(await file.slice(0, 16).text())?.[1];
  return { document, overview, flags: restrictions(document), count: pages.length, version };
}

export async function inspectPdf(file) {
  const info = await readPdf(file);
  return { name: file.name, size: file.size, type: pdfType, pages: info.count, pdfVersion: info.version, overview: info.overview, flags: info.flags };
}

export function requireEditable(info) {
  if (info.flags.length) throw new Error('This operation could discard or invalidate ' + info.flags.join(', ') + '. The original is preserved.');
}

export function pageRange(text, count) {
  if (!text.trim()) return Array.from({ length: count }, (_, index) => index);
  const pages = new Set();
  for (const part of text.split(',')) {
    const match = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    const first = Number(match?.[1]);
    const last = Number(match?.[2] ?? match?.[1]);
    if (!first || first > last || last > count) throw new Error('Enter valid page numbers or ranges, such as 1,3-5.');
    for (let index = first - 1; index < last; index++) pages.add(index);
  }
  return [...pages];
}

export async function assemblePdf(sources, plan, check = () => {}) {
  if (!plan.length || plan.length > pdfLimits.pages) throw new Error('Choose 1 to 150 output pages.');
  const result = await PDFDocument.create();
  const groups = new Map();
  for (const [position, entry] of plan.entries()) {
    if (!sources[entry.source]?.overview[entry.page]) throw new Error('A selected page is no longer available.');
    if (!groups.has(entry.source)) groups.set(entry.source, []);
    groups.get(entry.source).push({ position, ...entry });
  }
  const pages = [];
  for (const [source, entries] of groups) {
    check();
    requireEditable(sources[source]);
    const copies = await result.copyPages(sources[source].document, entries.map((entry) => entry.page));
    for (const [index, page] of copies.entries()) {
      const { position, rotation } = entries[index];
      if (rotation) page.setRotation(degrees((page.getRotation().angle + rotation + 360) % 360));
      pages[position] = page;
    }
  }
  for (const page of pages) result.addPage(page);
  return result;
}

export async function serializePdf(document) {
  return new Blob([await document.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false })],
    { type: pdfType });
}

const paper = { A3: [841.89, 1190.55], A4: [595.28, 841.89], A5: [419.53, 595.28], Letter: [612, 792], Legal: [612, 1008] };

export async function embedImagePage(document, blob, options = {}) {
  const bytes = await blob.arrayBuffer();
  const image = blob.type === 'image/jpeg' ? await document.embedJpg(bytes) : await document.embedPng(bytes);
  const natural = options.points || [image.width * 0.75, image.height * 0.75];
  const [w, h] = options.paper === 'custom' ? [Number(options.paperWidth), Number(options.paperHeight)]
    : paper[options.paper] || natural;
  if (![w, h].every((value) => Number.isFinite(value) && value >= 1 && value <= 14400)) {
    throw new Error('Enter page dimensions between 1 and 14,400 pt.');
  }
  const orientation = options.orientation;
  const size = orientation === 'portrait' ? [Math.min(w, h), Math.max(w, h)]
    : orientation === 'landscape' ? [Math.max(w, h), Math.min(w, h)] : [w, h];
  const page = document.addPage(size);
  const margin = Number(options.margin || 0);
  if (!Number.isFinite(margin) || margin < 0) throw new Error('Enter a nonnegative margin in points.');
  const scale = Math.min((size[0] - margin * 2) / image.width, (size[1] - margin * 2) / image.height);
  if (scale <= 0) throw new Error('The chosen margin is too large for this page.');
  const width = image.width * scale, height = image.height * scale;
  page.drawImage(image, { x: (size[0] - width) / 2, y: (size[1] - height) / 2, width, height });
}

export async function preserveCompression(file, info) {
  requireEditable(info);
  const rewritten = await serializePdf(info.document);
  return rewritten.size < file.size ? rewritten : file;
}
