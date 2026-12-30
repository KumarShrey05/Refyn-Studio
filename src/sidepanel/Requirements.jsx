import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { parseRatio, requirementConflict } from '../services/constraints.js';
import { displayFormatGroups, formatSize, parseManual } from '../services/validation.js';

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
    minPages: requirements.minPages ?? '',
    maxPages: requirements.maxPages ?? '',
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
  ['maxHeight', 'Maximum height (px)', 1],
  ['minPages', 'Minimum PDF pages', 1],
  ['maxPages', 'Maximum PDF pages', 1]
];

export function Requirements({ detected, manual, setManual, evidence }) {
  const shown = detected;
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const values = draft || toDraft(manual || detected);
  const [applied, setApplied] = useState(false);
  const [saving, setSaving] = useState(false);
  const timer = useRef(null);
  const generation = useRef(0);
  useEffect(() => () => {
    generation.current++;
    clearTimeout(timer.current);
  }, []);
  function clearConfirmation() {
    generation.current++;
    clearTimeout(timer.current);
    setApplied(false);
  }
  const conflict = requirementConflict(shown);
  const constraints = [
    ['Formats', displayFormatGroups(shown)],
    ['Minimum file size', shown.minBytes != null ? formatSize(shown.minBytes) : null],
    ['Maximum file size', shown.maxBytes != null ? formatSize(shown.maxBytes) : null],
    ['Exact dimensions', shown.width != null || shown.height != null ?
      (shown.width ?? 'Any') + ' × ' + (shown.height ?? 'Any') + ' px' : null],
    ['Minimum dimensions', shown.minWidth != null || shown.minHeight != null ?
      (shown.minWidth ?? 'Any') + ' × ' + (shown.minHeight ?? 'Any') + ' px' : null],
    ['Maximum dimensions', shown.maxWidth != null || shown.maxHeight != null ?
      (shown.maxWidth ?? 'Any') + ' × ' + (shown.maxHeight ?? 'Any') + ' px' : null],
    ['Minimum PDF pages', shown.minPages],
    ['Maximum PDF pages', shown.maxPages],
    ['Aspect ratio', shown.ratio?.join(':')],
    ['Required filename', shown.filename?.exact],
    ['Required extension', shown.filename?.extension && '.' + shown.filename.extension],
    ['Filename length', shown.filename?.min || shown.filename?.max
      ? [shown.filename.min && 'at least ' + shown.filename.min, shown.filename.max && 'at most ' + shown.filename.max]
        .filter(Boolean).join(', ') + ' characters' : null],
    ['Filename restrictions', [
      shown.filename?.noSpaces && 'No spaces',
      shown.filename?.plain && 'ASCII letters, digits, dots, underscores and hyphens',
      shown.filename?.pattern,
      shown.filename?.unsupported && 'Pattern requires manual verification'
    ].filter(Boolean).join(' · ')]
  ].filter(([, value]) => value);

  function update(key, value) {
    clearConfirmation();
    setDraft({ ...values, [key]: value });
    setError('');
  }

  async function apply(event) {
    event.preventDefault();
    if (saving) return;
    clearConfirmation();
    const request = generation.current;
    setSaving(true);
    try {
      const requirements = parseManual(values);
      for (const key of ['minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'minPages', 'maxPages']) {
        const dimension = values[key] === '' ? null : Number(values[key]);
        if (dimension != null && (!Number.isSafeInteger(dimension) || dimension < 1)) {
          throw new Error('Enter positive whole numbers for dimensions and pages.');
        }
        requirements[key] = dimension;
      }
      requirements.ratio = parseRatio(values.ratio);
      if (values.ratio && !requirements.ratio) throw new Error('Enter a positive aspect ratio such as 3:2.');
      const conflict = requirementConflict(requirements);
      if (conflict) throw new Error(conflict);
      await setManual(requirements);
      if (request === generation.current) {
        setDraft(null);
        setError('');
        setApplied(true);
        timer.current = setTimeout(() => setApplied(false), 2600);
      }
    } catch (cause) {
      if (request === generation.current) setError(cause.message);
    } finally {
      setSaving(false);
    }
  }
  async function reset() {
    clearConfirmation();
    try {
      await setManual(null);
    } catch (cause) {
      setError(cause.message);
      return;
    }
    setDraft(null);
    setError('');
  }
  return (
    <details className="card group">
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
        Upload Criteria <ChevronDown size={16} className="group-open:rotate-180" aria-hidden="true" />
      </summary>
      <h3 className="text-xs font-semibold">Detected requirements</h3>
      {evidence?.sources?.length > 0 && <p className="muted">Detected from {evidence.sources.join(' and ')}.</p>}
      {evidence?.nearbyHint && <p className="muted">Unconfirmed nearby text. {evidence.nearbyHint}</p>}
      {manual && <p className="muted">Website constraints also apply in Fix &amp; Apply.</p>}
      {constraints.length ? (
        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs">
          {constraints.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-slate-500">{label}</dt><dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="muted">No requirements were confirmed for this field. The site may have other rules.</p>}
      {shown.forbidPadding && <p className="muted">The linked field instructions prohibit padding.</p>}
      {constraints.length > 0 && constraints.length < 7 && <p className="muted">Unlisted requirements could not be confirmed.</p>}
      {conflict && <p className="feedback" role="alert">Conflicting requirements. {conflict}</p>}
      {manual && (
        <div className="rounded-md bg-slate-50 p-2 text-xs">
          <h3 className="font-semibold">Manual requirements</h3>
          <ul className="space-y-1">
            {manual.formats.length > 0 && <li>Formats {manual.formats.join(', ')}</li>}
            {manual.minBytes != null && <li>Minimum file size {formatSize(manual.minBytes)}</li>}
            {manual.maxBytes != null && <li>Maximum file size {formatSize(manual.maxBytes)}</li>}
            {['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'minPages', 'maxPages'].filter((key) => manual[key] != null).map((key) => (
              <li key={key}>{numericFields.find(([name]) => name === key)[1]} {manual[key]}</li>
            ))}
            {manual.ratio && <li>Aspect ratio {manual.ratio.join(':')}</li>}
          </ul>
        </div>
      )}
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
                <input className="field" type="text" inputMode={step === 'any' ? 'decimal' : 'numeric'} value={values[key]} placeholder="Any" onChange={(event) => update(key, event.target.value)} />
              </label>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium">Aspect ratio</span>
            <input className="field" value={values.ratio} placeholder="3:2" onChange={(event) => update('ratio', event.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button className="secondary" type="submit" disabled={saving}>Apply Requirements</button>
            {applied && <span className="text-xs text-teal-800" role="status">Changes applied</span>}
            {(manual || draft) && <button className="link-button text-xs" type="button" onClick={reset}>Use detected values</button>}
          </div>
          {error && <p className="feedback" role="alert">{error}</p>}
        </form>
      </details>
    </details>
  );
}
