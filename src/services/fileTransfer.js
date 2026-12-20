// Chrome extension messaging serializes JSON. Keep both directions bounded and
// transfer bytes only inside this extension, without exposing a public URL.
export const maxTransferBytes = 32 * 1024 ** 2;

export async function packFile(file) {
  if (file.size < 1 || file.size > maxTransferBytes) {
    throw new Error('File transfer supports images up to 32 MiB.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 24_576) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24_576))));
  }
  return { name: file.name, type: file.type, lastModified: file.lastModified, data: chunks.join('') };
}

export function unpackFile(payload) {
  if (typeof payload?.name !== 'string' || !payload.name || payload.name.length > 512 ||
      /[\\/\0]/.test(payload.name) || typeof payload.type !== 'string' || payload.type.length > 128 ||
      typeof payload.data !== 'string' || payload.data.length > 4 * Math.ceil(maxTransferBytes / 3)) {
    throw new Error('Refyn Studio received invalid file data.');
  }
  const binary = atob(payload.data);
  if (!binary.length || binary.length > maxTransferBytes) {
    throw new Error('File transfer supports images up to 32 MiB.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new File([bytes], payload.name, {
    type: payload.type,
    lastModified: Number.isSafeInteger(payload.lastModified) ? payload.lastModified : undefined
  });
}
