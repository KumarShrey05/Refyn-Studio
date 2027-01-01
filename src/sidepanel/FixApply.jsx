import { pdfType } from '../services/pdfFormat.js';
import { resolvedFilename } from '../services/filenames.js';
import { preparationSize } from '../services/imagePreparation.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CircleCheck, Download, WandSparkles } from 'lucide-react';
import { combineRequirements, requirementConflict } from '../services/constraints.js';
import { blockingChecks, formatSize, validate } from '../services/validation.js';
import { preflight } from '../services/preflight.js';
import { fixImage, preparationIssue } from '../services/fixImage.js';
import { packFile, unpackFile } from '../services/fileTransfer.js';
import { defaultResize, ResizeOptions } from './ResizeOptions.jsx';
import { Validation } from './Validation.jsx';

export function FixApply({ target, image, file, fromWebsite, manual, customBase, nameSetting, saveName, ready, isSelecting, getSelectionIntent, setInterrupted, sourceRevision, resize: savedResize, editor, saveSettings, prepared, awaitingOutput }) {
  const requirements = combineRequirements(target.detected, manual);
  const document = prepared?.type === pdfType || !prepared && image?.type === pdfType;
  const conflict = requirementConflict(requirements);
  const issue = document ? conflict && { title: 'Conflicting requirements', detail: conflict } : preparationIssue(requirements);
  const request = useRef(null);
  const [status, setStatus] = useState(null);
  const [output, setOutput] = useState(null);
  const [download, setDownload] = useState(null);
  const [checked, setChecked] = useState(false);
  const [approval, setApproval] = useState(false);
  const resize = savedResize || editor?.resize || defaultResize;
  const state = editor?.preparation?.present;
  const preparation = state?.crop || state?.rotation ? { crop: state.crop, rotation: state.rotation } : undefined;
  const geometry = image?.width && preparationSize(image, preparation);
  const outputSettings = { width: editor?.width, height: editor?.height, type: editor?.type };
  const configuration = JSON.stringify([manual, resize, customBase, preparation, outputSettings, prepared?.id, awaitingOutput, approval]);
  const operationKey = JSON.stringify([fromWebsite ? 'website' : sourceRevision, configuration]);
  const latestSettings = useRef(operationKey);
  latestSettings.current = operationKey;
  const resizeRelevant = image?.width && (requirements.forbidPadding || Boolean(requirements.ratio ||
    requirements.width && requirements.height &&
      requirements.width * geometry.height !== requirements.height * geometry.width));

  function release(operation) {
    if (operation.released) return;
    operation.released = true;
    operation.port?.disconnect();
    chrome.tabs.sendMessage(target.tabId, {
      type: 'refyn-studio:release', id: target.id, documentId: target.documentId, operationId: operation.id
    }, { frameId: target.frameId }).catch(() => {});
  }

  function cancel() {
    if (!request.current || request.current.committing) return;
    release(request.current);
    request.current = null;
    setStatus({ message: 'Cancelled. The original file is still selected.' });
  }

  useLayoutEffect(() => () => {
    if (request.current) {
      if (!request.current.committing) release(request.current);
      setInterrupted(request.current.committing ? 'The upload target changed. Check the website field for the outcome.'
        : 'Fix & Apply was cancelled because the file or target changed.');
    }
    request.current = null;
  }, [setInterrupted]);
  useEffect(() => {
    setStatus(null);
    setOutput(null);
    setChecked(false);
  }, [nameSetting]);
  useEffect(() => {
    if (!request.current) { setStatus(null); setOutput(null); setChecked(false); }
  }, [operationKey]);
  useEffect(() => {
    if (!output) return;
    const url = URL.createObjectURL(output.blob);
    setDownload({ output, url });
    return () => URL.revokeObjectURL(url);
  }, [output]);

  async function apply() {
    if (!ready || request.current || isSelecting() || issue) return;
    setInterrupted('');
    const operation = { id: crypto.randomUUID() };
    const selectionIntent = getSelectionIntent();
    operation.port = chrome.tabs.connect?.(target.tabId, {
      frameId: target.frameId, name: 'refyn-studio:operation:' + operation.id
    });
    operation.port?.onDisconnect.addListener(() => { void chrome.runtime.lastError; });
    request.current = operation;
    const checkCurrent = () => {
      if (request.current !== operation || operationKey !== latestSettings.current || selectionIntent !== getSelectionIntent()) {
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
          ...payload, operationId: operation.id, operationKey, configuration, type, id: target.id, documentId: target.documentId, focusRevision: target.focusRevision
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
    setStatus({ busy: true, message: 'Preparing file locally…' });
    try {
      const { snapshot, source, alreadyApplied, selection } = await send('refyn-studio:prepare-apply', { readSource: fromWebsite, manual });
      if (alreadyApplied) {
        setStatus({ message: 'File already optimized and applied.', selection });
        return;
      }
      if (snapshot?.requirements !== JSON.stringify(target.detected)) {
        throw new Error('Upload requirements changed. Please review the updated criteria.');
      }
      const input = prepared ? new File([prepared.blob], prepared.name, { type: prepared.type })
        : fromWebsite ? unpackFile(source) : file;
      let result, blocked, needsApproval;
      if (document) {
        const name = prepared?.name || resolvedFilename(input.name, 'pdf', customBase, requirements.filename);
        result = { ...image, ...prepared, name, type: pdfType, size: input.size, blob: input };
      } else if (prepared && !blockingChecks(prepared, requirements).length) {
        result = prepared;
      } else {
        ({ result, blocked, needsApproval } = await fixImage(input, requirements, checkCurrent,
          { ...resize, customBase, preparation: prepared ? undefined : preparation, editor: prepared ? undefined : outputSettings, allowQualityLoss: approval }));
      }
      checkCurrent();
      setOutput(result);
      if (needsApproval) {
        setStatus({ needsApproval: true, error: true,
          message: 'No output meets the requirements at the protected quality. Stronger compression may reduce detail or transparency.' });
        return;
      }
      if (blocked) {
        const problems = blockingChecks(result, requirements).map(({ detail }) => detail);
        throw new Error('No suitable output found for this image within the processing limits. ' + problems.join(' '));
      }
      setStatus({ busy: true, message: 'Checking the final file and upload field…' });
      const encoded = new File([result.blob], result.name, { type: result.type });
      const { fileDetails, failures } = await preflight(encoded, requirements, async (pdf) => (await import('../services/pdf.js')).inspectPdf(pdf));
      checkCurrent();
      setOutput({ ...result, ...fileDetails });
      if (failures.length) throw new Error('Final Check failed. ' + failures.map(({ detail }) => detail).join(' '));
      setChecked(true);
      const payload = await packFile(encoded);
      checkCurrent();
      operation.committing = true;
      setStatus({ busy: true, committing: true, message: 'Applying the checked file…' });
      const response = await send('refyn-studio:apply', { snapshot, output: payload, manual });
      if (!response.applied) throw new Error('The website did not confirm replacement.');
      if (fromWebsite && customBase != null) saveName(customBase, response.selection);
      setStatus({ message: (response.replaced ? 'Existing file successfully replaced in ' : 'File successfully applied to ') +
        target.label + '.', selection: response.selection });
    } catch (error) {
      if (request.current === operation) setStatus({ error: true, message: error.message });
    } finally {
      release(operation);
      if (request.current === operation) request.current = null;
    }
  }

  const resultCurrent = status?.selection == null || status.selection === target.websiteSelection;
  const confirmed = output && validate(output, requirements).some(({ state }) => state === 'Passed');
  return (
    <section id="fix-upload" className="card">
      <button className="primary w-full" type="button" onClick={apply} disabled={!ready || status?.busy || Boolean(issue)}>
        <WandSparkles size={16} aria-hidden="true" /> Fix &amp; Apply
      </button>
      <p className="muted">Target <strong>{target.label}</strong>. Replaces the first file if one is selected.</p>
      {issue && <p className="feedback" role="alert"><strong>{issue.title}.</strong> {issue.detail}</p>}
      {!ready && !status && !issue && <p className="muted">{awaitingOutput ? 'Choose a prepared output to continue.' : 'Select a readable file to continue.'}</p>}
      {Boolean(resizeRelevant) && <fieldset disabled={status?.busy}>
        <ResizeOptions value={resize} onChange={(value) => {
          setStatus(null);
          setOutput(null);
          saveSettings({ resize: value });
        }} forbidPadding={requirements.forbidPadding} />
      </fieldset>}
      {status?.needsApproval && <button type="button" className="secondary" onClick={() => {
        setApproval(true);
        setStatus({ message: 'Stronger compression enabled. Choose Fix & Apply to try again.' });
      }}>Allow stronger compression</button>}
      {status?.busy && !status.committing && <button className="secondary" type="button" onClick={cancel}>Cancel</button>}
      {status && resultCurrent && (!output || status.error || status.busy) && <p className={status.error ? 'feedback' : 'muted'} role={status.error ? 'alert' : 'status'}>{status.message}</p>}
      {output && resultCurrent && (
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            {checked && !status?.error && <CircleCheck size={16} className="text-teal-700" aria-hidden="true" />}
            {checked ? 'Final Check' : document ? 'Prepared PDF' : 'Prepared image'}
          </h3>
          {checked && <p className="muted">{confirmed ? 'All confirmed requirements met.' : 'The file passed local checks. No upload requirements were confirmed.'}</p>}
          <p className="break-words text-xs">{output.type.split('/')[1].toUpperCase()} · {formatSize(output.size)}{output.pages ? ' · ' + output.pages + (output.pages === 1 ? ' page' : ' pages') : output.width ? ' · ' + output.width + ' × ' + output.height + ' px' : ''}</p>
          <p className="muted break-all">{output.name}</p>
          {checked && status?.error && <p className="muted">Your file is ready. Download it to upload manually.</p>}
          {output.flattened && <p className="muted">Transparent areas will be replaced with a white background when converted to JPEG.</p>}
          {!checked && <Validation file={output} requirements={requirements} />}
          {checked && !status?.error && !status?.busy && status?.message && (
            <p className="border-t border-slate-200 pt-2 text-xs" role="status">{status.message}</p>
          )}
          {download?.output === output && (
            <a className="secondary w-full" href={download.url} download={output.name}>
              <Download size={16} aria-hidden="true" /> {document ? 'Download PDF' : 'Download Image'}
            </a>
          )}
        </div>
      )}
    </section>
  );
}
