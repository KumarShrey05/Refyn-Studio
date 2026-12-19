chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'refyn-studio:open' ||
      !sender.tab || !Number.isInteger(sender.tab.windowId)) {
    return;
  }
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
