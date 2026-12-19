export function ResizeOptions({ value, onChange, forbidPadding }) {
  return (
    <div className="space-y-2 rounded-md border border-slate-200 p-2">
      <label className="block space-y-1 text-xs font-medium">
        Resize method
        <select className="field" value={value.method} onChange={(event) => onChange({ ...value, method: event.target.value })}>
          <option value="fit">Fit + Padding (recommended)</option>
          <option value="stretch">Stretch</option>
        </select>
      </label>
      {value.method === 'fit' ? (
        <label className="block space-y-1 text-xs font-medium">
          Padding background
          <select className="field" value={value.background} onChange={(event) => onChange({ ...value, background: event.target.value })}>
            <option value="transparent">Transparent where supported</option>
            <option value="white">White</option>
          </select>
        </label>
      ) : <p className="feedback" role="status">Stretch can distort the image when the proportions differ.</p>}
      {forbidPadding && <p className="feedback">The field instructions prohibit padding. Review the result or choose a source with matching proportions.</p>}
    </div>
  );
}

export const defaultResize = { method: 'fit', background: 'transparent' };
