import { packFile, unpackFile } from '../services/fileTransfer.js';

import { combineRequirements } from '../services/constraints.js';
import { preflight } from '../services/preflight.js';
const fileIds = new WeakMap();
let nextFileId = 1;

function selectionKey(input) {
  return Array.from(input.files, (file) => {
    if (!fileIds.has(file)) fileIds.set(file, nextFileId++);
    return fileIds.get(file);
  }).join(',');
}

export async function runFileAction(message, describe, resolveTarget) {
  function readTarget() {
    const { input, instance } = resolveTarget();
    if (!input.isConnected || input.type !== 'file' || input.matches(':disabled') ||
        input.hasAttribute('webkitdirectory') || !input.files) {
      throw new Error('The selected upload field is no longer available for replacement.');
    }
    const requirements = describe(input).requirements;
    return {
      input, requirements,
      snapshot: { instance, selection: selectionKey(input), requirements: JSON.stringify(requirements) }
    };
  }
  function checkSnapshot({ snapshot }) {
    if (message.snapshot?.instance !== snapshot.instance ||
        message.snapshot?.selection !== snapshot.selection ||
        message.snapshot?.requirements !== snapshot.requirements) {
      throw new Error('The upload field changed while Refyn Studio was processing. Review it and try again.');
    }
  }

  const target = readTarget();
  if (message.type === 'refyn-studio:prepare-apply') {
    const file = message.readSource ? target.input.files[0] : null;
    if (message.readSource && !file) throw new Error('Select an image in this upload field first.');
    return { snapshot: target.snapshot, source: file ? await packFile(file) : null };
  }

  checkSnapshot(target);
  const file = unpackFile(message.output);
  const requirements = combineRequirements(target.requirements, message.manual);
  const { failures } = await preflight(file, requirements);
  if (failures.length) throw new Error('Preflight failed. ' + failures.map(({ detail }) => detail).join(' '));

  // Resolve again after the asynchronous decode. Assignment follows in the same turn.
  const current = readTarget();
  checkSnapshot(current);
  const { input } = current;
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
