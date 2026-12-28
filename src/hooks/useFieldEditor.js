import { useEffect, useRef, useState } from 'react';
import { packFile, unpackFile } from '../services/fileTransfer.js';

const empty = { file: null, revision: '', manual: null, resize: null, editorSettings: null, naming: null, pdfSettings: null, pdfExtras: [] };
export function useFieldEditor(website, field) {
  const key = field && [website.tabId, website.frameId, website.documentId, field.id, field.instance].join('/');
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState(null);
  const [writes, setWrites] = useState(0);
  const latest = useRef(0);
  const selectionRequest = useRef(0);

  function send(patch) {
    return chrome.tabs.sendMessage(website.tabId, {
      type: 'refyn-studio:editor', id: field.id, instance: field.instance,
      documentId: website.documentId, focusRevision: website.focusRevision, patch
    }, { frameId: website.frameId });
  }

  useEffect(() => {
    if (!key) return;
    const request = ++latest.current;
    send().then((response) => {
      if (request !== latest.current) return;
      if (response?.error) throw new Error(response.error);
      const editor = response?.editor || {};
      setEntry({ key, ...empty, ...editor, file: editor.file ? unpackFile(editor.file) : null, pdfExtras: (editor.pdfExtras || []).map(unpackFile) });
    }).catch(() => {
      if (request === latest.current) {
        setError({ key, message: 'The saved selection could not be restored.' });
        setEntry({ key, ...empty });
      }
    });
    return () => { latest.current++; selectionRequest.current++; };
  }, [key, website.focusRevision]);

  async function update(patch, visible = patch) {
    if (!key) throw new Error('Select an upload field first.');
    setWrites((count) => count + 1);
    try {
      const response = await send(patch);
      if (!response?.ok) throw new Error(response?.error || 'Could not save the field selection.');
      setEntry((prior) => prior?.key === key ? { ...prior, ...visible } : prior);
    } finally {
      setWrites((count) => count - 1);
    }
  }

  async function select(file) {
    const request = ++selectionRequest.current;
    try {
      setError(null);
      if (file?.size === 0) throw new Error('The selected file is empty.');
      const payload = file && await packFile(file);
      if (request !== selectionRequest.current) return;
      const revision = crypto.randomUUID();
      const editorSettings = file ? { ...entry?.editorSettings, preparation: null, cropDraft: null } : null;
      const reset = { revision, naming: null, editorSettings, pdfSettings: null, pdfExtras: [] };
      await update({ ...reset, file: payload }, { ...reset, file });
    } catch (cause) {
      if (request === selectionRequest.current) setError({ key, message: cause.message });
    }
  }

  async function savePdfExtras(files, pdfSettings) {
    const selection = selectionRequest.current;
    const packed = await Promise.all(files.map(packFile));
    if (selection === selectionRequest.current) await update({ pdfExtras: packed, pdfSettings }, { pdfExtras: files, pdfSettings });
  }

  function saveSettings(patch) {
    update(patch).catch((cause) => setError({ key, message: cause.message }));
  }

  return { ...(entry?.key === key ? entry : empty), loading: Boolean(key && entry?.key !== key),
    saving: writes > 0, error: error && error.key === key ? error.message : null, select, update, saveSettings, savePdfExtras };
}
