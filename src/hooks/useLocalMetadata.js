import { useEffect, useState } from 'react';
import { inspectFile } from '../services/images.js';

export function useLocalMetadata(file) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    inspectFile(file).then(
      (metadata) => { if (!cancelled) setResult({ file, metadata }); },
      () => {
        if (!cancelled) setResult({ file, metadata: {
          name: file.name, size: file.size, type: file.type, issue: 'Chrome could not inspect this file.'
        } });
      }
    );
    return () => { cancelled = true; };
  }, [file]);
  return file && result?.file === file ? result.metadata : null;
}
