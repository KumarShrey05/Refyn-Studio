import { useEffect, useRef, useState } from 'react';
import { cropBounds, orientedSize, ratioPair, resizeCrop } from '../services/imagePreparation.js';

const presets = ['1:1', '3:4', '4:3', '2:3', '3:2', '4:5', '7:9', '9:16', '16:9'];

function CropNumber({ label, value, change }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  function finish() {
    const next = /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? change(Number(text)) : value;
    setText(String(next));
  }
  return <label className="space-y-1 text-xs">{label}
    <input className="field" type="text" inputMode="numeric" value={text}
      onChange={(event) => setText(event.target.value)} onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === 'Escape') { setText(String(value)); }
      }} />
  </label>;
}

export function CropWorkspace({ file, metadata, state, draft, saveDraft, commit, suggestion, onCancel }) {
  const bounds = orientedSize(metadata, state.rotation);
  const rect = draft.rect;
  const { ratio, custom } = draft;
  const [url, setUrl] = useState('');
  const [dragRect, setDragRect] = useState(null);
  const area = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);

  function pair(mode, values) {
    if (mode === 'free') return null;
    if (mode === 'original') return ratioPair(bounds.width, bounds.height);
    return ratioPair(...(mode === 'custom' ? values : mode.split(':')).map(Number));
  }

  const locked = pair(ratio, custom);
  const valid = ratio === 'free' || locked && locked[0] <= bounds.width && locked[1] <= bounds.height &&
    rect.width * locked[1] === rect.height * locked[0];

  function choose(mode, values = custom) {
    const next = pair(mode, values);
    const fitted = next ? resizeCrop(bounds, { ...rect, x: 0, y: 0 }, rect.width, rect.height, next) : rect;
    saveDraft({ ratio: mode, custom: values, rect: cropBounds(bounds, { ...fitted, x: rect.x, y: rect.y }) });
  }

  function numeric(key, value) {
    const next = { ...rect, [key]: value };
    const updated = key === 'x' || key === 'y' ? cropBounds(bounds, next)
      : resizeCrop(bounds, rect, next.width, next.height, locked, 'se', key);
    saveDraft({ ...draft, rect: updated });
    return updated[key];
  }

  function start(event, edge) {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { edge, x: event.clientX, y: event.clientY, rect, pointer: event.pointerId };
  }

  function project(event) {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId) return null;
    const box = area.current.getBoundingClientRect();
    const dx = (event.clientX - start.x) * bounds.width / box.width;
    const dy = (event.clientY - start.y) * bounds.height / box.height;
    if (start.edge === 'move') return cropBounds(bounds, { ...start.rect, x: start.rect.x + dx, y: start.rect.y + dy });
    const w = start.rect.width + (start.edge.includes('w') ? -dx : start.edge.includes('e') ? dx : 0);
    const h = start.rect.height + (start.edge.includes('n') ? -dy : start.edge.includes('s') ? dy : 0);
    const axis = !/[ew]/.test(start.edge) || /[ns]/.test(start.edge) &&
      Math.abs(dy) / start.rect.height > Math.abs(dx) / start.rect.width ? 'height' : 'width';
    return resizeCrop(bounds, start.rect, w, h, locked, start.edge, axis);
  }

  function finish(event, cancelled) {
    if (drag.current?.pointer !== event.pointerId) return;
    const next = cancelled ? null : project(event);
    drag.current = null;
    setDragRect(null);
    if (next) saveDraft({ ...draft, rect: next });
  }

  const shown = dragRect || rect;
  const shownRatio = ratioPair(shown.width, shown.height);
  const suggested = suggestion?.join(':');
  return <div className="rf-crop-controls">
    <div ref={area} className="rf-crop-area" style={{ aspectRatio: bounds.width / bounds.height, width: `min(100%, ${250 * bounds.width / bounds.height}px)` }}
      onPointerMove={(event) => { const next = project(event); if (next) setDragRect(next); }}
      onPointerUp={(event) => finish(event, false)} onPointerCancel={(event) => finish(event, true)}
      onLostPointerCapture={(event) => finish(event, true)}>
      {url && <img alt="Original image in crop workspace" src={url} draggable="false"
        style={{ width: `${100 * metadata.width / bounds.width}%`, height: `${100 * metadata.height / bounds.height}%`,
          transform: `translate(-50%, -50%) rotate(${state.rotation * 90}deg)` }} />}
      <div className="rf-crop-selection" style={{ left: `${100 * shown.x / bounds.width}%`, top: `${100 * shown.y / bounds.height}%`,
        width: `${100 * shown.width / bounds.width}%`, height: `${100 * shown.height / bounds.height}%` }}
        onPointerDown={(event) => start(event, 'move')}>
        {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((edge) => <span key={edge} aria-hidden="true"
          className={`rf-crop-handle rf-crop-${edge}`} onPointerDown={(event) => { event.stopPropagation(); start(event, edge); }} />)}
      </div>
    </div>
    <p className="muted rf-crop-meta">{shown.width} × {shown.height} px · {shownRatio.join(':')}</p>
    <label className="block space-y-1 text-xs">Crop aspect ratio
      <select className="field" value={ratio} onChange={(event) => choose(event.target.value)}>
        <option value="free">Free</option><option value="original">Original</option>
        {[...new Set([...presets, ...(suggested ? [suggested] : []), ...(/^[0-9]+:[0-9]+$/.test(ratio) ? [ratio] : [])])].map(
          (item) => <option key={item}>{item}</option>)}
        <option value="custom">Custom</option>
      </select>
    </label>
    {suggested && <button type="button" className="secondary rf-editor-button w-full" onClick={() => choose(suggested)}>Use required ratio {suggested}</button>}
    {ratio === 'custom' && <div className="rf-editor-row rf-editor-row-two">
      {custom.map((value, index) => <label key={index} className="text-xs">{index === 0 ? 'Ratio width' : 'Ratio height'}
        <input className="field" type="text" inputMode="numeric" value={value}
          onChange={(event) => choose('custom', custom.map((part, i) => i === index ? event.target.value : part))} />
      </label>)}
    </div>}
    <div className="rf-editor-row rf-editor-row-two">
      {Object.entries({ x: 'Horizontal position (px)', y: 'Vertical position (px)', width: 'Crop width (px)', height: 'Crop height (px)' })
        .map(([key, label]) => <CropNumber key={key} label={label} value={rect[key]} change={(value) => numeric(key, value)} />)}
    </div>
    {!valid && <p className="feedback" role="status">Enter a whole-number ratio that fits this image.</p>}
    <div className="rf-crop-actions">
      <button type="button" className="primary rf-editor-button w-full" disabled={!valid}
        onClick={() => commit({ ...state, crop: rect, ratio, custom }, 'Crop applied')}>Apply Crop</button>
      <div className="rf-editor-row rf-editor-row-two">
        <button type="button" className="secondary rf-editor-button" onClick={onCancel}>Cancel</button>
        <button type="button" className="secondary rf-editor-button" disabled={!state.crop}
          onClick={() => commit({ ...state, crop: null, ratio: 'free' }, 'Crop reset')}>Reset Crop</button>
      </div>
    </div>
  </div>;
}
