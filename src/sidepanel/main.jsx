import { pdfType } from '../services/pdfFormat.js';
import { FilenameDoctor } from './FilenameDoctor.jsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RefreshCw, Upload } from 'lucide-react';
import { WebsiteStatus } from '../components/AppHeader.jsx';
import { WebsiteToggle } from '../components/WebsiteToggle.jsx';
import { useWebsite, useWebsiteFile } from '../hooks/useWebsite.js';
import { combineRequirements } from '../services/constraints.js';
import { emptyRequirements } from '../services/validation.js';
import { inspectFile } from '../services/images.js';
import { Requirements } from './Requirements.jsx';
import { ImageTools } from './ImageTools.jsx';
import { useFieldEditor } from '../hooks/useFieldEditor.js';
import { diagnoseFile } from './UploadDoctor.jsx';
import { FixApply } from './FixApply.jsx';
import { PanelHeader } from './PanelHeader.jsx';
import { fileSummary, Validation } from './Validation.jsx';
import '../styles.css';

const PdfToolkit = lazy(() => import('./PdfToolkit.jsx'));

function useLocalFile(file) {
  const [inspected, setInspected] = useState(null);
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    inspectFile(file).then(
      (metadata) => { if (!cancelled) setInspected({ file, metadata }); },
      () => {
        if (!cancelled) setInspected({
          file,
          metadata: { name: file.name, size: file.size, type: file.type, issue: 'Chrome could not inspect this file.' }
        });
      }
    );
    return () => { cancelled = true; };
  }, [file]);
  return file && inspected?.file === file ? inspected.metadata : null;
}

