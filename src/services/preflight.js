import { hasPdfHeader, pdfType } from './pdfFormat.js';
import { filenameIssue } from './filenames.js';
import { imageLimits, requirementConflict } from './constraints.js';
import { blockingChecks, validate } from './validation.js';

export async function imageType(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return 'image/png';
  const header = String.fromCharCode(...bytes);
  if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return 'image/webp';
  return '';
}

export async function preflight(file, requirements, inspectPdf) {
  const conflict = requirementConflict(requirements);
  if (conflict) throw new Error('Conflicting requirements. ' + conflict);
  if (!file.size || file.size > imageLimits.bytes) {
    throw new Error('Final Check failed. The output must be within the 32 MiB transfer limit.');
  }
  const nameIssue = filenameIssue(file.name, requirements.filename);
  if (nameIssue) throw new Error('Final Check failed. ' + nameIssue);
  const type = await hasPdfHeader(file) ? pdfType : await imageType(file);
  if (!type || type !== file.type) {
    throw new Error('Final Check failed. The actual output format does not match the declared file type.');
  }
  const fileDetails = { name: file.name, type, size: file.size };
  // Check the output filename and the actual type even if the site has no format hint.
  const [format] = validate(fileDetails, { ...requirements, formatGroups: [[type]] });
  if (format.state !== 'Passed') throw new Error('Final Check failed. ' + format.detail);
  if (type === pdfType) {
    try {
      Object.assign(fileDetails, await inspectPdf(file));
    } catch (error) {
      throw new Error('Final Check failed. ' + error.message);
    }
    return { fileDetails, failures: blockingChecks(fileDetails, requirements) };
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Final Check failed. The browser could not decode the prepared image.');
  }
  try {
    fileDetails.width = bitmap.width;
    fileDetails.height = bitmap.height;
  } finally {
    bitmap.close();
  }
  if (fileDetails.width > imageLimits.edge || fileDetails.height > imageLimits.edge ||
      fileDetails.width * fileDetails.height > imageLimits.pixels) {
    throw new Error('Final Check failed. The prepared image exceeds the supported dimensions.');
  }
  return { fileDetails, failures: blockingChecks(fileDetails, requirements) };
}
