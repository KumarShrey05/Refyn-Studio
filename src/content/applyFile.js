import { packFile, unpackFile } from '../services/fileTransfer.js';

import { combineRequirements } from '../services/constraints.js';
import { preflight } from '../services/preflight.js';
export async function inspectPdfInExtension(file) {
  const response = await chrome.runtime.sendMessage({ type: 'refyn-studio:inspect-pdf', file: await packFile(file) });
  if (!response?.details) throw new Error(response?.error || 'The PDF could not be inspected.');
  return response.details;
}

const fileIds = new WeakMap();
let nextFileId = 1;
const applied = new WeakMap();
const applying = new WeakSet();

export function selectionKey(input) {
  return Array.from(input.files || [], (file) => {
    if (!fileIds.has(file)) fileIds.set(file, nextFileId++);
    return fileIds.get(file);
  }).join(',');
}

export async function runFileAction(message, describe, resolveTarget, authorize) {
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
    if (message.snapshot?.requirements !== snapshot.requirements) {
      throw new Error('Upload requirements changed. Please review the updated criteria.');
    }
    if (message.snapshot?.instance !== snapshot.instance || message.snapshot?.selection !== snapshot.selection) {
      throw new Error('The upload field changed while Refyn Studio was processing. Review it and try again.');
    }
  }

  await authorize();
  const target = readTarget();
  if (message.type === 'refyn-studio:prepare-apply') {
    const prior = applied.get(target.input);
    if (prior && (prior.key === message.operationKey || message.readSource && prior.configuration === message.configuration) &&
        prior.snapshot === target.snapshot.requirements &&
        prior.selection === target.snapshot.selection) {
      const requirements = combineRequirements(target.requirements, message.manual);
      const { failures } = await preflight(target.input.files[0], requirements, inspectPdfInExtension);
      const live = readTarget();
      if (!failures.length && live.snapshot.selection === prior.selection &&
          live.snapshot.requirements === prior.snapshot && live.input === target.input) {
        return { alreadyApplied: true, selection: prior.selection };
      }
    }
    const file = message.readSource ? target.input.files[0] : null;
    if (message.readSource && !file) throw new Error('Select a file in this upload field first.');
    return { snapshot: target.snapshot, source: file ? await packFile(file) : null };
  }

  if (applying.has(target.input)) throw new Error('This upload field is already being updated.');
  applying.add(target.input);
  try {
    return await commit();
  } finally {
    applying.delete(target.input);
  }

  async function commit() {
    checkSnapshot(target);
    const file = unpackFile(message.output);
    const requirements = combineRequirements(target.requirements, message.manual);
    const { failures } = await preflight(file, requirements, inspectPdfInExtension);
    if (failures.length) throw new Error('Final Check failed. ' + failures.map(({ detail }) => detail).join(' '));

    // Re-read the persisted site gate after asynchronous image decoding.
    await authorize();
    // Resolve again after the asynchronous checks. Assignment follows in the same turn.
    const current = readTarget();
    checkSnapshot(current);
    if (current.input.ownerDocument.visibilityState === 'hidden') {
      throw new Error('The target page is no longer visible. Return to that tab and try again.');
    }
    const { input } = current;
    const original = Array.from(input.files);
    const replacement = [file, ...original.slice(1)];
    function assign(list) {
      const transfer = new DataTransfer();
      for (const item of list) transfer.items.add(item);
      input.files = transfer.files;
    }
    function holds(list) {
      return input.files?.length === list.length && list.every((item, index) => input.files[index] === item);
    }
    function sameTarget() {
      try {
        const live = readTarget();
        return live.input === input && live.snapshot.instance === current.snapshot.instance &&
          live.snapshot.requirements === current.snapshot.requirements;
      } catch {
        return false;
      }
    }
    function rejected(allowRestore, observed = true) {
      // Only roll back in the same synchronous attempt, on the same node, and
      // only when the site left our bytes or an empty selection behind.
      if (sameTarget() && holds(original)) {
        return new Error(observed
          ? 'The website did not retain the processed file. The original selection is intact.'
          : 'Direct application is unavailable. The original selection is intact.');
      }
      if (allowRestore && sameTarget() && (holds(replacement) || holds([]))) {
        try {
          assign(original);
          if (holds(original)) {
            return new Error(observed
              ? 'The website rejected the processed file. Your original file has been restored.'
              : 'Direct application failed. Your original file has been restored.');
          }
        } catch {
          // The website or browser controls whether a file list is writable.
        }
      }
      if (observed && sameTarget() && holds([])) {
        return new Error('The website cleared the processed file. Restoration could not be verified. Check the upload field.');
      }
      return new Error('The replacement could not be verified. Check the website field before continuing.');
    }

    try {
      assign(replacement);
    } catch {
      throw rejected(true, false);
    }
    if (!sameTarget() || !holds(replacement)) throw rejected(true, false);
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    if (!sameTarget() || !holds(replacement)) throw rejected(true);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (!holds(replacement)) throw rejected(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!sameTarget() || !holds(replacement)) {
      // A web widget can consume the file into a separate node after change.
      // Its eventual acceptance cannot be verified from the original field.
      throw rejected(false);
    }
    const selection = selectionKey(input);
    applied.set(input, {
      key: message.operationKey, configuration: message.configuration, snapshot: current.snapshot.requirements, selection
    });
    return { applied: true, replaced: original.length > 0, selection };
  }
}
