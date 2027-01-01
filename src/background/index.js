import { setPanelMode } from '../services/panelMode.js';
import { unpackFile } from '../services/fileTransfer.js';
import { inspectPdf } from '../services/pdf.js';
import { webOrigin } from '../services/sitePreferences.js';

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'refyn-studio:top-origin' || !sender.tab) return;
  chrome.webNavigation.getFrame({ tabId: sender.tab.id, frameId: 0 }).then(
    (frame) => reply({ origin: webOrigin(frame?.url) }),
    () => reply({ origin: null })
  );
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'refyn-studio:open' ||
      !sender.tab || !Number.isInteger(sender.tab.windowId)) {
    return;
  }
  setPanelMode(sender.tab.windowId, 'website').catch(() => {});
  const open = chrome.sidePanel.open({ windowId: sender.tab.windowId });
  chrome.storage.session?.set({
    ['refyn-studio:frame:' + sender.tab.id]: { frameId: sender.frameId, documentId: message.documentId }
  }).catch(() => {});
  open.then(
    () => reply({ ok: true }),
    () => reply({ ok: false })
  );
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session?.remove('refyn-studio:frame:' + tabId).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'refyn-studio:inspect-pdf' || !sender.tab) return;
  Promise.resolve().then(() => inspectPdf(unpackFile(message.file))).then(
    (details) => reply({ details }),
    (error) => reply({ error: error.message })
  );
  return true;
});
