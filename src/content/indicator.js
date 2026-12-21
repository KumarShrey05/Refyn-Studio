const interactive = 'label, button, a, [role="button"], [role="link"], [role="menuitem"], [contenteditable="true"]';
const controls = 'button, [role="button"], label, input[type="button"]';

function visible(element) {
  if (!element?.isConnected || element.closest('[hidden], [inert]')) return false;
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return rect.width > 2 && rect.height > 2 && style.visibility === 'visible' && style.opacity !== '0';
}

function safeAnchor(element) {
  // Sibling placement keeps the indicator out of the website control's click target.
  let outer = element;
  for (let control = element?.closest(interactive); control; control = control.parentElement?.closest(interactive)) {
    outer = control;
  }
  if (!visible(outer) || !outer.parentElement ||
      outer.parentElement.matches('table, thead, tbody, tfoot, tr, select, ul, ol, dl')) return null;
  return outer;
}

function pickAnchor(input, explicitControls, selector) {
  for (const label of input.labels || []) {
    const anchor = safeAnchor(label);
    if (anchor) return anchor;
  }
  if (visible(input)) {
    const anchor = safeAnchor(input);
    if (anchor) return anchor;
  }
  // An opacity-zero input can still be the clickable surface of a custom
  // button. Keep the badge outside the compact wrapper it covers.
  const inputRect = input.getBoundingClientRect();
  const style = getComputedStyle(input);
  const wrapper = input.parentElement;
  if (style.opacity === '0' && style.visibility === 'visible' && style.pointerEvents !== 'none' &&
      inputRect.width > 2 && inputRect.height > 2 && wrapper && !wrapper.matches('body, form, main, section') &&
      wrapper.querySelectorAll(selector).length === 1) {
    const rect = wrapper.getBoundingClientRect();
    if (rect.width <= inputRect.width * 4 && rect.height <= inputRect.height * 4 &&
        rect.left < inputRect.right && rect.right > inputRect.left &&
        rect.top < inputRect.bottom && rect.bottom > inputRect.top) {
      const anchor = safeAnchor(wrapper);
      if (anchor) return anchor;
    }
  }
  const explicit = explicitControls.get(input.id);
  if (explicit?.size === 1 && document.getElementById(input.id) === input) {
    const anchor = safeAnchor(explicit.values().next().value);
    if (anchor) return anchor;
  }

  // Infer proximity for presentation only. Never use this control to identify
  // the input for selection or assignment.
  const wrappingControl = input.closest(interactive);
  if (wrappingControl && wrappingControl.querySelectorAll(selector).length === 1) {
    const anchor = safeAnchor(wrappingControl);
    if (anchor) return anchor;
  }
  for (let parent = input.parentElement, depth = 0; parent && depth < 3; parent = parent.parentElement, depth++) {
    if (parent.matches('body, form, main, section, fieldset') ||
        parent.querySelectorAll(selector).length !== 1 || parent.childElementCount > 12) break;
    const candidates = [...new Set(Array.from(parent.querySelectorAll(controls), safeAnchor).filter(Boolean))];
    if (candidates.length === 1) return candidates[0];
    const pickers = candidates.filter((control) => {
      if (control.matches('[data-pick], [data-file-picker], [data-upload-trigger]')) return true;
      const text = control.getAttribute('aria-label') || control.textContent || '';
      return /\b(?:choose|select|browse|pick|add|upload)\s+(?:a\s+)?(?:files?|images?|photos?|attachments?|documents?)\b/i.test(text) &&
        !/\b(?:clear|remove|reset|cancel)\b/i.test(text);
    });
    if (pickers.length === 1) return pickers[0];
    if (candidates.length > 1) break;
  }
  const dropZone = input.closest('[data-dropzone], [data-drop-target], [ondrop], .dropzone, .drop-zone');
  return dropZone && dropZone.querySelectorAll(selector).length === 1 ? safeAnchor(dropZone) : null;
}

const hosts = new WeakSet();
export function isIndicator(node) {
  return hosts.has(node);
}

export function placeIndicators(inputs, fields, selector) {
  const explicitControls = new Map();
  if (inputs.length) {
    for (const control of document.querySelectorAll('[aria-controls], [aria-owns]')) {
      for (const id of ((control.getAttribute('aria-controls') || '') + ' ' +
        (control.getAttribute('aria-owns') || '')).trim().split(/\s+/)) {
        if (!id) continue;
        if (!explicitControls.has(id)) explicitControls.set(id, new Set());
        explicitControls.get(id).add(control);
      }
    }
  }
  const anchors = new Map();
  for (const input of inputs) {
    const { host } = fields.get(input);
    const anchor = pickAnchor(input, explicitControls, selector);
    if (!anchor) {
      host.remove();
      continue;
    }
    const previous = anchors.get(anchor) || anchor;
    if (previous.nextElementSibling !== host) previous.after(host);
    anchors.set(anchor, host);
  }
}

export function createIndicator(open) {
  const host = document.createElement('span');
  hosts.add(host);
  host.style.cssText = 'all:initial!important;display:inline-flex!important;max-inline-size:100%!important;' +
    'margin:2px 4px!important;vertical-align:middle!important;flex:none!important;position:static!important';
  const root = host.attachShadow({ mode: 'closed' });
  const style = new CSSStyleSheet();
  style.replaceSync(`
    button {
      appearance: none; box-sizing: border-box; display: inline-flex; align-items: center; gap: 5px;
      border: 1px solid #5eead4; border-radius: 6px; padding: 3px 7px; margin: 0;
      background: #123633; color: #f0fdfa; font: 650 11px/1.35 system-ui, sans-serif;
      letter-spacing: .015em; white-space: nowrap; cursor: pointer;
    }
    button::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: #5eead4; }
    button:hover { background: #19524b; }
    button:active { background: #0e2725; }
    button:focus-visible { outline: 2px solid #0891b2; outline-offset: 2px; }
  `);
  root.adoptedStyleSheets = [style];
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Refyn Studio';
  button.title = 'Open Refyn Studio for this upload field';
  button.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      if (await open()) {
        button.title = 'Open Refyn Studio for this upload field';
        button.textContent = 'Refyn Studio';
      }
    } catch {
      button.title = 'Open Refyn Studio from the browser toolbar for this field';
      button.textContent = 'Refyn Studio ↗';
    }
  });
  root.append(button);
  return host;
}
