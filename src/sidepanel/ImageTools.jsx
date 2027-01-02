import { CropWorkspace } from './CropWorkspace.jsx';
import { changePreparation, cropBounds, initialPreparation, orientedSize, preparationSize, ratioPair, rotatePreparation } from '../services/imagePreparation.js';
import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Crop, Download, RotateCcw, RotateCw } from 'lucide-react';
import { useImagePreferences } from '../hooks/useImagePreferences.js';
import { ImageComparison } from './ImageComparison.jsx';
import { encoders, preparationIssue } from '../services/fixImage.js';
import { filenameIssue, resolvedFilename, splitName, supportsExtension } from '../services/filenames.js';
import { outputDimensions, processImage, outputFormats } from '../services/images.js';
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

export function ImageTools({ file, metadata, requirements, detected, customBase, settings, saveSettings, children, standalone = false }) {
  const [preferences] = useImagePreferences();
  const [draft, setDraft] = useState(settings || {});
  const [open, setOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const cropId = useId();
  const [actionFeedback, setActionFeedback] = useState(null);
  useEffect(() => {
    if (!actionFeedback) return;
    const timer = setTimeout(() => setActionFeedback(null), 2200);
    return () => clearTimeout(timer);
  }, [actionFeedback]);

  function confirmAction(message) {
    setActionFeedback({ message });
  }
  const [live, setLive] = useState(null);
  const [liveStatus, setLiveStatus] = useState(null);
  const queue = useRef(Promise.resolve());
  const processing = useRef(false);
  const { width = '', height = '', compress = true, allowQualityLoss = false, resize = defaultResize } = draft;
  const history = draft.preparation;
  const preparation = history?.present || initialPreparation;
  const geometry = preparationSize(metadata, preparation);
  const transformed = Boolean(preparation.crop || preparation.rotation);
  const formats = encoders(requirements, file.name);
  const originalFormat = formats.find((format) => format.type === metadata.type);
  const type = draft.type || originalFormat?.type || (transformed ? formats[0]?.type : null) || preferences?.type;
  const targetWidth = width || (!height && transformed && requirements.width ? String(requirements.width) : '');
  const targetHeight = height || (!width && transformed && requirements.height ? String(requirements.height) : '');
  const cropDraft = draft.cropDraft || { rect: cropBounds(orientedSize(metadata, preparation.rotation), preparation.crop),
    ratio: preparation.ratio, custom: preparation.custom };
  const suggestion = preparationIssue(requirements) || preparationIssue(detected) ? null : ratioPair(detected.width, detected.height);

  function updatePreparation(action, value, message) {
    updateDraft({ ...draft, preparation: changePreparation(history, action, value), cropDraft: null });
    if (message) confirmAction(message);
  }

  function rotate(direction) {
    const next = rotatePreparation(preparation, metadata, direction);
    updatePreparation('commit', next, `${direction === -1 ? 'Rotated left' : 'Rotated right'} · ${next.rotation * 90}°`);
  }

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const mismatch = Boolean(targetWidth && targetHeight && Number(targetWidth) * geometry.height !== Number(targetHeight) * geometry.width);
  const { minBytes, maxBytes } = requirements;
  const hasLimits = minBytes !== null || maxBytes !== null;

  const limits = compress ? { minBytes, maxBytes } : { minBytes: null, maxBytes: null };
  const extension = type && (formats.find((format) => format.type === type)?.extension ||
    (file.name.toLowerCase().endsWith('.' + outputFormats[type]) ? file.name.split('.').at(-1) : outputFormats[type]));
  const name = extension ? resolvedFilename(file.name, extension, customBase, requirements.filename) : file.name;
  const nameIssue = type && !supportsExtension(type, splitName(name).extension)
    ? 'Choose an output format that matches the required filename extension.'
    : filenameIssue(name, requirements.filename);
  const key = JSON.stringify([type, targetWidth, targetHeight, resize.method, resize.background, limits, requirements.forbidPadding, preparation, allowQualityLoss]);
  const options = { type, preparation, ...resize, width: targetWidth, height: targetHeight, limits, forbidPadding: requirements.forbidPadding, allowQualityLoss };

  useEffect(() => {
    if (!open || !type || busy) return;
    let cancelled = false;
    const current = () => {
      if (cancelled) throw new Error('Preview is outdated.');
    };
    setLiveStatus({ key, processing: true });
    const timer = setTimeout(() => {
      queue.current = queue.current.catch(() => {}).then(async () => {
        if (cancelled) return;
        try {
          const dimensions = outputDimensions(geometry, targetWidth, targetHeight);
          const scale = Math.min(1, 900 / Math.max(dimensions.width, dimensions.height));
          const pending = scale < 1;
          const settings = pending ? { ...options, width: String(Math.max(1, Math.round(dimensions.width * scale))),
            height: String(Math.max(1, Math.round(dimensions.height * scale))),
            limits: { minBytes: null, maxBytes: null } } : options;
          // Evaluate exact geometry first; rounding in a display sample can create a false padding conflict.
          if (requirements.forbidPadding && resize.method === 'fit' &&
              dimensions.width * geometry.height !== dimensions.height * geometry.width) {
            throw new Error('The website prohibits padding at these dimensions.');
          }
          const image = await processImage(file, metadata, { ...settings, forbidPadding: false, checkCurrent: current });
          if (!cancelled) {
            setLive({ key, image: { ...image, ...dimensions, transparent: resize.background === 'transparent' }, pending });
            setLiveStatus(null);
          }
        } catch (cause) {
          if (!cancelled) setLiveStatus({ key, error: cause.message });
        }
      });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [file, key, open, busy]);

  function edit(key, value) {
    const next = { ...draft, [key]: value };
    if (key === 'width' || key === 'height') next.resize = defaultResize;
    updateDraft(next);
  }

  function updateDraft(next) {
    setDraft(next);
    saveSettings({ editorSettings: next });
    setError('');
    setResult(null);
  }
  async function prepare(event) {
    event.preventDefault();
    if (!preferences || processing.current || nameIssue) return;
    processing.current = true;
    setError('');
    setResult(null);
    setBusy(true);
    try {
      await queue.current;
      const image = live?.key === key && !live.pending ? live.image : await processImage(file, metadata, options);
      setResult({ ...image, name, key });
    } catch (cause) {
      setError(cause.message || 'The image could not be processed.');
    } finally {
      processing.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <details className="card group" onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
          Image Editor <ChevronDown size={16} className="group-open:rotate-180" aria-hidden="true" />
        </summary>
        {preferences ? (
          <form onSubmit={prepare}>
            <fieldset disabled={busy} className="rf-image-editor space-y-3">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Orientation</h3>
                <div className="rf-editor-row rf-editor-row-two">
                  <button type="button" className="secondary rf-editor-button" onClick={() => rotate(-1)}>
                    <RotateCcw size={16} aria-hidden="true" /> Rotate Left
                  </button>
                  <button type="button" className="secondary rf-editor-button" onClick={() => rotate(1)}>
                    <RotateCw size={16} aria-hidden="true" /> Rotate Right
                  </button>
                </div>
              </div>
              <div className="rf-crop-section">
                <button type="button" className="secondary rf-editor-button rf-crop-toggle" aria-expanded={cropOpen}
                  aria-controls={cropId} onClick={() => setCropOpen((value) => !value)}>
                  <Crop size={17} aria-hidden="true" /><span>Crop Image</span>
                  <ChevronDown size={16} className="rf-crop-chevron" aria-hidden="true" />
                </button>
                <div id={cropId} hidden={!cropOpen} className="rf-crop-panel">
                  <CropWorkspace file={file} metadata={metadata} state={preparation} draft={cropDraft} suggestion={suggestion}
                    saveDraft={(value) => edit('cropDraft', value)}
                    commit={(value, message) => updatePreparation('commit', value, message)}
                    onCancel={() => { edit('cropDraft', null); confirmAction('Crop selection cancelled'); }} />
                </div>
              </div>
              <div className="rf-editor-row rf-editor-row-three" aria-label="Preparation actions">
                <button type="button" className="secondary rf-editor-button" disabled={!history?.past.length}
                  onClick={() => updatePreparation('undo', undefined, 'Previous edit restored')}>Undo</button>
                <button type="button" className="secondary rf-editor-button" disabled={!history?.future.length}
                  onClick={() => updatePreparation('redo', undefined, 'Edit restored')}>Redo</button>
                <button type="button" className="secondary rf-editor-button" onClick={() => updatePreparation('commit', initialPreparation,
                  'Crop and orientation reset')}>Reset</button>
              </div>
              <div className="rf-editor-status" role="status" aria-live="polite" aria-atomic="true">
                {actionFeedback && <span className="rf-editor-confirmation"><Check size={14} aria-hidden="true" />{actionFeedback.message}</span>}
              </div>
              <h3 className="text-sm font-semibold">Resize and Output</h3>
              <label className="block space-y-1">
                <span className="text-xs font-medium">Output format</span>
                <select className="field" value={type} onChange={(event) => edit('type', event.target.value)}>
                  {Object.keys(outputFormats).map((type) => <option key={type} value={type}>{type === 'image/webp' ? 'WebP' : type.split('/')[1].toUpperCase()}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs font-medium">Width (px)</span>
                  <input className="field" type="text" inputMode="numeric" value={width} placeholder={targetWidth || String(geometry.width)} onChange={(event) => edit('width', event.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">Height (px)</span>
                  <input className="field" type="text" inputMode="numeric" value={height} placeholder={targetHeight || String(geometry.height)} onChange={(event) => edit('height', event.target.value)} />
                </label>
              </div>
              {mismatch && <ResizeOptions value={resize} onChange={(value) => edit('resize', value)} outputType={type} forbidPadding={requirements.forbidPadding} />}
              {hasLimits ? (
                <div className="space-y-1">
                  <label className="flex items-center gap-2 text-xs">
                    <input className="accent-teal-800" type="checkbox" checked={compress} onChange={(event) => edit('compress', event.target.checked)} /> {standalone ? 'Use maximum size' : 'Target the file size requirements'}
                  </label>
                  {compress && <p className="muted">{minBytes !== null && maxBytes !== null ? formatSize(minBytes) + ' to ' + formatSize(maxBytes) : minBytes !== null ? 'At least ' + formatSize(minBytes) : 'At most ' + formatSize(maxBytes)}{type === 'image/png' ? ' · PNG uses lossless encoding.' : ''}</p>}
                </div>
              ) : <p className="muted">{standalone ? 'Set a maximum size above to compress to a limit.' : 'Set a file size requirement to target a specific size.'}</p>}
              {type === 'image/jpeg' && (metadata.transparent || mismatch && resize.method === 'fit' && resize.background === 'transparent') &&
                <p className="muted">Transparent areas will be replaced with a white background when converted to JPEG.</p>}
              {nameIssue && <p className="feedback" role="status">{nameIssue}</p>}
              <button className="primary w-full" type="submit" disabled={Boolean(nameIssue)}>{busy ? 'Processing…' : 'Process image'}</button>
            </fieldset>
          </form>
        ) : <p className="muted" role="status">Loading image settings…</p>}
        {busy && <p className="sr-only" role="status">Processing image locally.</p>}
        {error && <p className="feedback" role="alert">{error}</p>}
        {open && <ImageComparison file={file} original={metadata} output={live?.key === key ? live.image : null}
          name={name} method={mismatch ? (resize.method === 'stretch' ? 'Stretch' : 'Fit + Padding') : null}
          issues={live?.key === key && !live.pending ? blockingChecks({ ...live.image, name }, requirements) : []}
          pending={live?.key === key && live.pending} error={liveStatus?.key === key ? liveStatus.error : null}
          processing={liveStatus?.key === key && liveStatus.processing} />}
        {result?.key === key && !result.reached && !allowQualityLoss && type !== 'image/png' && <>
          <p className="feedback">The size target needs stronger compression. Retrying may reduce image detail.</p>
          <button className="secondary" type="button" onClick={() => edit('allowQualityLoss', true)}>Allow stronger compression</button>
        </>}
        {result?.key === key && !nameIssue && <ImageResult result={{ ...result, name }} original={metadata} requirements={requirements} />}
        {children}
      </details>
    </>
  );
}
