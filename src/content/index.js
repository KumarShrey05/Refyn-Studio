import { parseRequirements } from './requirements.js';
import { imageType } from '../services/preflight.js';
import { runFileAction, selectionKey } from './applyFile.js';
import { createIndicator, isIndicator, placeIndicators } from './indicator.js';

const selector = 'input[type="file" i]';
const fields = new Map();
const identities = new Map();
const scopeIds = new WeakMap();
const consumedInputs = new WeakMap();
let nextScopeId = 1;
let nextInstance = 1;
let initialized = false;
const fileSummaries = new WeakMap();
const documentId = crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-');
let preferredId = null;
let focusRevision = 0;
let nextId = 1;
let timer;
const operations = new WeakMap();

function notify() {
  chrome.runtime.sendMessage({ type: 'refyn-studio:changed' }).catch(() => {});
}

const policyNodes = new WeakSet();
const policyAttributes = {
  'data-min-size': 'Minimum size', 'data-max-size': 'Maximum size',
  'data-min-bytes': 'Minimum size', 'data-max-bytes': 'Maximum size',
  'data-min-width': 'Minimum width', 'data-max-width': 'Maximum width',
  'data-min-height': 'Minimum height', 'data-max-height': 'Maximum height',
  'data-width': 'Width', 'data-height': 'Height', 'data-aspect-ratio': 'Aspect ratio'
};

function describe(input) {
  const labels = Array.from(input.labels || [], (label) => {
    policyNodes.add(label);
    return label.textContent.trim();
  }).filter(Boolean);
  function linked(element, attributes) {
    return attributes.flatMap((attribute) => (element?.getAttribute(attribute) || '').split(/\s+/)
      .filter(Boolean).map((id) => {
        const linkedNode = document.getElementById(id);
        if (linkedNode) policyNodes.add(linkedNode);
        return linkedNode?.textContent.trim();
      }).filter(Boolean));
  }
  const names = linked(input, ['aria-labelledby']);
  const descriptions = linked(input, ['aria-describedby', 'aria-details']);
  const shared = linked(input.form, ['aria-describedby', 'aria-details']);
  const ariaLabel = input.getAttribute('aria-label') || '';
  const data = Object.entries(policyAttributes).flatMap(([attribute, label]) => {
    const value = input.getAttribute(attribute)?.trim();
    if (!value) return [];
    if (/^\d+$/.test(value) && /size|bytes/.test(attribute)) return [label + ': ' + value + ' bytes'];
    if (/^\d+$/.test(value) && /width|height/.test(attribute)) return [label + ': ' + value + ' px'];
    return [label + ': ' + value];
  });

  // Only promote help text inside a bounded, single-file field group.
  const scoped = [];
  let nearby = '';
  for (let parent = input.parentElement, depth = 0; parent && depth < 3; parent = parent.parentElement, depth++) {
    if (parent.matches('body, main, form') || parent.querySelectorAll(selector).length !== 1 ||
        parent.childElementCount > 16) break;
    policyNodes.add(parent);
    const text = parent.textContent.trim();
    if (text.length <= 400) nearby = text;
    const help = parent.querySelectorAll('small, [data-upload-requirements], [data-file-requirements], [class*="hint"], [class*="help"], [class*="requirement"]');
    for (const element of help) {
      const hint = element.textContent.trim();
      if (hint && hint.length <= 350 && !element.querySelector(selector) &&
          !/\b(?:recommended|suggested|optional|for example)\b/i.test(hint)) scoped.push(hint);
    }
    if (scoped.length) break;
  }
  const groups = [
    ['Linked field text', [...labels, ariaLabel, ...names, ...descriptions]],
    ['Field data attributes', data],
    ['Help text in this upload group', scoped],
    ['Linked form instructions', shared]
  ];
  const instructions = [...new Set(groups.flatMap(([, values]) => values).filter(Boolean))].join(' • ').slice(0, 2800);
  const hint = nearby && !instructions.includes(nearby) && !scoped.length ? nearby.slice(0, 240) : null;
  return {
    label: (labels.join(' ') || ariaLabel || names[0] || input.name || input.id || 'Upload field').slice(0, 100),
    requirements: parseRequirements(input.accept, instructions),
    evidence: {
      sources: [input.accept && 'File input accept attribute', ...groups.filter(([, values]) =>
        values.some(Boolean)).map(([source]) => source)].filter(Boolean),
      nearbyHint: hint
    }
  };
}