function SidePanel() {
  const website = useWebsite();
  const [interrupted, setInterrupted] = useState('');
  const documentKey = website.tabId + '/' + (website.documentId || '');
  const field = website.fields.find(({ id }) => id === website.preferredId);
  const fieldKey = documentKey + '/' + (field?.id || '') + '/' + (field?.instance || '');
  const local = useFieldEditor(website, field);
  const metadata = useLocalFile(local.file);
  const [pdfOutput, setPdfOutput] = useState(null);
  const sourceKey = fieldKey + '/' + local.revision;
  const currentOutput = pdfOutput?.key === sourceKey ? pdfOutput.output : null;
  const prepared = currentOutput?.awaitingSelection ? null : currentOutput;
  const savePrepared = useCallback((output) => setPdfOutput(output ? { key: sourceKey, output } : null), [sourceKey]);
  const detected = field?.requirements || emptyRequirements;
  const manual = local.manual;
  const requirements = manual || detected;
  const validationRequirements = useMemo(() => combineRequirements(detected, manual), [detected, manual]);
  const websiteFile = useWebsiteFile(website, field?.id, !local.file);
  const validationFile = local.file ? metadata : websiteFile.file;
  const selectedName = local.naming && (local.file || local.naming.selection === field?.websiteSelection)
    ? local.naming.base : null;
  const saveName = (base, selection = field?.websiteSelection) => local.saveSettings({ naming: { base, selection } });
  const diagnosis = validationFile && diagnoseFile(validationFile, validationRequirements);
  const displayLabel = (entry, index) => website.fields.filter(({ label }) => label === entry.label).length > 1
    ? entry.label + ' (field ' + (index + 1) + ')' : entry.label;
  const target = field && {
    id: field.id,
    label: displayLabel(field, website.fields.indexOf(field)),
    tabId: website.tabId,
    windowId: website.windowId,
    frameId: website.frameId,
    documentId: website.documentId,
    focusRevision: website.focusRevision,
    detected,
    websiteSelection: field.websiteSelection
  };

  const pdfEditor = (local.file && metadata && !metadata.issue && (metadata.type === pdfType || metadata.width)) ? (
    <Suspense fallback={<p className="muted" role="status">Loading PDF tools…</p>}>
      <PdfToolkit key={'pdf/' + sourceKey} file={local.file} metadata={metadata} extras={local.pdfExtras}
        persisted={local.pdfSettings} editor={local.editorSettings} requirements={validationRequirements}
        customBase={selectedName} saveSettings={local.saveSettings} saveExtras={local.savePdfExtras}
        onPrepared={savePrepared} chooseSource={local.select} />
    </Suspense>
  ) : null;

  function changeFile(event) {
    const file = event.target.files[0];
    if (file) local.select(file);
    event.target.value = '';
  }

  return (
    <>
      <PanelHeader />
      <main className="mx-auto max-w-xl space-y-3 p-3 sm:p-4">
        <section className="card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Current website</h2>
            <button className="secondary min-h-0 p-1.5" onClick={website.refresh} title="Refresh upload fields" aria-label="Refresh upload fields">
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="muted"><WebsiteStatus website={website} /></div>
            <WebsiteToggle key={website.origin} website={website} />
          {website.frames?.length > 1 && (
            <label className="block space-y-1">
              <span className="text-xs font-medium">Upload frame</span>
              <select className="field" value={website.frameId} onChange={(event) => website.selectFrame(Number(event.target.value))}>
                {website.frames.map(({ frameId, host }) => <option key={frameId} value={frameId}>
                  {frameId === 0 ? 'Main page' : host + ' · frame ' + frameId}
                </option>)}
              </select>
            </label>
          )}
          {website.fields.length > 0 && (
            <label className="block space-y-1">
              <span className="text-xs font-medium">Upload field</span>
              <select className="field" value={website.pendingFieldId || field?.id || ''} onChange={(event) => website.selectField(event.target.value)}>
                <option value="" disabled>Select an upload field</option>
                {website.fields.map((entry, index) => <option value={entry.id} key={entry.id}>{displayLabel(entry, index)}</option>)}
              </select>
            </label>
          )}
          {website.selectionError && <p className="feedback" role="alert">{website.selectionError}</p>}
          {website.preferredId && !field &&
            <p className="feedback" role="alert">The selected upload field is unavailable. Choose an available field.</p>}
        </section>
        {website.status !== 'disabled' && <>
        <Requirements key={fieldKey} detected={detected} manual={manual} evidence={field?.evidence}
          setManual={(manual) => local.update({ manual })} />
        <section className="card">
          <h2 className="font-semibold">File Status</h2>
          <label className="secondary relative w-full cursor-pointer focus-within:ring-2 focus-within:ring-teal-700">
            <Upload size={16} aria-hidden="true" /> Choose local file
            <input type="file" className="sr-only" aria-label="Choose local file" disabled={!field || local.loading || website.selecting} onChange={changeFile} />
          </label>
          {local.file && <button className="secondary self-start px-2 py-1 text-xs" type="button" onClick={() => local.select(null)}>Clear Selection</button>}
          {local.error && <p className="feedback" role="alert">{local.error}</p>}
          {(local.file && !metadata || websiteFile.loading) && <p className="muted" role="status">Inspecting selected file…</p>}
          {websiteFile.error && <p className="feedback" role="alert">The website file could not be read. Refresh or choose it locally.</p>}
          {!local.file && !websiteFile.loading && !websiteFile.error && !websiteFile.file &&
            <p className="muted">Choose a local file, or select one in the website’s upload field.</p>}
          {validationFile && (
            <>
              <div className="rounded-md bg-slate-50 p-2.5">
                <p className="break-all text-xs font-medium">{validationFile.name}</p>
                <p className="muted">{fileSummary(validationFile)} · {local.file ? 'Local file' : 'Website selection'}</p>
              </div>
              {websiteFile.count > 1 && <p className="muted">Showing the first of {websiteFile.count} selected files.</p>}
              {validationFile.issue && <p className="feedback" role="status">{validationFile.issue}</p>}
              {validationFile.pages && <p className="muted">Readable PDF{validationFile.flags?.length ? ' · ' + validationFile.flags.join(', ') : ''}</p>}
              {diagnosis?.problem && diagnosis.problem !== validationFile.issue && <p className="feedback" role="status">{diagnosis.problem}</p>}
              <Validation file={validationFile} requirements={validationRequirements} />
              <p className="muted">The website may apply additional checks.</p>
            </>
          )}
        </section>
        {interrupted && <p className="feedback" role="status">{interrupted}</p>}
        {target && !website.selecting && (
          <FilenameDoctor key={'filename/' + fieldKey + '/' + (local.file ? local.revision : field.websiteSelection)}
            file={prepared || validationFile} detected={detected} requirements={validationRequirements} value={selectedName} saving={local.saving} save={saveName} />
        )}
        {target && (
          <FixApply key={JSON.stringify([fieldKey, website.focusRevision, local.revision, requirements, detected])}
            target={target} image={validationFile} file={local.file} fromWebsite={!local.file}
            manual={manual} customBase={selectedName} nameSetting={local.naming?.base} saveName={saveName}
            ready={!currentOutput?.awaitingSelection && Boolean(prepared || validationFile?.width || validationFile?.pages) && !website.selecting && !local.loading && !local.saving}
            awaitingOutput={currentOutput?.awaitingSelection} prepared={prepared} editor={local.file ? local.editorSettings : null} resize={local.resize} sourceRevision={local.revision} saveSettings={local.saveSettings}
            setInterrupted={setInterrupted} isSelecting={website.isSelecting} getSelectionIntent={website.getSelectionIntent} />
        )}
        {metadata?.type === pdfType && pdfEditor}
        {!local.file && websiteFile.file?.width && (
          <p className="muted px-1">Choose the image locally to use the manual image tools.</p>
        )}
        {local.file && metadata?.width > 0 && !metadata.issue && (
          <ImageTools key={'editor/' + fieldKey + '/' + local.revision} file={local.file} metadata={metadata}
            requirements={validationRequirements} detected={detected} customBase={selectedName} settings={local.editorSettings} saveSettings={local.saveSettings}>{pdfEditor}</ImageTools>
        )}
        </>}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<SidePanel />);
