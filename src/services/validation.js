import { filenameIssue } from './filenames.js';
export const emptyRequirements = { formats: [], minBytes: null, maxBytes: null, width: null, height: null };

const mimeExtensions = {
  'image/jpeg': ['.jpg', '.jpeg', '.jfif', '.jpe'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/gif': ['.gif'],
  'image/bmp': ['.bmp'],
  'image/tiff': ['.tiff', '.tif'],
  'image/heic': ['.heic'],
  'image/heif': ['.heif'],
  'image/avif': ['.avif'],
  'image/svg+xml': ['.svg'],
  'application/pdf': ['.pdf'],
  'application/msword': ['.doc'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/zip': ['.zip']
};

export function formatGroups(requirements) {
  return requirements.formatGroups || (requirements.formats.length ? [requirements.formats] : []);
}

export function normalizeMime(value) {
  const mime = (value || '').toLowerCase().trim();
  return ['image/jpg', 'image/pjpeg', 'image/x-jpeg'].includes(mime) ? 'image/jpeg' : mime;
}

function mimeMatches(token, mime) {
  token = normalizeMime(token);
  mime = normalizeMime(mime);
  return token.endsWith('/*') ? mime.startsWith(token.slice(0, -1)) : token === mime;
}

export function formatTokensOverlap(a, b) {
  if (a === b) return true;
  if (a.startsWith('.') && b.startsWith('.')) return false;
  if (!a.startsWith('.') && !b.startsWith('.')) return mimeMatches(a, b) || mimeMatches(b, a);
  const extension = a.startsWith('.') ? a : b;
  const mime = extension === a ? b : a;
  const types = Object.keys(mimeExtensions).filter((type) => mimeExtensions[type].includes(extension));
  if (types.length) return types.some((type) => mimeMatches(mime, type));
  return !Object.hasOwn(mimeExtensions, mime);
}

// This is a display hint for detected website rules, not an encoder choice.
// A wildcard or several different permitted formats has no single suffix.
export function requiredExtension(requirements) {
  const groups = formatGroups(requirements);
  const literal = (requirements.filename?.extension ||
    /\.([a-z0-9]+)$/i.exec(requirements.filename?.exact || '')?.[1] || '').toLowerCase();
  if (requirements.filename?.conflict || requirements.issues?.length) return '';
  const tokens = groups.flat().map(normalizeMime);
  const concrete = tokens.filter((token) => token.startsWith('.') || Object.hasOwn(mimeExtensions, token));
  if (!literal && !concrete.length) return '';
  const candidates = Object.entries(mimeExtensions).flatMap(([mime, extensions]) =>
    extensions.map((extension) => ({ mime, extension })));
  for (const extension of [...concrete.filter((token) => token.startsWith('.')), ...(literal ? ['.' + literal] : [])]) {
    if (!candidates.some((entry) => entry.extension === extension)) candidates.push({ mime: '', extension });
  }
  for (const mime of tokens.filter((token) => token.includes('/') && !token.endsWith('/*') && !Object.hasOwn(mimeExtensions, token))) {
    candidates.push({ mime, extension: '' });
  }
  const matches = candidates.filter(({ mime, extension }) =>
    (!literal || extension === '.' + literal) && groups.every((group) => group.some((token) => {
      token = normalizeMime(token);
      return token.startsWith('.') ? token === extension : Boolean(mime) && mimeMatches(token, mime);
    })));
  if (!matches.length) return '';
  if (new Set(matches.map(({ mime, extension }) => mime || extension)).size !== 1) return '';
  return matches[0].extension;
}

export function displayFormatGroups(requirements) {
  const unique = new Map(formatGroups(requirements).map((group) => [[...group].sort().join(','), group]));
  const groups = [...unique.values()];
  function subset(token, candidate) {
    if (token === candidate) return true;
    if (candidate.startsWith('.')) return false;
    if (token.startsWith('.')) {
      return Object.entries(mimeExtensions).some(([mime, extensions]) =>
        extensions.includes(token) && mimeMatches(candidate, mime));
    }
    return mimeMatches(candidate, token);
  }
  const meaningful = groups.filter((group, index) => !groups.some((other, i) => {
    if (i === index || !other.every((token) => group.some((choice) => subset(token, choice)))) return false;
    const equivalent = group.every((token) => other.some((choice) => subset(token, choice)));
    return !equivalent || i < index;
  }));
  return [...new Set(meaningful.map((group) => {
    const tokens = group.map((token) => token === 'image/jpeg' ? 'JPEG' : token);
    const jpeg = tokens.filter((token) => /^\.(?:jpe?g|jpe|jfif)$/.test(token));
    return [...(jpeg.length ? ['JPEG (' + jpeg.join(' or ') + ')'] : []),
      ...tokens.filter((token) => !jpeg.includes(token))].join(' or ');
  }))].join(' and ');
}

export function formatSize(bytes) {
  if (bytes < 1000) return bytes + ' B';
  const unit = bytes < 1_000_000 ? 'KB' : 'MB';
  return Number((bytes / (unit === 'KB' ? 1000 : 1_000_000)).toFixed(2)) + ' ' + unit;
}

export function parseManual(draft) {
  const formats = draft.formats.toLowerCase().split(/[\s,]+/).filter(Boolean).map((token) => {
    if (/^\.?jpe?g$/.test(token)) return 'image/jpeg';
    if (/^[\w+-]+$/.test(token)) return '.' + token;
    if (/^(?:\.[\w+-]+|[\w.+-]+\/(?:[\w.+-]+|\*))$/.test(token)) return normalizeMime(token);
    throw new Error('Enter formats such as JPG, .png, image/webp, or image/*.');
  });
  function number(key, scale, integer) {
    if (draft[key] === '') return null;
    const value = Number(draft[key]) * scale;
    if (!Number.isFinite(value) || value < 1 || !Number.isSafeInteger(Math.round(value)) ||
        (integer && !Number.isInteger(value))) {
      throw new Error('Enter positive file sizes and whole-pixel dimensions.');
    }
    return Math.round(value);
  }
  const minBytes = number('minBytes', 1000, false);
  const maxBytes = number('maxBytes', 1000, false);
  if (minBytes !== null && maxBytes !== null && minBytes > maxBytes) {
    throw new Error('Minimum size must be at or below maximum size.');
  }
  return { formats: [...new Set(formats)], minBytes, maxBytes, width: number('width', 1, true), height: number('height', 1, true) };
}

export function validate(file, requirements) {
  const { minBytes, maxBytes, width, height, minWidth, maxWidth, minHeight, maxHeight, ratio } = requirements;
  const groups = formatGroups(requirements);
  const extension = /\.[^.]+$/.exec(file.name.toLowerCase())?.[0] || '';
  const mime = normalizeMime(file.type);
  const knownMime = mime && mime !== 'application/octet-stream';
  const knownExtensions = mimeExtensions[mime];
  const inferredMime = Object.keys(mimeExtensions).find((key) => mimeExtensions[key].includes(extension));
  const result = (label, state, detail) => ({ label, state, detail });
  let format = result('Format', 'Unknown', 'No format requirement specified.');
  if (file.size === 0) {
    format = result('Format', 'Failed', 'The selected file is empty.');
  } else if (knownExtensions && extension && !knownExtensions.includes(extension) && inferredMime) {
    format = result('Format', 'Failed', 'The actual file type and filename extension disagree.');
  } else if (groups.length) {
    const missing = groups.filter((formats) => !formats.some((token) =>
      token.startsWith('.') ? token === extension : mimeMatches(token, mime)
    ));
    if (knownExtensions && extension && !knownExtensions.includes(extension) && (!missing.length || inferredMime)) {
      format = result('Format', 'Failed', 'The reported file type and filename extension disagree.');
    } else if (!missing.length) {
      format = result('Format', 'Passed', 'Matches every allowed-format list.');
    } else if (missing.every((formats) => formats.some((token) =>
      token.startsWith('.') ? !extension : !knownMime
    ))) {
      format = result('Format', 'Unknown', 'The filename extension or reported file type is missing.');
    } else {
      format = result('Format', 'Failed', 'Required format: ' + displayFormatGroups(requirements) + '.');
    }
  }
  let size = result('File size', 'Unknown', 'No size requirement specified.');
  if (minBytes !== null && file.size < minBytes) {
    size = result('File size', 'Failed', 'Below the minimum of ' + formatSize(minBytes) + '.');
  } else if (maxBytes !== null && file.size > maxBytes) {
    size = result('File size', 'Failed', 'Above the maximum of ' + formatSize(maxBytes) + '.');
  } else if (minBytes !== null || maxBytes !== null) {
    size = result('File size', 'Passed', formatSize(file.size) + ' meets the size requirement.');
  }
  let dimensions = result('Dimensions', 'Unknown', 'No dimensions specified.');
  if ([width, height, minWidth, maxWidth, minHeight, maxHeight].some((value) => value != null)) {
    if (!file.width || !file.height) {
      dimensions = result('Dimensions', 'Unknown', 'Image dimensions could not be read.');
    } else {
      const checks = [
        [width, file.width === width, width + ' px wide'],
        [height, file.height === height, height + ' px high'],
        [minWidth, file.width >= minWidth, 'at least ' + minWidth + ' px wide'],
        [maxWidth, file.width <= maxWidth, 'at most ' + maxWidth + ' px wide'],
        [minHeight, file.height >= minHeight, 'at least ' + minHeight + ' px high'],
        [maxHeight, file.height <= maxHeight, 'at most ' + maxHeight + ' px high']
      ];
      const failed = checks.filter(([value, passed]) => value != null && !passed);
      const actual = file.width + ' × ' + file.height + ' px.';
      dimensions = failed.length ? result('Dimensions', 'Failed',
        'Required ' + failed.map(([, , detail]) => detail).join(' and ') + '. File is ' + actual)
        : result('Dimensions', 'Passed', actual);
    }
  }
  let aspect = result('Aspect ratio', 'Unknown', 'No aspect ratio specified.');
  if (ratio) {
    const [w, h] = ratio;
    if (!file.width || !file.height) aspect = result('Aspect ratio', 'Unknown', 'Image dimensions could not be read.');
    else if (file.width * h === file.height * w) aspect = result('Aspect ratio', 'Passed', 'Matches ' + w + ':' + h + '.');
    else aspect = result('Aspect ratio', 'Failed', 'Required ' + w + ':' + h + '.');
  }
  const pages = [];
  const { minPages, maxPages } = requirements;
  if (minPages != null || maxPages != null) {
    pages.push(!file.pages ? result('Page count', 'Unknown', 'The PDF page count could not be verified.')
      : file.pages < (minPages ?? 1) || file.pages > (maxPages ?? Infinity)
        ? result('Page count', 'Failed', 'Required ' + (minPages != null ? 'at least ' + minPages : '') +
          (minPages != null && maxPages != null ? ' and ' : '') + (maxPages != null ? 'at most ' + maxPages : '') + ' pages.')
        : result('Page count', 'Passed', file.pages + ' pages meets the requirement.'));
  }
  const filename = requirements.filename && Object.keys(requirements.filename).length ? requirements.filename : null;
  if (filename) {
    const issue = filenameIssue(file.name, filename);
    return [format, size, dimensions, aspect, result('Filename', issue ? 'Failed' : 'Passed',
      issue || 'Matches the website’s filename rules.'), ...pages];
  }
  return [format, size, dimensions, aspect, ...pages];
}

export function blockingChecks(file, requirements) {
  const required = [
    formatGroups(requirements).length > 0,
    requirements.minBytes != null || requirements.maxBytes != null,
    ['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight'].some((key) => requirements[key] != null),
    Boolean(requirements.ratio),
    Boolean(requirements.filename && Object.keys(requirements.filename).length)
  ];
  return validate(file, requirements).filter(({ state, label }, index) => (required[index] || label === 'Page count') && state !== 'Passed');
}
