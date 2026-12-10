import { useEffect, useState } from 'react';
import { Download, SlidersHorizontal } from 'lucide-react';
import { useImagePreferences } from '../hooks/useImagePreferences.js';
import { processImage, outputFormats } from '../services/images.js';
import { formatSize } from '../services/validation.js';
import { fileSummary, Validation } from './Validation.jsx';

function ImageResult({ result, original, requirements }) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const url = URL.createObjectURL(result.blob);
    setPreview({ blob: result.blob, url });
    return () => URL.revokeObjectURL(url);
  }, [result.blob]);

  return (
    <section className="card" aria-label="Processed image">
      <h3 className="font-semibold">Processed image</h3>
      {preview?.blob === result.blob && (
        <img className="max-h-52 w-full rounded-md bg-slate-100 object-contain" src={preview.url} alt="Processed image preview" />
      )}
      <dl className="space-y-1 text-xs">
        <div><dt className="inline font-medium">Original</dt> <dd className="inline text-slate-600">{fileSummary(original)}</dd></div>
        <div><dt className="inline font-medium">Output</dt> <dd className="inline text-slate-600">{fileSummary(result)}</dd></div>
      </dl>
      <p className={result.reached ? 'muted' : 'feedback'} role="status">
        {result.reached ? 'Image ready to download.' : 'This format and resolution could not reach the requested file size with the available encoding settings.'}
      </p>
      <Validation file={result} requirements={requirements} />
      {preview?.blob === result.blob && (
        <a className="primary w-full" href={preview.url} download={result.name}>
          <Download size={16} aria-hidden="true" /> Download image
        </a>
      )}
    </section>
  );
}

export function ImageTools({ file, metadata, requirements }) {
  const [preferences, updatePreference] = useImagePreferences();
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [compress, setCompress] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [confirmedStretch, setConfirmedStretch] = useState(false);
  const { minBytes, maxBytes } = requirements;
  const hasLimits = minBytes !== null || maxBytes !== null;

  function edit(setter, value) {
    setter(value);
    setError('');
    setResult(null);
    setConfirmedStretch(false);
  }
  async function prepare(event) {
    event.preventDefault();
    if (!preferences || busy) return;
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const limits = compress ? { minBytes, maxBytes } : { minBytes: null, maxBytes: null };
      setResult(await processImage(file, metadata, { ...preferences, width, height, limits }));
    } catch (cause) {
      setError(cause.message || 'The image could not be processed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <h2 className="flex items-center gap-2 font-semibold"><SlidersHorizontal size={16} aria-hidden="true" /> Prepare image</h2>
        {preferences ? (
          <form onSubmit={prepare}>
            <fieldset disabled={busy} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium">Output format</span>
                <select className="field" value={preferences.type} onChange={(event) => edit((value) => updatePreference('type', value), event.target.value)}>
                  {Object.keys(outputFormats).map((type) => <option key={type} value={type}>{type === 'image/webp' ? 'WebP' : type.split('/')[1].toUpperCase()}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs font-medium">Width (px)</span>
                  <input className="field" type="number" min="1" max="8192" value={width} placeholder={String(metadata.width)} onChange={(event) => edit(setWidth, event.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">Height (px)</span>
                  <input className="field" type="number" min="1" max="8192" value={height} placeholder={String(metadata.height)} onChange={(event) => edit(setHeight, event.target.value)} />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input className="accent-teal-800" type="checkbox" checked={preferences.preserve} onChange={(event) => edit((value) => updatePreference('preserve', value), event.target.checked)} /> Preserve aspect ratio
              </label>
              {preferences.preserve && <p className="muted">Enter one edge to scale proportionally or both to fit within a box.</p>}
              {!preferences.preserve && (width || height) && (
                <label className="flex items-start gap-2 text-xs">
                  <input className="mt-0.5 accent-teal-800" type="checkbox" required checked={confirmedStretch} onChange={(event) => setConfirmedStretch(event.target.checked)} /> Allow stretching to the specified dimensions
                </label>
              )}
              {hasLimits ? (
                <div className="space-y-1">
                  <label className="flex items-center gap-2 text-xs">
                    <input className="accent-teal-800" type="checkbox" checked={compress} onChange={(event) => edit(setCompress, event.target.checked)} /> Target the file size requirements
                  </label>
                  {compress && <p className="muted">{minBytes !== null && maxBytes !== null ? formatSize(minBytes) + ' to ' + formatSize(maxBytes) : minBytes !== null ? 'At least ' + formatSize(minBytes) : 'At most ' + formatSize(maxBytes)}{preferences.type === 'image/png' ? ' · PNG uses lossless encoding.' : ''}</p>}
                </div>
              ) : <p className="muted">Set a file size requirement to target a specific size.</p>}
              {preferences.type === 'image/jpeg' && <p className="muted">JPEG fills transparent areas with white.</p>}
              <button className="primary w-full" type="submit">{busy ? 'Processing…' : 'Process image'}</button>
            </fieldset>
          </form>
        ) : <p className="muted" role="status">Loading image settings…</p>}
        {busy && <p className="sr-only" role="status">Processing image locally.</p>}
        {error && <p className="feedback" role="alert">{error}</p>}
      </section>
      {result && <ImageResult result={result} original={metadata} requirements={requirements} />}
    </>
  );
}