function selectField(id) {
  if (preferredId !== id) {
    preferredId = id;
    focusRevision++;
    notify();
  }
}

function createField(input, identity, id = String(nextId++)) {
  const host = createIndicator(async () => {
    reconcile();
    if (fields.get(input)?.id !== id) return false;
    selectField(id);
    const response = await chrome.runtime.sendMessage({ type: 'refyn-studio:open', documentId });
    if (!response?.ok) throw new Error('Use the toolbar to open Refyn Studio.');
    return true;
  });
  const field = {
    id, host, identity, htmlId: input.id, name: input.name, form: input.form, instance: nextInstance++
  };
  fields.set(input, field);
  return field;
}

// Scope names to their owning form. Never infer identity from DOM order,
// nearby upload widgets or a display label alone.
function identityOf(input) {
  if (!input.id && !input.name) return null;
  const scope = input.form || (!input.id ? input.parentElement : null);
  if (scope && !scopeIds.has(scope)) scopeIds.set(scope, nextScopeId++);
  const labels = Array.from(input.labels || [], (label) => label.textContent.trim());
  return JSON.stringify([scope ? scopeIds.get(scope) : null, input.id, input.name,
    labels, input.getAttribute('aria-label'), input.getAttribute('aria-labelledby')]);
}

function reconcile() {
  const inputs = Array.from(document.querySelectorAll(selector)).filter((input) =>
    input.id || consumedInputs.get(input) !== input.parentElement
  );
  const current = new Map(inputs.map((input) => [input, identityOf(input)]));
  const counts = new Map();
  for (const identity of current.values()) {
    if (identity !== null) counts.set(identity, (counts.get(identity) || 0) + 1);
  }
  // Some upload widgets keep the populated input for submission and hand its
  // HTML ID to a new, empty sibling. Only transfer the field on an exact match.
  const newByIdentity = new Map();
  for (const [input, identity] of current) {
    if (!fields.has(input) && identity !== null && counts.get(identity) === 1) {
      newByIdentity.set(identity, input);
    }
  }
  for (const [input, field] of fields) {
    if (!current.has(input) || !field.htmlId || input.id || !input.files?.length) continue;
    const successor = newByIdentity.get(field.identity);
    if (successor?.parentElement === input.parentElement && !successor.files.length &&
        identities.get(field.identity) === field.id) {
      consumedInputs.set(input, input.parentElement);
      current.delete(input);
    }
  }
  // Once a signature is shared, its retired IDs cannot safely be reused.
  for (const [identity, count] of counts) {
    if (count > 1) identities.set(identity, null);
  }
  for (const [input, field] of fields) {
    if (!current.has(input)) {
      field.host.remove();
      fields.delete(input);
    } else if (field.identity !== current.get(input)) {
      if (identities.get(field.identity) === field.id) identities.delete(field.identity);
      // A live node can also be repurposed. Keep its ID for label updates, but
      // require a new choice if it lost a previously assigned field identifier.
      if ((field.htmlId && field.htmlId !== input.id) ||
          (field.name && field.name !== input.name) || field.form !== input.form) {
        field.host.remove();
        fields.delete(input);
      } else {
        field.identity = current.get(input);
        field.htmlId = input.id;
        field.name = input.name;
        field.instance = nextInstance++;
        field.editor = undefined;
      }
    }
  }
  for (const [input, identity] of current) {
    if (fields.has(input)) continue;
    const retiredId = identities.get(identity);
    const field = createField(input, identity, retiredId || undefined);
    if (identity !== null && identities.get(identity) !== null) identities.set(identity, field.id);
  }
  for (const [input, identity] of current) {
    if (identity !== null && identities.get(identity) !== null) identities.set(identity, fields.get(input).id);
  }
  return [...current.keys()];
}

let previousFields;
function describeFields(inputs) {
  return inputs.map((input) => {
    const { id, instance } = fields.get(input);
    return { id, instance, websiteSelection: selectionKey(input), ...describe(input) };
  });
}
function flush() {
  timer = undefined;
  const inputs = reconcile();
  placeIndicators(inputs, fields, selector);
  const snapshot = JSON.stringify(describeFields(inputs));
  if (snapshot !== previousFields) {
    previousFields = snapshot;
    notify();
  }
}

