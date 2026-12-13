import { parseRequirements } from './requirements.js';
import { runFileAction } from './applyFile.js';

const selector = 'input[type="file" i]';
const fields = new Map();
const pending = new Set();
const fileSummaries = new WeakMap();
const documentId = crypto.randomUUID?.() || String(performance.timeOrigin);
let preferredId = null;
let focusRevision = 0;
let nextId = 1;
let timer;

function notify() {
  chrome.runtime.sendMessage({ type: 'refyn-studio:changed' }).catch(() => {});
}

function describe(input) {
  const labels = Array.from(input.labels || [], (label) => label.textContent.trim()).filter(Boolean);
  const references = ['aria-labelledby', 'aria-describedby', 'aria-details'].flatMap((attribute) =>
    (input.getAttribute(attribute) || '').split(/\s+/).filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent || '')
  );
  const ariaLabel = input.getAttribute('aria-label') || '';
  const nearby = [];
  for (let parent = input.parentElement, depth = 0; parent && depth < 3; parent = parent.parentElement, depth++) {
    // Broad wrappers can contain instructions for several unrelated fields.
    if (parent === document.body || parent.matches('form, main, section') ||
        parent.querySelectorAll(selector).length > 1 || parent.childElementCount > 16) break;
    const text = parent.textContent.trim();
    if (text.length <= 650) nearby.push(text);
  }
  const instructions = [...new Set([...labels, ariaLabel, ...references, ...nearby])].join(' • ').slice(0, 2200);
  return {
    label: (labels.join(' ') || ariaLabel || references[0]?.trim() || input.name || input.id || 'Upload field').slice(0, 100),
    requirements: parseRequirements(input.accept, instructions)
  };
}

function isVisible(element) {
  return element.getClientRects().length && getComputedStyle(element).visibility === 'visible';
}

function placeIndicator(input, field) {
  const label = Array.from(input.labels || []).find(isVisible);
  const anchor = label || (isVisible(input) ? input.closest('label, button, a') || input : null);
  if (!anchor || !anchor.parentElement || anchor.parentElement.closest('label, button, a')) {
    field.host.remove();
    return;
  }
  if (anchor.nextElementSibling !== field.host) anchor.after(field.host);
}

function createField(input) {
  const id = String(nextId++);
  const host = document.createElement('span');
  host.style.cssText = 'all:initial!important;display:inline-block!important;margin:2px 4px!important;vertical-align:middle!important';
  const root = host.attachShadow({ mode: 'closed' });
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Refyn Studio';
  button.title = 'Check files for this upload field';
  button.style.cssText = 'all:revert;font:600 11px system-ui;color:#164e63;background:#ecfeff;border:1px solid #a5dbe1;border-radius:5px;padding:3px 6px;cursor:pointer';
  button.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    preferredId = id;
    focusRevision++;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'refyn-studio:open' });
      if (!response?.ok) throw new Error();
      button.textContent = 'Refyn Studio';
    } catch {
      button.textContent = 'Open via toolbar';
    }
    notify();
  });
  root.append(button);
  const field = { id, host };
  fields.set(input, field);
  return field;
}

const observer = new MutationObserver((records) => {
  for (const record of records) {
    if (record.type === 'attributes') {
      if (record.target.matches(selector) || fields.has(record.target)) pending.add(record.target);
      else if (record.target.matches('label')) {
        for (const input of fields.keys()) pending.add(input);
      }
      continue;
    }
    for (const node of record.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches(selector)) pending.add(node);
      for (const input of node.querySelectorAll(selector)) pending.add(input);
      if (node.matches('label') || node.querySelector('label')) {
        for (const input of fields.keys()) pending.add(input);
      }
    }
    if (record.removedNodes.length && fields.size) {
      for (const [input, field] of fields) {
        if (!input.isConnected || !field.host.isConnected && input.labels?.length) pending.add(input);
      }
    }
  }
  if (pending.size && timer === undefined) timer = setTimeout(flush, 60);
});

function flush() {
  timer = undefined;
  for (const input of pending) {
    const existing = fields.get(input);
    if (input.isConnected && input.matches(selector)) {
      placeIndicator(input, existing || createField(input));
    } else if (existing) {
      existing.host.remove();
      fields.delete(input);
      if (preferredId === existing.id) preferredId = null;
    }
  }
  if (pending.size) notify();
  pending.clear();
}

for (const input of document.querySelectorAll(selector)) pending.add(input);
flush();
observer.observe(document.documentElement, {
  childList: true, subtree: true, attributes: true,
  attributeFilter: ['type', 'accept', 'aria-describedby', 'aria-labelledby', 'aria-label', 'aria-details', 'id', 'name', 'for', 'hidden']
});

function onChange(event) {
  const field = fields.get(event.target);
  if (field) {
    preferredId = field.id;
    focusRevision++;
    notify();
  }
}
document.addEventListener('change', onChange, true);

async function summarize(file) {
  const detail = { name: file.name, size: file.size, type: file.type };
  if (file.size <= 32 * 1024 ** 2 && (/^image\//.test(file.type) ||
      /\.(jpe?g|png|webp|gif|bmp|avif|ico)$/i.test(file.name))) {
    try {
      const bitmap = await createImageBitmap(file);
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
  if (message?.type === 'refyn-studio:fields') {
    reply({
      host: location.hostname,
      documentId,
      preferredId,
      focusRevision,
      fields: Array.from(fields, ([input, field]) => ({ id: field.id, ...describe(input) }))
    });
  }
  if (message?.type === 'refyn-studio:prepare-apply' || message?.type === 'refyn-studio:apply') {
    if (message.documentId !== documentId || typeof message.id !== 'string') {
      return reply({ error: 'The page changed. Select the target upload field again.' });
    }
    if (message.type === 'refyn-studio:prepare-apply' && typeof message.readSource !== 'boolean') return;
    const input = [...fields].find(([, field]) => field.id === message.id)?.[0];
    runFileAction(message, input, describe).then(
      (result) => reply(result),
      (error) => reply({ error: error.message || 'The website could not replace the file.' })
    );
    return true;
  }
  if (message?.type === 'refyn-studio:file' && typeof message.id === 'string') {
    const input = [...fields].find(([, field]) => field.id === message.id)?.[0];
    const file = input?.files?.[0];
    if (!file) return reply({ file: null });
    const count = input.files.length;
    if (!fileSummaries.has(file)) fileSummaries.set(file, summarize(file));
    fileSummaries.get(file).then((data) => reply({ file: data, count }), () => reply({ file: null }));
    return true;
  }
}
chrome.runtime.onMessage.addListener(onMessage);
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  observer.disconnect();
  clearTimeout(timer);
  document.removeEventListener('change', onChange, true);
  chrome.runtime.onMessage.removeListener(onMessage);
});
