import { useEffect, useState } from 'react';
import { formatSize } from '../services/validation.js';

export function useImageUrl(blob) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setPreview({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return preview?.blob === blob ? preview?.url : null;
}

function ImageSample({ label, url, name, type, width, height, size, isPending, transparent }) {
  return (
    <figure className="image-sample min-w-0 space-y-1">
      <figcaption className="text-xs font-semibold">{label}</figcaption>
      {url && <img className={'preview-image' + (transparent ? ' preview-alpha' : '')} src={url} alt={label + ' image'} />}
      {name && <p className="break-all text-xs">{name}</p>}
      {type && <p className="muted">
        {type.split('/')[1].toUpperCase()} · {width} × {height} px · {isPending ? 'Final size pending' : formatSize(size)}
      </p>}
    </figure>
  );
}

export function ImageComparison({ file, original, output, name, pending, processing, error, method, issues }) {
  const before = useImageUrl(file);
  const after = useImageUrl(output?.blob);
  return (
    <div className="space-y-2">
      <div className="preview-grid">
        <ImageSample label="Before" url={before} {...original} />
        <ImageSample label="After" url={after} {...output} name={output ? name : null}
          transparent={output?.type !== 'image/jpeg' && output?.transparent} isPending={pending} />
      </div>
      {output && method && <p className="muted">{method}</p>}
      {output && (issues?.length > 0) && <p className="muted">Review {issues.map(({ label }) => label.toLowerCase()).join(', ')} before uploading.</p>}
      {processing && <p className="muted" role="status">Updating preview…</p>}
      {error && <p className="feedback" role="status">{error}</p>}
    </div>
  );
}
