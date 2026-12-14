import { useState } from 'react';
import { X } from 'lucide-react';
import { AppHeader } from '../components/AppHeader.jsx';

export function PanelHeader() {
  const [message, setMessage] = useState('');
  const [closing, setClosing] = useState(false);

  async function close() {
    if (typeof chrome.sidePanel?.close !== 'function') {
      setMessage('Use the browser’s side panel close button. This browser version does not support closing it from Refyn Studio.');
      return;
    }

    setClosing(true);
    try {
      const { id: windowId } = await chrome.windows.getCurrent();
      await chrome.sidePanel.close({ windowId });
    } catch {
      setMessage('Refyn Studio could not close the side panel. Use the browser’s side panel close button.');
    } finally {
      setClosing(false);
    }
  }

  return (
    <>
      <AppHeader actions={
        <button type="button" aria-label="Close Refyn Studio side panel" title="Close side panel"
          disabled={closing} onClick={close}
          className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white">
          <X size={19} aria-hidden="true" />
        </button>
      } />
      {message && <p className="feedback mx-3 mt-3 dark:bg-amber-950 dark:text-amber-100" role="status">{message}</p>}
    </>
  );
}
