import { useEffect, useState } from 'react';

const key = 'refyn-studio:theme';
const normalize = (theme) => theme === 'dark' ? 'dark' : 'light';
function apply(theme) {
  const valid = normalize(theme);
  document.documentElement.dataset.theme = valid;
  try { localStorage.setItem(key, valid); } catch { /* Persistent setting remains in extension storage. */ }
  return valid;
}

let initial = 'light';
try { initial = normalize(localStorage.getItem(key)); } catch { /* Use the default palette. */ }
apply(initial);

export function ThemeControl() {
  const [theme, setTheme] = useState(initial);
  const [error, setError] = useState('');
  useEffect(() => {
    let changed = false;
    let active = true;
    function onChange(changes, area) {
      if (area === 'local' && Object.hasOwn(changes, key)) {
        changed = true;
        setTheme(apply(changes[key].newValue));
      }
    }
    chrome.storage.onChanged.addListener(onChange);
    chrome.storage.local.get(key).then((value) => {
      if (active && !changed) setTheme(apply(value[key]));
    }).catch(() => {});
    return () => { active = false; chrome.storage.onChanged.removeListener(onChange); };
  }, []);

  async function change(event) {
    setError('');
    try { await chrome.storage.local.set({ [key]: event.target.value }); }
    catch { setError('Theme could not be saved.'); }
  }

  return (
    <div>
      <select className="field !py-1 text-xs" aria-label="Appearance" value={theme} onChange={change}>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
      {error && <p className="feedback" role="alert">{error}</p>}
    </div>
  );
}
