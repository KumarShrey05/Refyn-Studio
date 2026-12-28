import { parseFilenameRules } from '../services/filenames.js';
import { normalizeMime } from '../services/validation.js';
import { parseRatio } from '../services/constraints.js';

const quantity = '(\\d+(?:\\.\\d+)?)';
const unit = '(bytes?|[kmg]i?b|b)';
const amount = quantity + '\\s*' + unit;
const knownFormats = 'jpe?g|jfif|png|webp|gif|bmp|tiff?|heic|heif|avif|svg|pdf|docx?|xlsx?|csv|txt|zip';
const formatToken = '\\.?(?:' + knownFormats + ')\\b';
const formatList = formatToken + '(?:\\s*(?:,\\s*(?:(?:or|and)\\s+)?|/|or\\b|and\\b)\\s*' + formatToken + ')*';
const pair = '(\\d{1,6})\\s*(?:px\\s*)?[×x]\\s*(\\d{1,6})';
const pixels = '(?:px|pixels?)';
const separator = '\\s*(?:must be|is|of)?\\s*[:=]?\\s*';

function bytes(number, label, exclusive = false) {
  const suffix = label.toLowerCase();
  const exponent = 'kmg'.indexOf(suffix[0]) + 1;
  const base = suffix.includes('i') ? 1024 : 1000;
  const exact = Number(number) * base ** exponent;
  const value = exclusive ? Math.ceil(exact) - 1 : Math.round(exact);
  return Number.isSafeInteger(value) ? value : null;
}

