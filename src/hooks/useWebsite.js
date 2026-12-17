import { useCallback, useEffect, useRef, useState } from 'react';

export function useWebsite() {
  const [website, setWebsite] = useState({ status: 'loading', fields: [] });
  const [refreshCount, setRefreshCount] = useState(0);
  const readRevision = useRef(0);
  const selection = useRef(null);
  const selectionIntent = useRef(0);
  const [pendingChoice, setPendingChoice] = useState(null);
  const [selectionError, setSelectionError] = useState('');
  const refresh = useCallback(() => {
    readRevision.current++;
    setRefreshCount((count) => count + 1);
  }, []);
  const isSelecting = useCallback(() => selection.current !== null, []);
  const getSelectionIntent = useCallback(() => selectionIntent.current, []);

  function selectField(id) {
    const { tabId, documentId, focusRevision } = website;
    const prior = selection.current;
    const sameDocument = prior?.tabId === tabId && prior.documentId === documentId;
    const task = { tabId, documentId, pending: true };
    selection.current = task;
    selectionIntent.current++;
    setPendingChoice({ tabId, documentId, id });
    setSelectionError('');
    task.result = (async () => {
      const revision = sameDocument ? await prior.result : focusRevision;
      if (selection.current !== task) return revision;
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'refyn-studio:select', id, documentId, focusRevision: revision
      }, { frameId: 0 });
      if (!response?.ok) throw new Error(response?.error || 'The upload field did not respond.');
      return response.focusRevision;
    })().catch((error) => {
      if (selection.current === task) setSelectionError(error.message || 'The upload field could not be selected.');
      return focusRevision;
    }).finally(() => {
      task.pending = false;
      if (selection.current === task) refresh();
    });
  }

  useEffect(() => {
    const onMessage = (message, sender) => {
      if (sender.id === chrome.runtime.id && sender.tab && sender.frameId === 0 &&
          message?.type === 'refyn-studio:changed') refresh();
    };
    const onUpdated = (_tabId, change, tab) => {
      if (tab.active && change.status) refresh();
    };
    chrome.runtime.onMessage.addListener(onMessage);
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    const revision = readRevision.current;
    const isCurrent = () => !cancelled && revision === readRevision.current;
    async function read() {
      let tab;
      try {
        [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const response = await chrome.tabs.sendMessage(tab.id, { type: 'refyn-studio:fields' }, { frameId: 0 });
        if (!Array.isArray(response?.fields)) throw new Error();
        if (isCurrent()) setWebsite({ ...response, tabId: tab.id, windowId: tab.windowId, status: 'ready' });
      } catch {
        if (isCurrent()) setWebsite({ status: 'unavailable', fields: [], tabId: tab?.id, windowId: tab?.windowId });
      } finally {
        if (isCurrent() && selection.current && !selection.current.pending) {
          selection.current = null;
          setPendingChoice(null);
        }
      }
    }
    read();
    return () => { cancelled = true; };
  }, [refreshCount]);

  const pendingFieldId = pendingChoice?.tabId === website.tabId && pendingChoice?.documentId === website.documentId
    ? pendingChoice?.id : null;
  return {
    ...website, refresh, selectField, pendingFieldId, selecting: pendingChoice !== null,
    selectionError, isSelecting, getSelectionIntent
  };
}

export function useWebsiteFile(website, fieldId, enabled) {
  const [selection, setSelection] = useState(null);
  useEffect(() => {
    if (!enabled || !fieldId || website.tabId == null) return;
    let cancelled = false;
    chrome.tabs.sendMessage(website.tabId, {
      type: 'refyn-studio:file', id: fieldId, documentId: website.documentId, focusRevision: website.focusRevision
    }, { frameId: 0 }).then(
      (response) => {
        if (!cancelled) setSelection({ website, fieldId, file: response?.file || null, count: response?.count, error: Boolean(response?.error) });
      },
      () => {
        if (!cancelled) setSelection({ website, fieldId, file: null, error: true });
      }
    );
    return () => { cancelled = true; };
  }, [website.fields, website.tabId, fieldId, enabled]);
  if (!enabled || !fieldId) return {};
  if (selection?.website.fields !== website.fields || selection?.fieldId !== fieldId) return { loading: true };
  return selection;
}
