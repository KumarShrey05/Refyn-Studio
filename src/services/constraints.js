import { filenameConflict } from './filenames.js';
import { formatGroups, formatTokensOverlap } from './validation.js';

export const imageLimits = { edge: 8192, pixels: 24_000_000, bytes: 32 * 1024 ** 2 };

const lower = (a, b) => a == null ? b ?? null : b == null ? a : Math.max(a, b);
const upper = (a, b) => a == null ? b ?? null : b == null ? a : Math.min(a, b);

export function parseRatio(value) {
  const match = /^\s*(\d{1,6})\s*[:/]\s*(\d{1,6})\s*$/.exec(value);
  if (!match || Number(match[1]) === 0 || Number(match[2]) === 0) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  let a = width;
  let b = height;
  while (b) [a, b] = [b, a % b];
  return [width / a, height / a];
}

function combineFilename(first = {}, second = {}) {
  const joined = { ...first, ...second };
  const min = lower(first.min, second.min);
  const max = upper(first.max, second.max);
  if (min != null) joined.min = min;
  if (max != null) joined.max = max;
  if (first.conflict || second.conflict) joined.conflict = first.conflict || second.conflict;
  for (const key of ['exact', 'extension', 'pattern']) {
    if (first[key] && second[key] && first[key] !== second[key]) {
      if (key === 'pattern') joined.unsupported = true;
      else joined.conflict = 'The website specifies incompatible filename requirements.';
    }
  }
  return joined;
}

export function combineRequirements(first, second) {
  if (!second) return first;
  const combined = {
    filename: combineFilename(first.filename, second.filename),
    forbidPadding: Boolean(first.forbidPadding || second.forbidPadding),
    formats: [...new Set([...first.formats, ...second.formats])],
    formatGroups: [...new Map([...formatGroups(first), ...formatGroups(second)]
      .map((group) => [[...group].sort().join(','), group])).values()],
    issues: [...(first.issues || []), ...(second.issues || [])]
  };
  for (const key of ['Bytes', 'Width', 'Height', 'Pages']) {
    combined['min' + key] = lower(first['min' + key], second['min' + key]);
    combined['max' + key] = upper(first['max' + key], second['max' + key]);
  }
  for (const key of ['width', 'height', 'ratio']) {
    if (first[key] != null && second[key] != null && String(first[key]) !== String(second[key])) {
      combined.issues.push('Different exact ' + (key === 'ratio' ? 'aspect ratios' : key + ' values') + ' are required.');
    }
    combined[key] = first[key] ?? second[key] ?? null;
  }
  combined.issues = [...new Set(combined.issues)];
  return combined;
}

export function dimensionBounds(requirements) {
  return ['Width', 'Height'].map((key) => {
    const exact = requirements[key.toLowerCase()];
    return [
      lower(requirements['min' + key] ?? 1, exact),
      upper(requirements['max' + key] ?? Infinity, exact)
    ];
  });
}

function ratioSteps(bounds, ratio) {
  const [[minW, maxW], [minH, maxH]] = bounds;
  const [w, h] = ratio;
  return [
    Math.max(Math.ceil(minW / w), Math.ceil(minH / h)),
    Math.min(Math.floor(maxW / w), Math.floor(maxH / h))
  ];
}

export function requirementConflict(requirements) {
  if (requirements.issues?.length) return requirements.issues[0];
  const nameConflict = filenameConflict(requirements.filename);
  if (nameConflict) return nameConflict;
  const { minBytes, maxBytes, ratio } = requirements;
  if (minBytes <= 0 && minBytes != null || maxBytes <= 0 && maxBytes != null) return 'File size limits must be positive.';
  if (minBytes != null && maxBytes != null && minBytes > maxBytes) {
    return 'The minimum file size exceeds the maximum.';
  }
  for (const key of ['width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight']) {
    if (requirements[key] === 0) return 'Dimensions must be at least one pixel.';
  }
  const { minPages, maxPages } = requirements;
  if ((minPages != null || maxPages != null) && ((maxPages ?? Infinity) < (minPages ?? 1) || minPages === 0)) {
    return 'The minimum and maximum page counts disagree.';
  }
  const bounds = dimensionBounds(requirements);
  if (bounds.some(([min, max]) => min > max)) {
    return 'The exact, minimum or maximum dimensions disagree.';
  }
  if (ratio) {
    const [min, max] = ratioSteps(bounds, ratio);
    if (min > max) return 'The required dimensions cannot match the required aspect ratio.';
  }
  const groups = formatGroups(requirements);
  function compatible(index, selected) {
    if (index === groups.length) return true;
    return groups[index].some((token) => selected.every((other) => formatTokensOverlap(token, other)) &&
      compatible(index + 1, [...selected, token]));
  }
  // All extension clauses and MIME clauses are independently mandatory.
  if (groups.length && !groups[0].some((token) => groups.every((group) =>
    group.some((other) => formatTokensOverlap(token, other))))) {
    return 'The detected or entered format requirements have no common format.';
  }
  // Bound the exact check even for unusually long manually entered lists.
  if (groups.length && groups.reduce((total, group) => total * group.length, 1) <= 4096 &&
      !compatible(0, [])) return 'The detected or entered format requirements have no common format.';
  return null;
}

export function processingBounds(requirements) {
  const bounds = dimensionBounds(requirements).map(([min, max]) => [min, Math.min(max, imageLimits.edge)]);
  if (bounds.some(([min, max]) => min > max)) return null;
  const { ratio } = requirements;
  if (ratio) {
    const [min, edgeMax] = ratioSteps(bounds, ratio);
    const max = Math.min(edgeMax, Math.floor(Math.sqrt(imageLimits.pixels / (ratio[0] * ratio[1]))));
    return min <= max ? { bounds, steps: [min, max] } : null;
  }
  return bounds[0][0] * bounds[1][0] <= imageLimits.pixels ? { bounds } : null;
}
