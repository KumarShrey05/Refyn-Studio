import { useEffect, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { useImagePreferences } from '../hooks/useImagePreferences.js';
import { processImage, outputFormats } from '../services/images.js';
import { blockingChecks, formatSize } from '../services/validation.js';
import { defaultResize, ResizeOptions } from './ResizeOptions.jsx';
import { fileSummary, Validation } from './Validation.jsx';

function ImageResult({ result, original, requirements }) {
  const [preview, setPreview] = useState(null);
  const meetsRequirements = result.reached && !blockingChecks(result, requirements).length;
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
      <p className={meetsRequirements ? 'muted' : 'feedback'} role="status">
        {meetsRequirements ? 'Image ready to download.' : 'The image is available for download. Some requirements are still unmet.'}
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

export function ImageTools({ file, metadata, requirements, settings, saveSettings }) {
  const [preferences] = useImagePreferences();
  const [draft, setDraft] = useState(settings || {});
  const { width = '', height = '', compress = true, type = preferences?.type, resize = defaultResize } = draft;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const mismatch = Boolean(width && height && Number(width) * metadata.height !== Number(height) * metadata.width);
  const { minBytes, maxBytes } = requirements;
  const hasLimits = minBytes !== null || maxBytes !== null;

  function edit(key, value) {
    const next = { ...draft, [key]: value };
    if (key === 'width' || key === 'height') next.resize = defaultResize;
    setDraft(next);
    saveSettings({ editorSettings: next });
    setError('');
    setResult(null);
  }
  async function prepare(event) {
    event.preventDefault();
    if (!preferences || busy) return;
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const limits = compress ? { minBytes, maxBytes } : { minBytes: null, maxBytes: null };
      setResult(await processImage(file, metadata, { type, ...resize, width, height, limits, forbidPadding: requirements.forbidPadding }));
    } catch (cause) {
      setError(cause.message || 'The image could not be processed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
          Image Editor <ChevronDown size={16} className="group-open:rotate-180" aria-hidden="true" />
        </summary>
        {preferences ? (
          <form onSubmit={prepare}>
            <fieldset disabled={busy} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium">Output format</span>
                <select className="field" value={type} onChange={(event) => edit('type', event.target.value)}>
                  {Object.keys(outputFormats).map((type) => <option key={type} value={type}>{type === 'image/webp' ? 'WebP' : type.split('/')[1].toUpperCase()}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs font-medium">Width (px)</span>
                  <input className="field" type="text" inputMode="numeric" value={width} placeholder={String(metadata.width)} onChange={(event) => edit('width', event.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">Height (px)</span>
                  <input className="field" type="text" inputMode="numeric" value={height} placeholder={String(metadata.height)} onChange={(event) => edit('height', event.target.value)} />
                </label>
              </div>
              {mismatch && <ResizeOptions value={resize} onChange={(value) => edit('resize', value)} outputType={type} forbidPadding={requirements.forbidPadding} />}
              {hasLimits ? (
                <div className="space-y-1">
                  <label className="flex items-center gap-2 text-xs">
                    <input className="accent-teal-800" type="checkbox" checked={compress} onChange={(event) => edit('compress', event.target.checked)} /> Target the file size requirements
                  </label>
                  {compress && <p className="muted">{minBytes !== null && maxBytes !== null ? formatSize(minBytes) + ' to ' + formatSize(maxBytes) : minBytes !== null ? 'At least ' + formatSize(minBytes) : 'At most ' + formatSize(maxBytes)}{type === 'image/png' ? ' · PNG uses lossless encoding.' : ''}</p>}
                </div>
              ) : <p className="muted">Set a file size requirement to target a specific size.</p>}
              {type === 'image/jpeg' && (metadata.transparent || mismatch && resize.method === 'fit' && resize.background === 'transparent') &&
                <p className="muted">Transparent areas will be replaced with a white background when converted to JPEG.</p>}
              <button className="primary w-full" type="submit">{busy ? 'Processing…' : 'Process image'}</button>
            </fieldset>
          </form>
        ) : <p className="muted" role="status">Loading image settings…</p>}
        {busy && <p className="sr-only" role="status">Processing image locally.</p>}
        {error && <p className="feedback" role="alert">{error}</p>}
        {result && <ImageResult result={result} original={metadata} requirements={requirements} />}
      </details>
    </>
  );
}
