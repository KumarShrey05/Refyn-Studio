chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'refyn-studio:open' ||
      !sender.tab || sender.frameId !== 0 || !Number.isInteger(sender.tab.windowId)) {
    return;
  }
  chrome.sidePanel.open({ windowId: sender.tab.windowId }).then(
    () => reply({ ok: true }),
    () => reply({ ok: false })
  );
  return true;
});
