import { enabledOrigins, setWebsiteEnabled, sitePrefix, webOrigin } from '../services/sitePreferences.js';
import { useCallback, useEffect, useRef, useState } from 'react';

export function useWebsite() {
  const [website, setWebsite] = useState({ status: 'loading', fields: [] });
  const [refreshCount, setRefreshCount] = useState(0);
  const readRevision = useRef(0);
  const selection = useRef(null);
  const activeWebsite = useRef(null);
  const observedTab = useRef(null);
  const observedOrigins = useRef([]);
  const frameChoice = useRef(null);
  const frameSwitch = useRef(null);
  const [switchingFrame, setSwitchingFrame] = useState(false);
  const selectionIntent = useRef(0);
  const [pendingChoice, setPendingChoice] = useState(null);
  const [selectionError, setSelectionError] = useState('');
  const refresh = useCallback(() => {
    readRevision.current++;
    setRefreshCount((count) => count + 1);
  }, []);
  const isSelecting = useCallback(() => selection.current !== null || frameSwitch.current !== null, []);
  const getSelectionIntent = useCallback(() => selectionIntent.current, []);

  function selectField(id) {
    if (frameSwitch.current) return;
    const { tabId, frameId, documentId, focusRevision } = website;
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
      }, { frameId });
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

  const selectFrame = useCallback(async (frameId) => {
    const active = activeWebsite.current;
    if (!active || active.frameId === frameId || frameSwitch.current) return;
    selection.current = null;
    setPendingChoice(null);
    const task = {};
    frameSwitch.current = task;
    selectionIntent.current++;
    readRevision.current++;
    setSwitchingFrame(true);
    setSelectionError('');
    try {
      // Revoke the old document revision before moving the UI to another frame.
      await chrome.tabs.sendMessage(active.tabId, {
        type: 'refyn-studio:deactivate', documentId: active.documentId
      }, { frameId: active.frameId });
    } catch {
      // A removed document can no longer process requests.
    } finally {
      if (frameSwitch.current === task) {
        frameChoice.current = { tabId: active.tabId, frameId };
        task.ready = true;
        refresh();
      }
    }
  }, [refresh]);

  useEffect(() => {
    const onMessage = (message, sender) => {
      if (sender.id !== chrome.runtime.id || !sender.tab ||
          sender.tab.id !== observedTab.current) return;
      if (message?.type === 'refyn-studio:open') selectFrame(sender.frameId);
      if (message?.type === 'refyn-studio:changed') refresh();
    };
    const onUpdated = (_tabId, change, tab) => {
      if (tab.active && change.status) refresh();
    };
    const onNavigation = ({ tabId }) => {
      if (tabId === observedTab.current) refresh();
    };
    const onPolicy = (changes, area) => {
      if (area !== 'local' || !observedOrigins.current.some((origin) => Object.hasOwn(changes, sitePrefix + origin))) return;
      const active = activeWebsite.current;
      if ([active?.origin, active?.frameOrigin].some((origin) => origin && Object.hasOwn(changes, sitePrefix + origin))) {
        selectionIntent.current++;
      }
      refresh();
    };
    chrome.storage.onChanged.addListener(onPolicy);
    chrome.webNavigation?.onCompleted?.addListener(onNavigation);
    chrome.runtime.onMessage.addListener(onMessage);
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.storage.onChanged.removeListener(onPolicy);
      chrome.webNavigation?.onCompleted?.removeListener(onNavigation);
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [refresh, selectFrame]);

  useEffect(() => {
    let cancelled = false;
    const revision = readRevision.current;
    const isCurrent = () => !cancelled && revision === readRevision.current;
    async function read() {
      let tab;
      let origin;
      try {
        [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (isCurrent()) observedTab.current = tab.id;
        const entries = chrome.webNavigation
          ? await chrome.webNavigation.getAllFrames({ tabId: tab.id })
          : [{ frameId: 0 }];
        origin = webOrigin(entries?.find(({ frameId }) => frameId === 0)?.url || tab.url);
        if (isCurrent()) observedOrigins.current = (entries || []).map(({ url }) => webOrigin(url)).filter(Boolean);
        if (origin && !await enabledOrigins(origin)) {
          if (isCurrent()) {
            activeWebsite.current = null;
            setWebsite({ status: 'disabled', fields: [], origin, tabId: tab.id, windowId: tab.windowId });
          }
          return;
        }
        const responses = await Promise.allSettled((entries || []).filter(({ url }) =>
          !url || /^https?:/.test(url)).map(async ({ frameId }) => {
          const response = await chrome.tabs.sendMessage(tab.id, { type: 'refyn-studio:fields' }, { frameId });
          if (response?.disabled || !Array.isArray(response?.fields)) throw new Error();
          return { ...response, frameId };
        }));
        const available = responses.filter(({ status }) => status === 'fulfilled').map(({ value }) => value)
          .sort((a, b) => a.frameId - b.frameId);
        const key = 'refyn-studio:frame:' + tab.id;
        const hint = (await chrome.storage?.session?.get(key).catch(() => null))?.[key];
        const chosen = frameChoice.current?.tabId === tab.id ? frameChoice.current.frameId : null;
        const selected = available.find(({ frameId }) => frameId === chosen) ||
          available.find(({ frameId, documentId }) => chosen === null && frameId === hint?.frameId && documentId === hint?.documentId) ||
          available.find(({ fields }) => fields.length) || available[0];
        if (!selected) throw new Error();
        const frames = available.filter((frame) => frame.fields.length || frame.frameId === selected.frameId)
          .map(({ frameId, host }) => ({ frameId, host }));
        if (isCurrent()) {
          const frameOrigin = webOrigin(entries?.find(({ frameId }) => frameId === selected.frameId)?.url);
          const next = { ...selected, origin, frameOrigin, frames, tabId: tab.id, windowId: tab.windowId, status: 'ready' };
          activeWebsite.current = next;
          setWebsite(next);
        }
      } catch {
        if (isCurrent()) { activeWebsite.current = null; setWebsite({ status: 'unavailable', fields: [], origin, tabId: tab?.id, windowId: tab?.windowId }); }
      } finally {
        if (isCurrent() && frameSwitch.current?.ready) {
          frameSwitch.current = null;
          setSwitchingFrame(false);
        }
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
    ...website, refresh, selectField, selectFrame, pendingFieldId, setEnabled: (enabled) => setWebsiteEnabled(website.origin, enabled), selecting: pendingChoice !== null || switchingFrame,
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
    }, { frameId: website.frameId }).then(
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
