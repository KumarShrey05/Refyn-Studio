import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RefreshCw, Upload } from 'lucide-react';
import { WebsiteStatus } from '../components/AppHeader.jsx';
import { useWebsite, useWebsiteFile } from '../hooks/useWebsite.js';
import { combineRequirements } from '../services/constraints.js';
import { emptyRequirements } from '../services/validation.js';
import { inspectFile } from '../services/images.js';
import { Requirements } from './Requirements.jsx';
import { ImageTools } from './ImageTools.jsx';
import { UploadDoctor } from './UploadDoctor.jsx';
import { FixApply } from './FixApply.jsx';
import { PanelHeader } from './PanelHeader.jsx';
import { fileSummary, Validation } from './Validation.jsx';
import '../styles.css';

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
  const [overrides, setOverrides] = useState(null);
  const [local, setLocal] = useState({ file: null, revision: 0 });
  const [interrupted, setInterrupted] = useState('');
  const metadata = useLocalFile(local.file);
  const documentKey = website.tabId + '/' + (website.documentId || '');
  const field = website.fields.find(({ id }) => id === website.preferredId);
  const fieldKey = documentKey + '/' + (field?.id || '');
  const detected = field?.requirements || emptyRequirements;
  const manual = overrides?.documentKey === documentKey ? overrides.byField.get(field?.id) : null;
  const requirements = manual || detected;
  const validationRequirements = combineRequirements(detected, manual);
  const websiteFile = useWebsiteFile(website, field?.id, !local.file);
  const validationFile = local.file ? metadata : websiteFile.file;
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
    detected
  };

  function setManual(requirements) {
    setOverrides((current) => {
      const byField = new Map(current?.documentKey === documentKey ? current.byField : undefined);
      if (requirements) byField.set(field?.id, requirements);
      else byField.delete(field?.id);
      return { documentKey, byField };
    });
  }

  function select(file) {
    setLocal((prior) => ({ file, revision: prior.revision + 1 }));
  }
  function changeFile(event) {
    const file = event.target.files[0];
    if (file) select(file);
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
        <Requirements key={fieldKey} detected={detected} manual={manual} evidence={field?.evidence}
          setManual={setManual} />
        <section className="card">
          <h2 className="font-semibold">File validation</h2>
          <label className="secondary relative w-full cursor-pointer focus-within:ring-2 focus-within:ring-teal-700">
            <Upload size={16} aria-hidden="true" /> Choose local file
            <input type="file" className="sr-only" aria-label="Choose local file" onChange={changeFile} />
          </label>
          {local.file && <button className="link-button text-xs" onClick={() => select(null)}>Clear local file</button>}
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
              <Validation file={validationFile} requirements={validationRequirements} />
              <p className="muted">The website may apply additional checks.</p>
            </>
          )}
        </section>
        {interrupted && <p className="feedback" role="status">{interrupted}</p>}
        {target && validationFile && <UploadDoctor file={validationFile} requirements={validationRequirements} />}
        {target && (
          <FixApply key={JSON.stringify([fieldKey, website.focusRevision, local.revision, requirements, detected])}
            target={target} image={validationFile} file={local.file} fromWebsite={!local.file}
            manual={manual} ready={Boolean(validationFile?.width) && !website.selecting}
            setInterrupted={setInterrupted} isSelecting={website.isSelecting} getSelectionIntent={website.getSelectionIntent} />
        )}
        {!local.file && websiteFile.file?.width && (
          <p className="muted px-1">Choose the image locally to use the manual image tools.</p>
        )}
        {local.file && metadata?.width > 0 && (
          <ImageTools key={local.revision} file={local.file} metadata={metadata} requirements={requirements} />
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<SidePanel />);
