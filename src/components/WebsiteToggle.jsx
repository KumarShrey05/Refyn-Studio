import { useState } from 'react';

export function WebsiteToggle({ website }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!website.origin) return null;

  async function change(event) {
    setBusy(true);
    setError('');
    try {
      await website.setEnabled(event.target.checked);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <label className="flex items-center gap-2 text-xs font-medium">
        <input type="checkbox" className="accent-teal-700" checked={website.status !== 'disabled'}
          disabled={busy} onChange={change} />
        Enable on this website
      </label>
      {error && <p className="feedback" role="alert">{error}</p>}
    </div>
  );
}
