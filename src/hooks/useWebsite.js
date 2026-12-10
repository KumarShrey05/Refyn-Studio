import { useCallback, useEffect, useState } from 'react';

export function useWebsite() {
  const [website, setWebsite] = useState({ status: 'loading', fields: [] });
  const [refreshCount, setRefreshCount] = useState(0);
  const refresh = useCallback(() => setRefreshCount((count) => count + 1), []);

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
    async function read() {
      let tab;
      try {
        [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const response = await chrome.tabs.sendMessage(tab.id, { type: 'refyn-studio:fields' }, { frameId: 0 });
        if (!Array.isArray(response?.fields)) throw new Error();
        if (!cancelled) setWebsite({ ...response, tabId: tab.id, windowId: tab.windowId, status: 'ready' });
      } catch {
        if (!cancelled) setWebsite({ status: 'unavailable', fields: [], tabId: tab?.id, windowId: tab?.windowId });
      }
    }
    read();
    return () => { cancelled = true; };
  }, [refreshCount]);

  return { ...website, refresh };
}

export function useWebsiteFile(website, fieldId, enabled) {
  const [selection, setSelection] = useState(null);
  useEffect(() => {
    if (!enabled || !fieldId || website.tabId == null) return;
    let cancelled = false;
    chrome.tabs.sendMessage(website.tabId, { type: 'refyn-studio:file', id: fieldId }, { frameId: 0 }).then(
      (response) => {
        if (!cancelled) setSelection({ website, fieldId, file: response?.file || null, count: response?.count });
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
