export const sitePrefix = 'refyn-studio:disabled:';
export const disabledMessage = 'Refyn Studio is disabled on this website.';

export function webOrigin(url) {
  try {
    const { origin, protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? origin : null;
  } catch {
    return null;
  }
}

export async function enabledOrigins(...origins) {
  const keys = [...new Set(origins.filter(Boolean).map((origin) => sitePrefix + origin))];
  if (!keys.length) return false;
  const values = await chrome.storage.local.get(keys);
  return !keys.some((key) => values[key] === true);
}

export async function setWebsiteEnabled(origin, enabled) {
  if (webOrigin(origin) !== origin) throw new Error('This page has no supported website origin.');
  const key = sitePrefix + origin;
  if (enabled) await chrome.storage.local.remove(key);
  else await chrome.storage.local.set({ [key]: true });
}
