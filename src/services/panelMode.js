export const panelModeKey = (windowId) => 'refyn-studio:panel-mode:' + windowId;

export function setPanelMode(windowId, mode) {
  return chrome.storage.session.set({ [panelModeKey(windowId)]: mode });
}
