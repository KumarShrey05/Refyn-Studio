import { PdfPreview, PdfThumbnail, ImageThumbnail } from './PdfPreview.jsx';
import { encoders } from '../services/fixImage.js';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { filenameIssue, resolvedFilename, splitName } from '../services/filenames.js';
import { blockingChecks, formatSize } from '../services/validation.js';
import { requirementConflict } from '../services/constraints.js';
import { inspectFile, outputFormats } from '../services/images.js';
import { pageRange, readPdf } from '../services/pdf.js';
import { isPdf, pdfLimits, pdfType } from '../services/pdfFormat.js';
import { preparePdf } from '../services/pdfPreparation.js';
import { fileSummary, Validation } from './Validation.jsx';

const defaults = { mode: 'recommended', targetKB: '', unit: 'KB', raster: false, range: '', split: 'extract', chunk: '2',
  dpi: '144', imageType: 'image/png', paper: 'original', orientation: 'auto', margin: '0', paperWidth: '595', paperHeight: '842' };
const tools = [['compress', 'Compress PDF'], ['merge', 'Merge PDFs'],
  ['split', 'Split PDF'], ['manage', 'Manage Pages'], ['render', 'PDF to Image']];
const move = (list, index, direction) => {
  const next = [...list];
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
};

function Select({ label, value, onChange, options }) {
  return <label className="block space-y-1 text-xs">{label}
    <select aria-label={label} className="field" value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>;
}

function TextField({ label, value, onChange, placeholder }) {
  return <label className="block space-y-1 text-xs">{label}
    <input className="field" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  </label>;
}

function Output({ item, name, downloadName, useImage, requirements }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    const url = URL.createObjectURL(item.blob);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [item.blob]);
  const pdf = item.blob.type === pdfType;
  const details = { ...item.details, name };
  const failures = blockingChecks(details, requirements);
  return <div className="space-y-2 rounded-md bg-slate-50 p-2.5">
    <p className="break-all text-xs font-medium">{name}</p>
    <p className="muted">{pdf ? 'PDF' : item.blob.type.split('/')[1].toUpperCase()} · {fileSummary(details)}</p>
    {item.note && <p className="muted">{item.note}</p>}
    {item.target != null && <p className="muted">{item.blob.size <= item.target ? 'Size target achieved.' : 'Size target not achieved.'} ({formatSize(item.target)})</p>}
    {failures.length > 0 && <Validation file={details} requirements={requirements} />}
    {!pdf && url && <img className="mx-auto max-h-44 object-contain" src={url} alt="Prepared page" />}
    {url && <a className="secondary w-full" href={url} download={downloadName || name}>{pdf ? 'Download PDF' : 'Download Image'}</a>}
    <button type="button" className="secondary w-full" onClick={() => useImage(new File([item.blob], name, { type: item.blob.type }))}>
      {pdf ? 'Continue with this PDF' : 'Open in Image Editor'}
    </button>
  </div>;
}

