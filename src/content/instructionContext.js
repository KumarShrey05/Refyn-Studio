const fileInput = 'input[type="file"]';
const headingSelector = 'h1,h2,h3,h4,h5,h6,legend';
const instructionBlock = 'p,ol,ul,dl,table,section,article,aside,div,[data-upload-requirements],[data-file-requirements]';
const controlRegion = 'form,nav,footer,dialog,template,script,style,output,select,button';
const readText = (node) => (node.innerText ?? node.textContent).trim();
const optional = /\b(?:recommend(?:ed|ation)?|suggest(?:ed|ion)?|optional|prefer(?:red|ably)?|for example|e\.g\.)\b/i;
const shared = /^(?:all\s+(?:(?:uploaded|upload)\s+)?(?:files?|documents?|attachments?)|each\s+(?:uploaded\s+)?file)\s*(?:[—–:\-]\s*|\b(?=must|shall|should|cannot|may not))/i;

export function normalizeFieldName(text) {
  return String(text || '').normalize('NFKC').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function aliasIndex(inputs, aliases) {
  const map = new Map();
  for (const input of inputs) {
    for (const alias of aliases(input).map(normalizeFieldName).filter(Boolean)) {
      if (!map.has(alias)) map.set(alias, new Set());
      map.get(alias).add(input);
    }
  }
  return map;
}

export function classifyInstruction(text, names, inherited = null) {
  const value = text.trim();
  if (!value || optional.test(value)) return null;
  if (shared.test(value)) return { text: value.replace(shared, '').trim(), target: null, shared: true };
  const labelled = /^(.{1,120}?)(?:\s*[—–:]\s*|\s+-\s+)/u.exec(value);
  if (labelled) {
    const match = names.get(normalizeFieldName(labelled[1]).replace(/ (?:upload )?(?:requirements|instructions|criteria)$/, ''));
    if (match) return match.size === 1 ? { text: value.slice(labelled[0].length), target: [...match][0] } : null;
  }
  const named = /^(.{1,120}?)\s+(?=(?:must|shall|should|requires?)\b)/i.exec(value);
  if (named) {
    const match = names.get(normalizeFieldName(named[1]));
    if (match) return match.size === 1 ? { text: value.slice(named[0].length), target: [...match][0] } : null;
    // A different named subject in a heading group must not inherit that heading.
    if (inherited && !/^(?:file(?:name| name| size)?|image|dimensions?|height|width|size|aspect ratio|format)$/i.test(named[1])) return null;
  }
  if (inherited && labelled && !/^(?:(?:required|allowed|accepted|supported|exact|minimum|maximum|min|max|file)\s+)*(?:formats?|types?|extensions?|size|width|height|dimensions?|resolution|aspect ratio|file ?name(?: length| pattern)?)$/i.test(labelled[1])) {
    return null;
  }
  return inherited ? { text: value, target: inherited, inherited: true } : null;
}

export function instructionVisible(node) {
  for (let element = node; element; element = element.parentElement) {
    if (element.hidden || element.getAttribute('aria-hidden') === 'true' || element.hasAttribute('inert')) return false;
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    if (style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility)) return false;
    if (element.tagName === 'DETAILS' && !element.open && !element.querySelector('summary')?.contains(node)) return false;
  }
  return true;
}

function instructionsHeading(text) {
  return /\b(?:instructions?|upload requirements?|attachment requirements?|document requirements?|file requirements?|enclosures)\b/i.test(text);
}

function preceding(scope, fieldSelector, track, names) {
  const roots = [];
  // Only the uninterrupted preamble belonging to this form or named section.
  // The previous form, other upload section, or unrelated heading ends discovery.
  if (scope.parentElement) track.discovery.add(scope.parentElement);
  for (let sibling = scope.previousElementSibling, count = 0; sibling && count < 18; sibling = sibling.previousElementSibling, count++) {
    if (sibling.matches(controlRegion + ',' + fieldSelector) || sibling.querySelector('form,' + fieldSelector)) break;
    if (sibling.matches(headingSelector)) {
      const name = normalizeFieldName(sibling.textContent).replace(/ (?:upload )?(?:requirements|instructions|criteria)$/, '');
      if (!instructionsHeading(sibling.textContent) && !names.has(name)) {
        return roots.some((node) => node.matches(headingSelector)) ? roots : [];
      }
      roots.unshift(sibling);
      if (names.has(name)) continue;
      break;
    }
    if (!sibling.matches(instructionBlock)) break;
    const title = sibling.matches('div,section,article,aside') && sibling.querySelector(headingSelector);
    if (title && !sibling.matches('[data-upload-requirements],[data-file-requirements]') &&
        !instructionsHeading(title.textContent) &&
        !names.has(normalizeFieldName(title.textContent).replace(/ (?:upload )?(?:requirements|instructions|criteria)$/, ''))) break;
    roots.unshift(sibling);
  }
  return roots;
}

function headerPrefix(value) {
  const name = normalizeFieldName(value);
  if (/^(?:allowed |accepted |required |file )*(?:formats?|types?|extensions?)$/.test(name)) return 'Allowed formats: ';
  if (/^(?:maximum|max|minimum|min|exact)(?: file)? size$/.test(name)) return name + ': ';
  if (/^(?:(?:maximum|max|minimum|min) )?(?:dimensions?|height|width|resolution|aspect ratio|filename)$/.test(name)) return name + ': ';
  return '';
}