function scheduleFlush() {
  if (timer === undefined) timer = setTimeout(flush, 60);
}

function nearPolicy(node) {
  for (let current = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
       current; current = current.parentElement) {
    if (policyNodes.has(current)) return true;
  }
  return false;
}

const observer = new MutationObserver((records) => {
  const relevant = records.some((record) => {
    if (record.type === 'attributes') {
      const { target, attributeName } = record;
      if (isIndicator(target)) return false;
      if (attributeName === 'style' || attributeName === 'class') {
        return target.matches('input, label, button, [role], [aria-controls], [aria-owns]') ||
          Boolean(target.querySelector(selector));
      }
      return true;
    }
    if (record.type === 'characterData') return nearPolicy(record.target);
    return [...record.addedNodes, ...record.removedNodes].some((node) => {
      if (isIndicator(node)) return !node.isConnected && record.target.isConnected &&
        [...fields.values()].some(({ host }) => host === node);
      return nearPolicy(record.target) || node.nodeType === Node.ELEMENT_NODE &&
        (node.matches(selector + ', label, [id]') || Boolean(node.querySelector(selector + ', label, [id]')));
    });
  });
  if (relevant) scheduleFlush();
  // A frame can disappear without changing the top page's field list.
  if (window === window.top && records.some((record) => [...record.addedNodes, ...record.removedNodes]
      .some((node) => node.nodeType === Node.ELEMENT_NODE && (node.matches('iframe, frame') || node.querySelector('iframe, frame'))))) {
    notify();
  }
});

flush();
observer.observe(document.documentElement, {
  childList: true, subtree: true, characterData: true, attributes: true,
  attributeFilter: ['type', 'accept', 'aria-describedby', 'aria-labelledby', 'aria-label', 'aria-details',
    'id', 'name', 'form', 'for', 'hidden', 'disabled', 'webkitdirectory',
    'class', 'style', 'role', 'inert', 'aria-controls', 'aria-owns',
    'data-upload-requirements', 'data-file-requirements', 'data-pick', 'data-file-picker', 'data-upload-trigger', ...Object.keys(policyAttributes)]
});

function onChange(event) {
  if (!event.target.matches?.(selector)) return;
  const field = fields.get(event.target);
  if (event.isTrusted) {
    reconcile();
    const current = fields.get(event.target);
    if (current) selectField(current.id);
  }
  if (field || fields.has(event.target)) notify();
}
document.addEventListener('change', onChange, true);
window.addEventListener('resize', scheduleFlush);
// Programmatic FileList changes need not fire input/change.
let priorSelection;
const watchSelection = setInterval(() => {
  if (document.hidden) return;
  const selected = [...fields].find(([, field]) => field.id === preferredId)?.[0];
  const next = selected?.isConnected ? preferredId + ':' + selectionKey(selected) : null;
  if (priorSelection !== next) {
    priorSelection = next;
    notify();
  }
}, 900);

async function summarize(file) {
  const detail = { name: file.name, size: file.size, type: file.type };
  if (file.size <= 32 * 1024 ** 2 && (/^image\//.test(file.type) ||
      /\.(jpe?g|png|webp|gif|bmp|avif|ico)$/i.test(file.name))) {
    try {
      const bitmap = await createImageBitmap(file);
      detail.type = await imageType(file) || detail.type;
      detail.width = bitmap.width;
      detail.height = bitmap.height;
      bitmap.close();
    } catch {
      // Size and format can still be checked when Chrome cannot decode the image.
    }
  }
  return detail;
}

