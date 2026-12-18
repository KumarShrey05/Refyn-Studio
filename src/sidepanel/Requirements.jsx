import { useState } from 'react';
import { parseRatio, requirementConflict } from '../services/constraints.js';
import { formatGroups, formatSize, parseManual } from '../services/validation.js';

function toDraft(requirements) {
  return {
    formats: requirements.formats.join(', '),
    minBytes: requirements.minBytes === null ? '' : String(requirements.minBytes / 1000),
    maxBytes: requirements.maxBytes === null ? '' : String(requirements.maxBytes / 1000),
    width: requirements.width ?? '',
    height: requirements.height ?? '',
    minWidth: requirements.minWidth ?? '',
    maxWidth: requirements.maxWidth ?? '',
    minHeight: requirements.minHeight ?? '',
    maxHeight: requirements.maxHeight ?? '',
    ratio: requirements.ratio?.join(':') || ''
  };
}

const numericFields = [
  ['minBytes', 'Minimum size (KB)', 'any'],
  ['maxBytes', 'Maximum size (KB)', 'any'],
  ['width', 'Width (px)', 1],
  ['height', 'Height (px)', 1],
  ['minWidth', 'Minimum width (px)', 1],
  ['maxWidth', 'Maximum width (px)', 1],
  ['minHeight', 'Minimum height (px)', 1],
  ['maxHeight', 'Maximum height (px)', 1]
];

export function Requirements({ detected, manual, setManual }) {
  const shown = manual || detected;
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const values = draft || toDraft(shown);
  const conflict = requirementConflict(shown);
  const constraints = [
    ['Formats', formatGroups(shown).map((group) => group.join(' or ')).join(' and ')],
    ['Minimum file size', shown.minBytes != null ? formatSize(shown.minBytes) : null],
    ['Maximum file size', shown.maxBytes != null ? formatSize(shown.maxBytes) : null],
    ['Exact dimensions', shown.width != null || shown.height != null ?
      (shown.width ?? 'Any') + ' × ' + (shown.height ?? 'Any') + ' px' : null],
    ['Minimum dimensions', shown.minWidth != null || shown.minHeight != null ?
      (shown.minWidth ?? 'Any') + ' × ' + (shown.minHeight ?? 'Any') + ' px' : null],
    ['Maximum dimensions', shown.maxWidth != null || shown.maxHeight != null ?
      (shown.maxWidth ?? 'Any') + ' × ' + (shown.maxHeight ?? 'Any') + ' px' : null],
    ['Aspect ratio', shown.ratio?.join(':')]
  ].filter(([, value]) => value);

  function update(key, value) {
    setDraft({ ...values, [key]: value });
    setError('');
  }

  function apply(event) {
    event.preventDefault();
    try {
      const requirements = parseManual(values);
      for (const key of ['minWidth', 'maxWidth', 'minHeight', 'maxHeight']) {
        const dimension = values[key] === '' ? null : Number(values[key]);
        if (dimension != null && (!Number.isSafeInteger(dimension) || dimension < 1)) {
          throw new Error('Enter positive whole-pixel dimensions.');
        }
        requirements[key] = dimension;
      }
      requirements.ratio = parseRatio(values.ratio);
      if (values.ratio && !requirements.ratio) throw new Error('Enter a positive aspect ratio such as 3:2.');
      const conflict = requirementConflict(requirements);
      if (conflict) throw new Error(conflict);
      setManual(requirements);
      setDraft(null);
      setError('');
    } catch (cause) {
      setError(cause.message);
    }
  }
  function reset() {
    setManual(null);
    setDraft(null);
    setError('');
  }
  return (
    <section className="card">
      <h2 className="font-semibold">{manual ? 'Manual requirements' : 'Detected requirements'}</h2>
      {constraints.length ? (
        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs">
          {constraints.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-slate-500">{label}</dt><dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="muted">{manual ? 'No manual constraints are set.' : 'No requirements were detected for this field.'}</p>}
      {conflict && !manual && <p className="feedback" role="alert">Conflicting requirements. {conflict}</p>}
      {manual && <p className="muted">Fix &amp; Apply checks both website and manual requirements.</p>}
      <details className="border-t border-slate-100 pt-3">
        <summary className="cursor-pointer font-medium text-teal-800">Edit requirements</summary>
        <form onSubmit={apply} className="mt-3 space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium">Allowed formats</span>
            <input className="field" value={values.formats} placeholder="JPG, PNG, image/webp" onChange={(event) => update('formats', event.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {numericFields.map(([key, label, step]) => (
              <label key={key} className="space-y-1">
                <span className="text-xs font-medium">{label}</span>
                <input className="field" type="number" step={step} value={values[key]} placeholder="Any" onChange={(event) => update(key, event.target.value)} />
              </label>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium">Aspect ratio</span>
            <input className="field" value={values.ratio} placeholder="3:2" onChange={(event) => update('ratio', event.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button className="secondary" type="submit">Apply requirements</button>
            {(manual || draft) && <button className="link-button text-xs" type="button" onClick={reset}>Use detected values</button>}
          </div>
          {error && <p className="feedback" role="alert">{error}</p>}
        </form>
      </details>
    </section>
  );
}
