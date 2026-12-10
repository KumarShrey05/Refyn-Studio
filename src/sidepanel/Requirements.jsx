import { useState } from 'react';
import { formatSize, parseManual } from '../services/validation.js';

function toDraft(requirements) {
  return {
    formats: requirements.formats.join(', '),
    minBytes: requirements.minBytes === null ? '' : String(requirements.minBytes / 1000),
    maxBytes: requirements.maxBytes === null ? '' : String(requirements.maxBytes / 1000),
    width: requirements.width ?? '',
    height: requirements.height ?? ''
  };
}

const numericFields = [
  ['minBytes', 'Minimum size (KB)', 'any'],
  ['maxBytes', 'Maximum size (KB)', 'any'],
  ['width', 'Width (px)', 1],
  ['height', 'Height (px)', 1]
];

export function Requirements({ detected, manual, setManual }) {
  const shown = manual || detected;
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const values = draft || toDraft(shown);
  const known = shown.formats.length || shown.minBytes !== null || shown.maxBytes !== null || shown.width || shown.height;

  function update(key, value) {
    setDraft({ ...values, [key]: value });
    setError('');
  }

  function apply(event) {
    event.preventDefault();
    try {
      setManual(parseManual(values));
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
      {known ? (
        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-slate-500">Formats</dt><dd className="break-words">{shown.formats.join(', ') || 'Unknown'}</dd>
          <dt className="text-slate-500">Minimum</dt><dd>{shown.minBytes !== null ? formatSize(shown.minBytes) : 'Unknown'}</dd>
          <dt className="text-slate-500">Maximum</dt><dd>{shown.maxBytes !== null ? formatSize(shown.maxBytes) : 'Unknown'}</dd>
          <dt className="text-slate-500">Dimensions</dt><dd>{shown.width || shown.height ? (shown.width || 'Any') + ' × ' + (shown.height || 'Any') + ' px' : 'Unknown'}</dd>
        </dl>
      ) : <p className="muted">{manual ? 'No manual constraints are set.' : 'No requirements were detected for this field.'}</p>}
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