export function parseRequirements(accept, instructions) {
  let text = instructions.replace(/\s+/g, ' ');
  const groups = [];
  function addFormats(tokens) {
    const group = [...new Set(tokens.map(normalizeMime))];
    if (group.length && !groups.some((prior) => prior.length === group.length && group.every((token) => prior.includes(token)))) {
      groups.push(group);
    }
  }
  addFormats(accept.toLowerCase().split(',').map((token) => token.trim())
    .filter((token) => /^(?:\.[\w+-]+|[\w.+-]+\/(?:[\w.+-]+|\*))$/.test(token)));
  const formatClauses = new RegExp(
    '\\b(?:allowed\\s+(?:file\\s+)?(?:formats?|types?|extensions?)|(?:supported|accepted)\\s+(?:formats?|types?|extensions?)|(?:file\\s+)?formats?|file\\s+types?)\\s*[:=]\\s*(' + formatList +
    ')|\\b(?:must be|accepts?)\\s+(' + formatList + ')|\\bonly\\s+(?:upload\\s+)?(' + formatList + ')|\\b(' + formatList + ')\\s+(?:files?\\s+)?(?:only|allowed|accepted)\\b', 'gi');
  function addFormatList(list, requireAll = false) {
    const tokens = (list.match(new RegExp(formatToken, 'gi')) || []).map((token) => {
      const format = token.replace(/^\./, '').toLowerCase();
      return /^jpe?g$/.test(format) && !token.startsWith('.') ? 'image/jpeg' : '.' + format;
    });
    if (requireAll && /\band\b/i.test(list) && !/\bor\b|\//i.test(list)) {
      for (const token of tokens) addFormats([token]);
    } else {
      addFormats(tokens);
    }
  }
  for (const clause of text.matchAll(formatClauses)) {
    addFormatList(clause[1] || clause[2] || clause[3] || clause[4]);
  }

  // Recognize explicit mandatory format wording in already field-scoped text.
  // Separate clauses are independent constraints; a list of accepted formats
  // remains a set of alternatives unless it explicitly requires both/all.
  const mandatoryFormats = new RegExp(
    '\\brequires?\\s+(?:(both|all)\\s+)?(?:an?\\s+)?(' + formatList + ')(?![\\w/\\-]|\\.[\\w])' +
    '|\\brequired\\s+(?:(?:file|image)\\s+)?(?:formats?|types?|extensions?)\\s*[:=]\\s*(' + formatList + ')(?![\\w/\\-]|\\.[\\w])' +
    '|(?:^|[^\\w./-])(?:(both|all)\\s+)?(' + formatList + ')\\s+(?:(?:image|file|format|extension)s?\\s+)?(?:is\\s+|are\\s+)?(?:required|mandatory)\\b', 'gi');
  for (const fragment of instructions.replace(/\be\.g\./gi, 'for example').split(/[•;\n!?]|\.(?=\s|$)/)) {
    // Do not turn negations, recommendations or examples into hard constraints.
    if (/\b(?:not|never|without|no|optional|recommend(?:ed|ation)?|suggest(?:ed|ion)?|prefer(?:red|ably)?|for example|unless|if|may|might|could)\b/i.test(fragment)) continue;
    for (const clause of fragment.matchAll(mandatoryFormats)) {
      addFormatList(clause[2] || clause[3] || clause[5], Boolean(clause[1] || clause[4]));
    }
  }

  for (const fragment of instructions.split(/[•;\n]/)) {
    const alternatives = new RegExp('^\\s*(' + formatList + ')(?=\\s*(?:[,.;]|$))', 'i').exec(fragment);
    if (!alternatives || !/\bor\b|\//i.test(alternatives[1])) continue;
    addFormats((alternatives[1].match(new RegExp(formatToken, 'gi')) || []).map((token) => {
      const value = token.toLowerCase();
      return /^jpe?g$/.test(value) ? 'image/jpeg' : value.startsWith('.') ? value : '.' + value;
    }));
  }

  const requirements = {
    filename: parseFilenameRules(instructions),
    forbidPadding: /\b(?:no padding|padding (?:is )?(?:not allowed|prohibited)|do not (?:add|use) padding)\b/i.test(text),
    formats: [...new Set(groups.flat())], formatGroups: groups,
    minBytes: null, maxBytes: null, width: null, height: null,
    minPages: null, maxPages: null, minWidth: null, maxWidth: null, minHeight: null, maxHeight: null, ratio: null, issues: []
  };
  function limit(key, value) {
    if (value === null) {
      requirements.issues.push('A stated file size exceeds the supported numeric range.');
    } else if (requirements[key] === null) {
      requirements[key] = value;
    } else {
      requirements[key] = (key.startsWith('min') ? Math.max : Math.min)(requirements[key], value);
    }
  }
  const range = new RegExp('\\b(?:(?:file\\s+)?size\\s*(?:must be\\s*)?[:=]?\\s*(?:between\\s+)?|between\\s+)' +
    quantity + '\\s*' + unit + '?\\s*(?:[-–—]|to\\b|and\\b)\\s*' + amount + '\\b', 'gi');
  text = text.replace(range, (_, start, startUnit, end, endUnit) => {
    limit('minBytes', bytes(start, startUnit || endUnit));
    limit('maxBytes', bytes(end, endUnit));
    return ' ';
  });
  const exactSize = new RegExp('\\b(?:exact(?:ly)?\\s+(?:file\\s+size\\s*[:=]?\\s*)?|file\\s+size\\s+must be\\s+exactly\\s+)' + amount + '\\b', 'gi');
  for (const match of text.matchAll(exactSize)) {
    const value = bytes(match[1], match[2]);
    limit('minBytes', value);
    limit('maxBytes', value);
  }
  const strictlyBelow = new RegExp('\\b(?:less than|smaller than|under)\\s+' + amount + '\\b', 'gi');
  for (const match of text.matchAll(strictlyBelow)) {
    limit('maxBytes', bytes(match[1], match[2], true));
  }
  const axisPhrase = /\b(width|height)\s+(?:must be|should be|must|should)\s+(at least|at most|not exceed)\s+(\d{1,6})\s*(?:px|pixels?)\b/gi;
  text = text.replace(axisPhrase, (_, axis, bound, value) => {
    limit((bound.toLowerCase() === 'at least' ? 'min' : 'max') + axis[0].toUpperCase() + axis.slice(1).toLowerCase(), Number(value));
    return ' ';
  });
  const sizeLabels = [
    ['minBytes', 'min(?:imum)?(?:\\s+(?:allowed\\s+)?(?:file\\s+)?size)?|at least|no smaller than', 'min(?:imum)?'],
    ['maxBytes', 'max(?:imum)?(?:\\s+(?:allowed\\s+)?(?:file\\s+)?size)?|up to|at most|no larger than|(?:should|must) not exceed|(?:file\\s+)?size\\s+limit', 'max(?:imum)?|limit']
  ];
  for (const [key, prefix, suffix] of sizeLabels) {
    const pattern = new RegExp('\\b(?:' + prefix + ')\\b' + separator + amount + '\\b|\\b' + amount +
      '\\s*(?:' + suffix + ')\\b', 'gi');
    for (const match of text.matchAll(pattern)) limit(key, bytes(match[1] || match[3], match[2] || match[4]));
  }

  const dimension = '(?:dimensions?|resolution|width\\s*[×x]\\s*height)';
  const dimensionRange = new RegExp('\\b' + dimension + '\\b' + separator +
    '(?:between\\s+)?' + pair + '\\s*(?:' + pixels + ')?\\s*(?:[-–—]|to\\b|and\\b)\\s*' +
    pair + '\\b(?:\\s*' + pixels + ')?', 'gi');
  text = text.replace(dimensionRange, (_, minW, minH, maxW, maxH) => {
    limit('minWidth', Number(minW));
    limit('minHeight', Number(minH));
    limit('maxWidth', Number(maxW));
    limit('maxHeight', Number(maxH));
    return ' ';
  });
  const qualifiers = [
    ['min', 'min(?:imum)?|at least|no smaller than'],
    ['max', 'max(?:imum)?|at most|up to|no larger than']
  ];
  for (const [key, qualifier] of qualifiers) {
    const pairs = new RegExp('\\b(?:' + qualifier + ')\\s*(?:(?:image|photo(?:graph)?)\\s+)?(?:' + dimension +
      '\\b)?' + separator + pair + '\\s*(?:' + pixels + ')?\\b', 'gi');
    text = text.replace(pairs, (_, w, h) => {
      limit(key + 'Width', Number(w));
      limit(key + 'Height', Number(h));
      return ' ';
    });
    const axes = new RegExp('\\b(?:' + qualifier + ')\\s*(width|height)\\b' + separator +
      '(\\d{1,6})\\s*(?:' + pixels + ')?\\b', 'gi');
    text = text.replace(axes, (_, axis, value) => {
      limit(key + axis[0].toUpperCase() + axis.slice(1).toLowerCase(), Number(value));
      return ' ';
    });
  }
  function exact(key, value) {
    if (requirements[key] !== null && String(requirements[key]) !== String(value)) {
      requirements.issues.push('Different exact ' + (key === 'ratio' ? 'aspect ratios' : key + ' values') + ' are required.');
    }
    requirements[key] = value;
  }
  const pairs = new RegExp('\\b(?:' + dimension + '\\b' + separator + pair + '\\b|'+ pair + '\\s*' + pixels + '\\b)', 'gi');
  for (const match of text.matchAll(pairs)) {
    exact('width', Number(match[1] || match[3]));
    exact('height', Number(match[2] || match[4]));
  }
  const axes = new RegExp('\\b(width|height)\\b' + separator + '(\\d{1,6})\\s*' + pixels + '\\b', 'gi');
  for (const match of text.matchAll(axes)) exact(match[1].toLowerCase(), Number(match[2]));
  if (/\b(?:square (?:image|photo|aspect ratio)|(?:image|photo) must be square)\b/i.test(text)) exact('ratio', [1, 1]);
  const ratios = /\baspect\s+ratio\s*(?:must be|is|of)?\s*[:=]?\s*(\d{1,6}\s*[:/]\s*\d{1,6})\b/gi;
  for (const match of text.matchAll(ratios)) {
    const ratio = parseRatio(match[1]);
    if (ratio) exact('ratio', ratio);
    else requirements.issues.push('The aspect ratio must use positive values.');
  }
  for (const match of text.matchAll(/\b(\d{1,6}\s*[:/]\s*\d{1,6})\s+aspect\s+ratio\b/gi)) {
    const ratio = parseRatio(match[1]);
    if (ratio) exact('ratio', ratio);
  }
  for (const fragment of instructions.split(/[.!?;•\n]/)) {
    if (/\b(?:optional|recommend(?:ed)?|prefer(?:red)?|example|if|may)\b/i.test(fragment)) continue;
    const exact = /\b(?:exactly|must (?:contain|have|be))\s+(\d{1,3})\s+pages?\b/i.exec(fragment);
    const bound = /\b(at least|min(?:imum)?(?: of)?|at most|max(?:imum)?(?: of)?|up to|no more than)\s+(\d{1,3})\s+pages?\b/i.exec(fragment);
    if (exact) {
      limit('minPages', Number(exact[1]));
      limit('maxPages', Number(exact[1]));
    }
    if (bound) limit(/^(?:at least|min)/i.test(bound[1]) ? 'minPages' : 'maxPages', Number(bound[2]));
  }
  return requirements;
}

// A confirmed subject/column supplies the missing context for shorthand.
export function parseScopedInstruction(text) {
  const lead = new RegExp('^(' + formatList + ')(?=\\s*(?:[,.;•]|$|\\s+(?:format|files?)\\b))', 'i').exec(text);
  const encoded = new RegExp('\\b(?:in|as|be)\\s+(' + formatList + ')\\s+(?:format|files?)\\b', 'i').exec(text);
  const token = (lead || encoded)?.[1];
  return parseRequirements('', token && !/\b(?:only|allowed|accepted)\b/i.test(text)
    ? text + ' • Allowed formats: ' + token : text);
}
