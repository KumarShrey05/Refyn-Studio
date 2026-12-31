import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';
import { assemblePdf, inspectPdf, pageRange, preserveCompression, readPdf, serializePdf } from '../src/services/pdf.js';
import { pdfType } from '../src/services/pdfFormat.js';
import { preflight } from '../src/services/preflight.js';
import { parseRequirements } from '../src/content/requirements.js';
import { combineRequirements, requirementConflict } from '../src/services/constraints.js';
import { makePlan, splitPdf } from '../src/services/pdfPreparation.js';

async function fixture(widths = [120, 200, 300], modify) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const width of widths) {
    const page = pdf.addPage([width, 180]);
    page.drawText(String(width), { font, x: 12, y: 24 });
  }
  if (modify) modify(pdf);
  return new File([await pdf.save({ useObjectStreams: false })], 'certificate.pdf', { type: pdfType });
}
const named = (blob) => new File([blob], 'certificate.pdf', { type: pdfType });

test('checks actual PDF bytes and rejects invalid or truncated documents', async () => {
  const file = await fixture();
  const result = await inspectPdf(file);
  assert.equal(result.pages, 3);
  assert.deepEqual(result.overview.map((page) => page.width), [120, 200, 300]);
  await assert.rejects(() => inspectPdf(named(new Blob(['fake']))), /PDF header/);
  await assert.rejects(() => inspectPdf(named(file.slice(0, -25))), /truncated/);
  await assert.rejects(() => inspectPdf(named(new Blob(['%PDF-1.7\n%%EOF']))), /structure/);
});

test('preserving compression retains original dimensions and orientation and never grows', async () => {
  const file = await fixture([120, 200], (pdf) => pdf.getPage(1).setRotation(degrees(90)));
  const info = await readPdf(file);
  const blob = await preserveCompression(file, info);
  assert.ok(blob.size < file.size);
  const result = await inspectPdf(named(blob));
  assert.deepEqual(result.overview, info.overview);
  assert.equal((await readPdf(named(blob))).document.getPage(1).node.Contents().size(), 1);
});

test('merges, reorders, inserts and rotates without changing source pages', async () => {
  const first = await readPdf(await fixture([120, 200, 300]));
  const second = await readPdf(await fixture([400]));
  const plan = makePlan([first, second]);
  const output = await assemblePdf([first, second], [plan[1], { ...plan[3], rotation: 270 }, plan[0]]);
  const result = await inspectPdf(named(await serializePdf(output)));
  assert.deepEqual(result.overview.map(({ width, rotation }) => [width, rotation]), [[200, 0], [400, 270], [120, 0]]);
  assert.equal(first.document.getPageCount(), 3);
  assert.equal(second.document.getPage(0).getRotation().angle, 0);
  await assert.rejects(() => assemblePdf([first], []), /1 to 150/);
});

test('splits ranges, fixed batches and individual pages in order', async () => {
  const info = await readPdf(await fixture());
  assert.deepEqual(pageRange('3,1-2,2', 3), [2, 0, 1]);
  assert.throws(() => pageRange('1-4', 3), /valid page/);
  for (const [operation, selection, size, expected] of [
    ['extract', '2-3', '', [[200, 300]]],
    ['ranges', '1-2;3', '', [[120, 200], [300]]],
    ['individual', '', '', [[120], [200], [300]]],
    ['chunks', '', '2', [[120, 200], [300]]]
  ]) {
    const results = await splitPdf(info, operation, selection, size, () => {});
    const widths = [];
    for (const { blob } of results) widths.push((await inspectPdf(named(blob))).overview.map((page) => page.width));
    assert.deepEqual(widths, expected);
  }
});

test('blocks destructive operations on signed or enhanced documents', async () => {
  const enhanced = await readPdf(await fixture([120], (document) => {
    document.catalog.set(PDFName.of('OpenAction'), PDFName.of('JavaScript'));
    document.getPage(0).node.set(PDFName.of('ByteRange'), document.context.obj([0, 2, 4, 8]));
  }));
  assert.deepEqual(new Set(enhanced.flags), new Set(['document actions', 'digital signatures']));
  await assert.rejects(() => assemblePdf([enhanced], makePlan([enhanced])), /signatures/);
});

test('preflight validates PDF format, actual size and explicit page count', async () => {
  const file = await fixture();
  const rules = parseRequirements('.pdf', 'PDF must contain 3 pages. Maximum 2 MB.');
  assert.equal(rules.minPages, 3);
  assert.equal(rules.maxPages, 3);
  assert.equal((await preflight(file, rules, inspectPdf)).failures.length, 0);
  const tighter = parseRequirements('.pdf', 'At most 2 pages.');
  assert.match(requirementConflict(combineRequirements(rules, tighter)), /page counts/);
  assert.equal((await preflight(file, tighter, inspectPdf)).failures[0].label, 'Page count');
  assert.equal(parseRequirements('.pdf', 'Prefer at most 2 pages.').maxPages, null);
  assert.match(requirementConflict(parseRequirements('.pdf', 'JPEG only.')), /format/);
});

test('selective optimization recognizes shared wrapped RGB JPEG streams and skips masks and custom decoding', async () => {
  const { PDFRawStream } = await import('pdf-lib');
  const { eligibleJpeg } = await import('../src/services/pdfImageOptimization.js');
  const document = await PDFDocument.create();
  const dict = document.context.obj({ Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceRGB', BitsPerComponent: 8,
    Filter: ['ASCII85Decode', 'DCTDecode'], Width: 1800, Height: 1200 });
  const image = PDFRawStream.of(dict, new Uint8Array(30000));
  assert.deepEqual(eligibleJpeg(image), { width: 1800, height: 1200, wrapped: true });
  dict.set(PDFName.of('SMask'), document.context.nextRef());
  assert.equal(eligibleJpeg(image), null);
  dict.delete(PDFName.of('SMask'));
  dict.set(PDFName.of('Decode'), document.context.obj([1, 0, 1, 0, 1, 0]));
  assert.equal(eligibleJpeg(image), null);
});
