const unsafe = /[<>:"/\\|?*\u0000-\u001f\u007f]/u;
const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const imageSuffix = /\.(?:jpe?g|jfif|jpe|png|webp|gif|bmp|tiff?|avif|svg|heic|heif)$/i;
const imageMime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', jpe: 'image/jpeg',
  png: 'image/png', webp: 'image/webp' };

export function splitName(name) {
  const dot = name.lastIndexOf('.');
  return dot < 1 ? { base: name, extension: '' } : { base: name.slice(0, dot), extension: name.slice(dot + 1) };
}

export function filenameIssue(name, rule = {}) {
  const { base, extension } = splitName(name);
  if (!base.trim() || /^\.+$/.test(base) || !extension && imageSuffix.test(name)) return 'Enter a base filename.';
  if (unsafe.test(name) || reserved.test(base) || /[. ]$/.test(name) || name.length > 255) {
    return 'Choose a filename without reserved characters, device names or trailing dots or spaces.';
  }
  if (rule.unsupported) return 'The website specifies a filename rule Refyn Studio cannot verify.';
  if (rule.exact && name !== rule.exact) return 'Required filename: ' + rule.exact + '.';
  if (rule.extension && extension.toLowerCase() !== rule.extension) return 'Required extension: .' + rule.extension + '.';
  if (rule.min && [...name].length < rule.min) return 'The filename must have at least ' + rule.min + ' characters.';
  if (rule.max && [...name].length > rule.max) return 'The filename exceeds ' + rule.max + ' characters.';
  if (rule.noSpaces && /\s/u.test(name)) return 'The website does not allow spaces in filenames.';
  if (rule.plain && !/^[A-Za-z0-9_.-]+$/.test(name)) return 'Use only ASCII letters, digits, dots, underscores or hyphens for this website.';
  if (rule.pattern && !safePattern(rule.pattern)?.test(name)) return 'The filename does not match the website’s pattern.';
  return '';
}

// Only bounded, single-character classes and a literal suffix. No arbitrary
// page-supplied JavaScript regular expressions are executed.
function safePattern(pattern) {
  if (!/^\^\[[A-Za-z0-9_-]{1,35}\](?:\+|\{\d{1,3}(?:,\d{1,3})?\})(?:\\\.[a-zA-Z0-9]{1,6})?\$$/.test(pattern)) return null;
  try { return new RegExp(pattern, 'u'); } catch { return null; }
}

export function parseFilenameRules(text) {
  const rule = {};
  const exactNames = [...new Set(Array.from(text.matchAll(/\b(?:file(?:name)?\s+(?:must be )?named|(?:required\s+)?filename\s+must be|(?:required\s+)filename\s*:)\s*(?:"([^"\n]+)"|'([^'\n]+)'|([^\s,;<>]+\.[a-z0-9]{1,8}))(?=\s|[.,;•]|$)/ig),
    (match) => match[1] || match[2] || match[3]))];
  if (exactNames.length) rule.exact = exactNames[0];
  if (exactNames.length > 1) rule.conflict = 'The website specifies different exact filenames.';
  if (/\b(?:filename|file name)s?\b[^.;•]{0,60}\b(?:no spaces|must not contain spaces|spaces (?:are )?not allowed)\b/i.test(text) ||
      /\bno spaces in (?:file ?name)s?\b/i.test(text)) rule.noSpaces = true;
  if (/\b(?:file ?name)s?\b[^.;•]{0,50}\b(?:no special characters|must not contain special characters)\b/i.test(text)) rule.plain = true;
  for (const match of text.matchAll(/\b(min(?:imum)?|max(?:imum)?)\s+file ?name\s+length\s*[:=]?\s*(\d{1,4})\s*characters?\b/gi)) {
    const key = match[1].toLowerCase().startsWith('min') ? 'min' : 'max';
    const number = Number(match[2]);
    rule[key] = rule[key] == null ? number : (key === 'min' ? Math.max : Math.min)(rule[key], number);
  }
  const extension = /\b(?:required|mandatory)\s+(?:filename\s+)?extension\s*:\s*\.([a-z0-9]{1,8})\b/i.exec(text);
  if (extension) rule.extension = extension[1].toLowerCase();
  const pattern = /\bfilename pattern\s*:\s*([^\s;•]+)/i.exec(text);
  if (pattern) {
    if (safePattern(pattern[1])) rule.pattern = pattern[1];
    else rule.unsupported = true;
  }
  return rule;
}

export function filenameConflict(rule = {}) {
  if (rule.conflict) return rule.conflict;
  if (rule.max === 0 || rule.min != null && rule.max != null && rule.min > rule.max) return 'The minimum filename length exceeds the maximum.';
  if (rule.exact && !rule.unsupported) return filenameIssue(rule.exact, rule);
  return '';
}

export function filenameExtension(rule = {}) {
  return rule.extension || (rule.exact ? splitName(rule.exact).extension.toLowerCase() : '');
}

export function supportsExtension(type, extension) {
  return imageMime[extension.toLowerCase()] === type;
}

export function cleanBaseName(value) {
  let base = value;
  while (imageSuffix.test(base)) base = base.replace(imageSuffix, '');
  return base;
}

export function resolvedFilename(source, extension, customBase, rule = {}) {
  const original = splitName(source);
  const suffix = '.' + extension;
  if (customBase != null) return cleanBaseName(customBase) + suffix;
  if (rule.exact) return rule.exact;
  const recognizedSuffix = imageSuffix.test(source) || /\.(?:pdf|docx?|txt|zip|bin)$/i.test(source);
  let base = recognizedSuffix && original.extension ? original.base : source;
  if (rule.plain) base = base.replace(/[^A-Za-z0-9_.-]+/gu, '_');
  if (rule.noSpaces) base = base.replace(/\s+/gu, '_');
  if (rule.max && rule.max > suffix.length) base = [...base].slice(0, rule.max - suffix.length).join('');
  return base + suffix;
}

export function filenameNotes(file) {
  const { base, extension } = splitName(file.name);
  const notes = [];
  if (!extension) notes.push('The source has no filename extension.');
  else if (file.type?.startsWith('image/') && !imageSuffix.test('.' + extension)) notes.push('The filename extension is unusual for an image.');
  if (imageSuffix.test(base)) notes.push('The source name appears to have two image extensions.');
  const expected = imageMime[extension.toLowerCase()];
  if (expected && file.type && expected !== file.type) notes.push('The filename extension differs from the detected image format.');
  const issue = filenameIssue(file.name);
  if (issue) notes.push(issue);
  return notes;
}
