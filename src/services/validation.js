export const emptyRequirements = { formats: [], minBytes: null, maxBytes: null, width: null, height: null };

const mimeExtensions = {
  'image/jpeg': ['.jpg', '.jpeg', '.jfif'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/gif': ['.gif'],
  'image/bmp': ['.bmp'],
  'image/tiff': ['.tiff', '.tif'],
  'image/avif': ['.avif'],
  'image/svg+xml': ['.svg'],
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/zip': ['.zip']
};

export function formatSize(bytes) {
  if (bytes < 1000) return bytes + ' B';
  const unit = bytes < 1_000_000 ? 'KB' : 'MB';
  return Number((bytes / (unit === 'KB' ? 1000 : 1_000_000)).toFixed(2)) + ' ' + unit;
}

export function parseManual(draft) {
  const formats = draft.formats.toLowerCase().split(/[\s,]+/).filter(Boolean).map((token) => {
    if (/^[\w+-]+$/.test(token)) return '.' + token;
    if (/^(?:\.[\w+-]+|[\w.+-]+\/(?:[\w.+-]+|\*))$/.test(token)) return token;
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
  const { formats, minBytes, maxBytes, width, height } = requirements;
  const extension = /\.[^.]+$/.exec(file.name.toLowerCase())?.[0] || '';
  const mime = (file.type || '').toLowerCase();
  const knownMime = mime && mime !== 'application/octet-stream';
  const knownExtensions = mimeExtensions[mime];
  const inferredMime = Object.keys(mimeExtensions).find((key) => mimeExtensions[key].includes(extension));
  const result = (label, state, detail) => ({ label, state, detail });
  let format = result('Format', 'Unknown', 'No format requirement specified.');
  if (formats.length) {
    const matches = (token, type) => token.endsWith('/*') ? type.startsWith(token.slice(0, -1)) : token === type;
    const accepted = formats.some((token) => token.startsWith('.') ? token === extension : matches(token, mime));
    if (knownExtensions && extension && !knownExtensions.includes(extension) && (accepted || inferredMime)) {
      format = result('Format', 'Failed', 'The reported file type and filename extension disagree.');
    } else if (accepted) {
      format = result('Format', 'Passed', 'Matches an allowed extension or reported file type.');
    } else if ((!knownMime && formats.some((token) => !token.startsWith('.'))) ||
        (!extension && formats.some((token) => token.startsWith('.')))) {
      format = result('Format', 'Unknown', 'The filename extension or reported file type is missing.');
    } else {
      format = result('Format', 'Failed', 'Allowed formats are ' + formats.join(', ') + '.');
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
  if (width || height) {
    if (!file.width || !file.height) {
      dimensions = result('Dimensions', 'Unknown', 'Image dimensions could not be read.');
    } else if ((!width || width === file.width) && (!height || height === file.height)) {
      dimensions = result('Dimensions', 'Passed', file.width + ' × ' + file.height + ' px.');
    } else {
      const need = [width && width + ' px wide', height && height + ' px high'].filter(Boolean).join(' and ');
      dimensions = result('Dimensions', 'Failed', 'Required ' + need + '. File is ' + file.width + ' × ' + file.height + ' px.');
    }
  }
  return [format, size, dimensions];
}