function collectScope(scope, inputs, aliases, track, external) {
  const names = aliasIndex(inputs, aliases);
  const result = new Map(inputs.map((input) => [input, []]));
  const seen = new Map(inputs.map((input) => [input, new Set()]));
  let unconfirmed = '';
  let budget = 240;
  function add(entry, node, source) {
    if (!entry?.text || entry.text.length > 1200 || optional.test(entry.text)) return;
    const targets = entry.shared ? inputs : [entry.target];
    for (const target of targets) {
      if (!seen.has(target) || seen.get(target).has(entry.text)) continue;
      seen.get(target).add(entry.text);
      result.get(target).push({ text: entry.text, source, confidence: entry.shared || entry.inherited ? 'contextually confirmed' : 'high',
        scope: entry.shared ? 'shared' : 'field', mandatory: true, node });
    }
  }
  function classify(text, node, inherited, source) {
    const entry = classifyInstruction(text, names, inherited);
    if (entry) add(entry, node, source);
    else if (!unconfirmed && /\b(?:minimum|maximum|only|must|recommended|optional|suggested)\b/i.test(text)) {
      unconfirmed = text.slice(0, 240);
    }
  }
  function namedHeading(text) {
    const key = normalizeFieldName(text).replace(/ (?:upload )?(?:requirements|instructions|criteria)$/, '');
    const match = names.get(key);
    return match?.size === 1 ? [...match][0] : null;
  }
  function walk(nodes, inherited = null) {
    let context = inherited;
    for (const node of nodes) {
      if (--budget < 0) break;
      if (node.matches(controlRegion)) continue;
      track.policy.add(node);
      if (!instructionVisible(node)) continue;
      if (node.matches('fieldset,section,[role="group"]') && node.querySelector(fileInput)) continue;
      if (node.matches(headingSelector)) {
        context = namedHeading(node.textContent);
        continue;
      }
      if (node.matches('table')) {
        const headers = [...(node.tHead?.rows[0]?.cells || node.rows[0]?.cells || [])];
        if (!headers.length || !headers.every((cell) => cell.tagName === 'TH' && cell.colSpan === 1 && cell.rowSpan === 1)) continue;
        if (!/^(?:upload field|document(?: type)?|file(?: type)?|attachment|field|enclosure|item)$/.test(normalizeFieldName(headers[0].textContent))) continue;
        for (const row of [...node.rows].slice(0, 65)) {
          if (!instructionVisible(row) || row.querySelector(fileInput) || row.cells.length !== headers.length ||
              [...row.cells].some((cell) => cell.colSpan !== 1 || cell.rowSpan !== 1)) continue;
          const target = namedHeading(row.cells[0].textContent);
          if (!target) continue;
          for (let index = 1; index < row.cells.length; index++) {
            const cell = row.cells[index];
            const prefix = headerPrefix(headers[index].textContent);
            if (prefix && instructionVisible(cell)) {
              const value = readText(cell);
              const unit = /(?:width|height): $/.test(prefix) && /^\d+$/.test(value) ? ' px' : '';
              add({ target, text: prefix + value + unit }, cell, 'Upload instruction table');
            }
          }
        }
      } else if (node.matches('dl')) {
        let target = null;
        for (const child of [...node.children].slice(0, 64)) {
          if (!instructionVisible(child)) continue;
          if (child.matches('dt')) target = namedHeading(child.textContent);
          if (child.matches('dd')) classify(readText(child), child, target, 'Upload description list');
        }
      } else if (node.matches('li,p,small') && !node.querySelector(fileInput + ',h1,h2,h3,h4,h5,h6,ol,ul,dl,table')) {
        classify(readText(node), node, context, 'Scoped upload instructions');
      } else if (node.children.length) {
        const title = node.matches('li') && node.firstElementChild?.matches('strong,b') &&
          namedHeading(node.firstElementChild.textContent);
        walk(node.children, title || context);
      } else if (node.matches('[data-upload-requirements],[data-file-requirements]')) {
        classify(readText(node), node, context, 'Scoped upload instructions');
      }
    }
  }
  track.policy.add(scope);
  const preamble = [];
  if (external) {
    for (let anchor = scope; anchor && !anchor.matches('body,main,html'); anchor = anchor.parentElement) {
      preamble.unshift(...preceding(anchor, fileInput, track, names));
      const parent = anchor.parentElement;
      if (preamble.length || !parent || parent.matches('body,main,html,form') ||
          parent.querySelectorAll(fileInput).length !== inputs.length) break;
    }
  }
  walk(preamble);
  walk(scope.children);
  return { result, unconfirmed };
}

export function contextualInstructions(inputs, aliases, track) {
  const scopes = new Map();
  for (const input of inputs) {
    const scope = input.form || input.closest('fieldset,section,[role="group"]');
    if (!scope) continue;
    if (!scopes.has(scope)) scopes.set(scope, []);
    scopes.get(scope).push(input);
  }
  const resolved = new Map();
  for (const [scope, scoped] of scopes) {
    const { result, unconfirmed } = collectScope(scope, scoped, aliases, track, true);
    for (const [input, records] of result) resolved.set(input, { records, unconfirmed });
    // A fieldset can explicitly scope shared instructions to a subset of a form.
    const fieldsets = new Map();
    for (const input of scoped) {
      const group = input.closest('fieldset,section,[role="group"]');
      if (!group || group === scope || !scope.contains(group)) continue;
      if (!fieldsets.has(group)) fieldsets.set(group, []);
      fieldsets.get(group).push(input);
    }
    for (const [group, groupInputs] of fieldsets) {
      const nested = collectScope(group, groupInputs, aliases, track, false);
      for (const [input, records] of nested.result) resolved.get(input).records.push(...records);
    }
  }
  return resolved;
}
