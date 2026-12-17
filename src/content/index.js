import { parseRequirements } from './requirements.js';
import { runFileAction } from './applyFile.js';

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

function selectField(id) {
  if (preferredId !== id) {
    preferredId = id;
    focusRevision++;
    notify();
  }
}

function createField(input, identity, id = String(nextId++)) {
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
    reconcile();
    if (fields.get(input)?.id !== id) return;
    selectField(id);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'refyn-studio:open' });
      if (!response?.ok) throw new Error();
      button.textContent = 'Refyn Studio';
    } catch {
      button.textContent = 'Open via toolbar';
    }
  });
  root.append(button);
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

const indicatorHosts = new WeakSet();
let previousFields;
function describeFields(inputs) {
  return inputs.map((input) => {
    const { id, instance } = fields.get(input);
    return { id, instance, ...describe(input) };
  });
}
function flush() {
  timer = undefined;
  const inputs = reconcile();
  for (const input of inputs) {
    const field = fields.get(input);
    indicatorHosts.add(field.host);
    placeIndicator(input, field);
  }
  const snapshot = JSON.stringify(describeFields(inputs));
  if (snapshot !== previousFields) {
    previousFields = snapshot;
    notify();
  }
}

const observer = new MutationObserver((records) => {
  const relevant = records.some((record) => {
    if (record.type === 'attributes') return !indicatorHosts.has(record.target);
    if (record.type === 'characterData') return true;
    return [...record.addedNodes, ...record.removedNodes].some((node) => !indicatorHosts.has(node));
  });
  if (relevant && timer === undefined) timer = setTimeout(flush, 60);
});

flush();
observer.observe(document.documentElement, {
  childList: true, subtree: true, characterData: true, attributes: true,
  attributeFilter: ['type', 'accept', 'aria-describedby', 'aria-labelledby', 'aria-label', 'aria-details',
    'id', 'name', 'form', 'for', 'hidden', 'disabled', 'webkitdirectory']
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
  if (!['refyn-studio:fields', 'refyn-studio:select', 'refyn-studio:prepare-apply',
    'refyn-studio:apply', 'refyn-studio:file'].includes(message?.type)) return;

  if (message.type !== 'refyn-studio:fields' && message.documentId !== documentId) {
    return reply({ error: 'The page changed. Select the target upload field again.' });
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

  if (message.type === 'refyn-studio:prepare-apply' || message.type === 'refyn-studio:apply') {
    if (message.type === 'refyn-studio:prepare-apply' && typeof message.readSource !== 'boolean') return;
    runFileAction(message, input, describe, fields.get(input).instance).then(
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
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  observer.disconnect();
  clearTimeout(timer);
  document.removeEventListener('change', onChange, true);
  chrome.runtime.onMessage.removeListener(onMessage);
});