function PagePlan({ sources, files, settings, save }) {
  const initial = sources[0]?.overview?.map((_, page) => ({ source: 0, page, rotation: 0 })) || [];
  const [insertSource, setInsertSource] = useState('1');
  const [insertRange, setInsertRange] = useState('');
  const [position, setPosition] = useState('');
  const [error, setError] = useState('');
  const { past = [], present = initial, future = [] } = settings.history || {};
  function commit(next) { save({ history: { past: [...past.slice(-19), present], present: next, future: [] } }); }
  function insert() {
    try {
      const source = Number(insertSource);
      if (!sources[source]?.pages) throw new Error('Choose a readable PDF source.');
      const additions = pageRange(insertRange, sources[source].pages).map((page) => ({ source, page, rotation: 0 }));
      const after = position ? Number(position) : present.length;
      if (!Number.isInteger(after) || after < 0 || after > present.length) throw new Error('Choose a position within the current page list.');
      if (additions.length + present.length > pdfLimits.pages) throw new Error('Keep the output at or below 150 pages.');
      commit([...present.slice(0, after), ...additions, ...present.slice(after)]);
      setError('');
    } catch (cause) { setError(cause.message); }
  }
  return <div className="space-y-2">
    <p className="muted">{present.length} pages in the current plan</p>
    <ol className="max-h-64 space-y-2 overflow-y-auto">
      {present.map((entry, index) => <li className="rounded-md bg-slate-50 p-2" key={index}>
        <PdfThumbnail file={files[entry.source]} page={entry.page} rotation={entry.rotation} />
        <p className="break-words text-xs">Output {index + 1} · {sources[entry.source]?.name} · Page {entry.page + 1}</p>
        <div className="flex flex-wrap gap-1">
          <button type="button" className="secondary" disabled={index === 0} onClick={() => commit(move(present, index, -1))} aria-label={'Move page ' + (index + 1) + ' up'}>↑</button>
          <button type="button" className="secondary" disabled={index === present.length - 1} onClick={() => commit(move(present, index, 1))} aria-label={'Move page ' + (index + 1) + ' down'}>↓</button>
          {[-90, 90].map((rotation) => <button type="button" className="secondary" key={rotation}
            aria-label={(rotation < 0 ? 'Rotate left page ' : 'Rotate right page ') + (index + 1)}
            onClick={() => commit(present.map((value, i) => i === index
              ? { ...value, rotation: (value.rotation + rotation + 360) % 360 } : value))}>{rotation < 0 ? '↶' : '↷'}</button>)}
          <button type="button" className="secondary" disabled={present.length === 1} onClick={() => commit(present.filter((_, i) => i !== index))}>Remove</button>
        </div>
      </li>)}
    </ol>
    {sources.length > 1 && <>
      <Select label="Insert from" value={insertSource} onChange={setInsertSource} options={sources.slice(1).map((info, index) => [String(index + 1), info.name])} />
      <TextField label="Pages to insert" value={insertRange} onChange={setInsertRange} placeholder="All pages" />
      <TextField label="Insert after output page" value={position} onChange={setPosition} placeholder="End of document" />
      <button type="button" className="secondary" onClick={insert}>Insert Pages</button>
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="secondary" disabled={!past.length} onClick={() => save({ history: { past: past.slice(0, -1), present: past.at(-1), future: [present, ...future] } })}>Undo</button>
      <button type="button" className="secondary" disabled={!future.length} onClick={() => save({ history: { past: [...past, present], present: future[0], future: future.slice(1) } })}>Redo</button>
      <button type="button" className="secondary" onClick={() => commit(initial)}>Reset Pages</button>
    </div>
    {error && <p role="alert" className="feedback">{error}</p>}
  </div>;
}

export default function PdfToolkit({ file, metadata, extras, persisted, editor, requirements, customBase,
  saveSettings, saveExtras, onPrepared, chooseSource }) {
  const pdf = isPdf(file) || metadata?.type === pdfType;
  const operationDefault = pdf ? 'compress' : 'images';
  const [settings, setSettings] = useState(() => {
    const saved = { ...defaults, ...persisted };
    const operation = pdf && tools.some(([value]) => value === saved.operation) ? saved.operation : operationDefault;
    return { ...saved, operation, mode: ['recommended', 'strong', 'target'].includes(saved.mode) ? saved.mode : 'recommended' };
  });
  const [sources, setSources] = useState([]);
  const [outputs, setOutputs] = useState([]);
  const [selected, setSelected] = useState(persisted?.selected ?? '');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const request = useRef(null);
  const files = [file, ...extras];
  const ordered = settings.order?.length === files.length ? settings.order : files.map((_, i) => i);
  const conflict = requirementConflict(requirements);
  const requirementKey = JSON.stringify(requirements);

  useEffect(() => {
    let current = true;
    setSources([]);
    Promise.all([file, ...extras].map(inspectFile)).then((values) => { if (current) setSources(values); })
      .catch((error) => { if (current) setError(error.message); });
    return () => { current = false; };
  }, [file, extras]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    request.current?.abort();
    request.current = null;
    setProgress('');
    setError('');
    setOutputs([]);
    onPrepared(null);
  }, [file, extras, editor, requirementKey]);

  function save(patch) {
    request.current?.abort();
    request.current = null;
    setProgress('');
    setError('');
    const switching = patch.operation && patch.operation !== settings.operation;
    const ranges = switching ? { ...settings.ranges,
      [settings.operation]: { range: settings.range, noPages: settings.noPages } } : settings.ranges;
    const next = { ...settings, ...patch, ...(switching && (ranges[patch.operation] || { range: '', noPages: false })), ranges };
    setSettings(next);
    setOutputs([]);
    setSelected('');
    saveSettings({ pdfSettings: { ...next, selected: '' } });
    onPrepared(null);
  }
  function nameFor(item, download = false) {
    const extension = item.blob.type === pdfType ? 'pdf' :
      encodersExtension(item.blob.type, requirements, file.name);
    const base = customBase || splitName(file.name).base;
    return resolvedFilename(file.name, extension, base + (outputs.length > 1 ? item.suffix : ''), download && outputs.length > 1 && requirements.filename?.exact ? {} : requirements.filename);
  }
  useEffect(() => {
    const item = selected === '' ? null : outputs[Number(selected)];
    if (!item) return;
    const name = nameFor(item);
    onPrepared({ ...item.details, id: item.id, blob: item.blob, name });
  }, [selected, outputs, customBase, requirementKey]);

  async function addFiles(event) {
    const added = Array.from(event.target.files);
    event.target.value = '';
    if (!added.length) return;
    setError('');
    try {
      const next = [...extras, ...added];
      if (next.length + 1 > pdfLimits.sources || [file, ...next].reduce((total, value) => total + value.size, 0) > pdfLimits.bytes) {
        throw new Error('Choose up to 12 source files and 32 MiB total.');
      }
      for (const item of added) {
        if (pdf) await readPdf(item);
        else if (!(await inspectFile(item)).width) throw new Error('Choose a readable image.');
      }
      const nextSettings = { ...settings, order: null, history: null, selected: '' };
      await saveExtras(next, nextSettings);
      setSettings(nextSettings);
    } catch (cause) { setError(cause.message); }
  }
  async function prepare() {
    if (request.current) return;
    setError('');
    setOutputs([]);
    onPrepared({ awaitingSelection: true });
    const controller = new AbortController();
    request.current = controller;
    setProgress('Preparing locally…');
    try {
      const orderedFiles = ['merge', 'images'].includes(settings.operation) ? ordered.map((index) => files[index]) : files;
      const resolved = { ...settings,
        range: settings.operation === 'render' && !settings.selectedPages ? '' : settings.range,
        noPages: settings.operation === 'render' ? Boolean(settings.selectedPages) : settings.noPages,
        targetKB: String(settings.targetKB).trim() ? String(Number(settings.targetKB) * (settings.unit === 'MB' ? 1000 : 1)) : ''
      };
      const results = await preparePdf(orderedFiles, resolved, requirements, editor, controller.signal,
        (value) => { if (request.current === controller && !controller.signal.aborted) setProgress(value); });
      if (results.reduce((total, item) => total + item.blob.size, 0) > 64 * 1024 ** 2 ||
          results.some((item) => item.blob.size > pdfLimits.bytes)) throw new Error('Reduce the output size or prepare fewer pages.');
      const checked = [];
      for (const item of results) {
        controller.signal.throwIfAborted();
        const extension = item.blob.type === pdfType ? 'pdf' : outputFormats[item.blob.type];
        const details = await inspectFile(new File([item.blob], 'prepared.' + extension, { type: item.blob.type }));
        if (details.issue) throw new Error(details.issue);
        checked.push({ ...item, details, id: crypto.randomUUID() });
      }
      if (!controller.signal.aborted) {
        setOutputs(checked);
        setSelected(checked.length === 1 ? '0' : '');
      }
    } catch (cause) {
      if (!controller.signal.aborted) { setError(cause.message); onPrepared(null); }
    } finally {
      if (request.current === controller) { request.current = null; setProgress(''); }
    }
  }

  const valid = pdf ? metadata?.pages > 0 : Boolean(metadata?.width);
  const selectedOutput = selected === '' ? null : outputs[Number(selected)];
  const disallowed = metadata?.flags?.length && ['compress', 'merge', 'manage', 'split'].includes(settings.operation);
  const running = { compress: 'Compressing…', merge: 'Merging…', split: 'Splitting…', manage: 'Saving…', render: 'Converting…', images: 'Converting…' }[settings.operation];
  const done = { compress: 'Compression complete.', merge: 'PDFs merged.', split: 'PDF split.', manage: 'PDF saved.', render: 'Images converted.', images: 'PDF converted.' }[settings.operation];
  const action = { compress: 'Compress PDF', merge: 'Merge PDFs', split: 'Split PDF',
    manage: 'Save PDF', render: 'Convert to Images', images: 'Convert to PDF' }[settings.operation];
  function downloadAll() {
    for (const item of outputs) {
      const url = URL.createObjectURL(item.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = nameFor(item, true);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }
  return <details className={pdf ? 'rf-pdf-editor card group min-w-0' : 'rf-pdf-editor group min-w-0 space-y-2 border-t border-slate-200 pt-2'}>
    <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
      <span>{pdf ? 'PDF Editor' : 'Image to PDF'}</span>
      <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
    </summary>
    {pdf && <Select label="PDF operation" value={settings.operation} onChange={(value) => save({ operation: value })} options={tools} />}
    <fieldset className="min-w-0 space-y-2" disabled={Boolean(progress) || !valid}>
      {pdf && valid && <>
        {settings.operation === 'compress' && <p className="muted">Original size {formatSize(metadata.size)}</p>}
        {requirements.maxBytes != null && <p className="muted">Upload size limit {formatSize(requirements.maxBytes)}</p>}
        {metadata.flags.length > 0 && <p className="feedback">Contains {metadata.flags.join(', ')}. Some operations are unavailable.</p>}
        <PdfPreview key={settings.operation} file={file} count={metadata.pages} />

      </>}
      {!valid && <p className="feedback">{metadata?.issue || 'Choose a readable source.'}</p>}
      {conflict && <p className="feedback">Conflicting requirements. {conflict}</p>}
      {['merge','manage','images'].includes(settings.operation) && <>
        <label className="block space-y-1 text-xs">Add {pdf ? 'PDFs' : 'images'}
          <input className="field" type="file" multiple accept={pdf ? '.pdf,application/pdf' : 'image/*'} onChange={addFiles} />
        </label>
        {settings.operation === 'merge' && <p className="muted">{files.length} documents · {
          sources.reduce((sum, source) => sum + (source.pages || 0), 0)} pages expected</p>}
        <ol className="space-y-1">
          {ordered.map((index, order) => <li key={index} className="rounded-md bg-slate-50 p-2 text-xs">
            {!pdf && <ImageThumbnail file={files[index]} />}
            <p className="break-all">{order + 1}. {files[index].name}{sources[index]?.pages ? ' · ' + sources[index].pages + ' pages' : ''}</p>
            <div className="flex flex-wrap gap-1">
              {settings.operation !== 'manage' && <>
                <button type="button" className="secondary" disabled={order === 0} aria-label={'Move source ' + (order + 1) + ' up'} onClick={() => save({ order: move(ordered, order, -1) })}>↑</button>
                <button type="button" className="secondary" disabled={order === ordered.length - 1} aria-label={'Move source ' + (order + 1) + ' down'} onClick={() => save({ order: move(ordered, order, 1) })}>↓</button>
              </>}
              {index > 0 && <button type="button" className="secondary" onClick={() => {
                const next = { ...settings, history: null, order: null };
                saveExtras(extras.filter((_, i) => i !== index - 1), next).then(() => setSettings(next)).catch((cause) => setError(cause.message));
              }}>Remove</button>}
            </div>
          </li>)}
        </ol>
      </>}
      {settings.operation === 'manage' && sources[0]?.pages && <PagePlan sources={sources} files={files} settings={settings} save={save} />}
      {settings.operation === 'compress' && <>
        <Select label="Compression" value={settings.mode} onChange={(mode) => save({ mode })} options={[
          ['recommended','Recommended'], ['strong','Stronger compression'], ['target','Target file size']]} />
        {settings.mode === 'target' && <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
          <TextField label="Target size" value={settings.targetKB} onChange={(targetKB) => save({ targetKB })}
            placeholder={requirements.maxBytes != null ? String(requirements.maxBytes / (settings.unit === 'MB' ? 1e6 : 1e3)) : 'Enter a maximum'} />
          <Select label="Unit" value={settings.unit} onChange={(unit) => save({ unit })} options={ [['KB','KB'], ['MB','MB']] } />
        </div>}
        {settings.mode !== 'recommended' && <label className="flex gap-2 text-xs"><input type="checkbox" checked={settings.raster}
          onChange={(event) => save({ raster: event.target.checked })} /> Allow stronger compression if needed. Scanned pages may lose detail.</label>}

      </>}
      {settings.operation === 'split' && <Select label="Split method" value={settings.split} onChange={(split) => save({ split })}
        options={ [['extract','Extract selected pages'], ['ranges','Split by page ranges'], ['individual','Separate every page'], ['chunks','Fixed pages per PDF']] } />}
      {settings.operation === 'split' && settings.split === 'chunks' && <TextField label="Pages per PDF" value={settings.chunk} onChange={(chunk) => save({ chunk })} />}
      {(settings.operation === 'render' && settings.selectedPages || settings.operation === 'split' && ['extract','ranges'].includes(settings.split)) &&
        <TextField label="Pages or ranges" placeholder={settings.split === 'ranges' && settings.operation === 'split' ? '1-3; 5-6' : '1,3-5 (blank for all)'}
          value={settings.range} onChange={(range) => save({ range })} />}
      {(settings.operation === 'render' && settings.selectedPages || settings.operation === 'split' && ['extract','ranges'].includes(settings.split)) && valid &&
        <div className="flex flex-wrap gap-2">
          <button type="button" className="secondary" onClick={() => save({ range: '1-' + metadata.pages, noPages: false })}>Select All Pages</button>
          <button type="button" className="secondary" onClick={() => save({ range: '', noPages: true })}>Clear Pages</button>
        </div>}
      {settings.operation === 'render' && <>
        <Select label="Image format" value={settings.imageType} onChange={(imageType) => save({ imageType })}
          options={Object.keys(outputFormats).map((type) => [type, type === 'image/webp' ? 'WebP' : type.split('/')[1].toUpperCase()])} />
        <Select label="Pages" value={settings.selectedPages ? 'selected' : 'all'} onChange={(value) => save({ selectedPages: value === 'selected' })}
          options={ [['all','All Pages'], ['selected','Selected Pages']] } />
      </>}
      {settings.operation === 'images' && <>
        <Select label="Page size" value={settings.paper} onChange={(paper) => save({ paper })}
          options={ [['original','Fit to image'], ['A4','A4'], ['A3','A3'], ['A5','A5'], ['Letter','US Letter'], ['Legal','US Legal'], ['custom','Custom']] } />
        <Select label="Page orientation" value={settings.orientation} onChange={(orientation) => save({ orientation })}
          options={ [['auto','Match image'], ['portrait','Portrait'], ['landscape','Landscape']] } />
        {settings.paper === 'custom' && <div className="grid grid-cols-2 gap-2">
          <TextField label="Page width (pt)" value={settings.paperWidth} onChange={(paperWidth) => save({ paperWidth })} />
          <TextField label="Page height (pt)" value={settings.paperHeight} onChange={(paperHeight) => save({ paperHeight })} />
        </div>}
        <Select label="Margin" value={settings.margin} onChange={(margin) => save({ margin })}
          options={ [['0','No Margin'], ['18','Narrow'], ['36','Normal'], ['54','Wide']] } />
      </>}
      <button type="button" className="primary w-full" disabled={outputs.length > 0 || Boolean(disallowed) || settings.operation === 'merge' && files.length < 2}
        onClick={prepare}>{progress ? running : action}</button>

    </fieldset>
    {progress && <div className="flex items-center justify-between gap-2">
      <p className="muted" role="status">{progress}</p>
      <button type="button" className="secondary" onClick={() => {
        request.current?.abort(); request.current = null; setProgress(''); onPrepared(null);
      }}>Cancel processing</button>
    </div>}
    {error && <p className="feedback" role="alert">{error}</p>}
    {outputs.length > 1 && <Select label="Output to download or apply" value={selected} onChange={(value) => {
      setSelected(value);
      if (value === '') onPrepared({ awaitingSelection: true });
      saveSettings({ pdfSettings: { ...settings, selected: value } });
    }} options={ [['','Select an output'], ...outputs.map((item, index) => [String(index), nameFor(item) + ' · ' + formatSize(item.blob.size)])] } />}
    {outputs.length > 0 && !progress && <p className="muted" role="status">{done}</p>}
    {outputs.length > 1 && settings.operation === 'render' && <>
      <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto">
        {outputs.map((item, index) => <button type="button" className="secondary min-w-0 flex-col text-xs" key={item.id}
          aria-pressed={selected === String(index)} onClick={() => setSelected(String(index))}>
          <ImageThumbnail file={item.blob} />
          <span className="w-full break-all">{nameFor(item, true)}</span>
        </button>)}
      </div>
      <button type="button" className="secondary w-full" onClick={downloadAll}>Download All</button></>}
    {selectedOutput && <>
      {settings.operation === 'compress' && <p className="muted">Original {formatSize(file.size)} · Output {formatSize(selectedOutput.blob.size)} · {
        selectedOutput.blob.size < file.size ? Math.round(100 * (1 - selectedOutput.blob.size / file.size)) + '% smaller' : 'No smaller output found'}</p>}
      {filenameIssue(nameFor(selectedOutput), requirements.filename) && <p className="feedback">{filenameIssue(nameFor(selectedOutput), requirements.filename)}</p>}
      <Output item={selectedOutput} name={nameFor(selectedOutput)} downloadName={nameFor(selectedOutput, true)} useImage={chooseSource} requirements={requirements} />
      {selectedOutput.blob.type === pdfType && <PdfPreview key={selectedOutput.id} file={selectedOutput.blob} count={selectedOutput.details.pages} label="Preview result PDF" />}
    </>}
  </details>;
}

function encodersExtension(type, requirements, name) {
  return encoders(requirements, name).find((option) => option.type === type)?.extension || outputFormats[type];
}
