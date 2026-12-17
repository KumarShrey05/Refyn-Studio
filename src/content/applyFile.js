import { packFile, unpackFile } from '../services/fileTransfer.js';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const fileIds = new WeakMap();
let nextFileId = 1;

function selectionKey(input) {
  return Array.from(input.files, (file) => {
    if (!fileIds.has(file)) fileIds.set(file, nextFileId++);
    return fileIds.get(file);
  }).join(',');
}

export async function runFileAction(message, input, describe, instance) {
  if (!input?.isConnected || input.type !== 'file' || input.matches(':disabled') ||
      input.hasAttribute('webkitdirectory') || !input.files) {
    throw new Error('The selected upload field is no longer available for replacement.');
  }
  const current = {
    instance,
    selection: selectionKey(input),
    requirements: JSON.stringify(describe(input).requirements)
  };

  if (message.type === 'refyn-studio:prepare-apply') {
    const file = message.readSource ? input.files[0] : null;
    if (message.readSource && !file) throw new Error('Select an image in this upload field first.');
    return { snapshot: current, source: file ? await packFile(file) : null };
  }

  if (message.snapshot?.instance !== current.instance ||
      message.snapshot?.selection !== current.selection ||
      message.snapshot?.requirements !== current.requirements) {
    throw new Error('The upload field changed while Refyn Studio was processing. Review it and try again.');
  }
  if (!imageTypes.has(message.output?.type)) throw new Error('Refyn Studio received an unsupported image format.');

  const file = unpackFile(message.output);
  const remaining = Array.from(input.files).slice(1);
  const transfer = new DataTransfer();
  transfer.items.add(file);
  for (const existing of remaining) transfer.items.add(existing);
  input.files = transfer.files;

  const retained = () => input.isConnected && input.type === 'file' &&
    input.files?.length === transfer.files.length && input.files[0] === file;
  if (!retained()) throw new Error('This website did not accept the replacement. Download the image and select it manually.');
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  if (!retained()) throw new Error('The website cleared or replaced the file. Download the image and select it manually.');
  input.dispatchEvent(new Event('change', { bubbles: true }));
  // Give event handlers and their immediate follow-up work time to keep or clear the file.
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (!retained()) throw new Error('The website cleared or replaced the file. Download the image and select it manually.');
  return { applied: true };
}
