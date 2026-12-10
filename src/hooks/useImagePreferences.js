import { useEffect, useState } from 'react';
import { outputFormats } from '../services/images.js';

const defaults = { type: 'image/jpeg', preserve: true };

export function useImagePreferences() {
  const [preferences, setPreferences] = useState(null);
  useEffect(() => {
    let active = true;
    chrome.storage.local.get('imagePreferences').then(({ imagePreferences }) => {
      if (!active) return;
      setPreferences({
        type: Object.hasOwn(outputFormats, imagePreferences?.type) ? imagePreferences.type : defaults.type,
        preserve: typeof imagePreferences?.preserve === 'boolean' ? imagePreferences.preserve : defaults.preserve
      });
    }, () => { if (active) setPreferences(defaults); });
    return () => { active = false; };
  }, []);

  function update(key, value) {
    const next = { ...(preferences || defaults), [key]: value };
    setPreferences(next);
    chrome.storage.local.set({ imagePreferences: next }).catch(() => {});
  }
  return [preferences, update];
}
