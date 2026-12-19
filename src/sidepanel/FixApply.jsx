import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Download, WandSparkles } from 'lucide-react';
import { combineRequirements } from '../services/constraints.js';
import { blockingChecks } from '../services/validation.js';
import { preflight } from '../services/preflight.js';
import { fixImage, preparationIssue } from '../services/fixImage.js';
import { packFile, unpackFile } from '../services/fileTransfer.js';
import { defaultResize, ResizeOptions } from './ResizeOptions.jsx';
import { Validation } from './Validation.jsx';

export function FixApply({ target, image, file, fromWebsite, manual, ready, isSelecting, getSelectionIntent, setInterrupted }) {
  const requirements = combineRequirements(target.detected, manual);
  const issue = preparationIssue(requirements);
  const request = useRef(null);
  const [status, setStatus] = useState(null);
  const [output, setOutput] = useState(null);
  const [download, setDownload] = useState(null);
  const [checked, setChecked] = useState(false);
  const [resize, setResize] = useState(defaultResize);
  const resizeRelevant = image?.width && (requirements.forbidPadding || Boolean(requirements.ratio ||
    requirements.width && requirements.height &&
      requirements.width * image.height !== requirements.height * image.width));

  function cancel() {
    if (!request.current || request.current.committing) return;
    request.current = null;
    setStatus({ message: 'Cancelled. The original file is still selected.' });
  }

  useLayoutEffect(() => () => {
    if (request.current) {
      setInterrupted(request.current.committing ? 'The upload target changed. Check the website field for the outcome.'
        : 'Fix & Apply was cancelled because the file or target changed.');
    }
    request.current = null;
  }, [setInterrupted]);
  useEffect(() => {
    if (!output) return;
    const url = URL.createObjectURL(output.blob);
    setDownload({ output, url });
    return () => URL.revokeObjectURL(url);
  }, [output]);

  async function apply() {
    if (request.current || isSelecting() || issue) return;
    setInterrupted('');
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
        }, { frameId: target.frameId });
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
      const { result, blocked } = await fixImage(fromWebsite ? unpackFile(source) : file, requirements, checkCurrent, resizeRelevant ? resize : defaultResize);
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
      checkCurrent();
      operation.committing = true;
      setStatus({ busy: true, committing: true, message: 'Applying the checked file…' });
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
    <section id="fix-upload" className="card">
      <button className="primary w-full" type="button" onClick={apply} disabled={!ready || status?.busy || Boolean(issue)}>
        <WandSparkles size={16} aria-hidden="true" /> Fix &amp; Apply
      </button>
      <p className="muted">Target <strong>{target.label}</strong>. Replaces the first file if one is selected.</p>
      {issue && !image && <p className="feedback" role="alert"><strong>{issue.title}.</strong> {issue.detail}</p>}
      {!ready && !status && !issue && <p className="muted">Select a readable image to continue.</p>}
      {Boolean(resizeRelevant) && <fieldset disabled={status?.busy}>
        <ResizeOptions value={resize} onChange={setResize} forbidPadding={requirements.forbidPadding} />
      </fieldset>}
      {status?.busy && !status.committing && <button className="secondary" type="button" onClick={cancel}>Cancel</button>}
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
