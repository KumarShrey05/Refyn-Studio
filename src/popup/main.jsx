import { setPanelMode } from '../services/panelMode.js';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PanelRightOpen } from 'lucide-react';
import { AppHeader, WebsiteStatus } from '../components/AppHeader.jsx';
import { WebsiteToggle } from '../components/WebsiteToggle.jsx';
import { useWebsite } from '../hooks/useWebsite.js';
import '../styles.css';

function Popup() {
  const website = useWebsite();
  const [error, setError] = useState('');
  async function openPanel(mode) {
    setError('');
    try {
      const stored = setPanelMode(website.windowId, mode);
      await Promise.all([stored, chrome.sidePanel.open({ windowId: website.windowId })]);
      window.close();
    } catch {
      setError('Chrome could not open the side panel. Try again from the toolbar.');
    }
  }
  return (
    <div className="w-[320px]">
      <AppHeader />
      <main className="space-y-3 p-4">
        <section className="card">
          <h2 className="font-semibold">Current website</h2>
          <div className="muted"><WebsiteStatus website={website} /></div>
            <WebsiteToggle key={website.origin} website={website} />
          {website.fields.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-auto border-t border-slate-100 pt-2">
              {website.fields.map((field) => <li className="break-words text-xs" key={field.id}>{field.label}</li>)}
            </ul>
          )}
        </section>
        <button className="primary w-full" onClick={() => openPanel('website')} disabled={website.windowId == null}>
          <PanelRightOpen size={16} aria-hidden="true" /> Open side panel
        </button>
        <button className="secondary w-full" onClick={() => openPanel('quick')} disabled={website.windowId == null}>
          Quick Tools
        </button>
        {error && <p className="feedback" role="alert">{error}</p>}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Popup />);
