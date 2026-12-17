import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Download, WandSparkles } from 'lucide-react';
import { fixImage } from '../services/fixImage.js';
import { packFile, unpackFile } from '../services/fileTransfer.js';
import { Validation } from './Validation.jsx';

export function FixApply({ target, file, fromWebsite, requirements, ready, isSelecting, getSelectionIntent }) {
  const request = useRef(null);
  const [status, setStatus] = useState(null);
  const [output, setOutput] = useState(null);
  const [download, setDownload] = useState(null);

  useLayoutEffect(() => () => { request.current = null; }, []);
  useEffect(() => {
    if (!output) return;
    const url = URL.createObjectURL(output.blob);
    setDownload({ output, url });
    return () => URL.revokeObjectURL(url);
  }, [output]);

  async function apply() {
    if (request.current || isSelecting()) return;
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
    setStatus({ busy: true, message: 'Preparing image locally…' });
    try {
      const { snapshot, source } = await send('refyn-studio:prepare-apply', { readSource: fromWebsite });
      if (snapshot?.requirements !== JSON.stringify(target.detected)) {
        throw new Error('The website requirements changed. Refresh upload fields before trying again.');
      }
      const { result, checks, blocked } = await fixImage(fromWebsite ? unpackFile(source) : file, requirements, checkCurrent);
      checkCurrent();
      setOutput(result);
      if (blocked) {
        const problems = checks.filter(({ state, detail }) => state !== 'Passed' && !detail.startsWith('No '));
        throw new Error(problems.map(({ detail }) => detail).join(' ') || 'The image could not meet all configured requirements.');
      }
      const payload = await packFile(new File([result.blob], result.name, { type: result.type }));
      const response = await send('refyn-studio:apply', { snapshot, output: payload });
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
      <button className="primary w-full" type="button" onClick={apply} disabled={!ready || status?.busy}>
        <WandSparkles size={16} aria-hidden="true" /> Fix &amp; Apply
      </button>
      <p className="muted">Target <strong>{target.label}</strong>. Replaces the first file if one is selected.</p>
      {!ready && !status && <p className="muted">Select a readable image to continue.</p>}
      {requirements.width && requirements.height && (
        <p className="muted">The image is center-cropped if needed to match the required dimensions.</p>
      )}
      {status && <p className={status.error ? 'feedback' : 'muted'} role={status.error ? 'alert' : 'status'}>{status.message}</p>}
      {output && <Validation file={output} requirements={requirements} />}
      {download && download.output === output && (
        <a className="secondary w-full" href={download.url} download={output.name}>
          <Download size={16} aria-hidden="true" /> Download image
        </a>
      )}
    </section>
  );
}
