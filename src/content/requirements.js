const quantity = '(\\d+(?:\\.\\d+)?)';
const unit = '(bytes?|[kmg]i?b|b)';
const amount = quantity + '\\s*' + unit;
const flags = 'i';
const knownFormats = 'jpe?g|jfif|png|webp|gif|bmp|tiff?|heic|heif|avif|svg|pdf|docx?|xlsx?|csv|txt|zip';
const formatToken = '\\.?(?:' + knownFormats + ')\\b';
const formatList = formatToken + '(?:\\s*(?:,\\s*(?:(?:or|and)\\s+)?|/|or\\b|and\\b)\\s*' + formatToken + ')*';
const formatPattern = new RegExp(formatToken, 'gi');

function bytes(number, label) {
  const suffix = label.toLowerCase();
  const exponent = 'kmg'.indexOf(suffix[0]) + 1;
  const base = suffix.includes('i') ? 1024 : 1000;
  const value = Number(number) * base ** exponent;
  return Number.isSafeInteger(Math.round(value)) && value > 0 ? Math.round(value) : null;
}

export function parseRequirements(accept, instructions) {
  const text = instructions.replace(/\s+/g, ' ');
  let formats = accept.toLowerCase().split(',').map((token) => token.trim())
    .filter((token) => /^(?:\.[\w+-]+|[\w.+-]+\/(?:[\w.+-]+|\*))$/.test(token));
  const formatClause = new RegExp(
    '\\b(?:allowed\\s+(?:file\\s+)?(?:formats?|types?|extensions?)|(?:supported|accepted)\\s+(?:formats?|types?|extensions?)|(?:file\\s+)?formats?|file\\s+types?)\\s*[:=]\\s*(' + formatList +
    ')|\\bonly\\s+(' + formatList + ')|\\b(' + formatList + ')\\s+(?:files?\\s+)?(?:only|allowed|accepted)\\b',
    flags
  ).exec(text);
  if (!formats.length && formatClause) {
    const matches = (formatClause[1] || formatClause[2] || formatClause[3]).match(formatPattern) || [];
    formats = matches.map((format) => format.replace(/^\./, '').toLowerCase()).flatMap((format) =>
      /^jpe?g$/.test(format) ? ['.jpg', '.jpeg'] : ['.' + format]);
  }

  const range = new RegExp(
    '(?:\\b(?:file\\s+size|size)\\b\\s*(?:must be\\s*)?[:=]?\\s*(?:between\\s+)?|\\bbetween\\s+)' +
    quantity + '\\s*' + unit + '?\\s*(?:[-–—]|to\\b|and\\b)\\s*' + amount + '\\b', flags
  ).exec(text);
  const max = new RegExp(
    '\\b(?:max(?:imum)?(?:\\s+(?:file\\s+)?size)?|up to|at most|no larger than|(?:file\\s+)?size\\s+limit)\\b\\s*[:=]?\\s*' + amount +
    '\\b|\\b' + amount + '\\s*(?:max(?:imum)?|limit)\\b', flags
  ).exec(text);
  const min = new RegExp(
    '\\b(?:min(?:imum)?(?:\\s+(?:file\\s+)?size)?|at least|no smaller than)\\b\\s*[:=]?\\s*' + amount +
    '\\b|\\b' + amount + '\\s*min(?:imum)?\\b', flags
  ).exec(text);
  const pairPattern = /\b(\d{1,6})\s*(?:px\s*)?[×x]\s*(\d{1,6})\s*(px|pixels?)?\b/i;
  const dimensionalText = text.match(/\b(?:dimensions?|resolution|width\s*[×x]\s*height)\b\s*(?:must be\s*)?[:=]?\s*(\d.*)/i);
  const pair = (dimensionalText?.[1] || text).match(pairPattern);
  const bounds = /\b(?:min(?:imum)?|max(?:imum)?|at least|at most|up to)\s*(?:(?:image|photo(?:graph)?)\s+)?(?:dimensions?|resolution|width|height|[:=]?\s*\d+\s*(?:px\s*)?[×x])/i.test(text);
  const exactPair = !bounds && pair && (dimensionalText || pair[3]);
  const width = !bounds && /\bwidth\b\s*(?:must be\s*)?[:=]?\s*(\d{1,6})\s*(?:px|pixels?)\b/i.exec(text);
  const height = !bounds && /\bheight\b\s*(?:must be\s*)?[:=]?\s*(\d{1,6})\s*(?:px|pixels?)\b/i.exec(text);
  const minBytes = range ? bytes(range[1], range[2] || range[4]) : min ? bytes(min[1] || min[3], min[2] || min[4]) : null;
  const maxBytes = range ? bytes(range[3], range[4]) : max ? bytes(max[1] || max[3], max[2] || max[4]) : null;
  const conflict = minBytes !== null && maxBytes !== null && minBytes > maxBytes;

  return {
    formats: [...new Set(formats)],
    minBytes: conflict ? null : minBytes,
    maxBytes: conflict ? null : maxBytes,
    width: Number(exactPair ? pair[1] : width?.[1]) || null,
    height: Number(exactPair ? pair[2] : height?.[1]) || null
  };
}