function onMessage(message, sender, reply) {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  if (!['refyn-studio:fields', 'refyn-studio:select', 'refyn-studio:deactivate', 'refyn-studio:prepare-apply',
    'refyn-studio:apply', 'refyn-studio:release', 'refyn-studio:file', 'refyn-studio:editor'].includes(message?.type)) return;

  if (message.type !== 'refyn-studio:fields' && message.documentId !== documentId) {
    return reply({ error: 'The page changed. Select the target upload field again.' });
  }
  if (message.type === 'refyn-studio:deactivate') {
    focusRevision++;
    return reply({ ok: true });
  }
  const inputs = reconcile();
  if (message.type === 'refyn-studio:fields') {
    if (!initialized && inputs.length) {
      initialized = true;
      if (!preferredId && inputs.length === 1) preferredId = fields.get(inputs[0]).id;
    }
    return reply({
      host: location.hostname,
      documentId,
      preferredId,
      focusRevision,
      fields: describeFields(inputs)
    });
  }

  const input = inputs.find((candidate) => fields.get(candidate).id === message.id);
  if (message.type === 'refyn-studio:release') {
    if (input && operations.get(input)?.id === message.operationId) operations.delete(input);
    return reply({ ok: true });
  }
  if (message.type === 'refyn-studio:select') {
    if (!input || focusRevision !== message.focusRevision) {
      return reply({ error: 'The upload field selection changed or is unavailable. Choose an available field.' });
    }
    selectField(message.id);
    return reply({ ok: true, focusRevision });
  }
  if (!input || preferredId !== message.id || focusRevision !== message.focusRevision) {
    return reply({ error: 'The target upload field changed or is unavailable. Select it and try again.' });
  }

  if (message.type === 'refyn-studio:editor') {
    const field = fields.get(input);
    if (message.instance !== field.instance) return reply({ error: 'This upload field was recreated.' });
    if (message.patch) {
      const { patch } = message;
      if (patch.file?.data && patch.file.data.length > 4 * Math.ceil(32 * 1024 ** 2 / 3)) {
        return reply({ error: 'Local file persistence is limited to 32 MiB.' });
      }
      if (patch.file) {
        let bytes = patch.file.data.length;
        for (const other of fields.values()) if (other !== field) bytes += other.editor?.file?.data.length || 0;
        if (bytes > 64 * 1024 ** 2) return reply({ error: 'Clear another local selection to free space on this page.' });
      }
      field.editor = { ...field.editor, ...patch };
      field.editorRevision = (field.editorRevision || 0) + 1;
      return reply({ ok: true });
    }
    return reply({ editor: field.editor || {} });
  }

  if (message.type === 'refyn-studio:prepare-apply' || message.type === 'refyn-studio:apply') {
    if (message.type === 'refyn-studio:prepare-apply' && typeof message.readSource !== 'boolean') return;
    if (message.operationId) {
      const current = operations.get(input);
      if (message.type === 'refyn-studio:prepare-apply') {
        if (current && current.expires > Date.now()) return reply({ error: 'This field already has a processing operation.' });
        operations.set(input, { id: message.operationId, expires: Date.now() + 120_000, editorRevision: fields.get(input).editorRevision });
      } else if (current?.id !== message.operationId || current.expires <= Date.now()) {
        return reply({ error: 'This processing operation expired. Try again.' });
      }
    }
    const resolveTarget = () => {
      const current = reconcile().find((candidate) => fields.get(candidate).id === message.id);
      if (!current || preferredId !== message.id || focusRevision !== message.focusRevision ||
          (message.operationId && (operations.get(current)?.id !== message.operationId ||
            operations.get(current).editorRevision !== fields.get(current).editorRevision))) {
        throw new Error('The target upload field changed or is unavailable. Select it and try again.');
      }
      return { input: current, instance: fields.get(current).instance };
    };
    runFileAction(message, describe, resolveTarget).then(
      (result) => reply(result),
      (error) => reply({ error: error.message || 'The website could not replace the file.' })
    );
    return true;
  }
  if (message.type === 'refyn-studio:file') {
    const file = input?.files?.[0];
    if (!file) return reply({ file: null });
    const count = input.files.length;
    if (!fileSummaries.has(file)) fileSummaries.set(file, summarize(file));
    fileSummaries.get(file).then((data) => reply({ file: data, count }), () => reply({ file: null }));
    return true;
  }
}
chrome.runtime.onMessage.addListener(onMessage);
chrome.runtime.onConnect?.addListener((port) => {
  if (port.sender?.id !== chrome.runtime.id || !port.sender.url?.startsWith(chrome.runtime.getURL('')) ||
      !port.name.startsWith('refyn-studio:operation:')) return;
  const id = port.name.slice('refyn-studio:operation:'.length);
  port.onDisconnect.addListener(() => {
    for (const input of fields.keys()) if (operations.get(input)?.id === id) operations.delete(input);
  });
});
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  observer.disconnect();
  clearTimeout(timer);
  clearInterval(watchSelection);
  document.removeEventListener('change', onChange, true);
  window.removeEventListener('resize', scheduleFlush);
  chrome.runtime.onMessage.removeListener(onMessage);
});
