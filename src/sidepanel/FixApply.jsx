import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Download, WandSparkles } from 'lucide-react';
import { combineRequirements } from '../services/constraints.js';
import { blockingChecks } from '../services/validation.js';
import { preflight } from '../services/preflight.js';
import { fixImage, preparationIssue } from '../services/fixImage.js';
import { packFile, unpackFile } from '../services/fileTransfer.js';
import { Validation } from './Validation.jsx';

export function FixApply({ target, file, fromWebsite, manual, ready, isSelecting, getSelectionIntent }) {
  const requirements = combineRequirements(target.detected, manual);
  const issue = preparationIssue(requirements);
  const request = useRef(null);
  const [status, setStatus] = useState(null);
  const [output, setOutput] = useState(null);
  const [download, setDownload] = useState(null);
  const [checked, setChecked] = useState(false);

  useLayoutEffect(() => () => { request.current = null; }, []);
  useEffect(() => {
    if (!output) return;
    const url = URL.createObjectURL(output.blob);
    setDownload({ output, url });
    return () => URL.revokeObjectURL(url);
  }, [output]);

  async function apply() {
    if (request.current || isSelecting() || issue) return;
    const operation = {};
    const selectionIntent = getSelectionIntent();
    request.current = operation;
    const checkCurrent = () => {
      if (request.current !== operation || selectionIntent !== getSelectionIntent()) {
        throw new Error('The upload field selection changed. Try again on the intended field.');
      }
    };
    async function send(type, payload) {
      checkCurrent();
      const [tab] = await chrome.tabs.query({ active: true, windowId: target.windowId });
      checkCurrent();
      if (tab?.id !== target.tabId) throw new Error('The active tab changed. Return to the target page and try again.');
      let reply;
      try {
        reply = await chrome.tabs.sendMessage(target.tabId, {
          ...payload, type, id: target.id, documentId: target.documentId, focusRevision: target.focusRevision
        }, { frameId: 0 });
      } catch {
        throw new Error('The upload field is unavailable. Refresh the page or download the prepared image.');
      }
      checkCurrent();
      if (reply?.error) throw new Error(reply.error);
      if (!reply) throw new Error('The upload field did not respond.');
      return reply;
    }

    setOutput(null);
    setChecked(false);
    setStatus({ busy: true, message: 'Preparing image locally…' });
    try {
      const { snapshot, source } = await send('refyn-studio:prepare-apply', { readSource: fromWebsite });
      if (snapshot?.requirements !== JSON.stringify(target.detected)) {
        throw new Error('The website requirements changed. Refresh upload fields before trying again.');
      }
      const { result, blocked } = await fixImage(fromWebsite ? unpackFile(source) : file, requirements, checkCurrent);
      checkCurrent();
      setOutput(result);
      if (blocked) {
        const problems = blockingChecks(result, requirements).map(({ detail }) => detail);
        throw new Error('No suitable output found for this image within the processing limits. ' + problems.join(' '));
      }
      setStatus({ busy: true, message: 'Checking the final file and upload field…' });
      const prepared = new File([result.blob], result.name, { type: result.type });
      const { fileDetails, failures } = await preflight(prepared, requirements);
      checkCurrent();
      setOutput({ ...result, ...fileDetails });
      setChecked(true);
      if (failures.length) throw new Error('Preflight failed. ' + failures.map(({ detail }) => detail).join(' '));
      const payload = await packFile(prepared);
      const response = await send('refyn-studio:apply', { snapshot, output: payload, manual });
      if (!response.applied) throw new Error('The website did not confirm replacement.');
      setStatus({ message: 'Image placed in ' + target.label + '. Review it before submitting.' });
    } catch (error) {
      if (request.current === operation) setStatus({ error: true, message: error.message });
    } finally {
      if (request.current === operation) request.current = null;
    }
  }

  return (
    <section className="card">
      <button className="primary w-full" type="button" onClick={apply} disabled={!ready || status?.busy || Boolean(issue)}>
        <WandSparkles size={16} aria-hidden="true" /> Fix &amp; Apply
      </button>
      <p className="muted">Target <strong>{target.label}</strong>. Replaces the first file if one is selected.</p>
      {issue && <p className="feedback" role="alert"><strong>{issue.title}.</strong> {issue.detail}</p>}
      {!ready && !status && !issue && <p className="muted">Select a readable image to continue.</p>}
      {requirements.width && requirements.height && (
        <p className="muted">The image is center-cropped if needed to match the required dimensions.</p>
      )}
      {status && <p className={status.error ? 'feedback' : 'muted'} role={status.error ? 'alert' : 'status'}>{status.message}</p>}
      {output && (
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-sm font-semibold">{checked ? 'Upload preflight' : 'Prepared image'}</h3>
          <Validation file={output} requirements={requirements} />
          <p className="muted">The website may apply additional checks.</p>
        </div>
      )}
      {download && download.output === output && (
        <a className="secondary w-full" href={download.url} download={output.name}>
          <Download size={16} aria-hidden="true" /> Download image
        </a>
      )}
    </section>
  );
}
